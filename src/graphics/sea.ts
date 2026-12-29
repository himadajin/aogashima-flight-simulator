import * as T from 'three'
import {Reflection} from './reflection'
import { dataURL } from '../world/terrain'
import type { Land } from './land'
import type { Atmosphere } from './atmosphere'
import type { Sky } from './sky'
import common from './glsl/common.glsl?raw'
import shade from './glsl/shade.glsl?raw'
import cloudLayer from './glsl/cloud-layer.glsl?raw'
import vert from './glsl/sea-vertex.glsl?raw'
import frag from './glsl/sea-frag.glsl?raw'

export class Sea {
  private readonly reflection=new Reflection()
  readonly mesh:T.Mesh<T.BufferGeometry,T.ShaderMaterial>
  async load(){
    const response=await fetch(dataURL('waves.bin'))
    if(!response.ok)throw new Error('海面データの読み込みに失敗しました')
    const waves=new T.DataTexture(new Uint8Array(await response.arrayBuffer()),512,512)
    waves.wrapS=waves.wrapT=T.RepeatWrapping
    waves.generateMipmaps=true
    waves.magFilter=T.LinearFilter
    waves.minFilter=T.LinearMipmapLinearFilter
    waves.anisotropy=8
    waves.needsUpdate=true
    this.mesh.material.uniforms.uWaves.value=waves
  }
  constructor(atmo:Atmosphere,sky:Sky,shore:Land) {
    const segments=192,rings=124,positions=[],indices=[]
    for(let j=0;j<=rings;j++) {
      for(let i=0;i<segments;i++) {
        const a=i/segments*Math.PI*2
        positions.push(Math.cos(a),Math.sin(a),j/rings)
        if(j<rings){
          const current=j*segments+i,next=j*segments+(i+1)%segments
          indices.push(current,next,current+segments,next,next+segments,current+segments)
        }
      }
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    geo.setIndex(indices)
    const mat=new T.ShaderMaterial({
      uniforms:{...atmo.uniforms,...sky.uniforms,...this.reflection.uniforms,uWaves:{value:null},uCoast:{value:shore.map},uArea:{value:shore.rect}},
      vertexShader:common+vert,fragmentShader:common+shade+cloudLayer+frag,side:T.DoubleSide
    })
    this.mesh=new T.Mesh(geo,mat)
    this.mesh.frustumCulled=false
    this.mesh.renderOrder=2
  }
  nearest(land:Land,r:T.WebGLRenderer,cam:T.PerspectiveCamera,q:number){
    this.reflection.render(r,cam,land,q)
    this.mesh.material.uniforms.uArea.value=land.rect
    this.mesh.material.uniforms.uCoast.value=land.map
  }
}
