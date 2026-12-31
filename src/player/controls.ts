import type {Action} from './actions'
import {NEUTRAL,type Input} from '../sim/flight'
import {clamp} from '../sim/weather'
import type {CameraRig} from './camera'

const shortcuts:Record<string,Action>={
  Escape:'back',KeyP:'photo',KeyH:'hud',KeyF:'cruise',KeyC:'cycle',KeyX:'cameras',KeyG:'gear',
  KeyT:'tour',KeyN:'route',KeyL:'lights',KeyM:'map',Space:'hover',KeyB:'engine',KeyJ:'assist',
  Digit1:'view-chase',Digit2:'view-pilot',Digit3:'view-copilot',Digit4:'view-left',Digit5:'view-right',
  Digit6:'view-nose',Digit7:'view-tail',Digit8:'view-gear',Digit9:'view-ground',Digit0:'view-cinema',
  Backquote:'center',KeyI:'controls',BracketLeft:'zoom-out',BracketRight:'zoom-in',
}
const axes=['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight','ControlLeft','ControlRight',
  'KeyR','KeyZ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']
const traditional=['a','b','x','y','lb','rb','lt','rt','view','menu','l3','r3','up','down','left','right']
const padMap:Record<string,Action>={
  a:'hover',b:'gear',x:'cruise',y:'cycle',view:'hud',menu:'back',l3:'route',r3:'center',
  up:'cameras',left:'assist',right:'photo',down:'lights',
}
// A paused photo must never change the machine, its course or the active seat.
const photoKeys:Record<string,Action>={
  Escape:'back',KeyP:'photo',KeyG:'grid',KeyT:'time',KeyY:'weather',Space:'capture',
  BracketLeft:'zoom-out',BracketRight:'zoom-in',
}
const photoPad:Record<string,Action>={
  a:'capture',b:'photo',menu:'photo',x:'grid',y:'time',up:'weather',left:'zoom-out',right:'zoom-in',
}
export type Device='touch'|'keys'|'pad'
const deadZone=(v=0)=>Math.sign(v)*Math.pow(clamp((Math.abs(v)-.125)/.875,0,1),1.42)
export function mixStick(key:number,axis:number,finger:number){
  return clamp(key+deadZone(axis)+deadZone(finger),-1,1)
}

interface Actions {
  invoke(name:Action):void
  active():boolean
  photo():boolean
  wake():void
  suspend():void
  unlock():void
}
interface Tap {x:number;y:number;time:number}
interface Finger {x:number;y:number;tap?:Tap;stick?:'move'|'lift';control?:HTMLElement}

/** Keyboard, pointer, two simultaneous touch sticks and a standard gamepad share one command vector. */
export class Controls {
  readonly value:Input={...NEUTRAL}
  private touch:Input={...NEUTRAL}
  private keys=new Set<string>()
  private fingers=new Map<number,Finger>()
  private padButtons=new Set<number>()
  private device?:Device
  private gamepadIndex=-1
  private padBlocked=false
  private recentTap?:Tap

  constructor(private camera:CameraRig,private actions:Actions) {
    this.use(matchMedia('(any-pointer: coarse)').matches?'touch':'keys')
    window.addEventListener('keydown',e=>this.key(e))
    window.addEventListener('keyup',e=>this.keys.delete(e.code))
    window.addEventListener('visibilitychange',()=>{if(document.hidden)this.suspend()})
    window.addEventListener('blur',()=>this.suspend())
    window.addEventListener('pagehide',()=>this.suspend())
    window.addEventListener('resize',()=>{
      // A finger anchor belongs to the old viewport, not to the new stick centre.
      for(const id of this.fingers.keys())this.up(id)
      this.recentTap=undefined
    })
    window.addEventListener('gamepaddisconnected',e=>{
      if(e.gamepad.index===this.gamepadIndex){this.suspend();this.gamepadIndex=-1}
    })
    window.addEventListener('pointerdown',e=>this.down(e))
    window.addEventListener('pointermove',e=>this.move(e))
    for(const event of ['pointerup','pointercancel','lostpointercapture'] as const){
      window.addEventListener(event,e=>this.up(e.pointerId,event==='pointerup'?e:undefined))
    }
    window.addEventListener('contextmenu',e=>{if(this.actions.active())e.preventDefault()})
    window.addEventListener('dblclick',e=>{
      if((e.target as Element).tagName==='CANVAS'&&this.actions.active())camera.center()
    })
    window.addEventListener('wheel',e=>{
      if(!actions.active()||e.ctrlKey)return
      camera.magnify(Math.exp(-clamp(e.deltaY,-260,260)*.0018))
      actions.wake()
      e.preventDefault()
    },{passive:false})
  }

