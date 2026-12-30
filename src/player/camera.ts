import {Euler, Quaternion, type Object3D, PerspectiveCamera, Vector3} from 'three'
import type {Flight, Input} from '../sim/flight'
import {clamp, damp, DEG, lerp, smoothstep, wrapAngle} from '../sim/weather'
import {DESTINATIONS,islandAt} from '../world/terrain'

export const CAMERAS={
  chase:'追従',pilot:'操縦席',copilot:'助手席',left:'左の窓',right:'右の窓',
  nose:'機首',gear:'車輪',tail:'尾翼',ground:'地上',cinema:'シネマ',free:'フリー',
}
export type View=keyof typeof CAMERAS
export const CYCLE:View[]=['chase','pilot','right','left','copilot','tail','gear','nose','ground','cinema']
const YXZ=new Euler(0,0,0,'YXZ')

/** Camera positions are relative to the airframe datum, except for fixed observers. */
export class CameraRig {
  view:View='chase'
  reducedMotion=false
  returnToCenter=true
  private origin=new Vector3()
  private pivot=new Vector3()
  private local=new Vector3()
  private follow=0
  private pitch=0
  private roll=0
  private drawBack=0
  private offset=0
  private tilt=0
  private desiredOffset=0
  private desiredTilt=0
  private wait=0
  private age=0
  private cut=true
  private sink=0
  private previousZoom=1
  private shot=0
  zoom=1

  constructor(readonly camera:PerspectiveCamera){}
  get passenger(){return this.view==='left'||this.view==='right'}
  get cockpit(){return this.view==='pilot'||this.view==='copilot'}
  get inside(){return this.passenger||this.cockpit}
  get free(){return this.view==='free'}
  get height(){return this.camera.position.y}
  // Requested look angles before smoothing, in radians.
  get lookTarget(){return {offset:this.desiredOffset,tilt:this.desiredTilt}}

  switch(view:View){
    this.view=view
    this.cut=true
    this.age=0
    this.shot=-1
    this.zoom=this.previousZoom=1
    this.center()
    this.offset=this.tilt=0
  }
  center(){
    this.desiredOffset=0
    this.desiredTilt=0
    this.wait=0
    this.zoom=1
  }
  look(dx:number,dy:number) {
    if(dx===0&&dy===0)return
    // Pixels converted to angular motion by the input surface.
    const factor=this.view==='chase'?-1:1
    this.desiredOffset+=dx*factor/this.zoom
    this.desiredTilt-=dy*factor/this.zoom
    if(this.inside){
      this.desiredOffset=clamp(this.desiredOffset,-1.85,1.85)
      this.desiredTilt=clamp(this.desiredTilt,-1.16,1.45)
    }else this.desiredTilt=clamp(this.desiredTilt,-1.25,1.5)
    this.wait=3
  }
  magnify(multiplier:number){
    this.zoom=clamp(this.zoom*multiplier,this.free?.45:.78,this.inside?2.9:this.free?6:2.2)
  }
  impact(size:number){this.sink=Math.max(size,this.sink)}

  private keepClear(f:Flight){
    const cam=this.camera.position,p=this.pivot,q=this.local
    const range=cam.distanceTo(p)
    if(range<.01)return
    // Sample the whole sightline and lift the boom to keep it outside a cliff.
    const steps=Math.max(16,Math.ceil(range/1.23))
    for(let n=1;n<=steps;n++){
      const fraction=n/steps
      q.lerpVectors(p,cam,fraction)
      const floor=Math.max(0,f.surface.height(q.x,q.z))+.52
      if(q.y<floor)cam.y+=(floor-q.y)/fraction
      if(f.obstacles?.hits(q.x,q.y,q.z,.25)&&n>=3){
        cam.lerpVectors(p,cam,(n-1)/steps)
        break
      }
    }
  }
  private projection(fov:number){
    const cam=this.camera
    const near=this.inside||this.view==='gear'||this.view==='tail'?.024:.14
    if(cam.fov!==fov||cam.near!==near){cam.fov=fov;cam.near=near;cam.updateProjectionMatrix()}
  }

