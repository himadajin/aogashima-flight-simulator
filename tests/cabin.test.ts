import {beforeEach,test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Cabin} from '../src/aircraft/cabin'
import {Flight} from '../src/sim/flight'
import {Weather} from '../src/sim/weather'
import {terrainFixture} from './fixtures'

const terrain=terrainFixture()
let painted:string[]=[]
const context=new Proxy({} as Record<string|symbol,unknown>,{
  get:(own,key)=>key==='fillText'?(s:string)=>painted.push(s):own[key]??(()=>{}),
})
Object.assign(globalThis,{document:{createElement:()=>({getContext:()=>context})}})
beforeEach(()=>{painted=[]})

function setup(){
  const cabin=new Cabin(),flight=new Flight(terrain),weather=new Weather({hour:8})
  flight.reset('orbit')
  const screens=cabin.root.children.find((o):o is T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>=>
    o instanceof T.Mesh&&!!(o.material as T.MeshBasicMaterial).map)!
  const show=()=>(screens.onBeforeRender as ()=>void)()
  const shadow=()=>(screens.onBeforeShadow as ()=>void)()
  return {cabin,flight,weather,show,shadow,map:screens.material.map!}
}

test('the first sample is painted without waiting for the displays to come into view',()=>{
  const {cabin,flight,weather}=setup()
  cabin.update(flight,weather)
  assert.equal(painted.filter(s=>s.startsWith('FUEL')).length,2)
})

test('instruments out of view are neither painted nor uploaded after the first sample',()=>{
  const {cabin,flight,weather,shadow,map}=setup()
  cabin.update(flight,weather)
  painted=[]
  const version=map.version
  for(let i=0;i<30;i++){
    flight.simTime+=.1
    cabin.update(flight,weather)
    shadow()
  }
  assert.equal(painted.length,0)
  assert.equal(map.version,version)
})

test('instruments coming into view show the latest sampled values once',()=>{
  const {cabin,flight,weather,show,map}=setup()
  cabin.update(flight,weather)
  show()
  painted=[]
  const version=map.version
  for(const [fuel,hour] of [[900,8],[700,9.5]]){
    flight.simTime+=.1
    flight.fuel=fuel
    weather.config.hour=hour
    cabin.update(flight,weather)
  }
  // Neither value is due for another sample yet.
  flight.simTime+=.01
  flight.fuel=500
  weather.config.hour=11
  cabin.update(flight,weather)
  show()
  assert.equal(painted.filter(s=>s==='FUEL 700 KG').length,2)
  assert.equal(painted.filter(s=>s==='09:30').length,2)
  assert.equal(painted.filter(s=>s.startsWith('FUEL')).length,2)
  assert.equal(map.version,version+1)
  const count=painted.length
  show()
  assert.equal(painted.length,count)
  assert.equal(map.version,version+1)
})
