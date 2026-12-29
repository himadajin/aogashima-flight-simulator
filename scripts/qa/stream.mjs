/** Isolate the first upload of the large Hachijo orthophoto from startup,
 * traffic and scene changes by releasing the response during takeoff. */
import {chromium} from 'playwright-core'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const [base='http://127.0.0.1:5189/aogashima-flight-simulator/',device='desktop']=process.argv.slice(2)
assert(['desktop','touch'].includes(device))
const touch=device==='touch'
const out='.cache/qa/stream-'+device
await mkdir(out,{recursive:true})
for(let i=0;i<3;i++){
  const browser=await chromium.launch({channel:'chrome',args:['--enable-webgl']})
  const errors=[]
  try{
    const page=await browser.newPage({viewport:touch?{width:844,height:390}:{width:1440,height:810},
      deviceScaleFactor:touch?2:1,isMobile:touch,hasTouch:touch})
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])})
    const gate=Promise.withResolvers()
    await page.route('**/geo/hachi.webp',async route=>{
      await gate.promise
      await route.continue()
    })
    await page.goto(base)
    await page.waitForSelector('body[data-ready=true]',{state:'attached'})
    for(const name of ['locations','start-hachi','apply','depart','assist','route']){
      const el=page.locator('[data-act="'+name+'"]').filter({visible:true}).last()
      if(touch)await el.tap()
      else await el.click()
    }
    await page.waitForSelector('#hud[data-mode=route]',{state:'attached'})
    setTimeout(gate.resolve,950)
    const report=await page.evaluate(async()=>{
      const frame=()=>new Promise(requestAnimationFrame)
      const begin=await frame(),times=[]
      let now=begin
      while(now-begin<5000){
        const t=await frame()
        times.push(t-now)
        now=t
      }
      const resource=performance.getEntriesByType('resource').find(e=>e.name.endsWith('/geo/hachi.webp'))
      const sorted=times.slice().sort((a,b)=>a-b)
      return {mode:document.querySelector('#hud')?.dataset.mode,received:resource?.responseEnd-begin,
        fps:times.length*1000/(now-begin),p95:sorted[Math.floor(.95*times.length)],max:sorted.at(-1),times}
    })
    await writeFile(out+'/'+i+'.json',JSON.stringify({base,device,report,errors},null,2)+'\n')
    assert.deepEqual(errors,[])
    assert.equal(report.mode,'route')
    assert(report.received>0&&report.received<4000,'Image must arrive during the measurement')
    console.log(device,i+1,'arrival',Math.round(report.received),'ms, p95',report.p95.toFixed(1),'ms, max',report.max.toFixed(1),'ms')
  }finally{await browser.close()}
}
