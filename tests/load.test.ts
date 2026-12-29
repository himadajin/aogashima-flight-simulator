import assert from 'node:assert/strict'
import test from 'node:test'
import {Flight,NEUTRAL,STEP} from '../src/sim/flight'
import {FULL_CABIN,FUEL,cabinLoad,pitchArm,rollArm,STANDARD_SEATS,standardSeats} from '../src/sim/load'
import {AW139} from '../src/sim/airframe'
import {Weather} from '../src/sim/weather'
import {parseOptions} from '../src/player/options'
import {terrainFixture} from './fixtures'

const terrain=terrainFixture()
function fly(seats:number,fuel=FUEL.standard){
  const f=new Flight(terrain)
  const w=new Weather({windSpeed:0})
  f.seats=seats
  f.initialFuel=fuel
  f.reset('aoga')
  const tick=(seconds:number,lift=0)=>{
    const input={...NEUTRAL,lift}
    for(let i=0;i<Math.round(seconds/STEP);i++){
      w.update(STEP,f.position.x,f.position.y,f.position.z)
      f.step(input,STEP,w)
    }
  }
  tick(8)
  const [front,left,right]=f.compression
  tick(5,.75)
  assert(!f.grounded&&!f.failed)
  return {front,left,right,f}
}
test('all 512 seat choices give finite balanced arms and expected mass',()=>{
  for(let i=0;i<=FULL_CABIN;i++){
    const load=cabinLoad(i)
    assert.equal(load.count,i.toString(2).replaceAll('0','').length)
    assert.equal(load.kg,82*load.count)
    for(const fuel of [FUEL.min,FUEL.max]){
      const mass=AW139.emptyKg+fuel+load.kg
      assert(Math.abs(rollArm(i,mass))<.032)
      assert(Math.abs(pitchArm(i,fuel,mass))<.09)
    }
  }
  assert.equal(pitchArm(STANDARD_SEATS,FUEL.standard,5560),0)
  assert.equal(rollArm(STANDARD_SEATS,5560),0)
})
test('moving the same three passengers across the aisle reverses trim and spring loads',()=>{
  const a=fly(0b001001001),b=fly(0b100100100)
  assert(Math.abs(a.f.mass-b.f.mass)<.001)
  assert(a.f.bank<-.001&&b.f.bank>.001)
  assert(a.left-a.right>.002&&b.right-b.left>.002)
  assert(Math.abs(a.left-b.right)<.0001)
})
test('sitting forward loads the nose wheel and changes climb attitude',()=>{
  const a=fly(0b000000111),b=fly(0b111000000)
  assert(a.front>b.front+.001)
  assert(a.f.pitch<0&&b.f.pitch>0)
})
test('fuel influences power and suspension without ending a flight',()=>{
  const a=fly(STANDARD_SEATS,FUEL.min),b=fly(STANDARD_SEATS,FUEL.max)
  assert(b.f.mass-a.f.mass>999)
  assert(b.f.torque>a.f.torque)
  assert(b.left>a.left)
  a.f.fuel=80
  a.f.step(NEUTRAL,STEP,new Weather())
  assert.equal(a.f.fuel,80)
  assert(a.f.engine)
  b.f.reset('hachi')
  assert.equal(b.f.fuel,FUEL.max)
})
test('the previous passenger count migrates and corrupt settings stay playable',()=>{
  const old=parseOptions('{"passengers":8,"departure":"aoga"}')
  assert.equal(old.seats,standardSeats(8))
  const p=parseOptions('{"passengers":2,"seats":292,"fuel":860}')
  assert.equal(p.seats,292)
  assert.equal(p.fuel,860)
  const damaged=parseOptions('{"seats":512,"fuel":-16,"departure":["aoga"],"weather":{"sky":["rain"]}}')
  assert.equal(damaged.seats,STANDARD_SEATS)
  assert.equal(damaged.fuel,FUEL.min)
  assert.equal(damaged.departure,'ocean')
  assert.equal(typeof damaged.weather.sky,'string')
})
