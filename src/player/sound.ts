import {Vector3} from 'three'
import type {Flight} from '../sim/flight'
import {clamp, lerp, smoothstep, type Weather} from '../sim/weather'
import {random} from '../graphics/atmosphere'
import type {CameraRig} from './camera'

function volume(context:BaseAudioContext,target:AudioNode,level=0){
  const output=context.createGain()
  output.gain.value=level
  output.connect(target)
  return output
}

function filter(context:BaseAudioContext,target:AudioNode,type:BiquadFilterType,hz:number,q=.6){
  const node=context.createBiquadFilter()
  node.type=type
  node.frequency.value=hz
  node.Q.value=q
  node.connect(target)
  return node
}

function noise(context:BaseAudioContext){
  const buf=context.createBuffer(2,Math.floor(context.sampleRate*4.77),context.sampleRate)
  const rng=random(851)
  for(let c=0;c<2;c++){
    const data=buf.getChannelData(c)
    for(let i=0;i<data.length;i++)data[i]=rng()*2-1
  }
  return buf
}
function loopSource(context:BaseAudioContext,buf:AudioBuffer,out:AudioNode,at=0){
  const source=context.createBufferSource()
  source.buffer=buf
  source.loop=true
  source.connect(out)
  source.start(at)
  return source
}
async function recording(context:BaseAudioContext,file:string,out:AudioNode) {
  const res=await fetch(new URL('sound/'+file+'.mp3',document.baseURI))
  if(!res.ok)throw Error('音声 '+file+' を読み込めませんでした')
  return loopSource(context,await context.decodeAudioData(await res.arrayBuffer()),out)
}

export class FlightMix {
  readonly ready:Promise<void>
  private readonly master:GainNode
  private readonly lowPass:BiquadFilterNode
  private readonly panner:StereoPannerNode
  private readonly wind:GainNode
  private readonly rush:BiquadFilterNode
  private readonly rain:GainNode
  private readonly wash:GainNode
  private readonly blade:OscillatorNode
  private readonly rotor:GainNode
  private readonly engine:GainNode
  private readonly fan:OscillatorNode
  private readonly turbine:GainNode
  private readonly surf:GainNode
  private readonly noise:AudioBuffer
  private readonly relative=new Vector3()
  private clip?:AudioBufferSourceNode
  private last=-2
  constructor(private ac:BaseAudioContext) {
    const limiter=ac.createDynamicsCompressor()
    limiter.threshold.value=-9;limiter.knee.value=9;limiter.ratio.value=6
    limiter.attack.value=.004;limiter.release.value=.23
    limiter.connect(ac.destination)
    const main=this.master=volume(ac,limiter)
    const pan=this.panner=ac.createStereoPanner()
    pan.connect(main)
    const low=this.lowPass=filter(ac,pan,'lowpass',3400)
    const white=this.noise=noise(ac)
    this.wind=volume(ac,main)
    this.rush=filter(ac,this.wind,'bandpass',350,.42)
    loopSource(ac,white,this.rush)
    this.rain=volume(ac,main)
    loopSource(ac,white,filter(ac,this.rain,'highpass',1950))
    this.wash=volume(ac,low)
    const pulse=volume(ac,this.wash,1)
    loopSource(ac,white,filter(ac,pulse,'bandpass',122,1.05))
    this.engine=volume(ac,low)
    this.surf=volume(ac,main)
    this.ready=Promise.all([
      recording(ac,'coast',this.surf),
      recording(ac,'turbine',this.engine).then(src=>{this.clip=src}),
    ]).then(()=>{})
    this.ready.catch(e=>console.warn(e))
    // Drive the broad wash and cabin resonances from blade passage frequency.
    this.blade=ac.createOscillator()
    const harmonics=[0,.47,.82,.23,.23,.21,.11,.093,.07,.04,.03,.02,.01]
    this.blade.setPeriodicWave(ac.createPeriodicWave(new Float32Array(harmonics.length),new Float32Array(harmonics)))
    this.rotor=volume(ac,low)
    this.blade.connect(this.rotor)
    this.blade.start()
    const flutter=ac.createGain()
    flutter.gain.value=.53
    flutter.connect(pulse.gain)
    this.blade.connect(flutter)
    this.fan=ac.createOscillator()
    this.turbine=volume(ac,low)
    this.fan.connect(this.turbine)
    this.fan.start()
  }

