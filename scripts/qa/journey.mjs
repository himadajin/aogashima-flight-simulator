/** Same 30 s takeoff inputs on desktop and touch followed by short cuts from
 * the playable scenarios. Real fixed steps, cameras, scene and sound. The cut
 * between flights skips time, individual shots run at normal speed. */
import {DEV_URL,isTouch} from './checks.ts'
import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {chromium} from 'playwright-core'

const fps=30,hz=48000
// --window records a continuous sunset arrival. Keep passenger mode on from
// departure so the pilot, flight dynamics and camera all see the whole trip.
const windowRun=process.argv.includes('--window')
const scenes=windowRun?[
  {name:'window',duration:120,hour:18.29,start:'ocean',view:'right',lead:126},
]:[
  {name:'title',duration:4,hour:15.7},
  {name:'departure',duration:30,hour:8.25,start:'hachi',controls:true},
  {name:'crossing',duration:5,hour:13.3,start:'ocean',view:'left'},
  {name:'showers',duration:5,hour:15,start:'ocean',view:'pilot',sky:'rain',wind:12},
  {name:'horizon',duration:5,hour:18.37,start:'approach',view:'chase',route:true},
  {name:'caldera',duration:7,hour:8.1,start:'orbit',view:'right'},
  {name:'turn',duration:6,hour:16.8,start:'orbit',view:'cinema',advance:32},
  {name:'landing',duration:10,hour:18.43,start:'approach',view:'ground',route:true,advance:69},
]
const length=scenes.reduce((n,s)=>n+s.duration,0)
const board=process.argv.includes('--board')
const devices=process.argv.slice(2).filter(arg=>!arg.startsWith('--'))
const out=windowRun?'.cache/qa/window':'.cache/qa/journey'
await mkdir(out,{recursive:true})

