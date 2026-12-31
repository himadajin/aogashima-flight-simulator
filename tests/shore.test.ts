import {test} from 'node:test'
import assert from 'node:assert/strict'
import {shore} from '../src/world/shore'
import {terrainFixture} from './fixtures'
import {anchors,near,Rocks,ROCK,ROCKS,TRAVEL,type Chunk} from '../src/scenery/rocks'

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

const maps=(['aoga','hachi'] as const).map(id=>{
  const blocks=new Map<number,Chunk>()
  let seed=62871
  const rng=()=>(seed=(seed*48271)%2147483647)/2147483647
  anchors(surfaces[id],blocks,shore(surfaces[id]),rng)
  return blocks
})
const coast=[...maps[0].values(),...maps[1].values()]
type Eye={x:number;y:number;z:number}
const vanishes=(quality:number)=>660+510*quality

/** Every rock the coast would draw without leaving any block out. */
function complete(blocks:Chunk[],p:Eye){
  const distance=(b:Chunk)=>(p.x-b.x)**2+p.y*p.y+(p.z-b.z)**2
  const rocks:number[]=[]
  for(const b of blocks.filter(b=>distance(b)<1670**2).sort((a,b)=>distance(a)-distance(b)))
    if(rocks.length+b.rocks.length<=ROCKS*ROCK&&distance(b)<1370**2)rocks.push(...b.rocks)
  return Float32Array.from(rocks)
}
/** Attributes of the rocks that have not vanished, in drawing order. */
function visible(data:Float32Array,eye:Eye,quality:number){
  const result:number[][]=[]
  for(let i=0;i<data.length;i+=ROCK)
    if(Math.hypot(data[i]-eye.x,data[i+1]-eye.y,data[i+2]-eye.z)<vanishes(quality))result.push([...data.subarray(i,i+ROCK)])
  return result
}
const drawn=(rocks:Rocks)=>rocks.data.subarray(0,rocks.count*ROCK)
/** A block with rocks at the given distances to the east of the origin. */
function block(x:number,distances:number[]):Chunk{
  return {x,z:0,mist:[],rocks:distances.flatMap((d,i)=>[d,0,0,1,1,1,0,i/16]),
    low:[Math.min(...distances),0,0],high:[Math.max(...distances),0,0]}
}
const origin={x:0,y:0,z:0}

test('rock bounds contain every origin in the block',()=>{
  for(const {rocks,low,high} of coast)for(let i=0;i<rocks.length;i+=ROCK)for(let k=0;k<3;k++)
    assert.ok(rocks[i+k]>=low[k]&&rocks[i+k]<=high[k])
})

test('leaving out distant blocks keeps every visible rock along the coast and back',()=>{
  const rocks=new Rocks()
  let all=0,kept=0
  const route=Array.from({length:60},(_,i)=>({x:120-i*24,y:401-i*5,z:-1470+i*25}))
  for(const quality of [.08,.275,.53,1])for(const p of [...route,...route.toReversed()]){
    rocks.select(near(coast,p,1670),p,quality)
    const before=complete(coast,p)
    all+=before.length/ROCK
    kept+=rocks.count
    // The camera drifts this far before the next selection.
    for(const [x,y,z] of [[0,0,0],[23.9,0,0],[-23.9,0,0],[0,0,23.9],[0,0,-23.9],[0,-23.9,0]]){
      const eye={x:p.x+x,y:p.y+y,z:p.z+z}
      assert.deepEqual(visible(drawn(rocks),eye,quality),visible(before,eye,quality))
    }
  }
  assert.ok(kept<all*.8,`${kept} of ${all}`)
})

test('a block is left out only beyond the vanishing distance, camera travel and rounding',()=>{
  const rocks=new Rocks(),limit=vanishes(.5)+TRAVEL
  for(const [distance,count] of [[limit-.1,2],[limit+.9,2],[limit+1.1,0],[limit+.9,2]]){
    rocks.select(near([block(1000,[distance,distance+90])],origin,1670),origin,.5)
    assert.equal(rocks.count,count,String(distance))
  }
})

test('a higher quality restores rocks without moving the camera',()=>{
  const p={x:120,y:401,z:-1470},rocks=new Rocks()
  rocks.select(near(coast,p,1670),p,.08)
  const low=rocks.count
  const eye={x:p.x-13,y:p.y-9,z:p.z+17}
  for(const quality of [.275,.53,1]){
    assert.equal(rocks.refresh(quality),true)
    assert.equal(rocks.refresh(quality),false)
    assert.deepEqual(visible(drawn(rocks),eye,quality),visible(complete(coast,p),eye,quality))
  }
  assert.ok(rocks.count>low)
  assert.equal(rocks.refresh(.08),false)
})

test('hidden rocks keep their share of the capacity',()=>{
  const many=(d:number,n:number)=>Array.from({length:n},()=>d)
  // The middle block is hidden at a low quality. Its share of the capacity
  // still excludes the farther block whose rocks are within sight.
  const blocks=[block(100,many(100,ROCKS-10)),block(900,many(1100,10)),block(1000,many(600,1))]
  const rocks=new Rocks()
  rocks.select(near(blocks,origin,1670),origin,.1)
  assert.equal(rocks.count,ROCKS-10)
  assert.deepEqual(visible(drawn(rocks),origin,.1),visible(complete(blocks,origin),origin,.1))
  assert.equal(rocks.refresh(1),true)
  assert.deepEqual(drawn(rocks),complete(blocks,origin))
  assert.equal(rocks.count,ROCKS)
})
