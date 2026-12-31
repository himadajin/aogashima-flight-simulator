/** Check actual touch targets, including scrollable panels, on rotating small
 * and tablet viewports. Pixel captures are for checking contrast and framing. */
import {STATIC_URL,siteOutput} from './checks.ts'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'

const url=process.argv.slice(2).find(a=>!a.startsWith('--'))??STATIC_URL
const cutouts=process.argv.includes('--cutouts')
const out=siteOutput(url,cutouts?'cutouts':'layout')
// CSS viewport, top/bottom/left/right safe-area allowances, including browser bars.
// Values are representative stress cases, not measurements from physical phones.
const sizes=cutouts?[
  [320,470],[360,570,26,18],[375,724,44,34],[390,670,47,34],[393,740,59,34],[430,932,59,34],
  [568,256],[640,278],[667,294],[724,300,0,15,34],[780,295,0,21,47,47],[812,305,0,21,44,44],
  [844,320,0,21,47,47],[852,333,0,21,59,59],[896,329,0,21,44,44],[932,367,0,21,59,59],
  [1024,680,24,20],[844,390,0,21,47,47],
]:[[320,568],[360,740],[375,667],[390,844],[430,932],[568,320],[640,360],[667,375],[720,360],[812,375],[844,390],[932,430],[768,1024],[1024,768],[1366,768]]
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--enable-webgl']})
const issues=[],small=[],checked=[]
try{
  const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:844,height:390}})
  const cdp=cutouts?await page.context().newCDPSession(page):null
  page.setDefaultTimeout(18000)
  page.on('pageerror',e=>issues.push({exception:e.message}))
  const tap=async name=>page.locator('[data-act="'+name+'"]').filter({visible:true}).last().tap()
  await page.goto(url)
  await page.locator('body[data-ready=true]').waitFor({state:'attached'})
  await page.evaluate(()=>document.fonts.ready)
  await page.addStyleTag({content:'*{animation:none!important;transition:none!important}'})
  const check=async name=>{
    for(const [width,height,top=0,bottom=0,left=0,right=0] of sizes){
      await page.setViewportSize({width,height})
      const insets={top,bottom,left,right}
      if(cdp)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets})
      // The cabin controls intentionally hide after a few seconds.
      if(name==='passenger')await page.touchscreen.tap(width/2,height/2)
      const report=await page.evaluate(async area=>{
        for(let i=0;i<4;i++)await new Promise(r=>requestAnimationFrame(r))
        const panel=document.querySelector('[data-panel]')
        const root=panel||document.querySelector('#base')
        const overflow=[],collisions=[],tiny=[],faded=[]
        if(area){
          const probe=document.createElement('div')
          probe.style.cssText='position:fixed;visibility:hidden;inset:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
          document.body.appendChild(probe)
          const computed=getComputedStyle(probe)
          for(const [edge,value] of Object.entries(area))
            if(parseFloat(computed[edge])!==value)overflow.push(['safe area not applied',edge,computed[edge],value])
          probe.remove()
        }
        const rects=[]
        const box=el=>el.getBoundingClientRect()
        for(const field of root.querySelectorAll('.ticket .field')){
          const value=field.querySelector('.field-value')
          const arrow=value?.querySelector('.icon')
          if(!arrow?.checkVisibility({opacityProperty:true,visibilityProperty:true})||
            !box(arrow).width||!box(arrow).height||!parseFloat(getComputedStyle(value).borderBottomWidth))
            faded.push(field.dataset.act+' selector')
          else if(box(value).left<box(field).left-1||box(value).right>box(field).right+1)
            overflow.push([field.dataset.act,'value outside button'])
        }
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
          if(area&&interactive){
            const x=r.left+r.width/2,y=r.top+r.height/2
            if(x<area.left+10||x>innerWidth-area.right-10||
              (!el.closest('.panel-body')&&(y<area.top+10||y>innerHeight-area.bottom-10)))
              overflow.push([key,'unsafe centre',Math.round(x),Math.round(y)])
          }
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
      },cutouts?insets:null)
      const {overflow,collisions,tiny,faded,count}=report
      if(overflow.length||collisions.length||faded.length)issues.push({name,width,height,overflow,collisions,faded})
      if(tiny.length)small.push({name,width,tiny})
      checked.push([name,width,height,count])
      if(cutouts?[320,393,568,780,852].includes(width):[320,390,568,720,844,1024].includes(width))
        await page.screenshot({path:out+'/'+name+'-'+width+(cutouts?'x'+height:'')+'.jpg',quality:87})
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
  await tap('start-aoga')
  await tap('apply')
  await check('title-heliport')
  await tap('locations')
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
