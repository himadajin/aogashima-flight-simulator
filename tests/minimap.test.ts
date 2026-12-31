import assert from 'node:assert/strict'
import test from 'node:test'
import {minimapRange} from '../src/ui/minimap'
import {DESTINATIONS,GRIDS} from '../src/world/terrain'

const centres=Object.values(GRIDS).map(g=>[g.x+(g.cols-1)*g.step/2,g.z+(g.rows-1)*g.step/2])
test('the minimap shows close terrain at both landing points',()=>{
  for(const {x,z} of Object.values(DESTINATIONS))assert.ok(minimapRange(x,z)<4000)
})
test('the nearest island stays inside the minimap and the scale never jumps',()=>{
  for(let z=-90000,last=minimapRange(3000,z);z<20000;z+=50){
    const range=minimapRange(3000,z)
    assert.ok(Math.min(...centres.map(c=>Math.hypot(c[0]-3000,c[1]-z)))<range)
    assert.ok(Math.abs(range-last)<=61)
    last=range
  }
})
