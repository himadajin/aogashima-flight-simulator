/** Real Chrome, uninstrumented production bundle. Interrupt resources, GPU,
 * input devices and storage at the browser boundary, then resume via the UI. */
import {STATIC_URL,siteOutput} from './checks.ts'
import {chromium} from 'playwright-core'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'

const url=process.argv[2]??STATIC_URL
const browser=await chromium.launch({channel:'chrome',args:['--enable-webgl']})
const out=siteOutput(url,'resilience')
await mkdir(out,{recursive:true})
const errors=[]
try{
  const page=await browser.newPage({viewport:{width:1120,height:640},acceptDownloads:true})
  const catchErrors=p=>{
    p.on('pageerror',err=>{errors.push(err.message);console.error(err.message)})
    p.on('console',m=>{
      if(/GL_INVALID|Shader Error|WebGL.*INVALID|shader failed/i.test(m.text()))errors.push(m.text().slice(0,420))
    })
    p.setDefaultTimeout(22000)
  }
  catchErrors(page)
  const ready=p=>p.waitForSelector('body[data-ready=true]',{state:'attached'})
  const act=name=>page.locator('[data-act="'+name+'"]').filter({visible:true}).last()
  const mode=async m=>page.waitForSelector('#hud[data-mode="'+m+'"]',{state:'attached'})
  const next=async(n=3)=>page.evaluate(async count=>{
    for(let i=0;i<count;i++)await new Promise(r=>requestAnimationFrame(r))
  },n)
  await page.route('**/geo/aoga.bin',r=>r.fulfill({status:503,body:'test'}),{times:1})
  await page.goto(url)
  await act('retry').waitFor()
  await act('retry').click()
  await ready(page)
  console.log('Startup resource retry passed')
  await act('depart').click()
  await mode('cruise')
  await page.keyboard.press('KeyP')
  await page.waitForSelector('#photo')
  for(const key of ['KeyN','KeyB','KeyX','KeyF','Digit4','KeyC','KeyG'])await page.keyboard.press(key)
  assert.equal(await page.locator('#photo .rule').isVisible(),false)
  assert.equal(await page.locator('[data-panel]').count(),0)
  const download=page.waitForEvent('download')
  await page.keyboard.press('Space')
  assert.match((await download).suggestedFilename(),/\.png$/)
  await page.keyboard.press('Escape')
  await mode('cruise')
  await page.keyboard.press('KeyH')
  assert.equal(await page.locator('#toast.active').count(),0)
  await page.keyboard.press('KeyH')
  console.log('Photo controls isolated from flight inputs')
  await page.keyboard.down('KeyW')
  await mode('manual')
  await page.evaluate(()=>dispatchEvent(new Event('blur')))
  await act('resume').click()
  await page.keyboard.press('Space')
  await mode('hover')
  await page.keyboard.up('KeyW')
  await next()
  await mode('hover')
  const before=await page.locator('#range').textContent()
  await page.evaluate(()=>{
    const gl=document.querySelector('#world').getContext('webgl2')
    window.loss=gl.getExtension('WEBGL_lose_context')
    window.loss.loseContext()
  })
  await page.waitForSelector('#graphics-interruption')
  await page.evaluate(()=>window.loss.restoreContext())
  await ready(page)
  assert.equal(await page.locator('#graphics-interruption').count(),0)
  assert.equal(await page.locator('#range').textContent(),before)
  await act('resume').click()
  await next(28)
  await mode('hover')
  await page.screenshot({path:out+'/restored.jpg'})
  console.log('Window blur and WebGL restoration passed')
  await page.evaluate(()=>{
    window.pad={connected:true,index:0,mapping:'standard',axes:[0,0,0,0],
      buttons:Array.from({length:16},()=>({pressed:false,value:0}))}
    Object.defineProperty(navigator,'getGamepads',{value:()=>[window.pad]})
  })
  const press=async i=>{
    await page.evaluate(index=>window.pad.buttons[index].pressed=true,i)
    await next(2)
    await page.evaluate(index=>window.pad.buttons[index].pressed=false,i)
    await next(2)
  }
  await press(10)
  await mode('route')
  await page.evaluate(()=>window.pad.axes[0]=.82)
  await mode('manual')
  await page.evaluate(()=>{
    window.pad.connected=false
    dispatchEvent(Object.assign(new Event('gamepaddisconnected'),{gamepad:window.pad}))
  })
  await act('resume').click()
  await next()
  await mode('manual')
  console.log('Simulated Gamepad API and disconnect passed')
  await page.close()
  const restricted=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:844,height:390}})
  catchErrors(restricted)
  await restricted.addInitScript(()=>{
    const deny=()=>{throw new DOMException('Blocked in test','SecurityError')}
    Object.defineProperty(window,'localStorage',{get:deny})
    Object.defineProperty(navigator,'getGamepads',{value:deny})
    Object.defineProperty(window,'createImageBitmap',{value:undefined})
  })
  let blocked=0
  await restricted.route('**/geo/detail/aoga-*',r=>{blocked++;return r.fulfill({status:503,body:'test'})})
  await restricted.goto(url)
  await ready(restricted)
  for(const id of ['locations','start-aoga','apply','depart','assist','route'])
    await restricted.locator('[data-act="'+id+'"]').filter({visible:true}).last().tap()
  await restricted.waitForSelector('#hud[data-mode=route]:not(.ground)')
  await restricted.screenshot({path:out+'/fallback.jpg'})
  assert(blocked>0)
  console.log('Touch start without bitmap decoding, storage, gamepad and '+blocked+' detail resources passed')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
