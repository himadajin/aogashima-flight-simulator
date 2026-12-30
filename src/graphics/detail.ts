import * as T from 'three'
import {dataURL,fetchBinary,type HeightField} from '../world/terrain'
import {TILE_SIZE as SIDE,reliefKey} from '../world/relief'
import {aerialTexture} from './aerial'

const empty=new T.DataTexture(new Uint8Array([0,0,0,255]),1,1)
empty.needsUpdate=true
interface Tile {
  id:number
  name:string
  x:number
  z:number
  url:string
  texture?:T.Texture
  height?:Uint8Array
  reliefPending?:boolean
  reliefRetry?:number
  reliefUsed?:number
  retry:number
  used:number
  opacity:number
  pending:boolean
}

/** Only the closest four imagery tiles go to the shader. A small overlap in time avoids
 * re-fetching the same tile when hovering on a boundary. The full colour map
 * always remains underneath so a failed or cancelled download never creates a hole. */
export class Detail {
  private readonly slots=Array.from({length:4},()=>({
    texture:{value:empty as T.Texture},region:{value:new T.Vector3(0,0,0)}
  }))
  private readonly grids=Array.from({length:4},()=>({
    id:-1,origin:{value:new T.Vector3(0,0,0)}
  }))
  private readonly bytes:Uint8Array
  private readonly array:T.DataArrayTexture
  readonly uniforms:Record<string,T.IUniform>=Object.fromEntries(this.slots.flatMap((s,i)=>[
    ['uGrid'+i,this.grids[i].origin],
    ['uTile'+i,s.texture],['uArea'+i,s.region]
  ]))
  private readonly tiles=new Map<number,Tile>()
  private readonly resident=new Set<Tile>()
  private last=0
  private retry=0
  private loaded=false
  private readonly activeGrids=new Set<Tile>()
  declare readonly inspection?:{
    status:()=>{pending:boolean;images:number;grids:number}
    finishFade:()=>void
  }
  get spec(){return this.field.spec}
  constructor(readonly field:HeightField){
    // A single sampler for all four residuals leaves room for the colour,
    // surface and shadow maps on WebGL 2 devices with 16 texture units.
    const size=field.relief.samples, layers=4
    this.bytes=new Uint8Array(size*size*layers)
    const a=this.array=new T.DataArrayTexture(this.bytes,size,size,layers)
    a.format=T.RedFormat
    a.minFilter=a.magFilter=T.NearestFilter
    a.unpackAlignment=1
    a.needsUpdate=true
    this.uniforms.uFine={value:a}
    this.uniforms.uReliefRadius={value:field.relief.radius}
    if(import.meta.env.DEV){
      this.inspection={
        status:()=>({
          pending:[...this.tiles.values()].some(t=>t.pending||t.reliefPending),
          images:this.resident.size,grids:this.activeGrids.size,
        }),
        finishFade:()=>{for(const tile of this.resident)tile.opacity=1},
      }
    }
  }
  async index(){
    if(this.loaded||performance.now()<this.retry)return
    this.loaded=true
    try{
      const r=await fetch(dataURL('detail/'+this.spec.id+'.json'))
      if(!r.ok)throw Error('地表索引を読み込めませんでした')
      for(const [i,j] of await r.json() as [number,number][]){
        const id=reliefKey(i,j),name='detail/'+this.spec.id+'-'+i+'-'+j
        this.tiles.set(id,{id,name,x:this.spec.x+i*SIDE,z:this.spec.z+j*SIDE,
          url:dataURL(name+'.webp').href,
          retry:0,pending:false,used:0,opacity:0})
      }
    }catch{
      this.retry=performance.now()+15000
      this.loaded=false
    }
  }
  private async request(tile:Tile,q:number){
    tile.pending=true
    try{
      tile.texture=await aerialTexture(tile.url,q<.36?960:undefined)
      this.resident.add(tile)
    }catch{
      tile.retry=performance.now()+30000
    }finally{tile.pending=false}
  }
  private async requestGrid(tile:Tile){
    tile.reliefPending=true
    try{
      const bytes=new Uint8Array(await fetchBinary(tile.name+'.bin'))
      this.field.relief.set(tile.id,bytes)
      tile.height=bytes
      this.activeGrids.add(tile)
    }catch{
      tile.reliefRetry=performance.now()+30000
    }finally{tile.reliefPending=false}
  }
  private heights(eye:T.Vector3,body:T.Vector4,now:number){
    const s=this.spec
    for(const slot of this.grids)slot.origin.value.z=0
    // Retain the contact grid below the helicopter even in ground and photo views.
    for(const p of [eye,body]){
      if(p.y>1060||p.z<s.z-500||p.z>s.z+s.rows*s.step+500||
        p.x<s.x-500||p.x>s.x+s.cols*s.step+500)continue
      if(!this.loaded)void this.index()
      const cx=Math.round((p.x-s.x)/SIDE),cz=Math.round((p.z-s.z)/SIDE)
      for(let j=cz-1;j<=cz;j++)for(let i=cx-1;i<=cx;i++){
        const tile=this.tiles.get(reliefKey(i,j))
        if(!tile)continue
        tile.reliefUsed=now
        if(!tile.height){
          if(!tile.reliefPending&&now>=(tile.reliefRetry??0))void this.requestGrid(tile)
        }else if(p===eye){
          const layer=(i&1)+2*(j&1)
          const slot=this.grids[layer]
          if(slot.id!==tile.id){
            this.bytes.set(tile.height,layer*tile.height.length)
            this.array.addLayerUpdate(layer)
            this.array.needsUpdate=true
            slot.id=tile.id
          }
          slot.origin.value.set(tile.x,tile.z,1)
        }
      }
    }
    for(const tile of this.activeGrids){
      const used=tile.reliefUsed??0
      if(used<now&&(this.activeGrids.size>5||now-used>4500)){
        this.field.relief.drop(tile.id)
        tile.height=undefined
        this.activeGrids.delete(tile)
      }
    }
  }
  update(eye:T.Vector3,body:T.Vector4,q:number){
    const {spec:s}=this
    const now=performance.now(),dt=(now-this.last)*.001
    this.last=now
    this.heights(eye,body,now)
    let n=0
    if(eye.y<1650&&eye.x>s.x-600&&eye.x<s.x+s.step*s.cols+600&&
       eye.z>s.z-600&&eye.z<s.z+s.rows*s.step+600){
      if(!this.loaded)void this.index()
      const x0=Math.round((eye.x-s.x)/SIDE),z0=Math.round((eye.z-s.z)/SIDE)
      for(let j=z0-1;j<=z0;j++)for(let i=x0-1;i<=x0;i++){
        const tile=this.tiles.get(reliefKey(i,j))
        if(!tile)continue
        tile.used=now
        if(!tile.texture){
          if(!tile.pending&&now>=tile.retry)void this.request(tile,q)
          continue
        }
        const slot=this.slots[n++]
        slot.texture.value=tile.texture
        tile.opacity=Math.min(1,tile.opacity+dt*2.6)
        slot.region.value.set(tile.x,tile.z,tile.opacity)
      }
    }
    for(;n<4;n++){
      this.slots[n].texture.value=empty
      this.slots[n].region.value.z=0
    }
    for(const tile of this.resident){
      if(tile.used<now&&(this.resident.size>5||now-tile.used>4500)){
        tile.texture?.dispose()
        tile.texture=undefined
        tile.opacity=0
        this.resident.delete(tile)
      }
    }
  }
}
