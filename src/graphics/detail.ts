import * as T from 'three'
import {dataURL,fetchBinary,type HeightField} from '../world/terrain'
import {TILE_SIZE as SIDE,SAMPLES,reliefKey} from '../world/relief'

const empty=new T.DataTexture(new Uint8Array([0,0,0,255]),1,1)
empty.needsUpdate=true
interface Tile {
  id:number
  name:string
  x:number
  z:number
  url:string
  texture?:T.Texture
  height?:T.DataTexture
  reliefPending?:boolean
  reliefRetry?:number
  reliefUsed?:number
  retry:number
  used:number
  opacity:number
  pending:boolean
}

/** Only the closest four charts go to the shader. A small overlap in time avoids
 * re-fetching the same tile when hovering on a boundary. The full colour map
 * always remains underneath so a failed or cancelled download never creates a hole. */
export class Detail {
  private readonly slots=Array.from({length:4},()=>({
    texture:{value:empty as T.Texture},region:{value:new T.Vector3(0,0,0)}
  }))
  private readonly grids=Array.from({length:4},()=>({
    height:{value:empty as T.Texture},origin:{value:new T.Vector3(0,0,0)}
  }))
  readonly uniforms=Object.fromEntries(this.slots.flatMap((s,i)=>[
    ['uFine'+i,this.grids[i].height],['uGrid'+i,this.grids[i].origin],
    ['uTile'+i,s.texture],['uArea'+i,s.region]
  ]))
  private readonly tiles=new Map<number,Tile>()
  private readonly resident=new Set<Tile>()
  private last=0
  private retry=0
  private loaded=false
  private readonly activeGrids=new Set<Tile>()
  get spec(){return this.field.spec}
  constructor(readonly field:HeightField){}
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
      const tex:T.Texture<HTMLImageElement|HTMLCanvasElement>=await new T.TextureLoader().loadAsync(tile.url)
      if(q<.36&&tex.image.width>960){
        const small=document.createElement('canvas')
        small.width=small.height=896
        small.getContext('2d')!.drawImage(tex.image,0,0,896,896)
        tex.image=small
      }
      tex.flipY=false
      tex.anisotropy=4
      tile.texture=tex
      this.resident.add(tile)
    }catch{
      tile.retry=performance.now()+30000
    }finally{tile.pending=false}
  }
  private async requestGrid(tile:Tile){
    tile.reliefPending=true
    try{
      const bytes=new Uint8Array(await fetchBinary(tile.name+'.bin'))
      this.field.relief!.set(tile.id,bytes)
      const height=new T.DataTexture(bytes,SAMPLES,SAMPLES,T.RedFormat,T.UnsignedByteType)
      height.unpackAlignment=1
      height.minFilter=height.magFilter=T.NearestFilter
      height.needsUpdate=true
      tile.height=height
      this.activeGrids.add(tile)
    }catch{
      tile.reliefRetry=performance.now()+30000
    }finally{tile.reliefPending=false}
  }
  private heights(eye:T.Vector3,body:T.Vector4,now:number){
    if(!this.field.relief)return
    const s=this.spec
    let n=0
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
          const slot=this.grids[n++]
          slot.height.value=tile.height
          slot.origin.value.set(tile.x,tile.z,1)
        }
      }
    }
    for(;n<4;n++){
      this.grids[n].height.value=empty
      this.grids[n].origin.value.z=0
    }
    for(const tile of this.activeGrids){
      const used=tile.reliefUsed??0
      if(used<now&&(this.activeGrids.size>5||now-used>4500)){
        this.field.relief.data.delete(tile.id)
        tile.height?.dispose()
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
