import * as T from 'three'
import {fetchBinary,type HeightField} from './terrain'
import type {Building} from './city'
import type {GroundPoint} from './obstacles'

export class Cover {
  readonly cols:number
  readonly rows:number
  readonly step:number
  readonly texture:T.DataTexture
  constructor(readonly field:HeightField,readonly samples:Uint8Array,buildings:Building[]){
    this.step=field.spec.id==='aoga'?2:6
    this.cols=Math.round((field.spec.cols-1)*field.spec.step/this.step)
    this.rows=Math.round((field.spec.rows-1)*field.spec.step/this.step)
    if(samples.length!==this.rows*this.cols)throw new Error('植生データの大きさが一致しません')
    // A 2-channel cover texture. Green holds use classes:
    // 0 unmarked, 54 building, 255 street. Red holds roof or canopy height at 12 counts/m.
    const data=new Uint8Array(samples.length*2)
    for(let i=0;i<samples.length;i++){
      const sample=samples[i]
      if(sample===63)data[i*2+1]=255
      if(sample<62)data[i*2]=sample*4
    }
    for(const b of buildings){
      const [x0,z0,x1,z1]=b.corners.reduce(([left,top,right,base],[x,z])=>
        [Math.min(left,x),Math.min(top,z),Math.max(right,x),Math.max(base,z)],
        [Infinity,Infinity,-Infinity,-Infinity])
      const x=this.column(x0),z=this.row(z0)
      const endX=this.column(x1),endZ=this.row(z1)
      const value=Math.min(252,Math.ceil(b.height*12))
      for(let j=z;j<=endZ;j++)for(let i=x;i<=endX;i++){
        const k=j*this.cols+i
        if(samples[k]===62){data[k*2]=value;data[k*2+1]=54}
      }
    }
    this.texture=new T.DataTexture(data,this.cols,this.rows,T.RGFormat,T.UnsignedByteType)
    this.texture.generateMipmaps=true
    this.texture.magFilter=T.LinearFilter
    this.texture.minFilter=T.LinearMipmapLinearFilter
    this.texture.needsUpdate=true
  }
  column(x:number){return Math.floor((x-this.field.spec.x)/this.step)}
  row(z:number){return Math.floor((z-this.field.spec.z)/this.step)}
  coord(i:number,j:number):GroundPoint{return [this.field.spec.x+(i+.5)*this.step,this.field.spec.z+(j+.5)*this.step]}
  at(x:number,z:number){
    const i=this.column(x),j=this.row(z)
    if(i<0||j<0||i>=this.cols||j>=this.rows)return 0
    return this.samples[this.cols*j+i]
  }
  /** Start the download at once. Roof heights need the city, so build only when both are here. */
  static async load(field:HeightField,city:Promise<Building[]>){
    const [data,buildings]=await Promise.all([fetchBinary(field.spec.id+'-cover.bin'),city])
    return new Cover(field,new Uint8Array(data),buildings)
  }
}