async function prepare({fps,hz,length,touch,board}){
  const {game,world,inspection}=window
  const {flight:f,rig,weather:w,heli,preferences}=game
  game.stop()
  const {terrainView}=await import('/scripts/qa/terrain-view.ts')
  await document.fonts.ready
  const {showcase}=await import('/src/player/camera.ts')
  const {FlightMix}=await import('/src/player/sound.ts')
  const audio=board?null:new OfflineAudioContext(2,hz*length,hz)
  const mix=audio?new FlightMix(audio):null
  if(mix)await mix.ready
  const {STEP:step,NEUTRAL:neutral}=await import('/src/sim/flight.ts')
  let clock=0,titleTime=0
  game.sound.contact=v=>mix?.contact(v,clock)
  preferences.graphics=touch?'auto':'high'
  if(!touch){world.quality=1;world.resize()}
  const canvas=world.renderer.domElement
  const render=()=>{
    world.draw(w,heli.root.position,f.rotorSpeedRatio)
    if(heli.cabin.visible)game.glass.draw(world.renderer,world.camera,heli.root,f)
    if(world.renderer.getContext().getError())throw Error('WebGL error in recording')
  }
  const title=dt=>{
    showcase(world.camera,f,titleTime,preferences.reducedMotion)
    const at=world.camera.position
    w.update(dt,at.x,at.y,at.z)
    f.simTime+=dt
    f.rotorAngle+=dt*f.frame.rpm*Math.PI/30
    heli.update(f,1,false)
    titleTime+=dt
  }
  const showSticks=({lift,forward,right})=>{
    for(const [side,x,y] of [['left',0,-lift],['right',right,-forward]]){
      const stick=document.querySelector('[data-stick="'+side+'"]')
      const radius=stick.clientWidth*.31
      stick.style.setProperty('--dx',x*radius+'px')
      stick.style.setProperty('--dy',y*radius+'px')
      stick.classList.toggle('engaged',!!(x||y))
    }
  }
  window.cue=async scene=>{
    const {name,hour,sky='fair',wind=4,view='chase',advance=0}=scene
    w.offset.set(0,0,0)
    w.elapsed=0
    Object.assign(w.config,{hour,rate:1,day:202,sky,windSpeed:wind,windFrom:232})
    if(name==='title'){
      titleTime=0
      title(0)
    }else{
      game.depart(scene.start)
      if(name==='crossing'){
        // Reproducible low-pass over a moving ship in open water.
        w.elapsed=623
        f.position.set(1768,46,-36166)
        f.lastPosition.copy(f.position)
        f.setMode('cruise')
      }
      if(scene.route)f.setMode('route')
      w.update(0,f.position.x,f.position.y,f.position.z)
      for(let i=0;i<advance/step;i++){
        w.update(step,f.position.x,f.position.y,f.position.z)
        f.step(neutral,step,w)
      }
      f.events.length=0
      rig.switch(view)
      inspection.step(0)
      if(scene.lead){
        for(let i=0;i<scene.lead*fps;i++)inspection.step(1/fps)
        if(f.failed||f.mode!=='cruise')throw Error('Departure did not remain in cruise')
      }
    }
    document.querySelector('#toast').classList.remove('active')
    document.querySelector('#toast').style.display='none'
    document.querySelector('#base').style.display=name==='title'||scene.controls?'':'none'
    world.sky.invalidate()
    // Warm the render targets for a fixed number of frames with physics paused.
    // Record the active layers because slow downloads can outlast this interval.
    const frames=18
    for(let k=0;k<frames;k++){
      render()
      await new Promise(r=>requestAnimationFrame(r))
    }
    const terrain=Object.values(world.islands).map(land=>
      terrainView(land.field.spec,land.mesh.material.uniforms,world.camera.position))
    return {name,frames,terrain}
  }
  window.sample=({scene,frame,index,capture})=>{
    const t=frame/fps,dt=1/fps
    clock=index/fps
    if(scene.name==='title')title(dt)
    else{
      let input=neutral
      if(scene.controls){
        if(frame===fps*8)rig.switch('pilot')
        if(frame===fps*15){f.setMode('route');rig.switch('cinema');document.querySelector('#base').style.display='none'}
        if(frame===fps*23)rig.switch('right')
        input={...neutral,lift:t<12?.94:0,forward:t>4&&t<14?.58:0,right:t>9&&t<11?.17:0}
        if(touch)showSticks(input)
      }
      const prior=f.mode
      inspection.step(dt,input,scene.controls&&t>=23?10:0)
      if(scene.lead){
        if(prior==='cruise'&&f.mode==='tour')window.turn=f.simTime
        if(!rig.passenger||f.agl<150||f.grounded)throw Error('Unexpected passenger approach')
      }
    }
    if(f.failed)throw Error(scene.name+' '+t+' '+f.failed)
    if(capture)render()
    mix?.update(f,w,rig,scene.name==='title'?.15:.65,clock)
    const hud=scene.name==='title'||scene.controls&&t<15
    const state=frame%fps===0||frame+1===fps*scene.duration?
      [scene.name,frame,...f.position.toArray(),...f.quaternion.toArray(),f.grounded,f.range]:undefined
    if(capture&&!hud&&!board&&!touch)return {state,jpeg:canvas.toDataURL('image/jpeg',.935).split(',')[1]}
    return {state}
  }
  window.finishFlight=async()=>{
    const rendered=await audio.startRendering()
    const l=rendered.getChannelData(0),r=rendered.getChannelData(1)
    const pcm=new Float32Array(l.length*2)
    let peak=0,energy=0
    for(let i=0;i<l.length;i++){
      pcm[2*i]=l[i];pcm[2*i+1]=r[i]
      peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]))
      energy+=l[i]**2+r[i]**2
    }
    if(!(peak>.01&&peak<=1))throw Error('Audio peak '+peak)
    window.pcm=new Uint8Array(pcm.buffer)
    return {peak,rms:Math.sqrt(energy/pcm.length),bytes:window.pcm.length}
  }
}

