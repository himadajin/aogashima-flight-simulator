import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {Weather} from '../src/sim/weather'
import {terrainFixture} from './fixtures'

const terrain=terrainFixture()
const cliff={
  height:(x:number)=>x>0?250:0,
  windHeight:(x:number)=>x>0?250:0,
}
function sample(heading:number,windSpeed=15,y=90) {
  const w=new Weather({windFrom:heading,windSpeed})
  const free=w.windAt(-45,y,0,new Vector3())
  const local=w.windAt(-45,y,0,new Vector3(),cliff)
  return {free,local}
}
test('air rises up a windward escarpment and slows in its lee',()=>{
  const west=sample(270),east=sample(90)
  assert.ok(west.local.y-west.free.y>2.5)
  assert.ok(east.local.y-east.free.y< -1)
  assert.ok(Math.abs(east.local.x)<Math.abs(east.free.x)*.75)
})
test('terrain effects fade at altitude, during ground contact, and in calm air',()=>{
  for(const {free,local} of [sample(270,0),sample(270,15,701),sample(90,12,1.66)]){
    assert.deepEqual(free,local)
  }
  const w=new Weather({windSpeed:17,sky:'rain'})
  assert.deepEqual(w.windAt(133,220,-30000,new Vector3(),terrain),
    w.windAt(133,220,-30000,new Vector3()))
})
test('the measured windward coast has lift with no frame-to-frame noise',()=>{
  const w=new Weather({windFrom:0,windSpeed:16})
  let max=0
  for(let z=-2100;z< -1540;z+=2){
    const y=terrain.windHeight(-147,z)+55
    const flow=w.windAt(-147,y,z,new Vector3(),terrain)
    assert.deepEqual(flow,w.windAt(-147,y,z,new Vector3(),terrain))
    max=Math.max(max,flow.y-w.windAt(-147,y,z,new Vector3()).y)
  }
  assert.ok(max>2)
})
test('rolling the simulated clock over midnight advances the solar day',()=>{
  const w=new Weather({day:365,hour:23.9999,rate:360})
  w.update(1/120,0,0,0)
  assert.equal(w.config.day,1)
  assert.ok(w.config.hour<.01)
  assert.ok(w.sun.y<0)
})
