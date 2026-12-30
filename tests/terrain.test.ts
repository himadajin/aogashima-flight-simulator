import {test} from 'node:test'
import assert from 'node:assert/strict'
import {terrainFixture} from './fixtures'
import {decodeHeights,GRIDS, HELIPORT} from '../src/world/terrain'
const world=terrainFixture()
test('base terrain matches summit samples and the channel stays below sea level',()=>{
  // Rounded regression samples of the baked Tokyo grids, in simulator metres.
  for(const [site,x,z,elevation] of [
    ['Aogashima rim',-163,-189,421],
    ['Hachijo Fuji',188,-75588,857],
    ['Hachijo Kojima summit',-6732,-74172,616],
  ] as const){
    assert.ok(Math.abs(world.height(x,z)-elevation)<1,site)
  }
  assert.ok(world.height(0,-32000)<0,'open water between the islands')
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

test('pier decks meet the height query even at their seaward edge',()=>{
  for(const [x,z,y] of [[-285.7,1091.8,2.90],[-181.2,1219.4,2.97]]){
    assert.ok(Math.abs(world.height(x,z)-y)<.01)
    assert.ok(world.height(x-8,z+11)<0)
  }
})

test('surveyed outcrops keep their flanks outside the wave breakers',()=>{
  assert.ok(world.height(-99,1103)>10)
  assert.ok(world.height(-99,1101)>8)
  assert.ok(world.height(-101,1103)>7)
  assert.ok(world.height(-73,1161)>9)
})
