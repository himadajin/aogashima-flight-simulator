import type {GridSpec} from './terrain'

export const TILE_SIZE=768
export const SAMPLES=TILE_SIZE*2+1
export const reliefKey=(i:number,j:number)=>i+j*256
const y=new Float32Array(256)
for(let i=0;i<256;i++)y[i]=(i-128)*Math.abs(i-128)/409.6

/** The residual grid subdivides every 2 m base triangle into 16 triangles. The
 * diagonals coincide, so the two interpolated heights can be added directly. */
export class Relief {
  revision=0
  readonly data=new Map<number,Uint8Array>()
  constructor(readonly spec:GridSpec){}
  set(id:number,bytes:Uint8Array){
    if(bytes.length!==SAMPLES*SAMPLES)throw new Error('地形補正データの長さが不正です')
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
    const u=(px-i*TILE_SIZE)*2,v=(pz-j*TILE_SIZE)*2
    const c=Math.floor(u),r=Math.floor(v),a=u-c,b=v-r
    const m=r*SAMPLES+c,n=m+SAMPLES
    if(a+b<=1)return (1-a-b)*y[values[m]]+a*y[values[m+1]]+b*y[values[n]]
    return (a+b-1)*y[values[n+1]]+(1-b)*y[values[m+1]]+(1-a)*y[values[n]]
  }
}
