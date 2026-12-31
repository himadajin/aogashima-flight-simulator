import {WetGlass} from '../aircraft/windows'
import {FrameBudget} from './budget'
import {Aircraft} from '../aircraft/aircraft'
import type {World} from '../graphics/world'
import {Flight, NEUTRAL, STEP, type ControlMode, type Input, type Start} from '../sim/flight'
import {FUEL,STANDARD_SEATS} from '../sim/load'
import {clamp, localTime, skies, Weather, type Conditions} from '../sim/weather'
import {CameraRig, CAMERAS, CYCLE, showcase, type View} from './camera'
import {PassengerApproach} from './passenger'
import {parseAction} from './actions'
import {Controls} from './controls'
import {readOptions, save, type Preferences} from './options'
import {Soundscape} from './sound'
import {instruments,photoHUD,HUD,MODES} from '../ui/hud'
import {panel, HEADINGS, hours, solarPosition,loadSummary, type HelpTab,type Panel} from '../ui/panels'
import {ico, type Icon} from '../ui/symbols'
import {padName,padSides,sticks} from '../ui/touch'
import {title,type Readiness} from '../ui/title'

type Screen='title'|'flight'|'photo'
type Dialog={id:Panel;previous:Conditions;start:Start;seats:number;fuel:number;focus:string}
const speeds:Record<Preferences['graphics'],number>={low:.08,medium:.53,high:1,auto:.82}

