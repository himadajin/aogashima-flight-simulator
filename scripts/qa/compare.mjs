/** Compare the rendering of two development servers. The code before a change
 * is captured twice to find its own spread, the code after it once. */
import {fromWebGL,highlight,judge,png,TOLERANCE} from './pixels.ts'
import {chromium} from 'playwright-core'
import {mkdir,rm,writeFile} from 'node:fs/promises'
import {parseArgs} from 'node:util'
import assert from 'node:assert/strict'

const SCENES={
  'ocean-wind':{start:'ocean',view:'chase',hour:11,wind:11},
  'west-shore':{eye:[-1010,110,-390],aim:[-850,30,0],hour:8},
  village:{eye:[120,401,-1470],aim:[200,260,-1100],hour:11},
  'cumulus-dusk':{start:'approach',view:'chase',hour:17.95,sky:'cumulus',wind:7},
  pilot:{start:'approach',view:'pilot',hour:11,wind:4},
  'rain-pilot':{start:'approach',view:'pilot',hour:11,sky:'rain',wind:11},
  'hachi-night':{start:'hachi',view:'chase',hour:22,wind:4},
}
const {values,positionals:[before,after,...selected]}=parseArgs({
  allowPositionals:true,options:{q:{type:'string',default:'0.53'}},
})
assert(before&&after,'Usage: compare.mjs BEFORE_URL AFTER_URL [scene ...] [--q 0.53]')
const quality=Number(values.q)
assert(quality>=0&&quality<=1,'Expected a quality from 0 to 1')
const names=selected.length?selected:Object.keys(SCENES)
for(const name of names)assert(Object.hasOwn(SCENES,name),'Unknown scene '+name+'. Expected '+Object.keys(SCENES).join(', '))

/** Runs in the page. Private fields are reset from here so that the older
 * version needs no changes. A renamed field stops the comparison. */
function prepare(quality){
  game.stop()
  const {weather:w,flight:f,heli,rig,glass}=game,cam=world.camera
  const need=(object,...keys)=>{
    for(const key of keys)if(object?.[key]===undefined)throw Error('Cannot find '+key+' to fix the rendering state')
    return object
  }
  const {uPhase}=need(need(world.sky,'temporal').temporal,'uPhase')
  need(glass,'frontSlide','sideSlide','last')
  need(heli.furniture,'lastTime')
  const lands=Object.values(world.islands).map(land=>{
    need(land,'loading','retry')
    need(land.detail,'loaded','retry','tiles')
    return land
  })
  const loading=()=>{
    const now=performance.now()
    return lands.some(({loading,retry,detail})=>{
      const tiles=[...detail.tiles.values()]
      if(retry>now||detail.retry>now||tiles.some(t=>t.retry>now||t.reliefRetry>now))throw Error('A terrain file failed to load')
      return loading||detail.loaded&&!tiles.length||tiles.some(t=>t.pending||t.reliefPending)
    })
  }
  world.quality=quality
  world.resize()
  window.capture=async s=>{
    if(s.start){
      f.reset(s.start)
      f.rotorAngle=0
      rig.switch(s.view)
      heli.update(f,1,rig.inside)
      rig.update(f,heli.root,0,{forward:0,right:0,lift:0,yaw:0})
    }else{
      rig.switch('chase')
      heli.update(f,1,false)
      cam.position.fromArray(s.eye)
      cam.lookAt(...s.aim)
      cam.near=.099
      cam.fov=52
      cam.updateProjectionMatrix()
      heli.root.position.set(25000,25000,25000)
    }
    heli.root.visible=!!s.start
    w.elapsed=32
    w.offset.set(0,0,0)
    Object.assign(w.config,{hour:s.hour,day:202,windFrom:232,windSpeed:s.wind??6,sky:s.sky??'fair',rate:0})
    w.update(0,...cam.position)
    if(rig.inside){
      heli.furniture.lastTime=-1
      heli.furniture.update(f,w)
    }
    const draw=()=>{
      world.draw(w,heli.root.position,s.start?f.rotorSpeedRatio:0)
      if(s.start&&heli.cabin.visible)glass.draw(world.renderer,cam,heli.root,f)
    }
    draw()
    const limit=performance.now()+60000
    do{
      if(performance.now()>limit)throw Error('Timed out waiting for terrain')
      await new Promise(resolve=>setTimeout(resolve,23))
      draw()
    }while(loading())
    for(const land of lands)land.inspectDetail.finishFade()
    // The number of frames spent loading varies. Discard everything they
    // accumulated, then advance a fixed number of frames.
    world.restore()
    uPhase.value=0
    glass.frontSlide.value.set(0,0)
    glass.sideSlide.value.set(0,0)
    glass.last=w.elapsed
    for(let i=0;i<4;i++){
      w.elapsed+=1/30
      draw()
    }
    const gl=world.renderer.getContext()
    const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight
    const pixels=new Uint8Array(width*height*4)
    gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
    const error=gl.getError()
    if(error)throw Error('GL error '+error)
    let text=''
    for(let i=0;i<pixels.length;i+=32768)text+=String.fromCharCode(...pixels.subarray(i,i+32768))
    return {width,height,pixels:btoa(text)}
  }
  const gl=world.renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info')
  return gl.getParameter(info?info.UNMASKED_RENDERER_WEBGL:gl.RENDERER)
}

const executablePath=process.env.CHROME_PATH
const browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),
  args:['--enable-webgl','--enable-unsafe-swiftshader']})
async function shoot(label,url){
  const page=await browser.newPage({viewport:{width:800,height:450},deviceScaleFactor:1})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(url)
  await page.waitForSelector('body[data-ready=true]',{state:'attached',timeout:90000})
  const gpu=await page.evaluate(prepare,quality)
  const pictures={}
  for(const name of names){
    const {width,height,pixels}=await page.evaluate(s=>capture(s),SCENES[name])
    pictures[name]=fromWebGL(Buffer.from(pixels,'base64'),width,height)
  }
  assert.deepEqual(errors,[])
  await page.close()
  console.log('Captured',label)
  return {gpu,pictures}
}

const out='.cache/qa/compare'
await rm(out,{recursive:true,force:true})
await mkdir(out,{recursive:true})
try{
  const first=await shoot('before',before)
  const repeat=await shoot('before again',before)
  const changed=await shoot('after',after)
  const scenes=[]
  for(const name of names){
    const a=first.pictures[name],b=changed.pictures[name]
    const result=judge(a,repeat.pictures[name],b)
    scenes.push({name,width:a.width,height:a.height,...result})
    console.log(result.pass?'PASS':'FAIL',name,'baseline',result.baseline,'max',result.max+'/'+result.limit,
      'changed',(result.changed*100).toFixed(3)+'%')
    if(!result.pass)for(const [kind,picture] of [['before',a],['after',b],['diff',highlight(a,b)]]){
      await writeFile(out+'/'+name+'-'+kind+'.png',png(picture))
    }
  }
  await writeFile(out+'/results.json',JSON.stringify({before,after,gpu:first.gpu,quality,tolerance:TOLERANCE,scenes},null,2)+'\n')
  const failed=scenes.filter(s=>!s.pass).length
  console.log(first.gpu)
  console.log(scenes.length,'scenes,',failed,'failed. Output',out)
  if(failed)process.exitCode=1
}finally{await browser.close()}
