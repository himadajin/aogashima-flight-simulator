import test from 'node:test'
import assert from 'node:assert/strict'
import {inflateSync} from 'node:zlib'
import {GRIDS} from '../src/world/terrain'
import {TILE_SIZE} from '../src/world/relief'
import {isTouch,siteOutput} from '../scripts/qa/checks'
import {difference,fromWebGL,highlight,judge,png,TOLERANCE,type Picture} from '../scripts/qa/pixels'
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

const picture=(...data:number[]):Picture=>({width:data.length/3,height:1,data:Uint8Array.from(data)})

test('image comparison allows the baseline spread plus the tolerance',()=>{
  const before=picture(10,10,10,200,200,200),repeat=picture(10,13,10,200,200,200)
  const shifted=(n:number)=>picture(10,10,10,200,200,200-n)
  const edge=judge(before,repeat,shifted(3+TOLERANCE))
  assert.deepEqual(edge,{baseline:3,limit:3+TOLERANCE,max:3+TOLERANCE,changed:.5,pass:true})
  assert.equal(judge(before,repeat,shifted(4+TOLERANCE)).pass,false)
  assert.deepEqual(difference(before,before),{max:0,changed:0})
  assert.deepEqual([...highlight(before,shifted(3),32).data],[0,0,0,0,0,96])
})

test('image comparison rejects different sizes',()=>{
  const tall:Picture={width:1,height:2,data:new Uint8Array(6)}
  assert.throws(()=>difference(picture(0,0,0,0,0,0),tall),/2x1 and 1x2/)
  assert.throws(()=>fromWebGL(new Uint8Array(4),2,1))
})

test('WebGL pixels are flipped and saved without loss',()=>{
  const flipped=fromWebGL(Uint8Array.of(1,2,3,255,4,5,6,255),1,2)
  assert.deepEqual([...flipped.data],[4,5,6,1,2,3])
  const file=png(flipped)
  assert.equal(file.readUInt32BE(16),1)
  assert.equal(file.readUInt32BE(20),2)
  const length=file.readUInt32BE(33)
  assert.deepEqual([...inflateSync(file.subarray(41,41+length))],[0,4,5,6,0,1,2,3])
})
