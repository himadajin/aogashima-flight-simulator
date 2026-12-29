import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {Relief,TILE_SIZE,reliefKey} from '../src/world/relief'
import {GRIDS,HELIPORT,AIRPORT} from '../src/world/terrain'

for(const id of ['aoga','hachi'] as const)test(id+' elevation boundaries agree at every vertex',()=>{
  const root='public/geo/detail/'+id
  const relief=new Relief(GRIDS[id])
  const n=relief.samples
  assert.equal(n,id==='aoga'?1537:385)
  const index=JSON.parse(readFileSync(root+'.json','utf8')) as [number,number][]
  for(const [i,j] of index)relief.set(reliefKey(i,j),
    gunzipSync(readFileSync(root+'-'+i+'-'+j+'.bin')))
  let edges=0
  for(const [i,j] of index){
    const tile=relief.data.get(reliefKey(i,j))!
    const east=relief.data.get(reliefKey(i+1,j))
    const south=relief.data.get(reliefKey(i,j+1))
    if(east){
      for(let k=0;k<n;k++)assert.equal(tile[k*n+n-1],east[k*n])
      edges++
    }
    if(south){
      for(let k=0;k<n;k++)assert.equal(tile[(n-1)*n+k],south[k])
      edges++
    }
  }
  assert.ok(edges>=(id==='aoga'?28:260))
  const pad=id==='aoga'?HELIPORT:AIRPORT
  for(let i=-19;i<20;i++)for(let j=-29;j<30;j++)assert.equal(relief.at(pad.x+i,pad.z+j),0)
  assert.equal(relief.at(0,16000),0)
})
for(const id of ['aoga','hachi'] as const)test(id+' contact follows both fine mesh triangles',()=>{
  const relief=new Relief(GRIDS[id])
  const n=relief.samples,d=relief.spacing
  assert.throws(()=>relief.set(0,new Uint8Array(5)))
  const heights=new Uint8Array(n**2).fill(128)
  heights[n]=160
  heights[1]=112
  heights[n+1]=192
  relief.set(reliefKey(1,1),heights)
  const x=relief.spec.x+TILE_SIZE,z=relief.spec.z+TILE_SIZE
  assert.equal(relief.at(x,z),0)
  assert.equal(relief.at(x+d,z+d),10)
  assert.equal(relief.at(x+d*.25,z+d*.25),.46875)
  assert.equal(relief.at(x+d*.75,z+d*.75),5.46875)
})
