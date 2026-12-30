/** Check a first visit, a warm visit, and (with --update after a new build)
 * the transition to new hashed assets, using the same isolated browser profile.
 * With --files, compare each file in local dist to its URL (up to three attempts). */
import {STATIC_URL,siteOutput,READY_TRANSFER_BYTES} from './checks.ts'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir,mkdtemp,readdir,stat} from 'node:fs/promises'
import path from 'node:path'

const args=process.argv.slice(2)
const url=new URL(args.find(a=>!a.startsWith('--'))??STATIC_URL)
assert(url.pathname.endsWith('/'))
const root=siteOutput(url,'pages')
const update=args.includes('--update')
const report=root+'/'+(update?'update':'initial')
await mkdir(root,{recursive:true})
const previous=update?JSON.parse(await readFile(root+'/initial.json','utf8')):null
if(previous){
  assert.equal(previous.url,url.href)
  assert.match(previous.profile,/^profile-[a-zA-Z0-9]+$/)
  assert((await stat(path.join(root,previous.profile))).isDirectory(),'Missing initial browser profile')
}
const profile=previous?path.join(root,previous.profile):await mkdtemp(path.join(root,'profile-'))
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chrome',
  viewport:{width:1366,height:768},args:['--enable-webgl']})
try{
  const local=await readFile('dist/index.html','utf8')
  const entry=new URL(local.match(/<script[^>]+type="module"[^>]+src="([^"]+)"/)[1],url).href
  if(previous)assert.notEqual(entry,previous.entry,'Update test requires a new JS entry')
  const page=context.pages()[0]??await context.newPage()
  const issues=[],visits=[]
  page.setDefaultTimeout(45000)
  page.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,240))})
  page.on('pageerror',e=>issues.push(e.message))
  page.on('response',r=>{if(r.status()>=400)issues.push([r.status(),r.url()])})
  const act=id=>page.locator('[data-act="'+id+'"]').filter({visible:true}).last()
  async function visit(reload=false){
    const res=reload?await page.reload():await page.goto(url.href)
    assert(res?.ok(),res?.statusText())
    await page.locator('body[data-ready=true]').waitFor({state:'attached'})
    const metrics=await page.evaluate(async()=>{
      await document.fonts.ready
      const entries=performance.getEntriesByType('resource')
      return {title:document.title,elapsedMs:performance.now(),
        script:document.querySelector('script[type=module]').src,
        transferred:entries.reduce((n,r)=>n+r.transferSize,0),
        cached:entries.filter(r=>r.transferSize===0&&r.encodedBodySize>0).length,
        resources:entries.length}
    })
    assert.match(metrics.title,/AOGASHIMA Flight Simulator - Beyond the clouds/)
    assert.equal(metrics.script,entry,'Unexpected revision')
    assert(metrics.transferred<=READY_TRANSFER_BYTES,'Page startup exceeded 20 MB')
    visits.push(metrics)
    console.log(metrics)
  }
  // A normal reload revalidates the navigation even when Pages caches HTML.
  if(previous)await page.goto(url.href,{waitUntil:'domcontentloaded'})
  await visit(!!previous)
  if(!previous){
    await act('weather').click()
    await act('sky-cumulus').click()
    await act('apply').click()
  }
  assert.match(await act('weather').innerText(),/積雲/)
  await page.goto('about:blank')
  await visit()
  assert.match(await act('weather').innerText(),/積雲/)
  await act('depart').click()
  await page.locator('#hud').waitFor({state:'attached'})
  await act('cameras').click()
  await act('view-right').click()
  await page.locator('#hud.passenger').waitFor({state:'attached'})
  await page.evaluate(async()=>{for(let k=0;k<40;k++)await new Promise(requestAnimationFrame)})
  await page.screenshot({path:report+'.jpg',quality:90})
  assert.deepEqual(issues,[])
  await writeFile(report+'.json',JSON.stringify({url:url.href,entry,profile:path.basename(profile),visits,issues},null,2)+'\n')
}finally{
  await context.close()
}

if(args.includes('--files')){
  const names=await readdir('dist',{recursive:true,withFileTypes:true})
  const remaining=names.filter(e=>e.isFile()).map(e=>path.relative('dist',path.join(e.parentPath,e.name)).split(path.sep).join('/'))
  const mistakes=[]
  let bytes=0,checked=0
  async function next(){
    while(remaining.length){
      const name=remaining.pop()
      const expected=await readFile(path.join('dist',name))
      for(let attempt=0;attempt<3;attempt++){
        try{
          const res=await fetch(new URL(name,url),{signal:AbortSignal.timeout(30000)})
          assert(res.ok,name+' HTTP '+res.status)
          const data=Buffer.from(await res.arrayBuffer())
          assert(data.equals(expected),name+' content changed')
          bytes+=data.length;checked++
          break
        }catch(e){
          if(attempt===2)mistakes.push([name,e.message])
        }
      }
    }
  }
  await Promise.all(Array.from({length:4},next))
  await writeFile(report+'-files.json',JSON.stringify({checked,bytes,mistakes},null,2)+'\n')
  console.log('Compared',checked,'files,',bytes,'bytes,',mistakes.length,'failures')
  assert.deepEqual(mistakes,[])
}