  private use(kind:Device){
    if(this.device===kind)return
    this.device=kind
    document.body.dataset.device=kind
  }
  clear(){
    this.keys.clear()
    this.recentTap=undefined
    for(const id of this.fingers.keys())this.up(id)
    Object.assign(this.touch,NEUTRAL)
    Object.assign(this.value,NEUTRAL)
  }
  private suspend(){this.clear();this.actions.suspend()}

  private key(e:KeyboardEvent){
    if(e.metaKey||e.altKey||document.hidden)return
    const code=e.code
    const field=e.target instanceof HTMLInputElement
    this.use('keys')
    this.actions.wake()
    if(!e.repeat)this.actions.unlock()
    if(!this.actions.active()){
      if(e.repeat&&(code==='Escape'||code==='Enter')){e.preventDefault();return}
      if(code==='Escape'){this.actions.invoke('back');e.preventDefault()}
      else if(code==='Enter'&&!field&&!(e.target instanceof HTMLButtonElement||e.target instanceof HTMLAnchorElement)){
        this.actions.invoke('accept');e.preventDefault()
      }else if(!field&&code.startsWith('Arrow')){
        this.navigate(code.slice(5).toLowerCase());e.preventDefault()
      }
      return
    }
    if(code==='Space'&&e.target instanceof HTMLButtonElement&&e.target.matches(':focus-visible'))return
    const keys=this.actions.photo()?photoKeys:shortcuts
    if(axes.includes(code)){
      this.keys.add(code)
      e.preventDefault()
    }else if(keys[code]){
      if(!e.repeat)this.actions.invoke(keys[code])
      e.preventDefault()
    }
  }
  private down(e:PointerEvent){
    if(e.pointerType==='touch')this.use('touch')
    else if(e.pointerType==='mouse')this.use('keys')
    this.actions.unlock()
    this.actions.wake()
    if(!this.actions.active())return
    const el=e.target as HTMLElement
    if(el.closest('button,input,a,[data-panel]')){this.recentTap=undefined;return}
    const f:Finger={x:e.clientX,y:e.clientY}
    const stick=el.closest<HTMLElement>('[data-stick]')
    if(stick){
      const axis=stick.dataset.axis
      if(axis!=='move'&&axis!=='lift')return
      f.stick=axis
      if([...this.fingers.values()].some(p=>p.stick===f.stick))return
      f.control=stick
      const rect=stick.getBoundingClientRect()
      f.x=rect.left+rect.width*.5;f.y=rect.top+rect.height*.5
      stick.classList.add('engaged')
    }else if(e.pointerType==='touch'){
      // Some browsers suppress synthetic double clicks with touch-action:none.
      // Only taps on open scenery qualify. Pinching cancels both candidates.
      const other=[...this.fingers.values()].find(p=>!p.stick)
      if(other){other.tap=undefined;this.recentTap=undefined}
      else f.tap={x:f.x,y:f.y,time:e.timeStamp}
    }
    this.fingers.set(e.pointerId,f)
    el.setPointerCapture(e.pointerId)
    e.preventDefault()
    this.move(e)
  }
  private move(e:PointerEvent){
    if(!this.actions.active())return
    if(e.pointerType==='mouse'&&(e.movementX||e.movementY))this.actions.wake()
    const f=this.fingers.get(e.pointerId)
    if(!f)return
    this.actions.wake()
    const x=e.clientX,y=e.clientY
    if(f.tap&&Math.hypot(f.tap.x-x,f.tap.y-y)>11){f.tap=undefined;this.recentTap=undefined}
    if(f.control){
      const radius=f.control.clientWidth*.31
      let dx=(x-f.x)/radius,dy=(y-f.y)/radius
      const len=Math.max(1,Math.hypot(dx,dy))
      dx/=len;dy/=len
      f.control.style.setProperty('--dx',dx*radius+'px')
      f.control.style.setProperty('--dy',dy*radius+'px')
      if(f.stick==='lift'){this.touch.yaw=dx;this.touch.lift=-dy}
      else{this.touch.right=dx;this.touch.forward=-dy}
    }else{
      const other=[...this.fingers.values()].find(other=>other!==f&&!other.stick)
      if(other){
        const prev=Math.hypot(other.x-f.x,other.y-f.y)
        if(prev>9)this.camera.magnify(Math.hypot(other.x-x,other.y-y)/prev)
      }else{
        const gain=2.65/Math.max(320,Math.min(innerWidth,innerHeight))
        this.camera.look((x-f.x)*gain,(y-f.y)*gain)
      }
      f.x=x;f.y=y
    }
  }
  private up(id:number,end?:PointerEvent){
    const f=this.fingers.get(id)
    if(!f)return
    if(f.tap&&end&&end.timeStamp-f.tap.time<280&&Math.hypot(end.clientX-f.tap.x,end.clientY-f.tap.y)<12){
      const last=this.recentTap
      if(last&&end.timeStamp-last.time<360&&Math.hypot(last.x-f.tap.x,last.y-f.tap.y)<32){
        this.camera.center()
        this.recentTap=undefined
      }else this.recentTap={x:f.tap.x,y:f.tap.y,time:end.timeStamp}
    }else if(!f.stick)this.recentTap=undefined
    if(f.stick==='lift'){this.touch.yaw=0;this.touch.lift=0}
    if(f.stick==='move'){this.touch.right=0;this.touch.forward=0}
    f.control?.classList.remove('engaged')
    f.control?.style.removeProperty('--dx')
    f.control?.style.removeProperty('--dy')
    this.fingers.delete(id)
  }
  private navigate(key:string){
    const focused=document.activeElement
    if(focused instanceof HTMLInputElement&&focused.type==='range'&&(key==='left'||key==='right')){
      if(key==='left')focused.stepDown()
      else focused.stepUp()
      focused.dispatchEvent(new Event('input',{bubbles:true}))
      return
    }
    const panel=document.querySelector<HTMLElement>('[data-panel]:not([hidden])')??document
    const items=[...panel.querySelectorAll<HTMLElement>('button:enabled,input:enabled,a[href]')]
      .filter(el=>el.offsetWidth>0&&el.offsetHeight>0&&!el.closest('[inert]'))
    const i=items.findIndex(el=>el===focused)
    if(i<0){items[0]?.focus();return}
    const direction=key==='up'||key==='left'?-1:1
    const horizontal=key==='left'||key==='right'
    const a=items[i].getBoundingClientRect()
    let best=Infinity,next=items[(i+direction+items.length)%items.length]
    for(const el of items){
      const b=el.getBoundingClientRect()
      const dx=b.x+b.width*.5-(a.x+a.width*.5),dy=b.y+b.height*.5-(a.y+a.height*.5)
      const way=direction*(horizontal?dx:dy)
      const cost=way+Math.abs(horizontal?dy:dx)*2.3
      if(way>=3&&cost<best){next=el;best=cost}
    }
    next?.focus()
  }
  private gamepad(pad:Gamepad,key:string){
    this.use('pad')
    this.gamepadIndex=pad.index
    this.actions.wake()
    if(this.actions.active()){
      const mapping=this.actions.photo()?photoPad:padMap
      if(mapping[key])this.actions.invoke(mapping[key])
    }else if(key==='a'){
      const current=document.activeElement
      if(current instanceof HTMLButtonElement||current instanceof HTMLAnchorElement)current.click()
      else this.actions.invoke('accept')
    }else if(key==='menu'||key==='b')this.actions.invoke('back')
    else if(['left','right','up','down'].includes(key))this.navigate(key)
  }