  contact(intensity:number,t=this.ac.currentTime){
    const a=this.ac
    const envelope=volume(a,this.lowPass)
    envelope.gain.setValueAtTime(0,t)
    envelope.gain.linearRampToValueAtTime(.23+intensity*1.4,t+.011)
    envelope.gain.exponentialRampToValueAtTime(.0001,t+.66)
    const resonance=filter(a,envelope,'lowpass',620,.84)
    resonance.frequency.exponentialRampToValueAtTime(76,t+.32)
    loopSource(a,this.noise,resonance,t).stop(t+.71)
  }

  silence(){
    this.master.gain.setTargetAtTime(0,this.ac.currentTime,.045)
    this.last=-1
  }
  update(f:Flight,w:Weather,cam:CameraRig,level:number,t=this.ac.currentTime) {
    if(t-this.last<.026)return
    this.last=t
    const set=(value:AudioParam,n:number,time=.085)=>value.setTargetAtTime(n,t,time)
    const indoor=cam.inside
    const p=cam.camera.position
    const relative=this.relative.subVectors(f.position,p)
    const d=Math.max(1,relative.length())
    const gain=indoor?.66:Math.min(1.11,Math.pow(27/d,.8))
    const radial=cam.view==='ground'?relative.dot(f.velocity)/d:0
    const doppler=343/(343+radial)
    const pitch=f.rotorSpeedRatio*doppler
    const high=smoothstep(f.airspeed,2,85)
    const power=f.torque
    const rotorRatio=f.rotorSpeedRatio
    const blade=f.frame.rpm*5/60
    const lateral=relative.transformDirection(cam.camera.matrixWorldInverse).x
    set(this.master.gain,level,.127)
    set(this.panner.pan,indoor?0:clamp(lateral,-.88,.88))
    set(this.lowPass.frequency,indoor?cam.cockpit?1230:770:lerp(15800,750,smoothstep(d,20,1400)))
    set(this.engine.gain,(.84+power*.89)*gain*rotorRatio)
    if(this.clip)set(this.clip.playbackRate,Math.max(.08,pitch*.975+power*.041))
    set(this.rotor.gain,(.042+.086*power+(indoor?.034:0))*rotorRatio*gain)
    set(this.wash.gain,rotorRatio*(.133+.27*power)*gain)
    set(this.fan.frequency,(554+power*36)*pitch)
    set(this.turbine.gain,.0042*gain*rotorRatio*rotorRatio)
    set(this.blade.frequency,blade*pitch)
    const observer=cam.view==='ground'||cam.free
    const breeze=observer?w.config.windSpeed/20:clamp(f.wind.length()/20,0,1.4)
    const buffet=observer?0:clamp(Math.abs(f.wind.y)*.22,0,1)
    const motion=observer?0:high
    set(this.wind.gain,(.007+.22*motion+breeze*.056+buffet*.036)*(indoor?.27:1))
    set(this.rush.frequency,170+268*motion+72*breeze+141*buffet)
    set(this.rain.gain,(indoor?.011:.034)*w.rainfall*(.93+.07*Math.sin(t*2.1)))
    set(this.surf.gain,(indoor?.25:1)*lerp(2.65,.06,smoothstep(p.y,4,490))*(1+Math.sin(t*.17)*.12))
  }
}

export class Soundscape {
  private context?:AudioContext
  private mix?:FlightMix
  level=.67
  unlock(){
    if(!('AudioContext' in window))return
    try{
      const context=this.context??=new AudioContext()
      if(context.state!=='running')context.resume().catch(()=>{})
      this.mix??=new FlightMix(context)
    }catch(error){console.warn('音声を開始できませんでした',error)}
  }
  update(f:Flight,w:Weather,camera:CameraRig,scale=1){
    this.mix?.update(f,w,camera,this.level*scale)
  }
  contact(amount:number){this.mix?.contact(amount)}
  silence(){this.mix?.silence()}
}