  update(f:Flight,body:Object3D,dt:number,input:Readonly<Input>){
    const c=this.camera, pos=body.position, q=body.quaternion
    const first=this.cut,v=this.view
    const extra=clamp((1.34-c.aspect)*.92,0,.76)
    this.age+=dt
    this.wait-=dt
    if(this.wait<0&&this.returnToCenter&&(v==='chase'||this.cockpit)){
      this.desiredOffset=damp(wrapAngle(this.desiredOffset),0,2.9,dt)
      this.offset=wrapAngle(this.offset)
      this.desiredTilt=damp(this.desiredTilt,0,2.9,dt)
    }
    this.offset+=wrapAngle(this.desiredOffset-this.offset)*(first?1:1-Math.exp(-dt*17))
    this.tilt=damp(this.tilt,this.desiredTilt,17,dt)
    this.previousZoom=first?this.zoom:damp(this.previousZoom,this.zoom,11,dt)
    const motion=this.reducedMotion?0:1
    this.sink=damp(this.sink,0,5.5,dt)
    const s=this.sink*motion
    const shake=motion*f.rotorSpeedRatio*f.rotorSpeedRatio
    const tremor=(Math.sin(f.rotorAngle*5)+.5*Math.sin(f.rotorAngle*3.2))*.00127*shake
    const turbulence=f.wind.y*.005*motion
    let fov=52
    if(v==='chase'||v==='cinema'){
      const cinema=v==='cinema',age=this.age
      const turn=cinema?Math.floor(age/14)%4:-1
      const t=age%14
      if(first){this.follow=f.heading;this.roll=0;this.pitch=f.pitch;this.drawBack=0}
      this.follow+=wrapAngle(f.heading-this.follow)*(1-Math.exp(-dt*(this.reducedMotion?12:4.45)))
      this.roll=damp(this.roll,-f.bank*.18*motion,4.2,dt)
      this.pitch=damp(this.pitch,f.pitch,3.22,dt)
      const acceleration=(f.acceleration.x*Math.sin(f.heading)-f.acceleration.z*Math.cos(f.heading))
      this.drawBack=damp(this.drawBack,clamp(acceleration*.63,-2.3,3.2)*motion,3.54,dt)
      const speed=smoothstep(f.groundSpeed,4,68)
      const base=cinema?[22,37,24,54][turn]:19.5
      const length=(base+speed*3+this.drawBack*.23)*(1+extra*.51)
      const yaw=this.follow+this.offset+(cinema?[.96+t*.042,-2.55+t*.056,2.75-t*.018,-.19-t*.029][turn]:0)
      const angle=clamp((cinema?[.086+.011*t,.15,.035+.002*t,.68-.025*t][turn]:.236-this.pitch*.173)+this.tilt,-.54,1.46)
      this.pivot.copy(pos)
      this.pivot.y+=(cinema?.44:1.94+speed*.33)-s*.15
      const lateral=cinema?.21:1.23
      this.pivot.x-=Math.sin(yaw)*lateral
      this.pivot.z+=Math.cos(yaw)*lateral
      c.position.set(-Math.sin(yaw)*Math.cos(angle),Math.sin(angle),Math.cos(yaw)*Math.cos(angle))
        .multiplyScalar(length).add(this.pivot)
      c.position.y+=tremor*4+turbulence-s*.52
      this.keepClear(f)
      c.lookAt(this.pivot)
      c.rotateZ(this.roll+shake*tremor*.24)
      fov=(cinema?[33,27,34,23][turn]:48+speed*4.8*motion+this.drawBack)+extra*13
    }else if(v==='ground'){
      const a=DESTINATIONS[islandAt(pos.z)]
      const siteDistance=Math.hypot(a.x-pos.x,a.z-pos.z)
      const shot=siteDistance<2800?0:1
      if(first||this.shot!==shot||(shot===1&&c.position.distanceTo(pos)>780)){
        if(shot===0){
          this.origin.set(a.x+23.91,0,a.z+12.27)
          this.origin.y=Math.max(a.y,f.surface.height(this.origin.x,this.origin.z))+1.78
        }else {
          this.origin.copy(pos).addScaledVector(f.velocity,6.7)
          this.origin.x+=Math.cos(f.heading)*65
          this.origin.z+=Math.sin(f.heading)*65
          this.origin.y=Math.max(4,Math.max(0,f.surface.height(this.origin.x,this.origin.z))+2.4,pos.y-60)
        }
        this.shot=shot
      }
      this.origin.y=Math.max(this.origin.y,1.72+f.surface.height(this.origin.x,this.origin.z))
      for(let i=0;f.obstacles?.hits(this.origin.x,this.origin.y,this.origin.z,.37)&&i<40;i++)this.origin.y+=1.37
      c.position.copy(this.origin)
      c.lookAt(pos)
      c.rotateY(-this.offset*.17)
      c.rotateX(this.tilt*.17)
      fov=clamp(1190/Math.max(1,c.position.distanceTo(pos)),2.49,32)+extra*4
    }else if(v==='free'){
      if(first){
        const a=YXZ.setFromQuaternion(c.quaternion,'YXZ')
        this.offset=this.desiredOffset=-a.y
        this.tilt=this.desiredTilt=a.x
        this.origin.copy(c.position)
      }
      this.desiredOffset+=input.yaw*dt*1.53
      c.rotation.set(this.tilt,-this.offset,0,'YXZ')
      this.local.set(input.right,0,-input.forward).applyQuaternion(c.quaternion)
      this.local.y+=input.lift
      const meters=dt*clamp(.72*this.origin.distanceTo(pos),4,260)
      const steps=Math.max(1,Math.ceil(meters/.64))
      for(let k=0;k<steps;k++){
        const at=this.pivot.copy(this.origin).addScaledVector(this.local,meters/steps)
        at.y=Math.max(at.y,Math.max(0,f.surface.height(at.x,at.z))+.61)
        if(f.obstacles?.hits(at.x,at.y,at.z,.32))break
        this.origin.copy(at)
      }
      c.position.copy(this.origin)
      fov=49
    }else{
      let yaw=0,pitch=0,roll=0
      if(this.passenger){
        const sign=v==='left'?-1:1
        this.local.set(sign*.773,.135,.342)
        yaw=sign*1.444
        pitch=-.194
        roll=f.bank*.15
        fov=70+extra*19
      }else if(this.cockpit){
        const sign=v==='pilot'?1:-1
        this.local.set(sign*.455,.213,-2.041)
        yaw=-sign*.034
        pitch=-.248
        fov=72+extra*12
      }else if(v==='nose'){
        this.local.set(0,-.704,-4.52)
        pitch=-.056
        fov=64
      }else if(v==='tail'){
        this.local.set(.402,1.152,7.115)
        yaw=-.049
        pitch=-.202
        fov=79
      }else{
        this.local.set(-1.648,-.966,2.208)
        yaw=.44
        pitch=-.459
        fov=76
      }
      this.local.y+=tremor+turbulence*.05-.048*s
      c.position.copy(this.local).applyQuaternion(q).add(pos)
      c.quaternion.copy(q).multiply(localRotation.setFromEuler(YXZ.set(
        clamp(pitch+this.tilt+tremor*.49,-1.55,1.55),-yaw-this.offset,roll+shake*tremor*.18,'YXZ')))
    }
    if(!this.inside){
      const floor=Math.max(0,f.surface.height(c.position.x,c.position.z))
      c.position.y=Math.max(c.position.y,floor+(v==='gear'?.081:.24))
    }
    this.projection(clamp(fov/this.previousZoom,1.65,110))
    this.cut=false
  }
}
const localRotation=new Quaternion()