export class Game {
  readonly preferences=readOptions()
  readonly weather=new Weather(this.preferences.weather)
  readonly sound=new Soundscape()
  readonly flight:Flight
  readonly heli:Aircraft
  readonly glass:WetGlass
  readonly rig:CameraRig
  readonly input:Controls
  readonly panels:Dialog[]=[]
  screen:Screen='title'
  private readonly base:HTMLElement
  private readonly overlay:HTMLElement
  private readonly note:HTMLElement
  private hud?:HUD
  private beforePhoto:View='chase'
  private help:HelpTab='keys'
  private last=0
  private sum=0
  private titleTime=0
  private sinceInput=0
  private toastTime=0
  private hideHUD=false
  private capture=false
  private readonly approach=new PassengerApproach()
  private readonly budget:FrameBudget
  private visibleFrames=0
  private unlockOnce=false
  private pausedFrames=0
  private frameId=0
  private interrupted=false
  private readiness:Readiness='idle'
  private progress=0
  private resolution=0
  private hiddenAtStart=false
  private declare overrideCamera?:()=>void
  constructor(readonly world:World,ui:HTMLElement,target:number){
    this.budget=new FrameBudget(target)
    this.flight=new Flight(world.terrain)
    this.flight.obstacles=world.traffic
    this.rig=new CameraRig(world.camera)
    this.heli=new Aircraft(world.atmo)
    this.glass=new WetGlass(world.atmo,world.frame)
    if(world.frame)this.heli.cabin.add(world.frame.glass)
    world.scene.add(this.heli.root)
    ui.innerHTML='<div id="base"></div><div id="layer"></div><div id="toast" role="status" aria-live="polite"></div>'
    this.base=ui.querySelector('#base')!
    this.overlay=ui.querySelector('#layer')!
    this.note=ui.querySelector('#toast')!
    this.input=new Controls(this.rig,{
      active:()=>this.active,
      photo:()=>this.screen==='photo',
      suspend:()=>this.suspend(),
      unlock:()=>this.unlock(),
      wake:()=>{this.sinceInput=0},
      invoke:name=>this.action(name),
    })
    ui.addEventListener('click',e=>{
      const el=(e.target as Element).closest<HTMLElement>('[data-act]')
      if(!el||el.matches(':disabled'))return
      const action=el.dataset.act!
      if(el.tagName==='BUTTON'&&e.detail>0&&document.body.dataset.device!=='pad')el.blur()
      this.action(action)
    })
    ui.addEventListener('input',e=>this.slider(e.target as HTMLInputElement))
    document.addEventListener('fullscreenchange',()=>{
      this.resize()
      if(this.screen==='title')this.refresh()
    })
    window.addEventListener('resize',()=>this.resize())
    window.visualViewport?.addEventListener('resize',()=>this.resize())
    this.settings(true)
    this.toTitle()
  }
  get current(){return this.panels.at(-1)?.id}
  get active(){return !this.interrupted&&!this.current&&this.screen!=='title'&&!document.hidden}
  private unlock(){
    if(!this.preferences.muted&&!this.unlockOnce){
      this.unlockOnce=true
      this.sound.unlock()
    }
  }
  private suspend(){
    this.sound.silence()
    this.unlockOnce=false
    if(!this.current&&this.screen==='flight')this.open('pause')
    this.last=0
  }
  private resize(){
    this.world.resize()
    this.pausedFrames=0
    this.budget.reset()
  }
  private settings(updateSize=false){
    const p=this.preferences
    this.flight.assist=p.assist
    this.flight.seats=p.seats
    this.flight.initialFuel=p.fuel
    this.rig.returnToCenter=p.autoCenter
    this.rig.reducedMotion=p.reducedMotion
    document.body.dataset.motion=p.reducedMotion?'low':'normal'
    this.sound.level=p.muted?0:p.volume/100
    if(updateSize){
      const coarse=matchMedia('(any-pointer: coarse)').matches
      const q=p.graphics==='auto'&&coarse?.275:speeds[p.graphics]
      this.resolution=this.world.quality=q
      this.resize()
    }
  }
  private showNote(text:string,icon?:Icon,time=2.3){
    if(this.hideHUD)return
    this.note.textContent=text
    if(icon)this.note.insertAdjacentHTML('afterbegin',ico(icon))
    this.note.classList.add('active')
    this.toastTime=time
  }
  private refresh() {
    this.pausedFrames=0
    document.body.dataset.screen=this.screen
    document.body.dataset.hud=this.hideHUD?'off':'on'
    if(this.hideHUD)this.note.classList.remove('active')
    if(this.screen==='title')this.base.innerHTML=title(this.preferences,this.readiness,this.progress)
    else if(this.screen==='flight'&&!this.base.querySelector('#hud')){
      this.base.innerHTML=instruments(this.preferences.touchLayout)
      this.hud=new HUD(this.flight)
    }else if(this.screen==='photo'&&!this.base.querySelector('#photo')){
      this.base.innerHTML=photoHUD(this.preferences.touchLayout)
      this.hud=undefined
    }
    const cur=this.current,prev=document.activeElement
    const oldFocus=prev instanceof HTMLElement?prev.dataset.act:undefined
    const old=this.overlay.querySelector<HTMLElement>('.panel-body')
    const scroll=this.overlay.querySelector('[data-panel]')?.getAttribute('data-panel')===cur?old?.scrollTop??0:0
    document.body.dataset.menu=cur?'open':'closed'
    this.base.inert=!!cur
    this.overlay.innerHTML=cur?panel(cur,this.preferences,this.weather.config,this.flight,this.rig.view,this.help,this.heli.lights):''
    const body=this.overlay.querySelector<HTMLElement>('.panel-body')
    if(body)body.scrollTop=scroll
    if(cur){
      this.note.classList.remove('active')
      const preferred=oldFocus?this.overlay.querySelector<HTMLButtonElement>('[data-act="'+oldFocus+'"]'):null
      const el=preferred??body?.querySelector<HTMLButtonElement>('button[aria-pressed=true],button.go')??
        body?.querySelector<HTMLButtonElement>('button:not(:disabled),input')??this.overlay.querySelector<HTMLButtonElement>('button')
      if(document.body.dataset.device!=='touch')el?.focus({preventScroll:true})
    }
  }
  private open(id:Panel){
    this.input.clear()
    // Changing the settings withdraws a departure that is still waiting.
    if(this.readiness==='waiting')this.readiness='idle'
    if(id==='controls')this.help=({pad:'pad',touch:'touch',keys:'keys'} as const)[document.body.dataset.device as HelpTab]??'keys'
    const a=document.activeElement
    this.panels.push({id,previous:{...this.weather.config},start:this.preferences.departure,seats:this.preferences.seats,fuel:this.preferences.fuel,
      focus:a instanceof HTMLElement?a.dataset.act??'':''})
    this.refresh()
  }
  private close(confirm=false){
    const top=this.panels.pop()
    if(!top)return
    if(!confirm){
      if(['wind','weather','time'].includes(top.id))this.setWeather(top.previous)
      if(top.id==='locations')this.preferences.departure=top.start
      if(top.id==='payload'){this.preferences.seats=top.seats;this.preferences.fuel=top.fuel}
    }else if(['wind','weather','time'].includes(top.id)&&this.current!=='weather'){
      this.preferences.weather={...this.weather.config}
    }
    this.settings()
    if(confirm&&top.id==='locations')this.prepareDeparture()
    if(this.current!=='weather')save(this.preferences)
    this.input.clear()
    this.refresh()
    if(top.focus&&!this.active){
      // The title can contain a duplicate action behind the inert dialog.
      const parent=this.current?this.overlay:this.base
      parent.querySelector<HTMLButtonElement>('[data-act="'+top.focus+'"]')?.focus({preventScroll:true})
    }
  }
  private clearPanels(){
    this.panels.length=0
    this.sinceInput=0
    this.input.clear()
    this.refresh()
  }
  private setWeather(values:Partial<Conditions>){
    Object.assign(this.weather.config,values)
    const at=this.screen==='title'?this.world.camera.position:this.flight.position
    this.weather.update(0,at.x,at.y,at.z)
    this.pausedFrames=0
  }
  private toTitle(){
    this.screen='title'
    this.hud=undefined
    this.rig.switch('chase')
    this.flight.reset('ocean')
    this.flight.gear=0
    this.flight.gearDown=false
    this.heli.lights=true
    this.weather.offset.set(0,0,0)
    this.weather.elapsed=0
    showcase(this.world.camera,this.flight,this.titleTime,this.preferences.reducedMotion)
    this.setWeather(this.preferences.weather)
    this.hideHUD=false
    this.clearPanels()
  }
  /** Leave the title at once, or as soon as the rest of the world has loaded. */
  private launch(){
    if(this.readiness==='failed')location.reload()
    else if(this.world.loaded)this.depart(this.preferences.departure)
    else if(this.readiness==='idle'){
      this.readiness='waiting'
      this.refresh()
    }
  }
  private async loadWorld(){
    try{
      await this.world.load(()=>this.readiness==='waiting',(done,total)=>{
        this.progress=done/total
        const bar=this.base.querySelector('progress')
        if(bar)bar.value=this.progress
      })
    }catch(error){
      console.error(error)
      this.readiness='failed'
      this.refresh()
      return
    }
    if(this.readiness!=='waiting'){
      this.prepareDeparture()
      return
    }
    this.readiness='idle'
    if(this.interrupted){this.refresh();return}
    this.depart(this.preferences.departure)
    if(document.hidden||!document.hasFocus())this.suspend()
  }
  private prepareDeparture(){
    if(!this.interrupted&&this.screen==='title'&&this.preferences.departure==='hachi')this.world.prepare()
  }
  depart(start:Start,recover=false){
    this.screen='flight'
    this.sum=0
    if(import.meta.env.DEV)this.overrideCamera=undefined
    this.hideHUD=false
    this.approach.reset()
    if(recover)this.flight.recover()
    else this.flight.reset(start)
    this.rig.switch('chase')
    this.setWeather({})
    this.clearPanels()
    this.budget.reset()
    if(!recover)this.departureNote()
  }
  private departureNote(){
    const device=document.body.dataset.device
    const p=this.preferences
    const hint=device==='touch'&&!p.touchHintSeen?'\n景色をドラッグして見回す':''
    if(this.flight.grounded){
      const lift=padName[padSides[p.touchLayout].lift]
      const text=device==='touch'?lift+' ↑　離陸':device==='pad'?'RT　離陸':'R　離陸　　 W　前進'
      this.showNote(text+hint,'PlaneTakeoff',4)
    }else if(this.flight.mode==='tour')this.showNote('遊覧　 ·　 右の窓に青ヶ島'+hint,'Orbit',3.6)
    else this.showNote('巡航保持　 ·　 操縦で解除'+hint,'Gauge',3.5)
    if(hint){
      p.touchHintSeen=true
      save(p)
    }
  }
  private changeView(view:View){
    if(view==='free'){this.photo();return}
    this.rig.switch(view)
    if(this.rig.passenger&&!this.flight.grounded&&this.flight.mode==='manual')this.flight.setMode('cruise')
    this.clearPanels()
    // The seat switch already identifies the active side of the cabin.
    if(this.rig.passenger)this.note.classList.remove('active')
    else this.showNote(CAMERAS[view],'SwitchCamera',1.55)
  }
  private photo(){
    if(this.screen==='photo'){
      this.screen='flight'
      this.rig.switch(this.beforePhoto)
      this.hideHUD=this.hiddenAtStart
    }else{
      this.hiddenAtStart=this.hideHUD
      this.beforePhoto=this.rig.view
      this.screen='photo'
      if(this.rig.inside||['tail','nose','gear'].includes(this.rig.view)){
        this.rig.switch('chase')
        this.rig.update(this.flight,this.heli.root,0,NEUTRAL)
      }
      this.rig.switch('free')
      this.hideHUD=false
    }
    this.clearPanels()
  }
  private mode(mode:ControlMode){
    const f=this.flight
    if(f.grounded&&mode!=='tour'&&mode!=='route'&&mode!=='manual'){
      this.showNote('離陸後に使用できます','PlaneTakeoff')
      return
    }
    if(mode==='route'&&f.grounded&&f.range<20)f.destination=f.destination==='hachi'?'aoga':'hachi'
    f.setMode(f.mode===mode?'manual':mode)
    if(f.mode==='manual'&&this.rig.passenger)this.rig.switch('chase')
    this.clearPanels()
    this.showNote(MODES[f.mode][0]+(f.mode==='route'?'　·　'+f.goal.label:''),MODES[f.mode][1])
    this.approach.reset()
  }
  private slider(target:HTMLInputElement){
    const setting=target.dataset.input
    const n=target.valueAsNumber
    if(!setting||!Number.isFinite(n))return
    const out=(s:string)=>{document.getElementById(setting+'-value')!.textContent=s}
    if(setting==='hour'){
      this.setWeather({hour:n/60})
      out(localTime(n/60))
      document.getElementById('sun-handle')!.setAttribute('style',solarPosition(n/60))
      this.overlay.querySelectorAll<HTMLElement>('[data-act^="sethour-"]').forEach(el=>el.setAttribute('aria-pressed','false'))
    }else if(setting==='windSpeed'){this.setWeather({windSpeed:n});out(n+' m/s')}
    else if(setting==='windFrom'){
      this.setWeather({windFrom:n});out(n+'°')
      document.getElementById('wind-arrow')!.setAttribute('transform','rotate('+n+' 90 90)')
    }else if(setting==='fuel'){
      this.preferences.fuel=n
      out(n+' kg')
      document.getElementById('load-summary')!.innerHTML=loadSummary(this.preferences,this.flight)
    }else if(setting==='volume'){
      this.preferences.volume=n
      if(n>0){this.preferences.muted=false;this.unlock()}
      out(n+'%')
      this.overlay.querySelector('[data-act=mute]')?.setAttribute('aria-checked',String(!this.preferences.muted))
      this.settings()
      save(this.preferences)
    }
  }


