// node check.mjs BEFORE_URL AFTER_URL [pixels,onset,gpu] [rounds]. Development servers. Run from a folder with playwright-core.
// pixels: step the rainfall across the thresholds and compare both versions. onset: frame times while rain starts. gpu: GPU time per part.
import {createRequire} from 'node:module'
import {writeFileSync} from 'node:fs'
import {execSync} from 'node:child_process'
const {chromium}=createRequire(process.cwd()+'/')('playwright-core')
const [before,after,what='pixels,onset,gpu',R='8']=process.argv.slice(2),mac=process.platform==='darwin'
const onAC=()=>!mac||execSync('pmset -g batt').toString().includes("'AC Power'")
if(!onAC())throw Error('Not on AC power')
const exe=process.env.CHROME_PATH,W=+(process.env.W||844),H=+(process.env.H||390),DPR=+(process.env.DPR||2)
const browser=await chromium.launch({...(exe?{executablePath:exe}:{channel:'chrome'}),args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
const errors=[]
async function open(url){
  const page=await browser.newPage({viewport:{width:W,height:H},deviceScaleFactor:DPR})
  page.on('pageerror',e=>errors.push(e.message))
  if(process.env.FALLBACK)await page.addInitScript(()=>{const f=WebGL2RenderingContext.prototype.getExtension;WebGL2RenderingContext.prototype.getExtension=function(n){return n==='EXT_clip_control'?null:f.call(this,n)}})
  await page.goto(url);await page.waitForFunction(()=>document.body.dataset.ready&&window.world?.loaded,null,{timeout:600000})
  const gpu=await page.evaluate(()=>{
    game.stop();world.quality=.53;world.resize()
    const {weather:w,heli,rig,flight:f,glass}=game,cam=world.camera,r=world.renderer,gl=r.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
    const wait=ms=>new Promise(k=>setTimeout(k,ms)),lands=Object.values(world.islands)
    const loading=()=>lands.some(l=>{const t=[...l.detail.tiles.values()];return l.loading||l.detail.loaded&&!t.length||t.some(t=>t.pending||t.reliefPending)})
    let glassOn=true,draws=0
    for(const n of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){const o=gl[n].bind(gl);gl[n]=(...a)=>{draws++;o(...a)}}
    const draw=rain=>{
      if(rain!==undefined)w.rainfall=rain
      world.draw(w,heli.root.position,f.rotorSpeedRatio);const n=draws
      if(glassOn&&heli.cabin.visible)glass.draw(r,cam,heli.root,f)
      return draws-n
    }
    window.place=async(view,sky,rain)=>{
      f.reset('approach');f.rotorAngle=0;rig.switch(view);heli.root.visible=true;heli.update(f,1,rig.inside);rig.update(f,heli.root,0,{forward:0,right:0,lift:0,yaw:0})
      Object.assign(w.config,{hour:11,day:202,windFrom:232,windSpeed:11,sky,rate:0});w.elapsed=32;w.offset.set(0,0,0);w.update(0,...cam.position)
      heli.furniture.lastTime=-1;heli.furniture.update(f,w)
      draw(rain);while(loading()){await wait(23);draw(rain)}
      for(const l of lands)l.inspectDetail.finishFade()
    }
    const read=()=>{
      const p=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,p)
      let s='';for(let i=0;i<p.length;i+=32768)s+=String.fromCharCode(...p.subarray(i,i+32768));return btoa(s)
    }
    window.steps=async(view,levels,turn)=>{
      await place(view,'rain',0);world.restore();world.sky.temporal.uPhase.value=0
      glass.frontSlide.value.set(0,0);glass.sideSlide.value.set(0,0);glass.last=w.elapsed
      const out=[],size=[innerWidth,innerHeight]
      for(let i=0;i<levels.length;i++){
        if(i===turn){r.setSize(size[1],size[0]);cam.aspect=size[1]/size[0];cam.updateProjectionMatrix()}
        w.elapsed+=1/30;const n=draw(levels[i])
        out.push({rain:levels[i],draws:n,slide:[...glass.frontSlide.value,...glass.sideSlide.value],px:read()})
      }
      world.resize();return {out,error:gl.getError()}
    }
    // Real weather change from fair to rain, one step per 1/60 s. gl.finish includes the work of each frame.
    window.onset=async()=>{
      await place('pilot','fair',0);for(let i=0;i<20;i++){draw(0);gl.finish()}
      w.config.sky='rain';const px=new Uint8Array(4),rows=[]
      for(let i=0;i<60;i++){
        w.update(1/60,...cam.position);const t=performance.now();const n=draw();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px)
        rows.push([+w.rainfall.toFixed(3),n,+(performance.now()-t).toFixed(1)]);await wait(0)
      }
      return rows
    }
    const rainMesh=world.rain.mesh,update=world.rain.update.bind(world.rain);let rainOn=true
    world.rain.update=(...a)=>{update(...a);if(!rainOn)rainMesh.visible=false}
    window.sample=async(rain,g,m)=>{
      glassOn=g;rainOn=m;draw(rain)
      if(!ext)return null
      const q=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,q);for(let i=0;i<3;i++)draw(rain);gl.endQuery(ext.TIME_ELAPSED_EXT);gl.flush()
      while(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))await wait(0)
      const bad=gl.getParameter(ext.GPU_DISJOINT_EXT),ns=gl.getQueryParameter(q,gl.QUERY_RESULT);gl.deleteQuery(q);glassOn=rainOn=true;return bad?null:ns/3e6
    }
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)+' frame:'+!!world.frame
  })
  console.log(gpu);return page
}
const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1]
if(what.includes('onset'))for(let i=0;i<2;i++)for(const [n,u] of [['before',before],['after',after]]){
  const p=await open(u),rows=await p.evaluate(()=>onset());await p.close()
  const first=rows.findIndex(r=>r[1]>0),worst=rows.reduce((a,b)=>b[2]>a[2]?b:a)
  console.log('onset',n,'max',JSON.stringify(worst),'first window draw',JSON.stringify(rows[first]),'median',med(rows.map(r=>r[2])),'around',JSON.stringify(rows.slice(0,8)))
}
if(what.includes('pixels')){
  const levels=[0,.07,.12,.3,.6,1,1,.5,.0901,.09]
  const A=await open(before),B=await open(before),C=await open(after)
  for(const [view,turn] of JSON.parse(process.env.CASES||'[["pilot",-1],["left",4],["right",-1]]')){
    const [a,b,c]=[];const got=[]
    for(const p of [A,B,C])got.push(await p.evaluate(a=>steps(...a),[view,levels,turn]))
    const diff=(x,y)=>{const p=Buffer.from(x,'base64'),q=Buffer.from(y,'base64');if(p.length!==q.length)return 999;let m=0;for(let i=0;i<p.length;i++)m=Math.max(m,Math.abs(p[i]-q[i]));return m}
    const rows=levels.map((rain,i)=>{const [x,y,z]=got.map(g=>g.out[i]);return {rain,base:diff(x.px,y.px),diff:diff(x.px,z.px),draws:[x.draws,z.draws],slide:JSON.stringify(x.slide)===JSON.stringify(z.slide)}})
    const far=rows.map((q,i)=>{const p=Buffer.from(got[0].out[i].px,'base64'),z=Buffer.from(got[2].out[i].px,'base64');let n=0,k=0;for(let j=0;j<p.length;j+=4){const d=Math.max(Math.abs(p[j]-z[j]),Math.abs(p[j+1]-z[j+1]),Math.abs(p[j+2]-z[j+2]));if(d>2)n++;if(d>16)k++}return q.rain+':max'+q.diff+' >2 '+(n/p.length*400).toFixed(3)+'% >16 '+(k/p.length*400).toFixed(3)+'%'})
    console.log(far.join(' | '))
    if(process.env.OUT)for(const [n,g] of [['before',got[0]],['after',got[2]]])writeFileSync(process.env.OUT+'/'+view+turn+'-'+n+'.rgba',Buffer.from(g.out[5].px,'base64'))
    console.log(view,turn<0?'':'turned','base max',Math.max(...rows.map(r=>r.base)),'diff max',Math.max(...rows.map(r=>r.diff)),'slides equal',rows.every(r=>r.slide),'gl',got.map(g=>g.error).join(),'draws before>after',rows.map(r=>r.rain+':'+r.draws.join('>')).join(' '))
  }
}
if(what.includes('gpu')){
  const pages={before:await open(before),after:await open(after)}
  for(const p of Object.values(pages))await p.evaluate(()=>place('pilot','rain',1))
const V=[['before 1','before',1,true,true],['after 1','after',1,true,true],['before 0','before',0,true,true],['after 0','after',0,true,true],['after 1, no drops','after',1,false,true]],x=V.map(()=>[])
  for(let i=-1;i<+R;i++)for(let k=0;k<V.length;k++){const j=i%2?V.length-1-k:k,[,p,...a]=V[j],v=await pages[p].evaluate(a=>sample(...a),a);if(i>=0&&v)x[j].push(v)}
  if(!onAC())throw Error('On battery')
  V.forEach(([n],i)=>console.log(n.padEnd(26),x[i].length?med(x[i]).toFixed(2)+' ms ('+Math.min(...x[i]).toFixed(2)+'-'+Math.max(...x[i]).toFixed(2)+')':'no GPU timer'))
}
console.log('errors',JSON.stringify(errors));await browser.close()
