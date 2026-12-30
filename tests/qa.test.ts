import test from 'node:test'
import assert from 'node:assert/strict'
import {GRIDS} from '../src/world/terrain'
import {TILE_SIZE} from '../src/world/relief'
import {isTouch,siteOutput} from '../scripts/qa/checks'
import {terrainView} from '../scripts/qa/terrain-view'

test('QA device names are explicit',()=>{
  assert(!isTouch('desktop'))
  assert(isTouch('touch'))
  assert.throws(()=>isTouch('phone'))
})

test('QA reports stay separate across ports and base paths',()=>{
  const site=new URL('http://localhost:5189/flight/')
  const first=siteOutput(site,'pages')
  assert.equal(first,siteOutput(site.href,'pages'))
  assert.notEqual(first,siteOutput('http://localhost:5189/another/','pages'))
  assert.notEqual(first,siteOutput('http://localhost:5190/flight/','pages'))
  assert.notEqual(first,siteOutput(site,'mobile'))
})

test('terrain probes reject stale and disabled layers under the camera',()=>{
  const grid=GRIDS.aoga
  const eye={x:grid.x+TILE_SIZE,z:grid.z+3}
  const layer=(x:number,z:number,enabled:number)=>({value:{x,y:z,z:enabled}})
  const slots:Record<string,ReturnType<typeof layer>>={}
  for(const prefix of ['uGrid','uArea']){
    for(let i=0;i<4;i++)slots[prefix+i]=layer(eye.x,grid.z,0)
  }
  slots.uGrid0=layer(grid.x,grid.z,1)
  slots.uArea0=layer(eye.x,grid.z,.5)
  const partial=terrainView(grid,slots,eye)
  assert.equal(partial.target,'aoga-1-0')
  assert.deepEqual(partial.grids,['aoga-0-0'])
  assert.equal(partial.hasGrid,false)
  assert.equal(partial.hasImage,true)
  slots.uGrid1=layer(eye.x,grid.z,1)
  assert(terrainView(grid,slots,eye).hasGrid)
  assert.equal(terrainView(grid,slots,{x:grid.x-1,z:grid.z}).target,null)
})