  action(action:string){
    if(this.interrupted)return
    const {preferences:p,flight:f,rig}=this
    const parsed=parseAction(action)
    if(!parsed)return
    const [family,arg]=parsed
    this.sinceInput=0
    if(this.current==='crash'&&!action.startsWith('confirm-')&&action!=='recover'&&action!=='accept')return
    if(action==='accept'){
      if(!this.current&&this.screen==='title')this.launch()
      else if(this.current==='crash')this.depart(f.start,!!f.checkpoint)
      else if(this.current==='pause')this.clearPanels()
      else if(this.current)this.close(true)
    }else if(action==='back'){
      if(this.current)this.close()
      else if(this.screen==='photo')this.photo()
      else if(this.screen==='flight')this.open('pause')
    }else if(action==='resume')this.clearPanels()
    else if(action==='apply')this.close(true)
    else if(action==='depart'){this.unlock();this.launch()}
    else if(action==='confirm-restart'||action==='recover')this.depart(f.start,action==='recover')
    else if(action==='confirm-quit')this.toTitle()
    else if(action==='fullscreen'){
      if(!document.fullscreenEnabled){this.showNote('全画面表示を利用できません');return}
      const request=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
      request.catch(()=>this.showNote('全画面表示を利用できません'))
    }
    else if(Object.hasOwn(HEADINGS,action))this.open(action as Panel)
    else if(family==='device'){this.help=arg;this.refresh()}
    else if(family==='start'){p.departure=arg;this.refresh()}
    else if(family==='seat'){
      if(arg==='reset'){p.seats=STANDARD_SEATS;p.fuel=FUEL.standard}
      else p.seats^=1<<Number(arg)
      this.refresh()
    }
    else if(family==='sky'){
      this.setWeather({sky:arg,windSpeed:skies[arg].wind})
      this.refresh()
    }
    else if(family==='sethour'||family==='rate'){
      this.setWeather(family==='rate'?{rate:Number(arg)}:{hour:hours[Number(arg)]})
      this.refresh()
    }
    else if(family==='destination'){
      f.destination=arg
      if(f.mode==='route')f.setMode('route')
      this.refresh()
    }
    else if(family==='view')this.changeView(arg)
    else if(action==='side')this.changeView(rig.view==='left'?'right':'left')
    else if(action==='cycle'){
      const i=CYCLE.indexOf(rig.view)
      this.changeView(CYCLE[(i+1)%CYCLE.length])
    }
    else if(action==='hud'){
      this.hideHUD=!this.hideHUD
      this.refresh()
    }else if(action==='center')rig.center()
    else if(action==='photo')this.photo()
    else if(family==='zoom')rig.magnify(arg==='in'?1.21:.83)
    else if(action==='grid'){
      const grid=document.querySelector<HTMLElement>('#photo .rule')!
      grid.hidden=!grid.hidden
    }
    else if(action==='capture')this.capture=true
    else if(Object.hasOwn(MODES,action))this.mode(action as ControlMode)
    else if(action==='gear'){
      const was=f.gearDown
      f.toggleGear()
      if(!this.current)this.showNote(f.gearDown===was?'地表付近では操作できません':f.gearDown?'脚を展開':'脚を収納','CircleDot')
      else this.refresh()
    }else if(action==='engine'){
      if(f.grounded){
        f.engine=!f.engine
        if(this.current)this.refresh()
        else this.showNote(f.engine?'エンジンを始動':'エンジンを停止','Power')
      }else this.showNote('着陸後に操作できます','Power')
    }else if(action==='lights'){
      this.heli.lights=!this.heli.lights
      if(this.current)this.refresh()
      else this.showNote(this.heli.lights?'灯火オン':'灯火オフ','Lightbulb')
    }else{
      if(action==='mute'){p.muted=!p.muted;this.unlock()}
      if(action==='auto-center')p.autoCenter=!p.autoCenter
      if(action==='reduce')p.reducedMotion=!p.reducedMotion
      if(family==='layout'){
        p.touchLayout=arg
        // Resuming a paused flight keeps its existing instrument nodes.
        const touch=this.base.querySelector('#hud .touch')
        if(touch)touch.innerHTML=sticks(arg)
      }
      if(family==='response')p.assist=arg
      if(family==='quality')p.graphics=arg
      if(family==='metric')p.metric=arg==='1'
      this.settings(family==='quality')
      save(this.preferences)
      this.refresh()
    }
  }
  private takePicture(){
    this.capture=false
    const stamp=localTime(this.weather.config.hour).replace(':','')
    this.world.renderer.domElement.toBlob(blob=>{
      if(!blob){this.showNote('画像を保存できませんでした');return}
      const url=URL.createObjectURL(blob)
      const a=document.createElement('a')
      a.download='AOGASHIMA-'+stamp+'-'+Date.now()+'.png'
      a.href=url
      document.body.appendChild(a);a.click();a.remove()
      setTimeout(()=>URL.revokeObjectURL(url),30000)
      this.showNote('写真を保存','Camera')
    },'image/png')
  }

