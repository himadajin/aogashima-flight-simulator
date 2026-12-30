import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {AIRPORT,AIRPORT_ORIGIN,GRIDS,HELIPORT,decodeHeights,islandAt,type Island} from '../src/world/terrain'
import sectors from '../scripts/qa/fixtures/aoga-sectors.json' with {type:'json'}
import {AIRPORT_MODELS} from '../src/world/city'

test('the island boundary is over water between the two terrain grids',()=>{
  const {aoga,hachi}=GRIDS
  assert.equal(islandAt(hachi.z+(hachi.rows-1)*hachi.step),'hachi')
  assert.equal(islandAt(aoga.z),'aoga')
  assert.equal(islandAt(AIRPORT.z),'hachi')
  assert.equal(islandAt(HELIPORT.z),'aoga')
})

test('airfield lights use the inverse transforms of the model and terrain masks',()=>{
  const shader=readFileSync('src/graphics/glsl/shade.glsl','utf8')
  const transforms=[...shader.matchAll(/mat2\(([^)]+)\)\s*\*\s*\(p\.xz\s*-\s*vec2\(([^)]+)\)/g)]
  for(const site of [AIRPORT_ORIGIN,HELIPORT]){
    const transform=transforms.find(([, ,offset])=>{
      const [x,z]=offset.split(',').map(Number)
      return x===site.x&&z===site.z
    })
    assert.ok(transform,'no light transform at '+site.x+', '+site.z)
    const angle=site.bearing*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
    const rotation=transform[1].split(',').map(Number)
    // The GLSL constants are rounded to four or five decimal places.
    for(const [i,n] of [c,-s,s,c].entries())assert.ok(Math.abs(rotation[i]-n)<.00005)
  }
})

// Vertex averages in metres, rounded to the nearest metre. These anchors
// check the identity of special models even when the parcel count is unchanged.
type Anchor=[index:number,east:number,south:number]
const airport:Anchor[]=[
  [4405,2179,-73178],[4443,2104,-73162],[4451,2097,-73124],[4489,2098,-73159],
  [5751,2190,-73180],[5768,2080,-73176],[5871,2239,-73205],
]
const anchors:Record<Island,Anchor[]>={
  aoga:[[237,-33,-822],[339,262,-732]],
  hachi:[[2346,4794,-70465],[1487,5068,-69030],[1489,5035,-69028],[5858,1655,-73666],...airport],
}
for(const id of ['aoga','hachi'] as const)test(id+' custom buildings still match the intended PLATEAU footprints',()=>{
  const rows:number[][]=JSON.parse(gunzipSync(readFileSync('public/geo/'+id+'-city.bin')).toString())
  for(const [index,east,south] of anchors[id]){
    const row=rows[index]
    const count=(row.length-2)/2
    let x=0,z=0
    for(let k=2;k<row.length;k+=2){
      x+=row[k]
      z+=row[k+1]
    }
    assert.ok(Math.hypot(x/count/10-east,z/count/10-south)<1,'check footprint '+index)
  }
  if(id==='hachi')assert.deepEqual(AIRPORT_MODELS,new Set(airport.map(([index])=>index)))
})

test('capture sectors cover the baked Aogashima land grid in north-to-south row order',()=>{
  const grid=GRIDS.aoga
  const {step,cols,rows}=grid
  const bytes=gunzipSync(readFileSync('public/geo/aoga.bin'))
  const heights=decodeHeights(grid,Uint8Array.from(bytes).buffer)
  const size=250
  const pad=(n:number)=>String(n).padStart(2,'0')
  let index=0
  for(let z=Math.floor(grid.z/size)*size;z<grid.z+(rows-1)*step;z+=size){
    for(let x=Math.floor(grid.x/size)*size;x<grid.x+(cols-1)*step;x+=size){
      const firstRow=Math.max(0,(z-grid.z)/step),endRow=Math.min(rows-1,(z+size-grid.z)/step)
      const firstCol=Math.max(0,(x-grid.x)/step),endCol=Math.min(cols-1,(x+size-grid.x)/step)
      let peak=0
      for(let r=firstRow;r<endRow;r++){
        for(let c=firstCol;c<endCol;c++){
          peak=Math.max(peak,heights[r*cols+c]/32)
        }
      }
      if(!peak)continue
      const id='A'+pad(x/size+5)+'-'+pad(z/size+10)
      const sector=sectors[index++]
      assert.ok(sector,id)
      assert.deepEqual([sector.id,sector.x,sector.z],[id,x,z])
      // The source peaks are rounded to centimetres, the shipped grid to 1/32 m.
      assert.ok(Math.abs(sector.peak-peak)<=.005+1/64,id)
    }
  }
  assert.equal(index,sectors.length)
})