/** A slow tracking shot over the south caldera for the departure screen. */
export function showcase(camera:PerspectiveCamera,flight:Flight,seconds:number,reducedMotion:boolean,
  viewportHeight=globalThis.innerHeight??900){
  const age=reducedMotion?0:seconds
  const narrow=1-smoothstep(camera.aspect,.67,1.57)
  const wide=smoothstep(camera.aspect,1.73,2.65)
  // Browser bars take a larger fraction of the landscape on a phone. Keep
  // the fuselage between the top controls and the departure strip.
  const short=smoothstep(camera.aspect,1.2,1.82)*(1-smoothstep(viewportHeight,233,446))
  const drift=Math.sin(age*.109)
  const heading=(-90+drift*3.)*DEG
  const position=flight.position
  position.set(-2000+Math.sin(age*.039)*142,872+Math.cos(age*.068)*14,2160)
  flight.quaternion.setFromEuler(YXZ.set(-.073+.008*Math.sin(age*.71),-heading,-.045+.013*Math.sin(age*.5)))
  flight.lastQuaternion.copy(flight.quaternion)
  flight.lastPosition.copy(position)
  const d=1+narrow*.46-wide*.11+short*(.53+wide*.37)
  camera.position.set((-13.9-drift*.51)*d,(2.54+.41*drift)*d,(-11.75+.12*drift)*d)
    .applyAxisAngle(axis,-heading).add(position)
  camera.lookAt(center.set(0,.21+.14*Math.sin(age*.45),1.24).applyAxisAngle(axis,-heading).add(position))
  camera.rotateY(lerp(.17+.03*wide,.027,narrow))
  camera.rotateX(lerp(-.031,-.066,narrow)-short*.047)
  camera.near=.16
  camera.fov=lerp(39,57,narrow)-wide*6
  camera.updateProjectionMatrix()
}
const center=new Vector3(),axis=new Vector3(0,1,0)
