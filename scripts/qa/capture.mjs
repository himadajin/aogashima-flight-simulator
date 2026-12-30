/** Vite-only, reproducible visual inspections. Captures the playing WebGL
 * renderer at fixed camera poses. It does not change the shipped game. */
import {DEV_URL} from './checks.ts'
import {chromium} from 'playwright-core'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const url=DEV_URL
const task=process.argv[2]??'reference'
assert(['sectors','reference'].includes(task),'Expected sectors or reference')
const root='.cache/qa/'+task
const isMobile=process.argv.includes('--touch')
const profile=isMobile?'touch':'desktop'
const size=task==='sectors'?[624,351]:isMobile?[844,390]:[1440,810]
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-webgl']})
const lines=(await readFile('docs/terrain-audit.csv','utf8')).trim().split('\n').slice(1)
const sectors=lines.map(line=>{
  const [id,x,z,peak]=line.split(',')
  return {id,x:Number(x),z:Number(z),peak:Number(peak)}
})
const pages=[]
const errors=[]
try{
  const page=await browser.newPage({viewport:{width:size[0],height:size[1]},hasTouch:isMobile,
    deviceScaleFactor:isMobile?2:1,isMobile})
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,320));if((m.type()==='error'||m.text().toLowerCase().includes('context lost'))&&errors.length<4)console.log(m.text().slice(0,720))})
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(url)
  await page.waitForSelector('body[data-ready=true]',{state:'attached',timeout:45000})
  await page.evaluate(async touch=>{
    game.stop()
    const {terrainView}=await import('/scripts/qa/terrain-view.ts')
    world.quality=touch?.31:.86
    world.resize()
    const {w,f,heli}=game
    const cam=world.camera
    window.station=async s=>{
      const sleep=dur=>new Promise(resolve=>setTimeout(resolve,dur))
      const flight=s.start
      if(flight){
        f.reset(flight)
        game.rig.switch(s.view??'chase')
        heli.update(f,1,game.rig.inside)
        game.rig.update(f,heli.root,0,{forward:0,right:0,lift:0,yaw:0})
      }else{
        cam.position.fromArray(s.eye)
        cam.lookAt(...s.aim)
        cam.near=.099
        cam.fov=s.fov??52
        cam.updateProjectionMatrix()
        heli.root.position.set(25000,25000,25000)
      }
      heli.root.visible=!!flight
      w.elapsed=32
      w.offset.set(0,0,0)
      Object.assign(w.config,{hour:s.hour,day:202,windFrom:232,windSpeed:6,sky:s.sky??'fair',rate:0})
      w.update(0,cam.position.x,cam.position.y,cam.position.z)
      if(s.view&&game.rig.inside)heli.furniture.update(f,w)
      const snap=()=>world.draw(w,heli.root.position,flight?f.rotorRPM:0)
      snap()
      // Start texture and mesh requests for the new position, then render
      // through the photographic blend. Tile eviction is left to the game.
      const detail=world.islands.aoga.detail
      const limit=performance.now()+5000
      const pending=()=>[...detail.tiles.values()].some(t=>t.pending||t.reliefPending)
      do{
        await sleep(23)
        snap()
      }while(pending()&&performance.now()<limit)
      const waitEnd=pending()?'timeout':'no-pending-tiles'
      for(const t of detail.resident)t.opacity=1
      for(let i=0;i<4;i++)snap()
      const r=world.renderer
      const frame=r.domElement.toDataURL('image/jpeg',.94).split(',')[1]
      const land=world.islands.aoga
      const terrain=terrainView(land.field.spec,land.mesh.material.uniforms,cam.position)
      return {frame,waitEnd,terrain,error:r.getContext().getError(),triangles:r.info.render.triangles,
        calls:r.info.render.calls,eye:cam.position.toArray(),q:world.quality,gridCount:detail.activeGrids.size}
    }
    window.locate=({x,z,peak})=>{
      const points=[]
      // Bias towards actual dry land, including very small offshore rocks.
      const ground=world.terrain.aoga
      for(let j=1;j<250;j+=2)for(let i=1;i<250;i+=2){
        const y=ground.baseAt(x+i,z+j)
        if(y>0)points.push([x+i,y,z+j])
      }
      const [u,v]=[0,2].map(k=>points.reduce((a,b)=>a+b[k],0)/points.length)
      const distance=p=>(p[0]-u)**2+(p[2]-v)**2
      const aim=points.sort((a,b)=>distance(a)-distance(b))[0]
      const [a,h,b]=aim
      const count=points.length
      let best=-Infinity,vec=[0,1]
      for(let i=0;i<24;i++){
        const theta=i*Math.PI/12
        const dx=Math.sin(theta),dz=Math.cos(theta)
        let score=0
        for(const d of [15,30,50,80,130,200]){
          const diff=h-ground.baseAt(a+dx*d,b+dz*d)
          score+=diff/d
        }
        if(score>best){best=score;vec=[dx,dz]}
      }
      const [dx,dz]=vec
      const high=[a+dx*164,Math.max(h+184,peak+89),b+dz*164]
      // Test the projection against the intervening relief and obstructions.
      const nearX=a+dx*77,nearZ=b+dz*77
      let y=Math.max(15,h+18,ground.baseAt(nearX,nearZ)+24)
      for(let d=2;d<=77;d+=2){
        const t=d/77
        const x=a+dx*d,z=b+dz*d
        y=Math.max(y,(ground.baseAt(x,z)+Math.min(23,d*.19)-h)/t+h)
      }
      while(world.obstacles.hits(nearX,y,nearZ,2.5))y+=4
      return {aim,high,low:[nearX,y,nearZ],count}
    }
  },isMobile)
  await mkdir(root,{recursive:true})
  async function capture(name,s){
    const {frame,error,...info}=await page.evaluate(s=>station(s),s)
    assert.equal(error,0,name+' GL error '+error)
    assert.ok(info.triangles>1000)
    assert.ok(frame.length>3000)
    await writeFile(root+'/'+name+'.jpg',Buffer.from(frame,'base64'))
    pages.push({name,...s,...info})
  }
  if(task==='sectors'){
    const begin=+(process.env.FIRST??0),end=+(process.env.LAST??sectors.length)
    for(const sector of sectors.slice(begin,end)){
      const {high,low,aim,count}=await page.evaluate(s=>locate(s),sector)
      for(const [eye,level,fov] of [[high,'overview',62],[low,'close',66]]){
        await capture(sector.id+'-'+level,{eye,aim,hour:11.35,fov,count})
      }
      if(pages.length%16===0)console.log(sector.id,pages.length,'frames')
    }
  }else{
    for(const [time,hour,sky] of [['am',6.2,'cumulus'],['pm',17.95,'fair']]){
      for(const [title,pose] of [
        ['offshore',{start:'ocean'}],
        ['approach',{eye:[-116,421,-3230],aim:[-55,258,-1231],fov:43}],
        ['cliff',{eye:[1770,61,-372],aim:[1425,35,-102]}],
        ['caldera',{eye:[-212,588,-309],aim:[716,130,562],fov:61}],
        ['heliport',{eye:[-127,359,-1322],aim:[-55,271,-1231],fov:48}],
        ['ground',{start:'aoga',view:'ground'}],
      ])await capture([profile,time,title].join('-'),{...pose,hour,sky})
    }
  }
  await writeFile(root+'/'+profile+'.json',JSON.stringify(pages,null,2)+'\n')
  console.log(task,profile,pages.length,'frames',errors.length,'errors')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
