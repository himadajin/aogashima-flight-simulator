import airfields from './airfields.json' with {type:'json'}
import {Relief} from './relief'
import {quayHeight,quayBase} from './quays'
/** Local map grid, right handed, metres. East is +X, North is -Z, Y is altitude. */
export type Island = 'aoga' | 'hachi'
export interface GridSpec {
  id: Island
  x: number
  z: number
  step: number
  cols: number
  rows: number
}

export const GRIDS: Record<Island, GridSpec> = {
  aoga: {id:'aoga', x:-1024, z:-2176, step:2, cols:1537, rows:2049},
  hachi:{id:'hachi', x:-8704, z:-78848, step:8, cols:2305, rows:1793},
}
/** Local model origins shared with the offline masks. Only the heliport also serves as its landing target. */
export const HELIPORT = airfields.aoga
export const AIRPORT_ORIGIN = airfields.hachi

/** Both grids end in open water. Switch between them in the intervening sea. */
export const islandAt = (z:number):Island => z < -35000 ? 'hachi' : 'aoga'

export const EARTH_RADIUS = 6_371_000
export const SEA_FLOOR = -45

export function dataURL(name:string) {
  return new URL('geo/' + name, document.baseURI)
}

/** Decode the row-predicted, 1/32-metre signed elevations directly in their fetch buffer. */
export function decodeHeights(spec:GridSpec, data:ArrayBuffer) {
  if (data.byteLength !== spec.cols*spec.rows*2) throw new Error(spec.id+' 標高データのサイズが一致しません')
  const samples = new Int16Array(data)
  for (let r=0; r<spec.rows; ++r) {
    let value=0
    const end=(r+1)*spec.cols
    for (let i=r*spec.cols; i<end; ++i) samples[i] = value += samples[i]
  }
  return samples
}

export async function fetchBinary(name:string) {
  const response = await fetch(dataURL(name))
  if (!response.ok || !response.body) throw new Error(name+' の読み込みに失敗しました')
  const decoded = response.body.pipeThrough(new DecompressionStream('gzip'))
  return new Response(decoded).arrayBuffer()
}

export class HeightField {
  readonly relief:Relief
  /** Without data the whole field is open sea. */
  constructor(readonly spec:GridSpec, public data=new Int16Array()) {
    this.relief=new Relief(spec)
  }
  async load() {
    this.data=decodeHeights(this.spec,await fetchBinary(this.spec.id+'.bin'))
  }

  /** The same two triangles as the finest visual terrain patch, including the diagonal. */
  at(x:number,z:number):number {
    const raw=this.baseAt(x,z)
    return this.relief.data.size&&raw>-10?raw+this.relief.at(x,z):raw
  }
  baseAt(x:number,z:number):number {
    const {spec:s,data:h}=this
    const u=(x-s.x)/s.step-.5, v=(z-s.z)/s.step-.5
    if (u<0||v<0||u>=s.cols-1||v>=s.rows-1||!h.length) return SEA_FLOOR
    const c=Math.floor(u), r=Math.floor(v), a=u-c, b=v-r
    const i=r*s.cols+c, j=i+s.cols
    if(a+b<=1) return ((1-a-b)*h[i]+a*h[i+1]+b*h[j])/32
    return ((a+b-1)*h[j+1]+(1-b)*h[i+1]+(1-a)*h[j])/32
  }
}

/** Flatten only the paved landing surface. The narrow blend belongs to both render and contact. */
export function gradePad(field:HeightField,x:number,z:number,alt:number,width:number,length:number,bearing:number,blend:number) {
  const c=Math.cos(bearing*Math.PI/180),s=Math.sin(bearing*Math.PI/180)
  const grid=field.spec, radius=Math.hypot(width,length)/2+blend+grid.step
  for(let r=Math.max(0,Math.floor((z-radius-grid.z)/grid.step));r<Math.min(grid.rows,(z+radius-grid.z)/grid.step);r++) {
    for(let i=Math.max(0,Math.floor((x-radius-grid.x)/grid.step));i<Math.min(grid.cols,(x+radius-grid.x)/grid.step);i++){
      const dx=grid.x+(i+.5)*grid.step-x, dz=grid.z+(r+.5)*grid.step-z
      const edge=Math.max(0,Math.abs(dx*c+dz*s)-width/2,Math.abs(-dx*s+dz*c)-length/2)
      if (edge>=blend) continue
      const index=r*grid.cols+i
      field.data[index]=Math.round(32*alt+(field.data[index]-32*alt)*edge/blend)
    }
  }
}

export interface Surface {
  height(x:number,z:number):number
  /** Filtered, persistent topography used for wind, independent of tile streaming. */
  windHeight?(x:number,z:number):number
}

export class Terrain implements Surface {
  constructor(readonly aoga:HeightField, readonly hachi:HeightField) {
    const h=HELIPORT
    gradePad(aoga,h.x,h.z,h.y,35,54,h.bearing,2)
    const s=aoga.spec
    for(let row=0;row<s.rows;row++){
      const z=s.z+(row+.5)*s.step
      if(z<910||z>1248)continue
      for(let col=0;col<s.cols;col++){
        const x=s.x+(col+.5)*s.step
        if(x<-310||x>0)continue
        const i=row*s.cols+col
        aoga.data[i]=Math.round(32*quayBase(x,z,aoga.data[i]/32))
      }
    }
  }
  height(x:number,z:number):number {
    return islandAt(z)==='hachi' ? this.hachi.at(x,z) : quayHeight(x,z,this.aoga.at(x,z))
  }
  windHeight(x:number,z:number){
    return Math.max(0,this[islandAt(z)].baseAt(x,z))
  }
  /** Load Aogashima for the title. World.load fills in Hachijojima behind it. */
  static async load() {
    const aoga=new HeightField(GRIDS.aoga)
    await aoga.load()
    return new Terrain(aoga,new HeightField(GRIDS.hachi))
  }
}

/** East apron alongside the terminal, measured from the Tokyo orthomosaic. */
export const AIRPORT = { x: 2172, z: -73129, y: 88.90, bearing: 160 }
export const CALDERA = { x: 671, z: 410 }
export const PORT = { x: -170, z: 1004 }
export const DESTINATIONS = {
  aoga:{...HELIPORT, label:'青ヶ島', name:'青ヶ島ヘリポート'},
  hachi:{...AIRPORT, label:'八丈島', name:'八丈島空港'},
}
