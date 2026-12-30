/** Render review reels from deterministic flight steps and a DEM-following
 * survey camera. Requires ffmpeg, local Chrome and the development server. */
import {DEV_URL} from './checks.ts'
import {chromium} from 'playwright-core'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {performance} from 'node:perf_hooks'

const capturePresets={
  dawn:{hour:5.71,sky:'fair',dir:-1,wind:4,view:'pilot'},
  day:{hour:12.75,sky:'clear',dir:1,wind:8,view:'chase'},
  dusk:{hour:18.22,sky:'fair',dir:-1,wind:6,view:'cinema'},
  night:{hour:21.5,sky:'fair',dir:1,wind:6,view:'copilot'},
}
const url=DEV_URL
const fps=24
const tasks=process.argv.length>2?process.argv.slice(2):Object.keys(capturePresets)
for(const name of tasks)assert(Object.hasOwn(capturePresets,name),'Expected dawn, day, dusk or night')
const directory='.cache/qa/reels'
await mkdir(directory,{recursive:true})
const launch=()=>chromium.launch({channel:'chrome',headless:true,args:['--enable-webgl']})
const browser=await launch()
const errors=[]
try{
 const page=await browser.newPage({viewport:{width:960,height:540}})
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,420))})
 await page.goto(url)
 await page.waitForSelector('body[data-ready=true]',{state:'attached',timeout:45000})
 await page.evaluate(async fps=>{
    game.stop()
    const {STEP,NEUTRAL:input}=await import('/src/sim/flight.ts')
    const {weather:w,heli,rig,flight:f}=game
    const cam=world.camera
    const g=world.terrain.aoga
    world.quality=.66
    world.resize()
    const count=720
    const tau=2*Math.PI
    const center=[405,-107]
    // The support radius wraps all exposed terrain at that bearing. Pad each
    // ray to either side to avoid cutting through narrow offshore rocks.
    const radius=Array.from({length:count},(_,i)=>{
      const theta=tau*i/count
      for(let r=2390;r>400;r-=2){
        if(g.baseAt(center[0]+r*Math.sin(theta),center[1]-r*Math.cos(theta))>.2)return r
      }
      return 400
    })
    const at=(a,i)=>a[(i+count)%count]
    const peaks=radius.map((_,i)=>Math.max(...Array.from({length:39},(_,j)=>at(radius,i+j-19))))
    const curve=peaks.map((_,i)=>{
      let r=0
      for(let j=-16;j<=16;j++)r+=at(peaks,i+j)/33
      return r
    })
    const location=(bearing,margin)=>{
      const p=((bearing/tau)%1+1)%1*count
      const j=Math.floor(p)
      const r=margin+at(curve,j)*(j+1-p)+at(curve,j+1)*(p-j)
      return [center[0]+r*Math.sin(bearing),center[1]-r*Math.cos(bearing)]
    }
    let preset
    const draw=()=>world.draw(w,heli.root.position,heli.root.visible?f.rotorSpeedRatio:0)
    const position=(a,step,pass)=>{
      let [x,z]=location(a,pass?265+2800*(1-step):187)
      const [u,v]=location(a+(pass?0:preset.dir*.167),pass?-400:-84)
      cam.position.set(x,pass?654-510*step:82+23*Math.cos(a*4),z)
      cam.lookAt(u,pass?136:95+22*Math.sin(a*2),v)
      cam.near=.165;cam.fov=pass?45:62;cam.updateProjectionMatrix()
      w.update(1/fps,x,cam.position.y,z)
      if(world.terrain.height(x,z)+15>cam.position.y)throw Error('Survey camera below clearance')
    }
    window.startSegment=async (params,label)=>{
      preset=params
      w.elapsed=0
      w.offset.set(0,0,0)
      Object.assign(w.config,{hour:preset.hour,rate:1,day:202,sky:preset.sky,windSpeed:preset.wind,windFrom:233})
      f.reset('approach')
      f.setMode('route')
      if(label==='landing'){
        w.update(0,f.position.x,f.position.y,f.position.z)
        heli.root.visible=true
        rig.switch(preset.view)
        heli.update(f,1,rig.inside)
        if(rig.inside)heli.furniture.update(f,w)
        rig.update(f,heli.root,0,input)
      }else{
        const pass=label!=='coast'
        const a=pass?+label*Math.PI/2:0
        heli.root.visible=false
        heli.root.position.set(25000,25000,25000)
        position(a,0,pass)
        w.update(0,cam.position.x,cam.position.y,cam.position.z)
      }
      for(let i=0;i<9;i++){
        draw()
        if(i<3)await new Promise(r=>setTimeout(r,45))
      }
    }
    window.captureFrame=async (label,index,n)=>{
      if(label==='landing'){
        const ticks=f.agl>18?25:10
        for(let i=0;i<ticks;i++){
          w.update(STEP,f.position.x,f.position.y,f.position.z)
          f.step(input,STEP,w)
          if(f.failed)throw Error(f.failed+' at '+f.simTime)
        }
        for(const e of f.events)if(e.type==='contact')rig.impact(e.strength)
        f.events.length=0
        if(rig.view!=='ground'&&f.agl<12)rig.switch('ground')
        heli.update(f,1,rig.inside)
        if(rig.inside)heli.furniture.update(f,w)
        rig.update(f,heli.root,ticks*STEP,input)
      }else{
        const pass=label!=='coast'
        const t=index/(n-1)
        position(pass?+label*Math.PI/2:preset.dir*tau*t,t,pass)
      }
      draw()
      const gl=world.renderer.getContext()
      if(gl.getError())throw Error('WebGL error during '+label)
      const frame=gl.canvas.toDataURL('image/jpeg',.923).split(',')[1]
      return {frame,grounded:f.grounded,range:f.range,t:f.simTime,cam:cam.position.toArray()}
    }
 },fps)
 for(const name of tasks){
    const preset=capturePresets[name]
    const times=[]
    const destination=directory+'/'+name
    const ff=spawn('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-y',
      '-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','-',
      '-c:v','libx264','-preset','veryfast','-threads','3','-crf','18','-pix_fmt','yuv420p',
      '-movflags','+faststart','-an',destination+'.mp4'],{stdio:['pipe','ignore','inherit']})
    const done=once(ff,'close')
    try{
      let frames=0
      const started=performance.now()
      const segments=name==='day'?['0','1','2','3','coast','landing']:['coast','landing']
      for(const label of segments){
        await page.evaluate(({preset,label})=>startSegment(preset,label),{preset,label})
        const n=fps*(label==='landing'?39:label==='coast'?22:4)
        let grounded=0,latest
        const first=frames
        for(let i=0;i<n;i++){
          const {frame,...data}=await page.evaluate(args=>captureFrame(...args),[label,i,n])
          latest=data
          if(!ff.stdin.write(Buffer.from(frame,'base64')))await once(ff.stdin,'drain')
          frames++
          if(label==='landing'&&data.grounded&&++grounded>=fps*2)break
        }
        if(label==='landing')assert.ok(grounded>=fps*2&&latest.range<1.5,'landing: '+JSON.stringify(latest))
        const record={name,label,first,frames:frames-first,renderSeconds:Math.round((performance.now()-started)/1000),latest}
        times.push(record)
        console.log(name,label,record.frames,record.renderSeconds+' s')
      }
      await writeFile(destination+'.json',JSON.stringify({fps,plan:preset,times},null,2)+'\n')
    }finally{
      ff.stdin.end()
      const [code]=await done
      assert.equal(code,0)
    }
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}
