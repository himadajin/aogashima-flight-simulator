import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {Weather} from '../src/sim/weather'
import {Flight,NEUTRAL,STEP} from '../src/sim/flight'
import {waterline} from '../src/sim/ocean'
import {Vessel,MaritimeTraffic} from '../src/world/vessels'
import {ObstaclesGrid} from '../src/world/obstacles'
import {terrainFixture} from './fixtures'

const terrain=terrainFixture()
test('downwash depresses an otherwise undisturbed swell and tapers off above it',()=>{
  const w=new Weather({windSpeed:10})
  const x=51,z=-6807,rotor=new Vector3(x,5,z)
  const level=waterline(w,x,z)
  assert.ok(level-waterline(w,x,z,rotor,1)>.50)
  assert.equal(level,waterline(w,x,z,rotor,0))
  rotor.y=60
  assert.equal(level,waterline(w,x,z,rotor,1))
})
test('the wave crest can strike the fuselage above mean sea level',()=>{
  const w=new Weather({windSpeed:20,windFrom:90})
  const f=new Flight(terrain)
  f.reset('ocean')
  f.position.y=1.85
  let found=false
  for(let i=0;i<4000;i++){
    w.elapsed=i*.04
    if(waterline(w,f.position.x,f.position.z,f.position,1)>1.26){found=true;break}
  }
  assert.ok(found)
  f.step(NEUTRAL,STEP,w)
  assert.equal(f.failed,'water')
})
test('a moving mast and cabin follow the visible ship in all four quadrants',()=>{
  const w=new Weather({windSpeed:18})
  const traffic=new MaritimeTraffic(new ObstaclesGrid())
  for(const elapsed of [625,2630,4590,6710]){
    w.elapsed=elapsed
    traffic.advance(w)
    const v=traffic.ferry
    const mast=new Vector3(0,20,-11.67).applyQuaternion(v.rotation).add(v.position)
    const deck=new Vector3(2,8,4).applyQuaternion(v.rotation).add(v.position)
    const empty=new Vector3(18,8,4).applyQuaternion(v.rotation).add(v.position)
    assert.ok(traffic.disc(mast,new Vector3(0,1,0),6.9))
    assert.ok(traffic.hits(deck.x,deck.y,deck.z,1))
    assert.ok(!traffic.hits(empty.x,empty.y,empty.z,1))
  }
})
test('both vessels stay in deep water throughout their continuous tracks',()=>{
  const w=new Weather()
  for(const v of [new Vessel(true),new Vessel(false)]){
    for(let i=0;i<8200;i+=2){
      w.elapsed=i
      v.update(w)
      assert.ok(terrain.height(v.position.x,v.position.z)<-16)
    }
  }
})
