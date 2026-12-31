// node check.mjs BEFORE_URL AFTER_URL [gpu|motion|both] [rounds]. Development servers. Run from a folder with playwright-core.
// gpu: frame time of both versions, interleaved. motion: the same slow camera path in both, counting pixels that flash for one frame.
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {execSync} from 'node:child_process'
const [before,after,what='both',R='12']=process.argv.slice(2),mac=process.platform==='darwin'
const onAC=()=>!mac||execSync('pmset -g batt').toString().includes("'AC Power'")
if(!onAC())throw Error('Not on AC power')
const exe=process.env.CHROME_PATH,W=+(process.env.W||844),H=+(process.env.H||390),DPR=+(process.env.DPR||2),only=process.env.ONLY?.split(',')
const S={
  village:{eye:[120,401,-1470],aim:[200,260,-1100],hour:11},slope:{eye:[820,190,-420],aim:[560,120,120],hour:17.9},
  west:{eye:[-1010,110,-390],aim:[-850,30,0],hour:8},far:{eye:[-5200,620,-6800],aim:[300,150,0],hour:11},
  approach:{start:'approach',view:'chase',hour:11},pilot:{start:'approach',view:'pilot',hour:11},
  'rain-pilot':{start:'approach',view:'pilot',hour:11,sky:'rain'},runway:{start:'hachi',view:'chase',hour:15},night:{start:'hachi',view:'pilot',hour:22},
}
const browser=await chromium.launch({...(exe?{executablePath:exe}:{channel:'chrome'}),args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']})
const errors=[]
async function open(url,name,variant={}){
  const page=await browser.newPage({viewport:{width:W,height:H},deviceScaleFactor:DPR,hasTouch:true,isMobile:true})
  page.on('pageerror',e=>errors.push(name+': '+e.message));page.on('console',m=>{if(['error','warning'].includes(m.type()))!/ReadPixels/.test(m.text())&&errors.push(name+': '+m.text().slice(0,300))})
  await page.addInitScript(v=>{
    const get=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(t,o){return get.call(this,t,o&&this.id==='world'?{...o,...(v.depth===false?{depth:false}:{}),...(v.direct?{alpha:true}:{})}:o)}
    const P=WebGL2RenderingContext.prototype,blit=P.blitFramebuffer
    P.blitFramebuffer=function(...a){
      const color=a[8]===this.COLOR_BUFFER_BIT
      if(color&&v.dropDepth)this.invalidateFramebuffer(this.READ_FRAMEBUFFER,[this.DEPTH_ATTACHMENT])
      if(color&&v.direct)this.bindFramebuffer(this.DRAW_FRAMEBUFFER,null)
      blit.apply(this,a)
      if(color&&v.dropColor)this.invalidateFramebuffer(this.READ_FRAMEBUFFER,[this.COLOR_ATTACHMENT0])
    }
    window.variant=v
  },variant)
  if(process.env.FALLBACK===name)await page.addInitScript(()=>{const f=WebGL2RenderingContext.prototype.getExtension;WebGL2RenderingContext.prototype.getExtension=function(n){return n==='EXT_clip_control'?null:f.call(this,n)}})
  await page.goto(url);await page.waitForFunction(()=>document.body.dataset.ready&&window.world?.loaded,null,{timeout:600000})
  const info=await page.evaluate(()=>{
    game.stop()
    if(variant.direct)world.frame.present=r=>r.setRenderTarget(null)
    if(variant.noCopy)world.frame.present=r=>r.setRenderTarget(null)
    if(variant.samples!==undefined)world.frame.target.samples=variant.samples
    const {weather:w,heli,rig,flight:f,glass}=game,cam=world.camera,r=world.renderer,gl=r.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
    const wait=ms=>new Promise(k=>setTimeout(k,ms)),lands=Object.values(world.islands);let s
    const loading=()=>lands.some(l=>{const t=[...l.detail.tiles.values()];return l.loading||l.detail.loaded&&!t.length||t.some(t=>t.pending||t.reliefPending)})
    const draw=()=>{world.draw(w,heli.root.position,s.start?f.rotorSpeedRatio:0);if(s.start&&heli.cabin.visible)glass.draw(r,cam,heli.root,f)}
    // Slide forward by k steps of a few centimetres so that depth order is tested at many sub-pixel offsets.
    const home=[0,0,0]
    const pose=(k,step=.35)=>{
      if(s.start){
        const v=[0,0,1];f.position.set(...home);const d=cam.getWorldDirection(cam.position.clone());f.position.addScaledVector(d,k*step)
        heli.update(f,1,rig.inside);rig.update(f,heli.root,0,{forward:0,right:0,lift:0,yaw:0})
      }else{cam.position.set(...s.eye);const d=cam.position.clone().set(...s.aim).sub(cam.position).normalize();cam.position.addScaledVector(d,k*step)}
    }
    window.scene=async(next,q)=>{
      s=next;world.quality=q;world.resize()
      if(s.start){f.reset(s.start);f.rotorAngle=0;rig.switch(s.view);heli.update(f,1,rig.inside);rig.update(f,heli.root,0,{forward:0,right:0,lift:0,yaw:0});home.splice(0,3,...f.position)}
      else{rig.switch('chase');heli.update(f,1,false);heli.root.position.set(25000,25000,25000);cam.position.set(...s.eye);cam.lookAt(...s.aim);cam.near=.14;cam.fov=52;cam.updateProjectionMatrix()}
      heli.root.visible=!!s.start
      Object.assign(w.config,{hour:s.hour,day:202,windFrom:232,windSpeed:6,sky:s.sky??'fair',rate:0});w.elapsed=32;w.offset.set(0,0,0);w.update(0,...cam.position)
      if(rig.inside){heli.furniture.lastTime=-1;heli.furniture.update(f,w)}
      draw();while(loading()){await wait(23);draw()}
      for(const l of lands)l.inspectDetail.finishFade()
      world.sky.temporal.uPhase.value=0;for(let i=0;i<6;i++){draw();await wait(1)}
      return {canvas:[r.domElement.width,r.domElement.height],near:cam.near,programs:r.info.programs.length}
    }
    window.sample=async()=>{
      draw();const n=3
      if(!ext)return null
      const q=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,q);const t=performance.now();for(let i=0;i<n;i++)draw();const cpu=(performance.now()-t)/n;gl.endQuery(ext.TIME_ELAPSED_EXT);gl.flush()
      while(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))await wait(0)
      const bad=gl.getParameter(ext.GPU_DISJOINT_EXT),ns=gl.getQueryParameter(q,gl.QUERY_RESULT);gl.deleteQuery(q);return bad?null:[ns/1e6/n,cpu]
    }
    // Keep three frames. A pixel far from both neighbours in time, while they agree, has flashed.
    window.motion=async(frames,step)=>{
      const w0=r.domElement.width,h0=r.domElement.height,ring=[0,1,2].map(()=>new Uint8Array(w0*h0*4)),heat=new Uint8Array(w0*h0);let flashes=0
      const per=[]
      for(let k=0;k<frames;k++){
        pose(k,step);draw();gl.readPixels(0,0,w0,h0,gl.RGBA,gl.UNSIGNED_BYTE,ring[k%3])
        if(k>1){const a=ring[(k-2)%3],b=ring[(k-1)%3],c=ring[k%3];let n=0
          for(let i=0,j=0;i<a.length;i+=4,j++){let hit=false;for(let x=0;x<3;x++){const p=a[i+x],m=b[i+x],e=c[i+x];if(Math.abs(p-e)<12&&Math.min(Math.abs(m-p),Math.abs(m-e))>40){hit=true;break}}if(hit){n++;if(heat[j]<255)heat[j]++}}
          flashes+=n;per.push(n)}
        if(k%8===0)await wait(0)
      }
      // Pixels that flash again and again are fighting, not passing edges.
      let repeated=0;for(const v of heat)if(v>=4)repeated++
      const shot=r.domElement
      pose(frames-1,step);draw();const jpeg=shot.toDataURL('image/jpeg',.9).split(',')[1]
      const c=document.createElement('canvas');c.width=w0;c.height=h0;const x=c.getContext('2d'),im=x.createImageData(w0,h0)
      for(let y=0;y<h0;y++)for(let i=0;i<w0;i++){const v=heat[(h0-1-y)*w0+i],o=(y*w0+i)*4;im.data[o]=Math.min(255,v*40);im.data[o+1]=v>=4?255:0;im.data[o+3]=255}
      x.putImageData(im,0,0)
      return {perFrame:+(flashes/per.length/(w0*h0)*1e6).toFixed(0),repeated,jpeg,heat:c.toDataURL('image/png').split(',')[1],glError:gl.getError()}
    }
    const x=gl.getExtension('WEBGL_debug_renderer_info')
    return [gl.getParameter(x.UNMASKED_RENDERER_WEBGL),!!world.frame,gl.getContextAttributes().antialias,r.capabilities.reversedDepthBuffer,r.capabilities.logarithmicDepthBuffer]
  })
  console.log(name,JSON.stringify(info));return page
}
const med=a=>{const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2}
const V={after:{},'canvas without depth':{depth:false},'drop depth':{dropDepth:true},'all drops':{depth:false,dropDepth:true,dropColor:true},'resolve to canvas':{depth:false,dropDepth:true,dropColor:true,direct:true},'no copy (not visible)':{noCopy:true},'no MSAA':{samples:0}}
const pages=[['before',await open(before,'before')]];for(const [n,v] of Object.entries(V))pages.push([n,await open(after,n,v)])
const rows=[]
for(const n of ['approach','west','village','slope']){
  const x=pages.map(()=>[]);for(const [,p] of pages){await p.evaluate(a=>scene(...a),[S[n],.53]);for(let i=0;i<2;i++)await p.evaluate(()=>sample())}
  for(let i=0;i<+R;i++)for(let k=0;k<pages.length;k++){const j=(i%2?pages.length-1-k:k);const v=await pages[j][1].evaluate(()=>sample());if(v)x[j].push(v[0])}
  if(!onAC())throw Error('On battery')
  const row={scene:n};pages.forEach(([k],i)=>row[k]=x[i].length?+med(x[i]).toFixed(2):null);rows.push(row);console.log(JSON.stringify(row))
}
for(const [n,p] of pages)console.log(n,'glError',await p.evaluate(()=>{const gl=world.renderer.getContext();const q=new Uint8Array(4);world.draw(weather,game.heli.root.position,0);gl.readPixels(gl.drawingBufferWidth>>1,gl.drawingBufferHeight>>1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,q);return gl.getError()+' pixel '+[...q]}))
console.log('errors',JSON.stringify(errors.slice(0,8)))
await browser.close()
