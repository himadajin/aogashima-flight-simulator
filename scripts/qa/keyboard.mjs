/** Keyboard navigation through nested dialogs, anchors, range inputs and flight. */
import {STATIC_URL} from './checks.ts'
import assert from 'node:assert/strict'
import {chromium,webkit,firefox} from 'playwright-core'
const [engine='chrome',url=STATIC_URL]=process.argv.slice(2)
assert(['chrome','webkit','firefox'].includes(engine),'Unknown browser engine')
const browser=await ({chrome:chromium,webkit,firefox})[engine].launch({
  headless:true,
  ...(engine==='chrome'?{channel:'chrome',args:['--enable-webgl']}:{}),
  ...(engine==='firefox'?{firefoxUserPrefs:{'webgl.disabled':false,'webgl.force-enabled':true}}:{})
})
try{
  const page=await browser.newPage({viewport:{width:1180,height:706}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(url)
  await page.waitForSelector('body[data-ready=true]',{state:'attached'})
  const press=k=>page.keyboard.press(k)
  const act=name=>page.locator('[data-act="'+name+'"]').filter({visible:true}).last()
  const focused=()=>page.evaluate(()=>document.activeElement?.getAttribute('data-act'))
  const find=async name=>{
    await act(name).focus()
    assert.equal(await focused(),name)
  }
  await find('time')
  await press('Enter')
  const slider=page.locator('[data-input=hour]')
  await slider.focus()
  assert.equal(await slider.inputValue(),'942')
  await press('ArrowRight')
  assert.equal(await slider.inputValue(),'943')
  await press('Escape')
  assert.equal(await focused(),'time')
  assert((await act('time').innerText()).includes('15:42'))
  await find('options')
  await press('Enter')
  await find('credits')
  await press('Enter')
  const link=page.locator('a[href="licenses.txt"]')
  await link.focus()
  await page.evaluate(()=>{
    window.links=[]
    document.addEventListener('click',e=>{
      const a=e.target.closest('a')
      if(a){window.links.push(a.getAttribute('href'));e.preventDefault()}
    },true)
  })
  await press('Enter')
  assert.deepEqual(await page.evaluate(()=>window.links),['licenses.txt'])
  assert(await page.locator('[data-panel=credits]').isVisible())
  await press('Escape')
  assert.equal(await focused(),'credits')
  await press('Escape')
  assert.equal(await focused(),'options')
  await find('depart')
  await press('Enter')
  await page.waitForSelector('#hud[data-mode=cruise]',{state:'attached'})
  await press('KeyX')
  assert.equal(await focused(),'view-chase')
  await press('ArrowUp')
  assert.equal(await focused(),'view-tail')
  await press('ArrowUp')
  assert.equal(await focused(),'view-gear')
  await press('ArrowRight')
  assert.equal(await focused(),'view-right')
  await press('Enter')
  await page.locator('#hud.passenger').waitFor({state:'attached'})
  await press('Digit1')
  await page.locator('#hud:not(.passenger)').waitFor({state:'attached',timeout:3500})
  assert.deepEqual(errors,[])
  console.log('PASS',engine,'keyboard time, credits, focus return, aircraft diagram, passenger view and chase return')
}finally{await browser.close()}