  poll(dt:number){
    let pad:Gamepad|null|undefined
    // A host policy can deny Gamepad access in embedded browsers. Continue
    // receiving pointer and keyboard input without repeatedly throwing.
    if(!this.padBlocked){
      try{pad=navigator.getGamepads?.()?.find(g=>g?.connected&&g.mapping==='standard')}
      catch{this.padBlocked=true}
    }
    pad?.buttons.forEach((b,i)=>{
      if(b.pressed&&!this.padButtons.has(i))this.gamepad(pad,traditional[i])
      if(b.pressed)this.padButtons.add(i)
      else this.padButtons.delete(i)
    })
    if(!pad)this.padButtons.clear()
    if(!this.actions.active())return this.value
    const k=(...codes:string[])=>Number(codes.some(code=>this.keys.has(code)))
    const trigger=(i:number)=>pad?.buttons[i]?.value??0
    const a=pad?.axes??[]
    const out=this.value
    out.forward=mixStick(k('KeyW','ArrowUp')-k('KeyS','ArrowDown'),-(a[1]??0),this.touch.forward)
    out.right=mixStick(k('KeyD','ArrowRight')-k('KeyA','ArrowLeft'),a[0]??0,this.touch.right)
    out.yaw=mixStick(k('KeyE')-k('KeyQ'),trigger(5)-trigger(4),this.touch.yaw)
    out.lift=mixStick(k('ShiftLeft','ShiftRight','KeyR')-k('ControlLeft','ControlRight','KeyZ'),
      trigger(7)-trigger(6),this.touch.lift)
    if(pad&&[...a,trigger(6),trigger(7)].some(v=>Math.abs(v)>.15)){
      this.use('pad')
      this.gamepadIndex=pad.index
      this.actions.wake()
    }
    // Camera orbit should feel the same to a thumb on glass and a right analogue stick.
    const sign=this.camera.view==='chase'?-1:1
    this.camera.look(deadZone(a[2])*dt*2.3*sign,deadZone(a[3])*dt*1.77*sign)
    return out
  }
}
