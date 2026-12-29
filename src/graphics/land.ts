import * as T from 'three'
import { dataURL, type HeightField } from '../world/terrain'
import {Detail} from './detail'
import {PatchEdges} from './patches'
import type { Atmosphere } from './atmosphere'
import type { Surfaces } from './surfaces'
import type { Sky } from './sky'
import common from './glsl/common.glsl?raw'
import shade from './glsl/shade.glsl?raw'
import cloudLayer from './glsl/cloud-layer.glsl?raw'
import vert from './glsl/terrain-vertex.glsl?raw'
import frag from './glsl/terrain-frag.glsl?raw'

const N=32
const MAX_PATCHES=2800
export function gridPatch(resolution=N,locations?:T.InstancedBufferAttribute){
  const N=resolution
  const g=new T.InstancedBufferGeometry()
  const vertices:number[]=[],indices:number[]=[]
  // The main mesh joins coarser neighbours directly. The low-resolution
  // mirror retains shallow skirts because it skips three out of four samples.
  const rim=locations?1:0
  const stride=N+1+rim*2
  for(let j=-rim;j<=N+rim;j++)for(let i=-rim;i<=N+rim;i++) {
    const k=vertices.length/3
    const skirt=j<0||i<0||j>N||i>N
    vertices.push(T.MathUtils.clamp(i,0,N)/N,skirt?-1:0,T.MathUtils.clamp(j,0,N)/N)
    if(i<N+rim&&j<N+rim) indices.push(k,k+stride,k+1,k+1,k+stride,k+stride+1)
  }
  g.setIndex(indices)
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  const patches=locations??new T.InstancedBufferAttribute(new Float32Array(MAX_PATCHES*4),4)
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
      if(hi<-5)return null
      // A coastal escarpment can rise above the smoothed base mesh.
      // Bound the whole residual range before frustum and LOD decisions.
      bounds.min.set(x,lo-40,z)
      bounds.max.set(x+side,hi+40,z+side)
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
  private readonly edges:PatchEdges
  private readonly steps:T.InstancedBufferAttribute
  private readonly frustum=new T.Frustum()
  private readonly clip=new T.Matrix4()
  private readonly visibleBox=new T.Box3()
  private color?:T.Texture
  private overview?:T.Texture
  private loading=false
  private retry=0
  private readonly detail:Detail
  private readonly rotor:T.Vector4
  constructor(readonly field:HeightField,atmo:Atmosphere,sky:Sky,surfaces:Surfaces){
    const {g,patches}=gridPatch()
    this.patches=patches
    const {spec:s}=field
    this.edges=new PatchEdges(s,MAX_PATCHES)
    this.steps=new T.InstancedBufferAttribute(this.edges.steps,4)
    this.steps.setUsage(T.DynamicDrawUsage)
    g.setAttribute('edgeSteps',this.steps)
    this.map=heightTexture(field)
    this.detail=new Detail(field)
    this.rotor=atmo.uniforms.uRotor.value
    this.rect=new T.Vector4(s.x,s.z,s.cols*s.step,s.rows*s.step)
    this.nodes=makeTree(field)
    const mat=new T.ShaderMaterial({
      uniforms:{...atmo.uniforms,...sky.uniforms,...surfaces.maps,...this.detail.uniforms,uBiomes:{value:null},
        uRect:{value:this.rect},uHeight:{value:this.map},uStep:{value:s.step},
        uColor:{value:null}},
      vertexShader:common+vert,fragmentShader:common+shade+cloudLayer+frag,
      side:T.FrontSide
    })
    this.mesh=new T.Mesh(g,mat)
    this.mesh.frustumCulled=false
    this.mesh.renderOrder=1
  }
  async texture(high:boolean){
    if(this.loading||this.retry>performance.now()||this.color&&(!high||this.color!==this.overview))return
    this.loading=true
    try{
      const tex:T.Texture<HTMLImageElement|HTMLCanvasElement>=await new T.TextureLoader().loadAsync(dataURL(this.field.spec.id+(high?'':'-low')+'.webp').href)
      tex.flipY=false
      tex.anisotropy=4
      if(!high)this.overview=tex
      if(high&&matchMedia('(any-pointer: coarse)').matches){
        const canvas=document.createElement('canvas')
        canvas.width=Math.round(tex.image.width*.5)
        canvas.height=Math.round(tex.image.height*.5)
        canvas.getContext('2d')!.drawImage(tex.image,0,0,canvas.width,canvas.height)
        tex.image=canvas
      }
      this.mesh.material.uniforms.uColor.value=this.color=tex
    }catch(error){
      if(!this.overview)throw error
      this.retry=performance.now()+20000
    }finally{this.loading=false}
  }
  update(camera:T.PerspectiveCamera,quality:number) {
    this.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.clip)
    const eye=camera.position
    const s=this.field.spec
    const range=Math.max(s.z-eye.z,eye.z-(s.z+s.step*s.rows),s.x-eye.x,eye.x-(s.x+s.step*s.cols))
    if(range<17000&&this.color===this.overview&&!this.loading)void this.texture(true)
    if(range>21500&&this.color!==this.overview){
      this.color?.dispose()
      this.mesh.material.uniforms.uColor.value=this.color=this.overview
    }
    this.detail.update(eye,this.rotor,quality)
    this.edges.begin()
    let count=0
    const emit=(x:number,z:number,side:number)=>{
      this.edges.add(count,x,z,side)
      this.patches.setXYZW(count++,x,z,side,Math.max(4,side*.052))
    }
    const visit=(q:Quad)=>{
      const d=q.bounds.distanceToPoint(eye)
      const box=this.visibleBox.copy(q.bounds)
      box.min.y-=d*d/12742000+6
      if(!this.frustum.intersectsBox(box))return
      if(q.children.length&&d<q.side*(1.05+quality*2.65)){
        for(const sub of q.children)visit(sub)
      }else if(q.side===N*s.step&&this.field.relief.data.size&&d<this.field.relief.radius+1){
        const pieces=d<(s.step===2?64:144+quality*90)?4:2,step=q.side/pieces
        for(let j=0;j<pieces;j++)for(let i=0;i<pieces;i++){
          const x=q.x+i*step,z=q.z+j*step
          box.min.x=x;box.min.z=z
          box.max.x=x+step;box.max.z=z+step
          if(this.frustum.intersectsBox(box))emit(x,z,step)
        }
      }else emit(q.x,q.z,q.side)
    }
    for(const node of this.nodes)visit(node)
    this.mesh.geometry.instanceCount=count
    this.mesh.visible=!!count
    if(count){
      this.edges.finish(count)
      for(const attr of [this.patches,this.steps]){
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,count*4)
        attr.needsUpdate=true
      }
    }
  }
}
