/** Short per-view presentation and draw statistics using Vite's dev hook. */
import {DEV_URL,isTouch} from './checks.ts'
import {chromium} from 'playwright-core'
import {mkdir,writeFile} from 'node:fs/promises'
const [device='desktop',url=DEV_URL]=process.argv.slice(2)
const touch=isTouch(device)
const browser=await chromium.launch({channel:'chrome',args:['--enable-webgl']})
const viewport=touch?{width:844,height:390}:{width:1440,height:810}
const out='.cache/qa'
await mkdir(out,{recursive:true})
try{
  const page=await browser.newPage({viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const blank=await page.evaluate(async()=>{
    const frame=()=>new Promise(r=>requestAnimationFrame(r))
    const t=await frame()
    for(let i=0;i<59;i++)await frame()
    return ((await frame())-t)/60
  })
  console.log('Blank rAF interval (ms)',blank)
  await page.goto(url)
  await page.waitForSelector('body[data-ready=true]',{state:'attached',timeout:30000})
  const scenes=[]
  for(const [key,sky,view,hour] of [
    ['title','fair','chase',15.7],['ocean','fair','chase',15.7],
    ['aoga','fair','chase',15.7],['hachi','fair','chase',15.7],
    ['approach','cumulus','chase',18.4],['orbit','fair','right',8],
    ['return','rain','pilot',11],['hachi','rain','pilot',22],
  ]){
    const info=await page.evaluate(async({key,sky,view,hour})=>{
      Object.assign(game.weather.config,{sky,hour})
      if(key!=='title'){
        game.depart(key)
        game.rig.switch(view)
      }
      const samples=[]
      let last=performance.now()
      for(let i=0;i<270;i++){
        const now=await new Promise(resolve=>requestAnimationFrame(resolve))
        if(i>=30)samples.push(now-last)
        last=now
      }
      samples.sort((a,b)=>a-b)
      const r=world.renderer,{render,memory}=r.info
      const mean=samples.reduce((a,b)=>a+b,0)/samples.length
      return {key,sky,view,hour,q:world.quality,frames:samples.length,mean,fps:1000/mean,
        median:samples[Math.floor(.5*(samples.length-1))],p95:samples[Math.floor(.95*(samples.length-1))],max:samples.at(-1),
        triangles:render.triangles,draws:render.calls,textures:memory.textures,geometries:memory.geometries,
        canvas:[r.domElement.width,r.domElement.height],heap:performance.memory?.usedJSHeapSize}
    },{key,sky,view,hour})
    scenes.push(info)
    console.log(key,sky,view,info.fps.toFixed(1)+' fps, p95 '+info.p95.toFixed(2)+' ms,',info.draws,'calls,',info.triangles,'triangles')
  }
  await writeFile(out+'/scenes-'+device+'.json',JSON.stringify({device,viewport,blank,scenes,errors},null,2)+'\n')
  if(errors.length)throw Error(errors.join('\n'))
}finally{await browser.close()}
