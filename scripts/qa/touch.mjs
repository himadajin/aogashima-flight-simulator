/** Use Chrome's touch protocol, then read the input and camera state through
 * the Vite-only inspector. No synthetic clicks on the game's own buttons. */
import {DEV_URL} from './checks.ts'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'

const browser=await chromium.launch({channel:'chrome',args:['--enable-webgl']})
try{
  const page=await browser.newPage({hasTouch:true,isMobile:true,deviceScaleFactor:2,viewport:{width:844,height:390}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(process.argv[2]??DEV_URL)
  const tap=name=>page.locator('button[data-act="'+name+'"]').filter({visible:true}).last().tap()
  const depart=async()=>{
    await page.waitForSelector('body[data-ready=true]',{state:'attached',timeout:30000})
    await tap('depart')
    await page.locator('#hud').waitFor()
    return page.locator('#toast.active').innerText()
  }
  assert.match(await depart(),/景色をドラッグ/)
  const cdp=await page.context().newCDPSession(page)
  const fingers=async(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints})
  const read=()=>page.evaluate(async()=>{
    for(let i=0;i<3;i++)await new Promise(requestAnimationFrame)
    return window.inspection.controls()
  })
  const a={id:1,x:382,y:155},b={id:2,x:462,y:155}
  await fingers('Start',a,b)
  await fingers('Move',{...a,x:326},{...b,x:518})
  await fingers('End')
  const pinch=await read()
  assert(pinch.zoom>1.8&&pinch.offset===0&&pinch.mode==='cruise')
  await fingers('Start',a)
  await fingers('Move',{...a,x:608,y:204})
  await fingers('End')
  const pan=await read()
  assert(Math.abs(pan.offset)>.45&&Math.abs(pan.tilt)>.07&&pan.mode==='cruise')
  for(let i=0;i<2;i++)await page.touchscreen.tap(a.x,a.y)
  const centered=await read()
  assert(centered.zoom===1&&centered.offset===0&&centered.tilt===0)
  const center=async(side,id)=>{
    const box=await page.locator('[data-stick="'+side+'"]').boundingBox()
    return {id,x:box.x+box.width*.5,y:box.y+box.height*.5}
  }
  const left=await center('left',1),right=await center('right',2)
  const start=async(game=true)=>{
    await fingers('Start',left,right)
    await fingers('Move',{...left,y:left.y-30},{...right,x:right.x+26})
    const f=await read()
    if(game)assert(f.forward>.3&&f.yaw>.3&&f.lift===0&&f.right===0)
    else assert(f.lift>.3&&f.right>.3&&f.forward===0&&f.yaw===0)
    assert.equal(f.mode,'manual')
  }
  const checkClear=async()=>{
    const f=await read()
    assert(f.lift===0&&f.right===0&&f.forward===0&&f.yaw===0)
    assert.equal(await page.locator('[data-stick].engaged').count(),0)
  }
  await start()
  await fingers('Cancel')
  await checkClear()
  // Move while looking around with the other thumb.
  await fingers('Start',left,b)
  await fingers('Move',{...left,y:left.y-30},{...b,x:570})
  const moving=await read()
  assert(moving.forward>.3&&Math.abs(moving.offset)>.4&&moving.yaw===0)
  await fingers('End')
  await checkClear()
  const checkPhoto=async game=>{
    await tap('photo')
    await page.locator('#photo').waitFor()
    const before=await page.evaluate(()=>window.world.camera.position.toArray())
    await start(game)
    await fingers('End')
    await checkClear()
    assert.notDeepEqual(await page.evaluate(()=>window.world.camera.position.toArray()),before)
    await tap('photo')
  }
  await checkPhoto(true)
  const change=async layout=>{
    await tap('back')
    await tap('options')
    await tap('layout-'+layout)
    const preview=page.locator('.pad-diagram .stick').first()
    assert.match(await preview.innerText(),layout==='game'?/前進/:/上昇/)
    await tap('back')
    await tap('resume')
    await checkClear()
  }
  await change('drone')
  await start(false)
  await fingers('End')
  await checkClear()
  await checkPhoto(false)
  await page.reload()
  assert.doesNotMatch(await depart(),/景色をドラッグ/)
  await start(false)
  await fingers('Cancel')
  await checkClear()
  await change('game')
  await start()
  await page.setViewportSize({width:390,height:844})
  await checkClear()
  await fingers('End')
  // Load an older save, then check both takeoff prompts across reloads.
  await page.evaluate(()=>localStorage.setItem('aogashima-flight/v1',JSON.stringify({departure:'hachi',volume:20})))
  await page.reload()
  const legacy=await depart()
  assert.match(legacy,/左パッド ↑/)
  assert.match(legacy,/景色をドラッグ/)
  await change('game')
  await page.reload()
  const switched=await depart()
  assert.match(switched,/右パッド ↑/)
  assert.doesNotMatch(switched,/景色をドラッグ/)
  assert.deepEqual(errors,[])
  console.log('PASS gestures, both layouts, photo mode, cancellation, rotation, legacy saves and first-flight hints')
}finally{await browser.close()}