  private frameBudget(dt:number){
    // Building the scenery behind the title says nothing about flight performance.
    if(this.preferences.graphics!=='auto'||this.current||dt<=0||!this.world.loaded)return
    const old=this.world.quality
    const next=this.budget.evaluate(dt,old,this.resolution)
    if(Math.abs(next-old)>.008){
      this.world.quality=next
      this.world.resize()
    }
  }
  private flightStep(dt:number,input:Readonly<Input>,idleSeconds:number){
    const {flight:f,rig,weather:w,heli}=this
    if(this.active&&this.screen==='flight'){
      this.sum+=dt
      const previousMode=f.mode
      while(this.sum>=STEP){
        const p=f.position
        w.update(STEP,p.x,p.y,p.z)
        f.step(input,STEP,w)
        this.sum-=STEP
        if(f.failed)break
      }
      if(f.mode==='manual'&&previousMode!=='manual'&&!f.grounded&&!f.failed){
        if(rig.passenger)rig.switch('chase')
        this.showNote('手動','Joystick',1.3)
      }
      const action=this.approach.update(f,rig.passenger)
      if(action==='notice')this.showNote('まもなく海側へ旋回','Orbit',4.5)
      if(action==='turn'){
        f.setMode('tour')
        this.showNote('遊覧　 ·　 右の窓に青ヶ島','Orbit',3.8)
      }
      for(const e of f.events){
        if(e.type==='contact'){rig.impact(e.strength);this.sound.contact(e.strength)}
        if(e.type==='arrived')this.showNote(f.goal.name,'MapPin',3.5)
        if(e.type==='safety')this.showNote('地形に合わせて上昇','MountainSnow')
      }
      f.events.length=0
      if(f.failed)this.open('crash')
    }
    heli.update(f,Math.min(this.sum/STEP,1),rig.inside)
    if(rig.inside)heli.furniture.update(f,w)
    rig.update(f,heli.root,this.current?0:dt,this.screen==='photo'?input:NEUTRAL)
    this.hud?.update(f,w,rig,this.preferences.metric,idleSeconds<3.6)
  }
  private tick=(time:number)=>{
    this.frameId=requestAnimationFrame(this.tick)
    if(document.hidden)return
    const elapsed=this.last?(time-this.last)/1000:0
    const dt=clamp(elapsed,0,.14)
    this.last=time
    if(this.toastTime>0){
      this.toastTime-=dt
      if(this.toastTime<=0)this.note.classList.remove('active')
    }
    if(this.current&&this.screen!=='title'&&this.pausedFrames>12){
      this.input.poll(dt)
      return
    }
    if(this.current)this.pausedFrames++
    else this.pausedFrames=0
    this.frameBudget(elapsed)
    this.sinceInput+=dt
    this.input.poll(dt)
    const {flight:f,heli,weather:w,world}=this
    if(this.screen==='title'){
      this.titleTime+=dt
      showcase(world.camera,f,this.titleTime,this.preferences.reducedMotion)
      const rate=w.config.rate
      w.config.rate=0
      const at=world.camera.position
      w.update(dt,at.x,at.y,at.z)
      w.config.rate=rate
      f.simTime+=dt
      f.rotorAngle+=dt*f.frame.rpm*Math.PI/30
      heli.update(f,1,false)
    }else this.flightStep(dt,this.input.value,this.sinceInput)
    if(import.meta.env.DEV)this.overrideCamera?.()
    world.draw(w,heli.root.position,f.rotorSpeedRatio)
    if(heli.cabin.visible)this.glass.draw(world.renderer,world.camera,heli.root,f)
    if(this.current&&this.screen!=='title')this.sound.silence()
    else this.sound.update(f,w,this.rig,this.screen==='title'?.16:this.screen==='photo'?.07:1)
    if(this.capture)this.takePicture()
    if(this.world.loaded&&++this.visibleFrames===2)document.body.dataset.ready='true'
  }
  async start(){
    const loading=this.loadWorld()
    if(import.meta.env.DEV){
      const {inspection,exposeControls}=await import('../inspect')
      exposeControls(this,this.flightStep.bind(this))
      // The parameters can start a flight or place the camera anywhere.
      if(location.search)await loading
      this.overrideCamera=inspection(this)
    }
    this.run()
  }
  private run(){this.frameId=requestAnimationFrame(this.tick)}
  stop(){cancelAnimationFrame(this.frameId);this.sound.silence()}
  interrupt(){
    this.interrupted=true
    this.stop()
    this.input.clear()
    this.suspend()
    delete document.body.dataset.ready
  }
  restore(){
    this.world.restore()
    this.resize()
    this.visibleFrames=0
    this.interrupted=false
    this.run()
  }
}
