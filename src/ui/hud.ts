import type {Action} from '../player/actions'
import type {Flight, ControlMode} from '../sim/flight'
import {clamp,DEG,degrees,localTime,pad,wrapAngle,type Weather} from '../sim/weather'
import {ico,iconButton,type Icon} from './symbols'
import {CAMERAS, type CameraRig} from '../player/camera'

export const MODES:Record<ControlMode,[string,Icon]>={
  manual:['手動','Joystick'],cruise:['巡航保持','Gauge'],hover:['ホバー','LocateFixed'],
  tour:['遊覧','Orbit'],route:['自動航行','Route']
}
function stick(side:'left'|'right'){
  const l=side==='left'
  const [up,right,down,left]=l?['上昇','右旋','下降','左旋']:['前進','右','後退','左']
  return `<div data-stick="${side}" aria-label="${l?'昇降と旋回':'前後左右に傾ける'}">
    <svg viewBox="0 0 120 120" fill="none" stroke="currentColor" class="gate" aria-hidden="true">
      <circle cx="60" cy="60" r="45" opacity=".72"/>
      <path d="M60 15v11m0 68v11M15 60h11m68 0h11" stroke-width="2"/>
      <path d="M56 19l4-4 4 4m-8 82 4 4 4-4M19 56l-4 4 4 4m82-8 4 4-4 4"/>
    </svg>
    <i></i>
    <span>${up}</span><span>${right}</span><span>${down}</span><span>${left}</span>
  </div>`
}
function flightside(id:Action,icon:Icon,key:string,caption:string){
  return `<button data-act="${id}" title="${caption}  ${key}" aria-label="${caption}">
  ${ico(icon)}<span>${caption}</span><kbd>${key}</kbd></button>`
}
const ticks=Array.from({length:25},(_,i)=>`<i data-tick="${i}"></i>`).join('')
const tape=`<div class="ladder" aria-hidden="true"><i></i></div>`
export function instruments(){
  return `
    <div id="hud">
      <div class="hud-shade"></div>
      <div class="tools-left">
        ${iconButton('back','一時停止','Pause')}
        ${iconButton('map','航路図','Map')}
        <button class="goal" data-act="map"><b id="destination"></b><span id="range"></span></button>
      </div>
      <div class="direction">
        <div class="scale"><div id="bearings">${ticks}</div><i id="marker"></i><i id="hold-course"></i></div>
        <div class="pointer"></div><span id="heading"></span>
      </div>
      <div class="tools-right">
        <span id="clock"></span>
        ${iconButton('hud','計器の表示切替','Eye')}
        ${iconButton('photo','フォトモード','Camera')}
        ${iconButton('cameras','視点を選ぶ','SwitchCamera')}
      </div>
      <div class="readout speed">
        ${tape}
        <strong id="speed"></strong>
        <span id="speed-unit"></span>
        <div class="telemetry"><i id="wind-vector">${ico('Navigation2')}</i><span id="wind-speed"></span></div>
      </div>
      <div class="readout height">
        ${tape}
        <strong id="height"></strong>
        <span id="height-unit"></span>
        <div class="telemetry"><i class="wheels">${ico('CircleDot')}</i><span id="height-agl"></span></div>
      </div>
      <div id="approach" hidden>
        <div class="drift">
          <b></b><b></b><i id="lateral"></i><span id="helipoint"></span>
        </div>
        <div class="vertical"><i id="sink"></i><span id="sink-rate"></span></div>
      </div>
      <div class="touch">${stick('left')}${stick('right')}</div>
      <div class="command">
        <button class="mode" data-act="assist" aria-label="飛行モード" title="飛行モード  J"><span id="mode"></span>${ico('ChevronUp')}</button>
        ${flightside('cameras','SwitchCamera','X','視点')}
        ${flightside('gear','CircleDot','G','脚')}
        ${flightside('hover','LocateFixed','Space','ホバー')}
        ${flightside('controls','Gamepad2','I','操作')}
      </div>
      <div class="seatbar">
        <button data-act="side" title="反対の窓へ">${ico('SwitchCamera')}<span id="seat" aria-live="polite"></span></button>
        <button data-act="view-chase">${ico('Joystick')} 操縦へ</button></div>
    </div>
    <button id="restore-hud" data-act="hud" aria-label="計器を表示">${ico('EyeOff')}</button>
  `
}
export function photoHUD(){
  return `<div id="photo">
      <div class="rule"></div>
      <div class="tools-left">${iconButton('photo','飛行に戻る','ArrowLeft')}<b>フォトモード</b></div>
      <div class="tools-right">
        ${iconButton('time','時刻','Sunset')}${iconButton('weather','天候','CloudSun')}${iconButton('grid','グリッド','Focus')}
      </div>
      <div class="touch">${stick('left')}${stick('right')}</div>
      <div class="photo-tools">
        ${iconButton('zoom-out','広角','ZoomOut')}${iconButton('capture','写真を保存','Camera','shutter')}${iconButton('zoom-in','望遠','ZoomIn')}
      </div>
      <div id="photo-keys"><kbd>W A S D</kbd> 移動 <kbd>R Z</kbd> 昇降 <kbd>ドラッグ</kbd> 見回す</div>
      <div id="photo-pad"><kbd>A</kbd> 撮影　 <kbd>X</kbd> グリッド　 <kbd>B</kbd> 戻る</div>
    </div>`
}

const directionLabels=['N','NE','E','SE','S','SW','W','NW']
const get=(id:string)=>document.getElementById(id)!
function display(el:Element,s:string){if(el.textContent!==s)el.textContent=s}
export function distance(m:number){return m>=1000?(m/1000).toFixed(1)+' km':Math.round(m)+' m'}

