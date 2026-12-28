import {test} from 'node:test'
import assert from 'node:assert/strict'
import {terrainFixture} from './fixtures'
import {decodeHeights,GRIDS, HELIPORT} from '../src/world/terrain'
const world=terrainFixture()
test('Tokyo survey landmarks in metres',()=>{
  assert.ok(Math.abs(world.height(-163,-189)-421)<1)
  assert.ok(Math.abs(world.height(188,-75588)-857)<1)
  assert.ok(world.height(0,-32000)<0)
  assert.ok(Math.abs(world.height(-6732,-74172)-616)<1)
})
test('pad and collision surface agree within 5 cm',()=>{
  const {x,z,y}=HELIPORT
  for(let dz=-10;dz<=10;dz+=.5)
    for(let dx=-10;dx<=10;dx+=.5)
      assert.ok(Math.abs(world.height(x+dx,z+dz)-y)<.05)
})
test('a truncated height grid is rejected before use',()=>{
  assert.throws(()=>decodeHeights(GRIDS.aoga,new ArrayBuffer(200)))
})
