/** Unaccelerated end-to-end run against the *static* Pages build. There
 * is no dependency on window.game, dev code or the inspect query string. */
import {STATIC_URL,siteOutput,isTouch,READY_TRANSFER_BYTES,FLIGHT_TRANSFER_BYTES} from './checks.ts'
import {chromium} from 'playwright-core'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const [url=STATIC_URL,kind='desktop',start='hachi']=process.argv.slice(2)
const touch=isTouch(kind)
assert(['aoga','hachi'].includes(start),'Expected aoga or hachi')
// Fresh profiles show the aircraft datum above mean sea level in metres.
const destination=start==='hachi'?'aoga':'hachi'
const arrivalAltitudeM={aoga:272,hachi:91}
const toleranceM=1
const folder=siteOutput(url,'soak-'+kind+'-'+start)
const viewport=touch?{width:844,height:390}:{width:1440,height:810}
await mkdir(folder,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-webgl']})
const issues=[]
try{
  const page=await browser.newPage({viewport,deviceScaleFactor:touch?2:1,isMobile:touch,hasTouch:touch})
  page.on('console',m=>{if(m.text().startsWith('minute '))console.log(m.text());if(m.type()==='error'||m.text().includes('CONTEXT_LOST'))issues.push(m.text().slice(0,300))})
  page.on('pageerror',err=>issues.push(err.message))
  page.on('response',r=>{if(r.status()>=400)issues.push([r.url(),r.status()])})
  await page.goto('about:blank')
  const blank=await page.evaluate(async()=>{
    const samples=[]
    for(let i=0;i<80;i++)samples.push(await new Promise(r=>requestAnimationFrame(r)))
    return (samples.at(-1)-samples[0])/(samples.length-1)
  })
  await page.goto(url)
  page.setDefaultTimeout(30000)
  await page.locator('body[data-ready=true]').waitFor({state:'attached'})
  const startup=await page.evaluate(()=>{
    const gl=document.querySelector('#world').getContext('webgl2')
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    const samples=performance.getEntriesByType('resource')
    return {loadMs:performance.now(),userAgent:navigator.userAgent,
      gpu:gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER),
      encoded:samples.reduce((n,r)=>n+r.encodedBodySize,0),
      transferred:samples.reduce((n,r)=>n+r.transferSize,0),
      dpr:devicePixelRatio,canvas:[gl.drawingBufferWidth,gl.drawingBufferHeight]}
  })
  console.log('ready',kind,start,blank,startup)
  const click=async action=>{
    const trigger=page.locator('[data-act="'+action+'"]').filter({visible:true}).last()
    if(touch)await trigger.tap()
    else await trigger.click()
  }
  for(const name of ['locations','start-'+start,'apply','depart','assist','route'])await click(name)
  await page.locator('#hud[data-mode=route]').waitFor({state:'attached'})
  // The units are filled in by the first instrument update.
  await page.locator('#height-unit').filter({hasText:/\S/}).waitFor({state:'attached'})
  assert.equal(await page.locator('#speed-unit').textContent(),'km/h')
  assert.equal(await page.locator('#height-unit').textContent(),'ALT  m')
  // Sample in the tab to measure the app's presentation rhythm. Node IPC,
  // screen recording, screenshots and extra polling are kept out of the loop.
  const summary=await page.evaluate(async()=>{
    performance.setResourceTimingBufferSize(1500)
    const measure=a=>{
      if(!a.length)return null
      const sorted=a.slice().sort((u,v)=>u-v)
      const mean=a.reduce((x,y)=>x+y,0)/a.length
      // Zero-based lower sample, matching stream and scenes.
      const quant=q=>sorted[Math.floor(q*(a.length-1))]
      return {frames:a.length,fps:1000/mean,mean,p50:quant(.5),p95:quant(.95),p99:quant(.99),
        // Allow 0.1 ms of timer jitter above three 60 Hz intervals.
        max:sorted.at(-1),over50:a.filter(t=>t>50.1).length,over100:a.filter(t=>t>100).length}
    }
    const all=[],minutes=[],recent=[],resizes=[]
    const gl=document.querySelector('#world').getContext('webgl2')
    let begin=0,prev=0,airborne=false,landing=0,w=0,stop=''
    let maxGap=0,maxAt=0
    const snap=()=>{
      const hud=document.querySelector('#hud')
      return {mode:hud?.dataset.mode,ground:hud?.classList.contains('ground'),
        speed:document.querySelector('#speed')?.textContent,altitude:document.querySelector('#height')?.textContent,
        range:document.querySelector('#range')?.textContent}
    }
    await new Promise(resolve=>{
      function frame(now){
        if(!prev)begin=now
        else{
          const dt=now-prev
          all.push(dt);recent.push(dt)
          if(dt>maxGap){maxGap=dt;maxAt=now-begin}
        }
        prev=now
        const elapsed=now-begin
        const hud=document.querySelector('#hud')
        const onGround=hud?.classList.contains('ground')
        if(!onGround&&elapsed>1000)airborne=true
        if(gl.drawingBufferWidth!==w){
          w=gl.drawingBufferWidth
          resizes.push([Math.round(elapsed),w,gl.drawingBufferHeight])
        }
        if(elapsed>=60000*(minutes.length+1)){
          minutes.push({elapsed,frame:measure(recent),heap:performance.memory?.usedJSHeapSize,...snap()})
          const m=minutes.at(-1)
          console.log('minute '+minutes.length+' '+m.mode+' '+m.range+' '+m.altitude+' '+m.frame.fps.toFixed(1)+' fps, p95 '+m.frame.p95.toFixed(2)+' ms')
          recent.length=0
        }
        if(onGround&&airborne&&hud?.dataset.mode==='manual'){
          if(!landing)landing=now
          if(now-landing>1200)stop='arrived'
        }
        if(elapsed>1680000)stop='timeout'
        if(document.querySelector('[data-act=retry]')||gl.isContextLost())stop='context lost'
        if(document.querySelector('[data-act=recover]'))stop='crash'
        if(stop)resolve()
        else requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
    const resources=performance.getEntriesByType('resource')
    const report={ms:prev-begin,stop,maxAt,minutes,resizes,aggregate:measure(all),
      first20:measure(all.slice(0,minutes.slice(0,20).reduce((total,m)=>total+m.frame.frames,0))),
      encoded:resources.reduce((n,r)=>n+r.encodedBodySize,0),
      transfer:resources.reduce((n,r)=>n+r.transferSize,0),resources:resources.length,...snap()}
    return report
  })
  const result={url,kind,start,destination,viewport,blank,startup,summary,issues}
  await writeFile(folder+'/result.json',JSON.stringify(result,null,2)+'\n')
  console.log(JSON.stringify({stop:summary.stop,ms:summary.ms,aggregate:summary.aggregate,
    first20:summary.first20,transferBytes:summary.transfer,encodedBodyBytes:summary.encoded,issues},null,2))
  await page.screenshot({path:folder+'/result.jpg',quality:86})
  assert.equal(summary.stop,'arrived')
  assert.equal(summary.ground,true)
  assert.equal(summary.mode,'manual')
  // The display rounds to metres. routes.mjs checks the simulated position.
  assert.equal(summary.range,'0 m')
  assert(Math.abs(Number(summary.altitude)-arrivalAltitudeM[destination])<=toleranceM,
    'Unexpected arrival altitude at '+destination+' (m)')
  assert(summary.minutes.length>=20)
  assert(startup.transferred<=READY_TRANSFER_BYTES,'First interaction exceeded 20 MB')
  assert(summary.transfer<=FLIGHT_TRANSFER_BYTES,'Flight exceeded 80 MB')
  assert.deepEqual(issues,[])
}finally{await browser.close()}
