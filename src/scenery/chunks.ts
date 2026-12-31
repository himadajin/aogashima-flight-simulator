import type {InstancedInterleavedBuffer} from 'three'
import type {Relief} from '../world/relief'

/** Floats per plant: x, y, z, height, shape, relief. */
export const STRIDE=6
// A separate upload has a fixed cost, so bridge short unchanged runs, and send
// one span when the changes are scattered.
const BRIDGE=4096,MAX_RANGES=8

/** The version changes with the data. The revision only records which state of
 * the relief the roots were last checked against. */
export interface Chunk {data:Float32Array;revision:number;version:number}

export function updateRelief(chunk:Chunk,relief:Relief){
  if(chunk.revision===relief.revision)return
  const {data}=chunk
  let changed=false
  for(let i=0;i<data.length;i+=STRIDE){
    const y=Math.fround(relief.at(data[i],data[i+2]))
    if(data[i+5]===y)continue
    data[i+5]=y
    changed=true
  }
  if(changed)chunk.version++
  chunk.revision=relief.revision
}

interface Slot {chunk:Chunk;start:number;version:number}

/** Packs chunks into an instance buffer from the start, leaving alone those
 * that are already in place. Call begin, push for each chunk, then finish. */
export class ChunkPacker {
  private slots:Slot[]=[]
  private previous:Slot[]=[]
  private cursor=0
  private size=0
  private readonly dirty:{start:number;count:number}[]=[]
  constructor(private readonly attr:InstancedInterleavedBuffer){
    // Three clears the ranges after a partial upload but not after creating
    // the buffer, which also happens when a lost context is restored.
    attr.onUpload(()=>attr.clearUpdateRanges())
  }
  begin(){
    [this.slots,this.previous]=[this.previous,this.slots]
    this.slots.length=this.cursor=this.size=this.dirty.length=0
  }
  fits(chunk:Chunk){
    return this.size+chunk.data.length<=this.attr.array.length
  }
  push(chunk:Chunk){
    const {previous,dirty,size:start}=this,{data,version}=chunk
    while(this.cursor<previous.length&&previous[this.cursor].start<start)this.cursor++
    const old=previous[this.cursor]
    if(old?.start!==start||old.chunk!==chunk||old.version!==version){
      this.attr.array.set(data,start)
      const last=dirty.at(-1)
      if(last&&last.start+last.count===start)last.count+=data.length
      else dirty.push({start,count:data.length})
    }
    this.slots.push({chunk,start,version})
    this.size+=data.length
  }
  /** Returns the number of floats in use. */
  finish(){
    const {attr,dirty}=this
    if(dirty.length){
      // Ranges still on the attribute have not been drawn and sent yet. Nothing
      // past the current end is needed, as chunks placed there are new again.
      const unsent=attr.updateRanges.filter(r=>r.start<this.size)
        .map(({start,count})=>({start,count:Math.min(count,this.size-start)}))
      const ranges=[...unsent,...dirty].sort((a,b)=>a.start-b.start)
      const merged=[{...ranges[0]}]
      for(const {start,count} of ranges){
        const last=merged.at(-1)!
        if(start<=last.start+last.count+BRIDGE)last.count=Math.max(last.count,start+count-last.start)
        else merged.push({start,count})
      }
      const end=merged.at(-1)!
      if(merged.length>MAX_RANGES)merged.splice(0,merged.length,{start:merged[0].start,count:end.start+end.count-merged[0].start})
      attr.clearUpdateRanges()
      for(const {start,count} of merged)attr.addUpdateRange(start,count)
      attr.needsUpdate=true
    }
    return this.size
  }
}
