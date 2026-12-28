import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {Relief,SAMPLES,TILE_SIZE,reliefKey} from '../src/world/relief'
import {GRIDS,HELIPORT} from '../src/world/terrain'

const root='public/geo/detail/aoga'

test('every half-metre elevation boundary agrees at every vertex',()=>{
  const relief=new Relief(GRIDS.aoga)
  const index=JSON.parse(readFileSync(root+'.json','utf8')) as [number,number][]
  for(const [i,j] of index)relief.set(reliefKey(i,j),
    gunzipSync(readFileSync(root+'-'+i+'-'+j+'.bin')))
  let edges=0
  for(const [i,j] of index){
    const tile=relief.data.get(reliefKey(i,j))!
    const east=relief.data.get(reliefKey(i+1,j))
    const south=relief.data.get(reliefKey(i,j+1))
    if(east){
      for(let k=0;k<SAMPLES;k++)assert.equal(tile[k*SAMPLES+SAMPLES-1],east[k*SAMPLES])
      edges++
    }
    if(south){
      for(let k=0;k<SAMPLES;k++)assert.equal(tile[(SAMPLES-1)*SAMPLES+k],south[k])
      edges++
    }
  }
  assert.ok(edges>=28)
  for(let i=-19;i<20;i++)for(let j=-29;j<30;j++)assert.equal(relief.at(HELIPORT.x+i,HELIPORT.z+j),0)
  assert.equal(relief.at(0,16000),0)
})
test('the contact surface follows the two fine mesh triangle planes',()=>{
  const relief=new Relief(GRIDS.aoga)
  assert.throws(()=>relief.set(0,new Uint8Array(5)))
  const heights=new Uint8Array(SAMPLES**2).fill(128)
  heights[SAMPLES]=160
  heights[1]=112
  heights[SAMPLES+1]=192
  relief.set(reliefKey(1,1),heights)
  const x=relief.spec.x+TILE_SIZE,z=relief.spec.z+TILE_SIZE
  assert.equal(relief.at(x,z),0)
  assert.equal(relief.at(x+.5,z+.5),10)
  assert.equal(relief.at(x+.125,z+.125),.46875)
  assert.equal(relief.at(x+.375,z+.375),5.46875)
})
