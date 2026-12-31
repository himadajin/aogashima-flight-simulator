import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export type Point=[number,number,number]
export type Section=[number,number,number,number,number?] // longitudinal station, radius, keel, crown, shape

export function finish(color:number|string,roughness=.47,metalness=.08) {
  return new T.MeshStandardMaterial({color,roughness,metalness})
}
export function ink(color:number|string){
  return new T.MeshBasicMaterial({color})
}
export function drawTexture(w:number,h:number,draw:(ctx:CanvasRenderingContext2D)=>void,aniso=4){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  const ctx=c.getContext('2d')!
  draw(ctx)
  const tex=new T.CanvasTexture(c)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=aniso
  return tex
}
export function add(parent:T.Object3D,geo:T.BufferGeometry,mat:T.Material,x=0,y=0,z=0){
  const m=new T.Mesh(geo,mat)
  m.position.set(x,y,z)
  parent.add(m)
  return m
}
export function box(parent:T.Object3D,mat:T.Material,at:Point,size:Point,r=0){
  return add(parent,r?new RoundedBoxGeometry(...size,2,r):new T.BoxGeometry(...size),mat,...at)
}
export function oval(parent:T.Object3D,mat:T.Material,at:Point,axes:Point,s=20){
  const m=add(parent,new T.SphereGeometry(1,s,Math.ceil(s*.64)),mat,...at)
  m.scale.set(...axes)
  return m
}
const axis=new T.Vector3(0,1,0)
export function rod(parent:T.Object3D,mat:T.Material,a:Point,b:Point,r:number,top=r,n=12){
  const from=new T.Vector3(...a),to=new T.Vector3(...b),span=to.clone().sub(from)
  const m=add(parent,new T.CylinderGeometry(top,r,span.length(),n),mat)
  m.position.lerpVectors(from,to,.5)
  m.quaternion.setFromUnitVectors(axis,span.normalize())
  return m
}
export function cable(parent:T.Object3D,mat:T.Material,points:Point[],r=.012,closed=false){
  const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),closed)
  return add(parent,new T.TubeGeometry(path,points.length*4,r,6,closed),mat)
}
export function prism(parent:T.Object3D,mat:T.Material,profile:number[][],width:number,r=.012){
  const path=new T.Shape(profile.map(([z,y])=>new T.Vector2(-z,y)))
  const g=new T.ExtrudeGeometry(path,{depth:width,bevelEnabled:r>0,bevelSize:r,bevelThickness:r,bevelSegments:2})
  g.translate(0,0,-width*.5)
  g.rotateY(Math.PI/2)
  return add(parent,g,mat)
}
export function join(parent:T.Group) {
  // Bake transforms of static fittings once. Each finish costs one draw call.
  const batches=new Map<T.Material,T.BufferGeometry[]>()
  parent.updateMatrixWorld(true)
  const inv=parent.matrixWorld.clone().invert()
  parent.traverse(child=>{
    if(!(child instanceof T.Mesh)||Array.isArray(child.material))return
    // clone() would first build the default shape of each cylinder or box.
    const geo=new T.BufferGeometry().copy(child.geometry)
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv,child.matrixWorld))
    for(const key in geo.attributes)if(!['normal','uv','position'].includes(key))geo.deleteAttribute(key)
    if(!geo.getAttribute('uv'))geo.setAttribute('uv',new T.BufferAttribute(new Float32Array(geo.getAttribute('position').count*2),2))
    if(!batches.has(child.material))batches.set(child.material,[])
    batches.get(child.material)!.push(geo)
  })
  parent.clear()
  for(const [mat,geos] of batches) {
    // Shared vertices survive only if every fitting has an index. Vertices are
    // never welded, so that normals and texture seams stay as they were.
    const indexed=geos.every(geo=>geo.index)
    const g=mergeGeometries(indexed?geos:geos.map(geo=>geo.index?geo.toNonIndexed():geo))
    const m=add(parent,g,mat)
    m.castShadow=m.receiveShadow=true
    for(const item of geos)item.dispose()
  }
}

function signedPower(x:number,k:number){return Math.sign(x)*Math.abs(x)**k}
/** Monotone cubic Hermite interpolation through a longitudinal set of superellipse sections. */
function interpolate(rows:Section[],i:number,t:number,channel:number){
  const sample=(j:number)=>rows[j][channel]??.89
  const deriv=(j:number)=>{
    if(j===0||j===rows.length-1)return 0
    const l=(sample(j)-sample(j-1))/(rows[j][0]-rows[j-1][0])
    const r=(sample(j+1)-sample(j))/(rows[j+1][0]-rows[j][0])
    return l*r>0?2*l*r/(l+r):0
  }
  const d=rows[i+1][0]-rows[i][0], t2=t*t
  return (1-t2*(3-2*t))*sample(i)+t2*(3-2*t)*sample(i+1)+d*(t*(1-t)*(1-t)*deriv(i)-t2*(1-t)*deriv(i+1))
}
export function loft(rows:Section[],side:1|-1,segments=24,sub=4) {
  const verts=[],uv=[],idx=[]
  const end=(rows.length-1)*sub
  for(let row=0;row<=end;row++){
    const i=Math.min(Math.floor(row/sub),rows.length-2),t=row/sub-i
    const z=T.MathUtils.lerp(rows[i][0],rows[i+1][0],t)
    const radius=interpolate(rows,i,t,1),bottom=interpolate(rows,i,t,2)
    const high=interpolate(rows,i,t,3),shape=interpolate(rows,i,t,4)
    for(let j=0;j<=segments;j++){
      const a=(j/segments-.5)*Math.PI
      const k=verts.length/3, next=k+segments+1
      const x=side*radius*signedPower(Math.cos(a),shape)
      const y=bottom+(high-bottom)*(.5+.5*signedPower(Math.sin(a),shape))
      verts.push(x,y,z)
      uv.push((z+4.6)/12.8,(y+1.5)/3.2)
      if(row<end&&j<segments){
        if(side===1)idx.push(k,k+1,next,next,k+1,next+1)
        else idx.push(k,next,k+1,next,next+1,k+1)
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(verts,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
export function hull(parent:T.Object3D,mat:T.Material,profile:Section[],s=16) {
  const g=new T.Group()
  for(const side of [-1,1] as const)add(g,loft(profile,side,s,3),mat)
  parent.add(g)
  return g
}
