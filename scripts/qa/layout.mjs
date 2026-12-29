/** Check actual touch targets, including scrollable panels, on rotating small
 * and tablet viewports. Pixel captures are for checking contrast and framing. */
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'

const url=process.argv[2]??'http://127.0.0.1:5189/aogashima-flight-simulator/'
const out='.cache/qa/layout'
const sizes=[[320,568],[360,740],[375,667],[390,844],[430,932],[568,320],[640,360],[667,375],[720,360],[812,375],[844,390],[932,430],[768,1024],[1024,768],[1366,768]]
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--enable-webgl']})
const issues=[],small=[],checked=[]
try{
  const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:844,height:390}})
  page.setDefaultTimeout(18000)
  page.on('pageerror',e=>issues.push({exception:e.message}))
  const tap=async name=>page.locator('[data-act="'+name+'"]').filter({visible:true}).last().tap()
  await page.goto(url)
  await page.locator('body[data-ready=true]').waitFor({state:'attached'})
  await page.evaluate(()=>document.fonts.ready)
  await page.addStyleTag({content:'*{animation:none!important;transition:none!important}'})
  const check=async name=>{
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height})
      // The cabin controls intentionally hide after a few seconds.
      if(name==='passenger')await page.touchscreen.tap(width/2,height/2)
      const report=await page.evaluate(async()=>{
        for(let i=0;i<4;i++)await new Promise(r=>requestAnimationFrame(r))
        const panel=document.querySelector('[data-panel]')
        const root=panel||document.querySelector('#base')
        const overflow=[],collisions=[],tiny=[],faded=[]
        const rects=[]
        const box=el=>el.getBoundingClientRect()
        const cut=root.querySelector('.panel-body')
        if(cut&&cut.scrollWidth>cut.clientWidth+2)overflow.push('panel width')
        const heading=root.querySelector('h2')
        if(heading&&box(heading).height>44)overflow.push('wrapped heading')
        const seen=new Set()
        for(const el of root.querySelectorAll('button,a[href],input,[data-stick],.readout,.direction,.wordmark')){
          const r=box(el)
          if(!r.width||!r.height||getComputedStyle(el).visibility==='hidden')continue
          if(el.closest('#hud.quiet.passenger,#hud.quiet.observer'))continue
          let key=el.dataset.act||el.dataset.input||el.dataset.stick||el.getAttribute('href')||el.className
          if(seen.has(key))key+='-2'
          seen.add(key)
          const interactive=el.matches('button,a[href],input,[data-stick]')
          if(r.left< -1||r.right>innerWidth+1||(!el.closest('.panel-body')&&(r.top< -1||r.bottom>innerHeight+1)))
            overflow.push([key,Math.round(r.left),Math.round(r.right),Math.round(r.bottom)])
          if(interactive&&Math.min(r.width,r.height)<47.9)tiny.push([key,Math.round(r.width),Math.round(r.height)])
          if(interactive&&!el.disabled&&getComputedStyle(el).pointerEvents==='none')faded.push(key)
          for(const other of rects){
            if(!!cut&&cut.contains(other.el)!==cut.contains(el))continue
            const a=other.r
            const w=Math.min(r.right,a.right)-Math.max(r.left,a.left)
            const h=Math.min(r.bottom,a.bottom)-Math.max(r.top,a.top)
            if(w>2&&h>2)collisions.push([key,other.key,Math.round(w),Math.round(h)])
          }
          rects.push({key,r,el})
        }
        return {overflow,collisions,tiny,faded,count:rects.length}
      })
      const {overflow,collisions,tiny,faded,count}=report
      if(overflow.length||collisions.length||faded.length)issues.push({name,width,overflow,collisions,faded})
      if(tiny.length)small.push({name,width,tiny})
      checked.push([name,width,count])
      if([320,390,568,720,844,1024].includes(width))
        await page.screenshot({path:out+'/'+name+'-'+width+'.jpg',quality:87})
    }
  }
  await check('title')
  await tap('payload')
  await check('payload')
  await tap('back')
  for(const panel of ['controls','wind','options','credits']){
    await tap(panel)
    await check(panel)
    if(panel==='controls'){
      for(const input of ['keys','pad']){
        await tap('device-'+input)
        await check('controls-'+input)
      }
    }
    await tap('back')
  }
  await tap('locations')
  await check('locations')
  await tap('start-ocean')
  await tap('apply')
  await tap('depart')
  await check('flight')
  await tap('back')
  await check('pause')
  await tap('restart')
  await check('restart')
  await tap('back')
  await tap('quit')
  await check('quit')
  await tap('back')
  await tap('resume')
  await tap('assist')
  await check('assist')
  await tap('back')
  await tap('map')
  await check('map')
  await tap('back')
  await tap('cameras')
  await check('cameras')
  await tap('view-right')
  await check('passenger')
  await tap('view-chase')
  await tap('cameras')
  await tap('view-pilot')
  await tap('photo')
  await check('photo')
  await tap('time')
  await check('time')
  await tap('back')
  await tap('weather')
  await check('weather')
  const result={url,checked,issues,small}
  await writeFile(out+'/result.json',JSON.stringify(result,null,2)+'\n')
  console.log(checked.length+' layouts, '+issues.length+' issues, '+small.length+' with smaller controls')
  console.log(JSON.stringify(issues.slice(0,5)))
  assert.equal(issues.length,0)
  assert.equal(small.length,0)
}finally{await browser.close()}
