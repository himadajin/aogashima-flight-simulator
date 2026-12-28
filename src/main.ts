import {Vector3} from 'three'
import {Terrain} from './world/terrain'
import {Weather,type Sky} from './sim/weather'
import {World} from './graphics/world'

async function start(){
  const options=new URLSearchParams(location.search)
  const world=new World(document.querySelector('canvas')!,await Terrain.load())
  world.quality=Number(options.get('q')??.75)
  world.resize()
  window.addEventListener('resize',()=>world.resize())
  await world.load()
  const weather=new Weather({hour:Number(options.get('hour')||15.7),sky:(options.get('weather')||'fair') as Sky})
  const readPoint=(key:string,fallback:string)=>new Vector3().fromArray((options.get(key)||fallback).split(',').map(Number))
  const cam=world.camera
  cam.position.copy(readPoint('from','1750,1160,2670'))
  cam.lookAt(readPoint('at','360,200,20'))
  const body=new Vector3(-55,270,-1230)
  let last=0
  Object.assign(window,{world,weather})
  function tick(t:number){
    const dt=Math.min(.1,(t-last)/1000)
    last=t
    weather.update(dt,cam.position.x,cam.position.y,cam.position.z)
    world.draw(weather,body,1)
    document.body.dataset.ready='true'
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}
start().catch(err=>{document.querySelector('#ui')!.textContent=err.message;console.error(err)})
