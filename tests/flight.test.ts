import assert from 'node:assert/strict'
import test from 'node:test'
import { Flight, NEUTRAL, STEP, type Input, type Start } from '../src/sim/flight'
import { Weather } from '../src/sim/weather'
import { terrainFixture } from './fixtures'

const terrain=terrainFixture()
function flightAt(start:Start,windSpeed=0) {
  const flight=new Flight(terrain)
  const weather=new Weather({windSpeed})
  flight.reset(start)
  const tick=(seconds:number,changes:Partial<Input>={})=>{
    const input={...NEUTRAL,...changes}
    for(let i=0;i<Math.round(seconds/STEP);i++){
      const {x,y,z}=flight.position
      weather.update(STEP,x,y,z)
      flight.step(input,STEP,weather)
    }
  }
  return {flight,weather,tick}
}

for(const start of ['aoga','hachi'] as const){
  for(const wind of [0,15]){
    test('a full assisted leg from '+start+' through '+wind+' m/s wind',()=>{
      const {flight:f,tick,weather}=flightAt(start,wind)
      if(wind)weather.config.sky='rain'
      f.setMode('route')
      let clearance=Infinity
      for(let sec=0;sec<1450;sec++){
        tick(1)
        assert.ok(!f.failed,'failed at '+sec+': '+f.failed)
        if(sec>16&&f.range>500)clearance=Math.min(clearance,f.agl)
        if(f.grounded)break
      }
      assert.ok(f.grounded)
      assert.ok(f.range<1)
      assert.ok(f.simTime>1150&&f.simTime<1400)
      assert.ok(f.events.some(e=>e.type==='arrived'))
      assert.ok(clearance>40)
      assert.ok(f.gear>.99)
      assert.ok(Math.abs(f.quaternion.length()-1)<1e-8)
    })
  }
}

test('the parking brake holds through crosswind and rotor spool down/up',()=>{
  const {flight:f,tick}=flightAt('aoga',18)
  const at=f.position.clone()
  f.engine=false
  tick(30)
  assert.ok(f.rotorRPM<.02)
  f.engine=true
  tick(30)
  assert.ok(f.rotorRPM>.98)
  assert.ok(at.distanceTo(f.position)<.1)
  assert.equal(f.failed,null)
})
test('collective raises the aircraft and cyclic tilts the thrust, with inertia after release',()=>{
  const {flight:f,tick}=flightAt('aoga')
  tick(5,{lift:1})
  assert.ok(f.agl>28)
  tick(6,{forward:1})
  assert.ok(f.pitch<-.28)
  const speed=f.groundSpeed
  assert.ok(speed>12)
  tick(1.4)
  assert.ok(Math.abs(f.pitch)<.08)
  assert.ok(f.groundSpeed>speed*.8)
  assert.ok(f.liftEfficiency>1.05)
})
test('hover brakes, stabilizes and allows manual override without teleporting',()=>{
  const {flight:f,tick}=flightAt('ocean',9)
  f.setMode('hover')
  tick(1)
  assert.ok(f.groundSpeed>45)
  tick(69)
  assert.ok(f.groundSpeed<.5)
  assert.ok(f.position.distanceTo(f.target)<1.8)
  tick(.5,{yaw:1})
  assert.equal(f.mode,'manual')
})
test('a strong impact on the sea permits a stable recovery',()=>{
  const {flight:f,tick}=flightAt('ocean')
  tick(6)
  assert.ok(f.checkpoint)
  const checkpoint=f.checkpoint!.pos.clone()
  f.position.y=3
  f.velocity.y=-11
  tick(.35,{lift:-1})
  assert.equal(f.failed,'water')
  f.recover()
  assert.equal(f.failed,null)
  assert.equal(f.position.distanceTo(checkpoint),0)
  tick(30)
  assert.ok(f.agl>350)
})
test('hard runway contact ends the flight',()=>{
  const {flight:f,tick}=flightAt('hachi')
  f.position.y+=3
  f.velocity.y=-9
  f.grounded=false
  tick(.5,{lift:-1})
  assert.equal(f.failed,'impact')
})
test('an orbit stays on the sea side and keeps the island to starboard',()=>{
  const {flight:f,tick}=flightAt('orbit',6)
  for(let i=0;i<420;i++){
    tick(1)
    if(i>45){
      const dx=565-f.position.x,dz=-85-f.position.z
      assert.ok(dx*Math.cos(f.heading)+dz*Math.sin(f.heading)>2150)
      assert.ok(f.agl>460)
    }
  }
})
