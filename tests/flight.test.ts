import {ObstaclesGrid} from '../src/world/obstacles'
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
  assert.ok(f.rotorSpeedRatio<.02)
  f.engine=true
  tick(30)
  assert.ok(f.rotorSpeedRatio>.98)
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

test('disc, boom and cabin contact do not require a hit at the centre of mass',()=>{
  for(const [x,y,z,code] of [[3.6,2.3,1,'rotor'],[0,.32,6.2,'obstacle'],[0,-.799,-3.94,'obstacle']] as const){
    const {flight:f,tick}=flightAt('aoga')
    f.quaternion.identity()
    const p=f.position
    const obstacles=f.obstacles=new ObstaclesGrid()
    obstacles.segment([p.x+x,p.y+y-.11,p.z+z],[p.x+x,p.y+y+.11,p.z+z],.023)
    tick(STEP)
    assert.equal(f.failed,code)
  }
})

test('replaying a manual flight at 30 and 60 frames per second gives identical fixed steps',()=>{
  const run=(frames:number)=>{
    const {flight:f,tick}=flightAt('hachi',5)
    const result:number[][]=[]
    for(let i=0;i<52*frames;i++){
      const t=i/frames
      const lift=t<9?.83:0,forward=t>0&&t>=6&&t<16?.69:0,right=t>=12&&t<16?.22:0
      if(t===21)f.setMode('hover')
      tick(1/frames,{lift,forward,right})
      if((i+1)%frames===0)result.push([...f.position.toArray(),...f.quaternion.toArray(),...f.compression])
    }
    assert.equal(f.failed,null)
    assert.equal(f.mode,'hover')
    return result
  }
  assert.deepEqual(run(30),run(60))
})

test('passenger mass affects torque, inertia and centre-of-gravity response',()=>{
  const run=(passengers:number)=>{
    const {flight:f,tick}=flightAt('aoga')
    f.passengers=passengers
    tick(3,{lift:.63})
    const trimmed=f.pitch
    tick(1.5,{lift:.25,forward:.87})
    assert.ok(!f.grounded&&!f.failed)
    return {trimmed,f}
  }
  const a=run(0),b=run(9)
  assert.ok(b.f.mass-a.f.mass>730&&b.f.torque>a.f.torque)
  // Compare trim after the vertical climb. During pitch transients the two
  // trajectories can have the same attitude at a single crossing.
  assert.ok(b.trimmed-a.trimmed>.001)
  assert.ok(a.f.position.distanceTo(b.f.position)>.2)
})

test('indicated speed and guidance use the same wind and density as the airframe',()=>{
  const {flight:f}=flightAt('ocean')
  f.wind.set(0,1,-5)
  f.targetSpeed=45
  f.targetHeading=0
  f.airspeed=40
  f.position.y=0
  assert.equal(f.indicatedSpeed,40)
  assert.equal(f.targetIndicatedSpeed,40)
  f.position.y=2000
  assert.ok(f.indicatedSpeed<36&&f.indicatedSpeed>35)
  assert.equal(f.indicatedSpeed,f.targetIndicatedSpeed)
})

test('three tyres settle within 5 cm of terrain plus the pavement offset at both pads',()=>{
  // Site.surface raises the painted overlay 15 mm above the contact mesh.
  const pavementOffsetM=.015
  for(const start of ['aoga','hachi'] as const)for(const passengers of [0,5,9]){
    const {flight:f,tick}=flightAt(start,12)
    f.passengers=passengers
    for(const running of [true,false]){
      f.engine=running
      tick(18)
      assert.ok(f.grounded&&!f.failed)
      for(const [i,leg] of f.frame.feet.entries()){
        const tire=leg.clone()
        tire.y+=f.compression[i]
        tire.applyQuaternion(f.quaternion).add(f.position)
        const error=tire.y-terrain.height(tire.x,tire.z)-pavementOffsetM
        assert(Math.abs(error)<.05,start+' wheel '+i+' offset '+error)
      }
    }
  }
})

test('a stored position is removed if the new cloud base would hide the recovery',()=>{
  const {flight:f,tick,weather}=flightAt('ocean')
  tick(6)
  assert(f.checkpoint)
  weather.config.sky='rain'
  f.position.y=1
  tick(.1)
  assert.equal(f.failed,'water')
  assert.equal(f.checkpoint,undefined)
  f.recover()
  assert.equal(f.simTime,0)
  assert.equal(f.profile.length,1)
})

test('the recovery path and recent ground profile are rechecked at impact',()=>{
  const {flight:f,tick}=flightAt('ocean')
  tick(104)
  assert(f.profile.length<=151)
  assert(f.checkpoint)
  const near=f.checkpoint.pos.clone().addScaledVector(f.checkpoint.vel,3)
  const grid=f.obstacles=new ObstaclesGrid()
  grid.segment([near.x-12,near.y,near.z],[near.x+12,near.y,near.z],.08)
  f.position.y=1
  tick(.1)
  assert(f.failed)
  assert.equal(f.checkpoint,undefined)
  assert.equal(f.profile.at(-1)?.alt,1)
  assert.equal(f.profile.at(-1)?.surface,0)
  assert(f.profile.length<=151)
})
