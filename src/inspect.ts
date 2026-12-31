import {Euler,Vector3} from 'three'
import {CAMERAS,type View} from './player/camera'
import type {Game} from './player/game'
import {STARTS,NEUTRAL,type Input,type Start,type ControlMode} from './sim/flight'
import {MODES} from './ui/hud'
import {DEG,skies,type Sky} from './sim/weather'

/** Development-only starting conditions and camera poses. See scripts/qa/README.md. */
export function inspection(game:Game){
  const o=new URLSearchParams(location.search)
  const {world,weather:w,heli,flight:f,rig}=game
  const point=(key:string,fallback:string)=>new Vector3().fromArray((o.get(key)||fallback).split(',').map(Number))
  const start=o.get('start') as Start, view=o.get('view') as View
  if(o.has('hour'))w.config.hour=Number(o.get('hour'))
  if(o.has('weather')&&Object.hasOwn(skies,o.get('weather')!))w.config.sky=o.get('weather') as Sky
  if(o.has('wind'))w.config.windSpeed=Number(o.get('wind'))
  if(o.has('q'))world.quality=Number(o.get('q'))
  world.resize()
  if(o.has('view')||o.has('start')){
    game.depart(Object.hasOwn(STARTS,start)?start:'orbit')
    if(Object.hasOwn(CAMERAS,view))rig.switch(view)
    const mode=o.get('mode')
    if(mode&&Object.hasOwn(MODES,mode))f.setMode(mode as ControlMode)
  }
  if(o.has('panel'))game.action(o.get('panel')!)
  if(o.has('off'))game.action('hud')
  if(o.has('touch'))document.body.dataset.device='touch'
  if(!o.has('from')&&!o.has('heli'))return
  game.action('hud')
  const cam=world.camera
  const at=point('at','360,200,20')
  const eye=point('from','1750,1160,2670')
  const body=point('heli','1270,920,2330')
  const rotation=point('rotate','0,0,0').multiplyScalar(DEG)
  const offset=point('cam','-12,2,-10')
  const focalPoint=point('target','0,0,1')
  return ()=>{
    document.getElementById('base')!.style.display='none'
    document.getElementById('toast')!.style.display='none'
    cam.fov=Number(o.get('fov')||(o.has('heli')?34:52))
    cam.near=o.has('inside')?.02:.18
    cam.updateProjectionMatrix()
    cam.position.copy(eye);cam.lookAt(at)
    heli.root.visible=o.has('heli')
    if(heli.root.visible){
      f.position.copy(body)
      f.quaternion.setFromEuler(new Euler(rotation.x,rotation.y,rotation.z,'YXZ'))
      f.gear=Number(o.get('gear')??1)
      f.rotorSpeedRatio=Number(o.get('rpm')??1)
      if(!o.has('from')){
        cam.position.copy(offset).add(body)
        cam.lookAt(at.copy(focalPoint).add(body))
      }
      heli.update(f,1,o.has('inside'))
      if(o.has('inside'))heli.furniture.update(f,w)
    }else heli.root.position.set(25000,25000,25000)
    if(o.has('elapsed'))w.elapsed=Number(o.get('elapsed'))
    w.update(0,cam.position.x,cam.position.y,cam.position.z)
  }
}

export function exposeControls(game:Game,advance:(dt:number,input:Readonly<Input>,idleSeconds:number)=>void){
  const {world,weather,flight,rig}=game
  // Manual frames use the same player update as live input, without editing
  // the keyboard, touch or gamepad state.
  const inspection={
    terrain:(island:keyof typeof world.islands)=>world.islands[island]?.inspectDetail,
    step:(seconds:number,input=NEUTRAL,idleSeconds=0)=>advance(seconds,input,idleSeconds),
    controls:()=>({...game.input.value,...rig.lookTarget,zoom:rig.zoom,mode:flight.mode}),
  }
  Object.assign(window,{world,game,weather,inspection})
}
