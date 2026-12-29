/** End-to-end checks via real DOM actions. Works on a static Pages subpath. */
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium,webkit,firefox} from 'playwright-core'
const [engine='chrome',site='http://127.0.0.1:5188/',kind='desktop']=process.argv.slice(2)
const touch=kind!=='desktop'
const out='.cache/qa/'+engine+'-'+kind
await mkdir(out,{recursive:true})
const browser=await ({chrome:chromium,chromium,webkit,firefox})[engine].launch({
  headless:true,
  ...(engine==='chrome'?{channel:'chrome',args:['--enable-webgl','--enable-unsafe-swiftshader']}:{}),
  ...(engine==='firefox'?{firefoxUserPrefs:{'webgl.disabled':false,'webgl.force-enabled':true}}:{})
})
const errors=[],missing=[]
try{
  const context=await browser.newContext({hasTouch:touch,isMobile:touch&&engine!=='firefox',
    viewport:touch?{width:844,height:390}:{width:1280,height:720},deviceScaleFactor:touch?2:1,acceptDownloads:true})
  const page=await context.newPage()
  page.setDefaultTimeout(9500)
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,550));console.error('console',errors.at(-1))}})
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)})
  page.on('response',r=>{if(r.status()>=400)missing.push([r.status(),r.url()])})
  const shot=async name=>page.screenshot({path:out+'/'+name+'.jpg',quality:90})
  const ready=async()=>{
    await page.locator('body[data-ready=true]').waitFor({state:'attached',timeout:22000})
    await page.evaluate(()=>document.fonts.ready)
  }
  const act=name=>page.locator('[data-act="'+name+'"]').filter({visible:true}).last()
  async function click(name){
    if(touch)await act(name).tap()
    else await act(name).click()
  }
  const mode=()=>page.locator('#hud').getAttribute('data-mode')
  const tick=async(n=4)=>page.evaluate(async n=>{
    for(let i=0;i<n;i++)await new Promise(r=>requestAnimationFrame(r))
  },n)
  try{
    await page.goto(site)
    await ready()
    await shot('title')
    await click('payload')
    assert.equal(await page.locator('#total').textContent(),'5,560 kg')
    await click('seat-0')
    assert.equal(await page.locator('#total').textContent(),'5,478 kg')
    await click('back')
    await click('payload')
    assert.equal(await page.locator('#total').textContent(),'5,560 kg')
    await click('seat-0')
    const fuel=page.locator('[data-input=fuel]')
    await fuel.focus()
    await fuel.press('ArrowRight')
    assert.equal(await page.locator('#total').textContent(),'5,498 kg')
    await click('apply')
    await click('time')
    await click('sethour-4')
    await click('back')
    assert.ok((await act('time').innerText()).includes('15:42'))
    await click('weather')
    await click('sky-cumulus')
    await click('apply')
    assert.ok((await act('weather').innerText()).includes('積雲'))
    await click('options')
    await click('quality-medium')
    await click('back')
    await page.reload()
    await ready()
    await click('payload')
    assert.equal(await page.locator('#total').textContent(),'5,498 kg')
    await click('seat-reset')
    await click('apply')
    assert.ok((await act('weather').innerText()).includes('積雲'))
    await click('controls')
    await click('device-touch')
    await click('back')
    await click('locations')
    await click('start-orbit')
    await click('apply')
    await click('depart')
    await tick(18)
    assert.equal(await mode(),'tour')
    await shot('tour')
    await click('cameras')
    await click('view-right')
    await tick(22)
    assert.match(await page.locator('#hud').getAttribute('class'),/passenger/)
    await shot('window')
    await click('side')
    await tick()
    assert.equal(await page.locator('#seat').textContent(),'左の窓')
    await click('view-chase')
    await click('assist')
    await click('cruise')
    await tick()
    assert.equal(await mode(),'cruise')
    if(!touch){
      await page.keyboard.down('w')
      await tick(12)
      await page.keyboard.up('w')
      assert.equal(await mode(),'manual')
      await page.keyboard.press('Space')
      await tick()
      assert.equal(await mode(),'hover')
      await page.keyboard.press('g')
      await page.keyboard.press('p')
      await tick()
      const saved=page.waitForEvent('download')
      await click('capture')
      const download=await saved
      assert.ok(download.suggestedFilename().endsWith('.png'))
      await download.saveAs(out+'/image.png')
      await click('photo')
      await page.keyboard.press('Escape')
      await click('resume')
    }else{
      if(engine==='chrome'){
        const control=await context.newCDPSession(page)
        const st=async(type,points)=>control.send('Input.dispatchTouchEvent',{type,touchPoints:points})
        const l=await page.locator('[data-stick=left]').boundingBox()
        const r=await page.locator('[data-stick=right]').boundingBox()
        const a={id:21,x:l.x+l.width*.5,y:l.y+l.height*.5},b={id:22,x:r.x+r.width*.5,y:r.y+r.height*.5}
        await st('touchStart',[a,b])
        await st('touchMove',[{...a,y:a.y-25},{...b,x:b.x+34}])
        await tick(12)
        assert.equal(await mode(),'manual')
        assert.equal(await page.locator('[data-stick].engaged').count(),2)
        await st('touchEnd',[])
        await tick(4)
        assert.equal(await page.locator('[data-stick].engaged').count(),0)
      }
      await page.setViewportSize({width:390,height:844})
      await tick(9)
      await shot('portrait')
      await click('cameras')
      await click('view-pilot')
      await tick()
    }
    await click('back')
    await click('restart')
    await click('confirm-restart')
    await tick()
    assert.equal(await mode(),'tour')
    await click('back')
    await click('quit')
    await click('confirm-quit')
    await click('locations')
    await click('start-hachi')
    await click('apply')
    await click('depart')
    await tick(14)
    assert.equal(await mode(),'manual')
    await shot('airport')
    await click('assist')
    await click('route')
    await tick(4)
    assert.equal(await mode(),'route')
    if(!touch){
      for(const [key,name] of Object.entries({1:'chase',2:'pilot',3:'copilot',4:'port',5:'starboard',6:'nose',7:'tail',8:'gear',9:'ground',0:'cinema'})){
        await page.keyboard.press(key)
        await tick()
        await shot(name)
      }
    }
    await click('back')
    await click('options')
    await click('credits')
    await page.locator('.attribution').waitFor()
    assert.deepEqual(errors,[])
    assert.deepEqual(missing,[])
    const result=await page.evaluate(()=>{
      const gl=document.querySelector('canvas').getContext('webgl2')
      const ext=gl.getExtension('WEBGL_debug_renderer_info')
      const bytes=performance.getEntriesByType('resource').reduce((total,r)=>total+r.encodedBodySize,0)
      return {gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),bytes,
        version:navigator.userAgent,storage:localStorage.length}
    })
    console.log('PASS',engine,kind,result)
    await writeFile(out+'/report.json',JSON.stringify({engine,kind,result,errors,missing},null,2))
  }catch(e){
    await shot('failure')
    console.error((await page.locator('#ui').innerText()).slice(0,280))
    throw e
  }
}finally{
  await browser.close()
}
