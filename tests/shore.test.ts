import {test} from 'node:test'
import assert from 'node:assert/strict'
import {shore} from '../src/world/shore'
import {terrainFixture} from './fixtures'

const surfaces=terrainFixture()
for(const id of ['aoga','hachi'] as const)test(id+' surf follows the interpolated sea-level contour',()=>{
  const field=surfaces[id]
  const edges=shore(field)
  assert.ok(edges.length>3000)
  for(const {x,z,nx,nz,steep} of edges){
    assert.ok(Math.abs(field.baseAt(x,z))<.001)
    assert.ok(steep>=0&&steep<=1)
    assert.ok(Math.abs(Math.hypot(nx,nz)-1)<.00001)
    assert.ok(x<=-308||x>=-82||z<=978||z>=1245)
  }
})
