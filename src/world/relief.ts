import type {GridSpec} from './terrain'

export const TILE_SIZE=768
export const reliefKey=(i:number,j:number)=>i+j*256
const y=new Float32Array(256)
for(let i=0;i<256;i++)y[i]=(i-128)*Math.abs(i-128)/409.6

/** The residual grid subdivides every base triangle into 16 triangles. The
 * diagonals coincide, so the two interpolated heights can be added directly. */
export class Relief {
  revision=0
  readonly data=new Map<number,Uint8Array>()
  readonly spacing:number
  readonly samples:number
  readonly radius:number
  constructor(readonly spec:GridSpec){
    this.spacing=spec.step/4
    // Stay within half a tile so every visible sample fits the four active layers.
    this.radius=spec.id==='aoga'?144:368
    this.samples=TILE_SIZE/this.spacing+1
  }
  set(id:number,bytes:Uint8Array){
    if(bytes.length!==this.samples**2)throw new Error('地形補正データの長さが不正です')
    this.data.set(id,bytes)
    this.revision++
  }
  drop(id:number){
    if(this.data.delete(id))this.revision++
  }
  at(x:number,z:number){
    const px=x-this.spec.x,pz=z-this.spec.z
    const i=Math.floor(px/TILE_SIZE),j=Math.floor(pz/TILE_SIZE)
    const values=this.data.get(reliefKey(i,j))
    if(!values)return 0
    const u=(px-i*TILE_SIZE)/this.spacing,v=(pz-j*TILE_SIZE)/this.spacing
    const c=Math.floor(u),r=Math.floor(v),a=u-c,b=v-r
    const m=r*this.samples+c,n=m+this.samples
    if(a+b<=1)return (1-a-b)*y[values[m]]+a*y[values[m+1]]+b*y[values[n]]
    return (a+b-1)*y[values[n+1]]+(1-b)*y[values[m+1]]+(1-a)*y[values[n]]
  }
}
