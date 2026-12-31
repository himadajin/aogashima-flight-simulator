import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {add,box,finish,hull,join,loft,rod,type Section} from '../src/aircraft/parts'

const KEYS=['position','normal','uv'] as const
const profile:Section[]=[[-1,.1,-.2,.2],[0,.8,-.7,.6,.7],[1.3,.2,-.1,.3]]
const mesh=(o:T.Object3D)=>o as T.Mesh<T.BufferGeometry>

/** Attribute bits in triangle order, as the renderer reads them. */
function expand(geos:T.BufferGeometry[]){
  return KEYS.map(key=>geos.flatMap(geo=>{
    const flat=geo.index?geo.toNonIndexed():geo
    return [...new Uint32Array(new Float32Array(flat.getAttribute(key).array).buffer)]
  }))
}
/** What join produced when it expanded every fitting, grouped by finish. */
function baked(parent:T.Group){
  const batches=new Map<T.Material,T.BufferGeometry[]>()
  parent.updateMatrixWorld(true)
  const inv=parent.matrixWorld.clone().invert()
  parent.traverse(o=>{
    if(!(o instanceof T.Mesh))return
    const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv,o.matrixWorld))
    batches.set(o.material,[...batches.get(o.material)??[],geo])
  })
  return [...batches].map(([mat,geos])=>({mat,data:expand(geos)}))
}

test('joining keeps shared vertices and every triangle of indexed fittings',()=>{
  const g=new T.Group(),skin=finish(1),metal=finish(2),mixed=finish(3)
  g.position.set(4,-2,7);g.rotation.set(.2,.7,-.4)
  const shell=hull(g,skin,profile)
  shell.position.x=1.2;shell.rotation.y=.3
  rod(g,metal,[0,0,0],[1,2,.4],.2,.1)
  add(g,new T.PlaneGeometry(.8,.3),metal,.4,.2,.1).scale.set(-1,1.3,1)
  rod(g,mixed,[0,1,0],[.3,.2,.4],.1)
  box(g,mixed,[1,0,0],[.5,.4,.3],.05) // rounded boxes have no index
  const vertices=shell.children.reduce((n,o)=>n+mesh(o).geometry.getAttribute('position').count,0)
  const before=baked(g)
  join(g)
  assert.equal(g.children.length,3)
  g.children.forEach((o,i)=>{
    assert.equal(mesh(o).material,before[i].mat)
    assert.ok(o.castShadow&&o.receiveShadow)
    assert.deepEqual(expand([mesh(o).geometry]),before[i].data)
  })
  const [a,b,c]=g.children.map(o=>mesh(o).geometry)
  assert.ok(a.index&&b.index)
  assert.equal(c.index,null)
  assert.equal(a.getAttribute('position').count,vertices)
  assert.ok(vertices<a.index.count/4)
})

test('fittings sharing one geometry are baked separately and leave it unchanged',()=>{
  const geo=loft(profile,1),source=expand([geo])
  const exterior=new T.Group(),liner=new T.Group(),mat=finish(1)
  add(exterior,geo,mat,3)
  add(exterior,geo,mat,0,5)
  add(liner,geo,mat).scale.set(.9,.8,.7)
  const outside=baked(exterior)[0].data,inside=baked(liner)[0].data
  join(exterior);join(liner)
  const a=mesh(exterior.children[0]).geometry,b=mesh(liner.children[0]).geometry
  assert.deepEqual(expand([a]),outside)
  assert.deepEqual(expand([b]),inside)
  b.scale(2,3,4)
  assert.deepEqual(expand([a]),outside)
  assert.deepEqual(expand([geo]),source)
})

test('the index widens only when 16 bits cannot address the joined vertices',()=>{
  const strip=(count:number)=>{
    const geo=new T.BufferGeometry()
    for(const [key,size] of [['position',3],['normal',3],['uv',2]] as const){
      geo.setAttribute(key,new T.BufferAttribute(new Float32Array(count*size),size))
    }
    return geo.setIndex([0,1,count-1])
  }
  // 65535 is reserved in WebGL 2 as the primitive restart index.
  for(const [count,Type] of [[65535,Uint16Array],[65536,Uint32Array]] as const){
    const g=new T.Group(),mat=finish(1)
    add(g,strip(30000),mat);add(g,strip(count-30000),mat)
    join(g)
    const index=mesh(g.children[0]).geometry.index!
    assert.ok(index.array instanceof Type)
    assert.deepEqual([...index.array],[0,1,29999,30000,30001,count-1])
  }
})
