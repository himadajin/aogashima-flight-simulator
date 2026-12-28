import * as T from 'three'
import { dataURL, type HeightField } from '../world/terrain'
import type { Atmosphere } from './atmosphere'
import type { Surfaces } from './surfaces'
import type { Sky } from './sky'
import common from './glsl/common.glsl?raw'
import cloudLayer from './glsl/cloud-layer.glsl?raw'
import vert from './glsl/terrain-vertex.glsl?raw'
import frag from './glsl/terrain-frag.glsl?raw'

const N=32
const MAX_PATCHES=2800
function gridPatch(){
  const g=new T.InstancedBufferGeometry()
  const vertices:number[]=[],indices:number[]=[]
  // A single 32x32 template. Downward perimeter strips seal adjacent levels.
  for(let j=-1;j<=N+1;j++)for(let i=-1;i<=N+1;i++) {
    const k=vertices.length/3
    const skirt=j<0||i<0||j>N||i>N
    vertices.push(T.MathUtils.clamp(i,0,N)/N,skirt?-1:0,T.MathUtils.clamp(j,0,N)/N)
    if(i<=N&&j<=N) indices.push(k,k+N+3,k+1,k+1,k+N+3,k+N+4)
  }
  g.setIndex(indices)
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  const patches=new T.InstancedBufferAttribute(new Float32Array(MAX_PATCHES*4),4)
  patches.setUsage(T.DynamicDrawUsage)
  g.setAttribute('patchLoc',patches)
  return {g,patches}
}

interface Quad {
  x:number
  z:number
  side:number
  bounds:T.Box3
  children:Quad[]
}
function makeTree(field:HeightField){
  const {spec:s,data}=field
  const build=(c:number,r:number,size:number):Quad|null=>{
    if(c>=s.cols-1||r>=s.rows-1)return null
    const x=s.x+(c+.5)*s.step,z=s.z+(r+.5)*s.step,side=s.step*size
    const bounds=new T.Box3()
    const children:Quad[]=[]
    if(size>N){
      const half=size/2
      for(let j=0;j<=half;j+=half)for(let i=0;i<=half;i+=half) {
        const child=build(c+i,r+j,half)
        if(child){
          children.push(child)
          bounds.union(child.bounds)
        }
      }
      if(!children.length)return null
    }else {
      let hi=-Infinity,lo=Infinity
      for(let j=r;j<=r+N;j++)for(let i=c;i<=c+N;i++) {
        const sample=data[j*s.cols+i]/32
        if(sample>hi)hi=sample
        if(sample<lo)lo=sample
      }
      if(hi<-3)return null
      bounds.min.set(x,lo-8,z)
      bounds.max.set(x+side,hi+8,z+side)
    }
    return {x,z,side,bounds,children}
  }
  const roots:Quad[]=[]
  const span=256
  for(let r=0;r<s.rows-1;r+=span)for(let c=0;c<s.cols-1;c+=span){
    const q=build(c,r,span)
    if(q)roots.push(q)
  }
  return roots
}

export function heightTexture(field:HeightField) {
  const {cols,rows}=field.spec
  const bytes=new Uint8Array(field.data.length*2)
  for(let i=0;i<field.data.length;i++){
    const y=field.data[i]+32768
    bytes[i*2]=y>>8
    bytes[i*2+1]=y&255
  }
  const map=new T.DataTexture(bytes,cols,rows,T.RGFormat,T.UnsignedByteType)
  map.unpackAlignment=1
  map.magFilter=map.minFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}
export class Land {
  readonly mesh:T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>
  readonly rect:T.Vector4
  readonly map:T.DataTexture
  readonly patches:T.InstancedBufferAttribute
  private readonly nodes:Quad[]
  private readonly frustum=new T.Frustum()
  private readonly clip=new T.Matrix4()
  private readonly visibleBox=new T.Box3()
  private color?:T.Texture
  private hd=false
  constructor(readonly field:HeightField,atmo:Atmosphere,sky:Sky,surfaces:Surfaces){
    const {g,patches}=gridPatch()
    this.patches=patches
    const {spec:s}=field
    this.map=heightTexture(field)
    this.rect=new T.Vector4(s.x,s.z,s.cols*s.step,s.rows*s.step)
    this.nodes=makeTree(field)
    const mat=new T.ShaderMaterial({
      uniforms:{...atmo.uniforms,...sky.uniforms,...surfaces.maps,uBiomes:{value:null},
        uRect:{value:this.rect},uHeight:{value:this.map},uStep:{value:s.step},
        uColor:{value:null}},
      vertexShader:common+vert,fragmentShader:common+cloudLayer+frag,
      side:T.DoubleSide
    })
    this.mesh=new T.Mesh(g,mat)
    this.mesh.frustumCulled=false
    this.mesh.renderOrder=1
  }
  async texture(high:boolean){
    if(this.hd || (!high&&this.color))return
    const tex=await new T.TextureLoader().loadAsync(dataURL(this.field.spec.id+(high?'':'-low')+'.webp').href)
    tex.flipY=false
    tex.anisotropy=4
    if(this.hd){tex.dispose();return}
    this.color?.dispose()
    this.hd=high
    this.mesh.material.uniforms.uColor.value=this.color=tex
  }
  update(camera:T.PerspectiveCamera,quality:number) {
    this.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.clip)
    const eye=camera.position
    let count=0
    const visit=(q:Quad)=>{
      const d=q.bounds.distanceToPoint(eye)
      const box=this.visibleBox.copy(q.bounds)
      box.min.y-=d*d/12742000+6
      if(!this.frustum.intersectsBox(box))return
      if(q.children.length&&d<q.side*(1.05+quality*2.65)){
        for(const sub of q.children)visit(sub)
      }else{
        this.patches.setXYZW(count++,q.x,q.z,q.side,Math.max(4,q.side*.052))
      }
    }
    for(const node of this.nodes)visit(node)
    this.mesh.geometry.instanceCount=count
    this.mesh.visible=!!count
    if(count){
      this.patches.clearUpdateRanges()
      this.patches.addUpdateRange(0,count*4)
      this.patches.needsUpdate=true
    }
  }
}
