import test from 'node:test'
import assert from 'node:assert/strict'
import {Flight,NEUTRAL,STEP} from '../src/sim/flight'
import {Weather} from '../src/sim/weather'
import {PassengerApproach} from '../src/player/passenger'
import {terrainFixture} from './fixtures'

const terrain=terrainFixture()
test('PassengerApproach resets the turn warning on leaving the cabin and gives a fresh delay on re-entry',()=>{
  const w=new Weather()
  const f=new Flight(terrain),advice=new PassengerApproach()
  f.reset('approach')
  const advance=(seconds:number)=>{
    for(let i=0;i<seconds/STEP;i++)f.step(NEUTRAL,STEP,w)
  }
  assert.equal(advice.update(f,true),'notice')
  advance(4.9)
  assert.equal(advice.update(f,true),undefined)
  assert.equal(f.mode,'cruise')
  assert.equal(advice.update(f,false),undefined)
  advance(2)
  assert.equal(advice.update(f,true),'notice')
  advance(5.4)
  assert.equal(advice.update(f,true),'turn')
  assert.ok(!f.failed)
})
test('an outbound passenger, a hover or an active route cannot start a sightseeing turn',()=>{
  const f=new Flight(terrain),advice=new PassengerApproach()
  f.reset('approach')
  f.holdHeading+=Math.PI
  assert.equal(advice.update(f,true),undefined)
  for(const mode of ['route','hover','manual'] as const){
    f.setMode(mode)
    assert.equal(advice.update(f,true),undefined)
  }
})
