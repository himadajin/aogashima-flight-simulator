/** Fresh Pages load under constrained conditions and the entire unattended
 * right-window approach. Uses only visible controls, never a dev hook. */
import {STATIC_URL,siteOutput,READY_TRANSFER_BYTES,FLIGHT_TRANSFER_BYTES} from './checks.ts'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdir,writeFile} from 'node:fs/promises'

const url=process.argv[2]??STATIC_URL
const out=siteOutput(url,'mobile')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-webgl']})
const errors=[],states=[]
try{
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:2})
  const cdp=await page.context().newCDPSession(page)
  page.on('requestfailed',r=>{if(!r.failure()?.errorText.includes('ERR_ABORTED'))errors.push(r.url())})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])})
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditionsByRule',{
    matchedNetworkConditions:[{urlPattern:'',latency:125,downloadThroughput:1_250_000,
      uploadThroughput:250_000,connectionType:'cellular4g'}]
  })
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:3})
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:47,right:47,top:0,bottom:21}})
  await page.addInitScript(()=>{
    const readings=window.readings=[]
    let prev=-1
    const track=()=>{
      const el=document.querySelector('progress')
      if(el&&el.value!==prev){
        readings.push([performance.now(),el.value])
        prev=el.value
      }
      if(!document.body?.dataset.ready)requestAnimationFrame(track)
    }
    requestAnimationFrame(track)
  })
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:60000})
  await page.locator('body[data-ready=true]').waitFor({state:'attached',timeout:60000})
  const startup=await page.evaluate(()=>{
    const items=performance.getEntriesByType('resource')
    const sum=key=>items.reduce((total,x)=>total+x[key],0)
    return {readyMs:performance.now(),readings:window.readings,transferred:sum('transferSize'),encoded:sum('encodedBodySize'),
      paints:performance.getEntriesByType('paint').map(p=>[p.name,p.startTime])}
  })
  console.log('ready',startup)
  assert(startup.transferred<=READY_TRANSFER_BYTES,'Mobile startup exceeded 20 MB')
  const act=key=>page.locator('[data-act="'+key+'"]').filter({visible:true}).last().tap()
  await act('depart')
  const begin=await page.evaluate(()=>performance.now())
  const sample=async name=>{
    const s=await page.evaluate(begin=>{
      const read=selector=>document.querySelector(selector)?.textContent
      const resources=performance.getEntriesByType('resource')
      const gl=document.querySelector('canvas').getContext('webgl2')
      return {seconds:(performance.now()-begin)/1000,range:read('#range'),note:read('#toast.active'),
        seat:read('#seat'),mode:document.querySelector('#hud')?.dataset.mode,
        canvas:[gl.drawingBufferWidth,gl.drawingBufferHeight],bytes:resources.reduce((n,e)=>n+e.transferSize,0)}
    },begin)
    states.push({name,...s})
    await page.screenshot({path:out+'/'+name+'.jpg',quality:92})
    console.log(name,s)
    return s
  }
  const wait=async(selector,timeout=15000)=>page.waitForSelector(selector,{state:'attached',timeout})
  await act('cameras')
  await act('view-right')
  await wait('#hud.passenger.quiet[data-mode=cruise]')
  assert.equal((await sample('ocean')).seat,'右の窓')
  await page.locator('#toast.active').filter({hasText:'海側へ旋回'}).waitFor({state:'attached',timeout:270000})
  const warning=await sample('notice')
  assert.equal(warning.mode,'cruise')
  await wait('#hud.passenger.quiet[data-mode=tour]',45000)
  const turn=await sample('turn')
  assert(turn.seconds-warning.seconds>4,'Pilot must have time to take over')
  // Allow the real turn to carry the caldera into the right window.
  await page.waitForFunction(start=>performance.now()-start>60000,begin+turn.seconds*1000,{timeout:90000})
  const island=await sample('island')
  assert.equal(island.mode,'tour')
  assert.equal(island.seat,'右の窓')
  assert(island.bytes<=FLIGHT_TRANSFER_BYTES,'Transfer through the island view exceeded 80 MB')
  await page.touchscreen.tap(500,170)
  await wait('#hud.passenger:not(.quiet)')
  await page.locator('#seat').tap()
  await page.waitForFunction(()=>document.querySelector('#seat')?.textContent==='左の窓')
  await act('view-chase')
  await wait('#hud:not(.passenger)[data-mode=tour]')
  const stick=await page.locator('[data-stick=right]').boundingBox()
  const x=stick.x+stick.width/2,y=stick.y+stick.height/4
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]})
  await wait('#hud[data-mode=manual]')
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await sample('manual')
  await writeFile(out+'/results.json',JSON.stringify({url,startup,states,errors},null,2)+'\n')
  assert.deepEqual(errors,[])
  console.log('PASS mobile viewport at 10 Mbps, 125 ms latency, CPU x3 slowdown')
}finally{await browser.close()}
