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
  await page.waitForSelector('body[data-ready=true]',{state:'attached',timeout:30000})
  await page.locator('[data-act=depart]').tap()
  await page.locator('#hud').waitFor()
  const cdp=await page.context().newCDPSession(page)
  const fingers=async(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints})
  const read=()=>page.evaluate(async()=>{
    for(let i=0;i<3;i++)await new Promise(requestAnimationFrame)
    const {rig,input,f}=game
    return {zoom:rig.zoom,offset:rig.desiredOffset,tilt:rig.desiredTilt,mode:f.mode,...input.value}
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
  const start=async()=>{
    await fingers('Start',left,right)
    await fingers('Move',{...left,y:left.y-30},{...right,x:right.x+26})
    const airborne=await read()
    assert(airborne.lift>.3&&airborne.right>.3&&airborne.mode==='manual')
  }
  const checkClear=async()=>{
    const f=await read()
    assert(f.lift===0&&f.right===0&&f.forward===0&&f.yaw===0)
    assert.equal(await page.locator('[data-stick].engaged').count(),0)
  }
  await start()
  await fingers('Cancel')
  await checkClear()
  await start()
  await page.setViewportSize({width:390,height:844})
  await checkClear()
  await fingers('End')
  assert.deepEqual(errors,[])
  console.log('PASS pinch, pan, two taps, simultaneous sticks, touch cancellation and portrait rotation',pinch.zoom,pan.offset)
}finally{await browser.close()}
