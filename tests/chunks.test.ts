import {test} from 'node:test'
import assert from 'node:assert/strict'
import {InstancedInterleavedBuffer} from 'three'
import {ChunkPacker,STRIDE,updateRelief,type Chunk} from '../src/scenery/chunks'
import {Relief,TILE_SIZE,reliefKey} from '../src/world/relief'
import {GRIDS} from '../src/world/terrain'

const chunk=(plants:number,value:number):Chunk=>
  ({data:new Float32Array(plants*STRIDE).fill(value),revision:-1,version:0})
const attribute=(plants:number)=>new InstancedInterleavedBuffer(new Float32Array(plants*STRIDE),STRIDE)

/** Uploads like WebGLAttributes in three, including its handling of ranges. */
class Gpu {
  data?:Float32Array
  version=0
  floats=0
  calls=0
  constructor(readonly attr:InstancedInterleavedBuffer){}
  draw(){
    const {attr}=this,source=attr.array as Float32Array
    if(!this.data)this.data=source.slice()
    else if(this.version<attr.version){
      const ranges=attr.updateRanges.length?[...attr.updateRanges]:[{start:0,count:source.length}]
      for(const {start,count} of ranges){
        this.data.set(source.subarray(start,start+count),start)
        this.floats+=count
        this.calls++
      }
      attr.clearUpdateRanges()
    }else return
    this.version=attr.version
    attr.onUploadCallback()
  }
  lose(){this.data=undefined}
}
function pack(packer:ChunkPacker,chunks:Chunk[]){
  packer.begin()
  for(const c of chunks){
    if(!packer.fits(c))break
    packer.push(c)
  }
  return packer.finish()
}
function setup(plants=20000){
  const attr=attribute(plants),packer=new ChunkPacker(attr),gpu=new Gpu(attr)
  const check=(chunks:Chunk[],size:number)=>{
    const expected=chunks.flatMap(c=>[...c.data])
    assert.equal(size,expected.length)
    assert.deepEqual(gpu.data!.slice(0,size),new Float32Array(expected))
  }
  return {attr,packer,gpu,check}
}

test('only the changed part of the plant buffer is sent',()=>{
  const {attr,packer,gpu,check}=setup()
  const [a,b,c,d]=[1,2,3,4].map(v=>chunk(1000,v))
  pack(packer,[a,b,c])
  gpu.draw()
  assert.equal(attr.updateRanges.length,0)
  const {version}=attr
  assert.equal(pack(packer,[a,b,c]),3000*STRIDE)
  assert.equal(attr.version,version)
  let size=pack(packer,[a,d,c])
  assert.deepEqual(attr.updateRanges,[{start:1000*STRIDE,count:1000*STRIDE}])
  gpu.draw()
  check([a,d,c],size)
  // A chunk that returns after the list shrank is written again.
  pack(packer,[a])
  size=pack(packer,[a,d])
  gpu.draw()
  check([a,d],size)
})

test('changes made between draws are all sent',()=>{
  const {packer,gpu,check}=setup()
  const [a,b,c,d]=[1,2,3,4].map(v=>chunk(1000,v))
  pack(packer,[a,b,c])
  gpu.draw()
  pack(packer,[d,b,c])
  pack(packer,[d,b,a])
  const size=pack(packer,[d,b,a])
  gpu.draw()
  check([d,b,a],size)
  assert.equal(gpu.calls,2)
  assert.equal(gpu.floats,2000*STRIDE)
})

test('a lost context receives the whole buffer again',()=>{
  const {attr,packer,gpu,check}=setup()
  const [a,b,c]=[1,2,3].map(v=>chunk(1000,v))
  pack(packer,[a,b])
  gpu.draw()
  gpu.lose()
  pack(packer,[a,c])
  gpu.draw()
  check([a,c],2000*STRIDE)
  assert.equal(attr.updateRanges.length,0)
})

test('a rebuilt chunk and a height correction are detected in place',()=>{
  const {attr,packer,gpu,check}=setup()
  const relief=new Relief(GRIDS.aoga)
  const {spec}=relief,x=spec.x+TILE_SIZE+3,z=spec.z+TILE_SIZE+3
  const plant=()=>({data:new Float32Array([x,1,z,2,3,0]),revision:-1,version:0})
  const a=plant()
  updateRelief(a,relief)
  pack(packer,[a])
  gpu.draw()
  // Another tile leaves these roots unchanged.
  relief.set(0,new Uint8Array(relief.samples**2).fill(128))
  updateRelief(a,relief)
  assert.equal(a.version,0)
  // The shadow pass can correct the chunk before the main view repacks it.
  relief.set(reliefKey(1,1),new Uint8Array(relief.samples**2).fill(192))
  updateRelief(a,relief)
  assert.equal(a.data[5],10)
  assert.equal(a.version,1)
  pack(packer,[a])
  gpu.draw()
  check([a],STRIDE)
  relief.drop(reliefKey(1,1))
  updateRelief(a,relief)
  pack(packer,[a])
  gpu.draw()
  check([a],STRIDE)
  assert.equal(a.data[5],0)
  const {version}=attr
  pack(packer,[plant()])
  assert.ok(attr.version>version)
})

test('scattered changes are sent as one span',()=>{
  const {attr,packer,gpu,check}=setup()
  const old=Array.from({length:20},(_,i)=>chunk(900,i+1))
  pack(packer,old)
  gpu.draw()
  const mixed=old.map((c,i)=>i%2?chunk(900,i+50):c)
  pack(packer,mixed)
  assert.deepEqual(attr.updateRanges,[{start:900*STRIDE,count:19*900*STRIDE}])
  gpu.draw()
  check(mixed,18000*STRIDE)
})

test('any sequence of selections and draws matches a full upload',()=>{
  const {packer,gpu,check}=setup(6000)
  let seed=7
  const next=(n:number)=>(seed=(seed*16807)%2147483647)%n
  const pool=Array.from({length:14},(_,i)=>chunk(200+next(900),i+1))
  let list=pool.slice(0,6)
  for(let i=0;i<600;i++){
    const action=next(6)
    if(action===0)list=pool.filter(()=>next(2))
    if(action===1&&list.length>1)[list[0],list[1]]=[list[1],list[0]]
    if(action===2){
      const c=pool[next(pool.length)]
      c.data.fill(i+100)
      c.version++
    }
    if(action===3){
      const k=next(pool.length),c=chunk(pool[k].data.length/STRIDE,i+100)
      list=list.map(v=>v===pool[k]?c:v)
      pool[k]=c
    }
    if(action===4)gpu.lose()
    const size=pack(packer,list)
    if(!next(3))continue
    gpu.draw()
    let used=0
    const packed=[]
    for(const c of list){
      if(used+c.data.length>6000*STRIDE)break
      used+=c.data.length
      packed.push(c)
    }
    check(packed,size)
  }
})
