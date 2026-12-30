/** Test the terrain shader at several real LOD boundaries. Only the island is
 * drawn into the default framebuffer, with a solid white fragment shader.
 * Black connected to the viewport edge can be open sea. Any isolated hole
 * or a line only a partial sample wide inside the terrain is a failure. */
import {DEV_URL} from './checks.ts'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome',args:['--enable-webgl']})
try{
 const page=await browser.newPage({viewport:{width:1048,height:876}})
 page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,550))})
 await page.goto(process.argv[2]??DEV_URL)
 await page.waitForSelector('body[data-ready=true]',{state:'attached',timeout:45000})
 const results=await page.evaluate(async()=>{
   const {world:w,game:g}=window
   g.stop()
   const {terrainView}=await import('/scripts/qa/terrain-view.ts')
   const camera=w.camera,r=w.renderer
   const gl=r.getContext(),dim=842,data=new Uint8Array(dim*dim*4)
   const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
   r.setPixelRatio(1);r.setSize(dim,dim);r.setClearColor(0,1)
   w.sunlight.castShadow=false
   r.shadowMap.enabled=false
   const render=w.scene
   for(const m of render.children)m.visible=false
   const result=[]
   const exterior=new Uint8Array(dim*dim)
   const queue=new Uint32Array(exterior.length)
   const flood=()=>{
     let read=0,write=0
     exterior.fill(0)
     const add=i=>{
       if(exterior[i]||data[4*i]===255)return
       exterior[i]=1
       queue[write++]=i
     }
     for(let i=0;i<dim;i++){
       add(i);add(dim*(dim-1)+i);add(dim*i);add(dim*i+dim-1)
     }
     while(read<write){
       const k=queue[read++]
       if(k>=dim)add(k-dim)
       if(k<dim*(dim-1))add(k+dim)
       if(k%dim>0)add(k-1)
       if(k%dim<dim-1)add(k+1)
     }
   }
   for(const [name,x,z,y,near] of [
     ['aoga',-55,-1220,298,true],['aoga',670,410,530,true],['aoga',333,60,487,true],['aoga',400,-542,820,true],
     // Views above 1,060 m exercise the base surface without a detail grid.
     ['hachi',2110,-73078,347,true],['hachi',105,-75540,1115,false],
     ['hachi',4789,-70468,937,true],['hachi',1268,-73299,1564,false],
   ]){
     const land=w.islands[name]
     const mat=land.mesh.material
     const old=mat.fragmentShader
     mat.fragmentShader='void main(){gl_FragColor=vec4(1.);}'
     mat.needsUpdate=true
     camera.position.set(x,y,z)
     camera.near=.16;camera.aspect=1;camera.fov=85;camera.updateProjectionMatrix()
     camera.rotation.set(-Math.PI/2,0,0)
     camera.updateMatrixWorld()
     w.atmo.update(g.weather,camera.position,.82,camera.position,1)
     const view=()=>terrainView(land.field.spec,mat.uniforms,camera.position)
     for(let i=0;i<180;i++){
       land.update(camera,.82)
       await frame()
       if(i>14&&(!near||view().hasGrid))break
     }
     for(const quality of [.22,.55,1]){
       let black=0,interior=0,total=0,patches=0,maxStep=0
       for(let i=0;i<6;i++){
         const a=i*Math.PI/11
         camera.rotation.set(-Math.PI/2,a,0,'YXZ');camera.updateMatrixWorld()
         land.update(camera,quality)
         const bound=view()
         if(near ? !bound.hasGrid : bound.grids.length>0)throw Error('Unexpected terrain layers '+JSON.stringify(bound))
         patches+=land.mesh.geometry.instanceCount
         const steps=land.mesh.geometry.attributes.edgeSteps.array
         maxStep=Math.max(maxStep,...steps.slice(0,4*land.mesh.geometry.instanceCount))
         r.clear();r.render(render,camera)
         gl.readPixels(0,0,dim,dim,gl.RGBA,gl.UNSIGNED_BYTE,data)
         flood()
         for(let j=2;j<dim-2;j++)for(let k=2;k<dim-2;k++){
            total++
            const m=(j*dim+k)*4
            if(data[m]===255)continue
            black++
            if(!exterior[j*dim+k]||data[m-4]===255&&data[m+4]===255||data[m-dim*4]===255&&data[m+dim*4]===255)interior++
         }
       }
       result.push({name,x,z,y,grid:near?view().target:'base',quality,interior,black,total,patches,maxStep,gl:gl.getError()})
     }
     mat.fragmentShader=old;mat.needsUpdate=true;land.mesh.visible=false
   }
   return result
 })
 console.table(results)
 for(const k of results){
   assert.equal(k.gl,0)
   assert(k.patches>0&&k.maxStep>=2&&k.black<k.total*.02,JSON.stringify(k))
   assert.equal(k.interior,0,JSON.stringify(k))
 }
}finally{await browser.close()}