async function record(browser,device){
  const touch=isTouch(device)
  const prefix=out+'/'+device
  const errors=[]
  const page=await browser.newPage({hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1,
    viewport:touch?{width:844,height:390}:{width:1920,height:1080}})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,240))})
  const trace=[],warmup=[]
  let encoder,done
  try{
    await page.goto(DEV_URL)
    await page.waitForSelector('body[data-ready=true]',{state:'attached',timeout:30000})
    await page.evaluate(prepare,{fps,hz,length,touch,board})
    if(!board){
      encoder=spawn('ffmpeg',['-loglevel','error','-nostdin','-y','-f','image2pipe',
        '-framerate',String(fps),'-vcodec','mjpeg','-i','-','-an','-c:v','libx264','-preset',windowRun?'medium':'veryfast',
        '-threads','4','-crf',windowRun?'21':'18','-pix_fmt','yuv420p',prefix+'-frames.mp4'],{stdio:['pipe','ignore','inherit']})
      done=once(encoder,'close')
    }
    let index=0,shots=0
    for(const scene of scenes){
      const start=Date.now()
      warmup.push(await page.evaluate(s=>window.cue(s),scene))
      const n=scene.duration*fps
      const picks=windowRun?Array.from({length:24},(_,i)=>(i*5+2)*fps):scene.controls?[2,10,17,25].map(s=>s*fps):[4,Math.floor(n/2),n-3]
      for(let frame=0;frame<n;frame++,index++){
        const capture=!board||picks.includes(frame)
        const {state,jpeg}=await page.evaluate(x=>window.sample(x),{scene,frame,index,capture})
        if(state)trace.push(state)
        if(!capture)continue
        const image=jpeg?Buffer.from(jpeg,'base64'):await page.screenshot({type:'jpeg',quality:94})
        if(board)await writeFile(prefix+'-frame-'+String(shots++).padStart(2,'0')+'.jpg',image)
        else if(!encoder.stdin.write(image))await once(encoder.stdin,'drain')
      }
      console.log(device,scene.name,index+' frames',((Date.now()-start)/1000).toFixed(1)+' s')
    }
    const file=prefix+(board?'-board':'')+'.json'
    const result={device,fps,length,scenes,trace,warmup}
    if(windowRun){
      result.turn=await page.evaluate(()=>window.turn)
      assert(result.turn>130&&result.turn<195,'No automatic turn near the island')
      assert.equal(await page.evaluate(()=>window.game.flight.mode),'tour')
    }else assert(trace.at(-1).at(-2)&&trace.at(-1).at(-1)<1.5,'Landing not complete')
    assert.deepEqual(errors,[])
    if(!board){
      encoder.stdin.end()
      assert.equal((await done)[0],0)
      const audio=result.audio=await page.evaluate(()=>window.finishFlight())
      const blocks=[]
      for(let b=0;b<audio.bytes;b+=1048576){
        const data=await page.evaluate(pos=>{
          let base=''
          const bytes=window.pcm.subarray(pos,pos+1048576)
          for(let i=0;i<bytes.length;i+=16384)base+=String.fromCharCode(...bytes.subarray(i,i+16384))
          return btoa(base)
        },b)
        blocks.push(Buffer.from(data,'base64'))
      }
      await writeFile(prefix+'.pcm',Buffer.concat(blocks))
      const mux=spawn('ffmpeg',['-loglevel','error','-nostdin','-y','-i',prefix+'-frames.mp4',
        '-f','f32le','-ar',String(hz),'-ac','2','-i',prefix+'.pcm','-c:v','copy','-c:a','aac',
        '-b:a','192k','-af','afade=in:st=0:d=0.3,afade=out:st='+(length-.9)+':d=0.9',
        '-movflags','+faststart',prefix+'.mp4'],{stdio:'inherit'})
      assert.equal((await once(mux,'close'))[0],0)
      console.log(device,'audio',audio)
    }
    await writeFile(file,JSON.stringify(result,null,2)+'\n')
    return trace
  }finally{
    if(encoder&&!encoder.stdin.writableEnded)encoder.stdin.end()
    await page.close()
  }
}
const browser=await chromium.launch({channel:'chrome',args:['--enable-webgl']})
try{
  const results=[]
  for(const device of devices.length?devices:windowRun?['desktop']:['desktop','touch'])results.push(await record(browser,device))
  if(results.length>1){
    const flight=trace=>trace.filter(p=>p[0]!=='title')
    assert.deepEqual(flight(results[0]),flight(results[1]))
    console.log('Matching flight samples on both viewports',flight(results[0]).length)
  }
}finally{await browser.close()}