/** Keep all HUD nodes in place. Only edit values which have crossed a display boundary. */
export class HUD {
  private readonly marks=Array.from(document.querySelectorAll<HTMLElement>('[data-tick]'))
  private readonly el=get('hud')
  private readonly speed=get('speed')
  private readonly height=get('height')
  private readonly tape=get('bearings')
  private readonly marker=get('marker')
  private readonly course=get('hold-course')
  private readonly speedTape=this.el.querySelector<HTMLElement>('.speed .ladder')!
  private readonly altitudeTape=this.el.querySelector<HTMLElement>('.height .ladder')!
  private near=false
  private mode=''
  private base=-1
  private lastTime=-1
  update(f:Flight,w:Weather,cam:CameraRig,metric:boolean,active:boolean){
    const speedUnit=metric?3.6:1.943844,altUnit=metric?1:3.28084
    const speed=f.indicatedSpeed*speedUnit
    const alt=f.position.y*altUnit
    const delta=wrapAngle(f.bearing-f.heading)/DEG
    const angle=degrees(f.heading)
    const base=Math.floor(angle/5)
    this.tape.style.transform='translateX('+((5*base-angle)*4)+'px)'
    if(base!==this.base){
      this.base=base
      for(let i=0;i<this.marks.length;i++){
        const a=((base+i-12)*5+360)%360
        const text=a%45===0?directionLabels[a/45]:a%15===0?''+a:''
        const node=this.marks[i]
        display(node,text)
        node.className=text?'graduated':''
      }
    }
    const edge=innerWidth<460?64:innerWidth<620?80:118
    this.marker.style.transform='translateX('+clamp(4*delta,-edge,edge)+'px) rotate(45deg)'
    this.marker.hidden=f.range<12
    if(f.mode!=='manual'){
      const error=wrapAngle(f.targetHeading-f.heading)/DEG
      this.course.style.transform='translateX('+clamp(4*error,-edge,edge)+'px)'
    }
    display(get('heading'),pad(Math.round(angle)%360,3)+'°')
    if(cam.passenger){
      const seat=get('seat'),label=CAMERAS[cam.view]
      if(seat.textContent!==label){
        seat.textContent=label
        const other=cam.view==='right'?CAMERAS.left:CAMERAS.right
        seat.parentElement!.setAttribute('aria-label',label+'から'+other+'へ')
      }
    }
    this.el.classList.toggle('passenger',cam.passenger)
    this.el.classList.toggle('quiet',!active)
    this.el.classList.toggle('observer',cam.view==='cinema'||cam.view==='ground')
    if(this.mode!==f.mode){
      this.mode=f.mode
      get('mode').innerHTML=ico(MODES[f.mode][1])+MODES[f.mode][0]
      this.el.dataset.mode=f.mode
    }
    const low=f.groundSpeed<(this.near?26:18)&&f.agl<(this.near?95:70)&&!f.grounded
    if(low!==this.near){this.near=low;get('approach').hidden=!low}
    if(low){
      const sin=Math.sin(f.heading),cos=Math.cos(f.heading)
      const v=f.velocity,x=f.goal.x-f.position.x,z=f.goal.z-f.position.z
      const point=(id:string,x:number,z:number,r:number)=>{
        const scale=26/Math.max(r,Math.hypot(x,z))
        get(id).style.transform=`translate3d(${(x*cos+z*sin)*scale}px,${(-x*sin+z*cos)*scale}px,0)`
      }
      point('lateral',v.x,v.z,6)
      point('helipoint',x,z,17)
      get('helipoint').hidden=f.range>85
      get('sink').style.transform='translateY('+clamp(-v.y*7,-29,29)+'px)'
      get('approach').classList.toggle('danger',v.y< -3.2||!f.gearDown)
      display(get('sink-rate'),v.y.toFixed(1)+' m/s')
    }
    if(Math.abs(this.lastTime-f.simTime)<.07)return
    this.lastTime=f.simTime
    // A moving scale with a white current mark and a cyan command bug.
    const tape=(el:HTMLElement,value:number,target:number,step:number)=>{
      el.style.setProperty('--scroll',((value/step)%1*8).toFixed(1)+'px')
      if(f.mode!=='manual')el.style.setProperty('--target',((value-target)/step*8).toFixed(1)+'px')
    }
    tape(this.speedTape,speed,f.targetIndicatedSpeed*speedUnit,metric?10:5)
    tape(this.altitudeTape,alt,f.targetAltitude*altUnit,metric?5:20)
    display(this.speed,''+Math.round(speed))
    display(this.height,''+Math.round(alt))
    display(get('speed-unit'),metric?'km/h':'KIAS')
    display(get('height-unit'),metric?'ALT  m':'ALT  ft')
    display(get('height-agl'),'AGL  '+Math.max(0,Math.round((f.agl-f.frame.datumHeightM.hud)*(metric?1:3.28084))))
    this.el.dataset.gear=f.gear>.99?'down':f.gear<.01?'up':'moving'
    this.el.classList.toggle('ground',f.grounded)
    display(get('destination'),f.goal.label)
    display(get('range'),distance(f.range))
    display(get('clock'),localTime(w.config.hour))
    get('wind-vector').style.transform='rotate('+(w.config.windFrom+180-angle)+'deg)'
    display(get('wind-speed'),Math.round(Math.hypot(f.wind.x,f.wind.z))+' m/s')
  }
}
