/** Replay two opposite descents. Compare rendered cue positions with the
 * helicopter's body-relative motion and the actual pad, then save two
 * unlabelled scenes for the first-play test. Run against the dev server. */
import {DEV_URL} from './checks.ts'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'

const base=process.argv[2]??DEV_URL
const out='.cache/qa/drift'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--enable-webgl']})
const records=[]
try{
  for(const touch of [false,true]){
    const device=touch?'touch':'desktop'
    const page=await browser.newPage({hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1,
      viewport:touch?{width:844,height:390}:{width:1366,height:768}})
    const issues=[]
    page.on('pageerror',e=>issues.push(e.message))
    page.on('response',r=>{if(r.status()>=400)issues.push([r.status(),r.url()])})
    await page.goto(base)
    await page.waitForSelector('body[data-ready=true]',{state:'attached'})
    await page.evaluate(async()=>{
      window.game.stop()
      await document.fonts.ready
    })
    for(const [trial,start,sign,hour] of [['A','hachi',-1,10.25],['B','aoga',1,18.35]]){
      const reading=await page.evaluate(async({start,sign,hour})=>{
        const {game,world}=window
        const {f,w,heli}=game
        w.elapsed=0
        w.offset.set(0,0,0)
        Object.assign(w.config,{hour,day:202,rate:1,sky:'fair',windSpeed:0})
        game.depart(start)
        game.action('destination-'+start)
        game.flightStep(0)
        const render=()=>world.draw(w,heli.root.position,f.rotorRPM)
        const detail=world.islands[start].detail
        // Warm the nearby ground textures without advancing physics.
        for(let i=0;i<90;i++){
          render()
          await new Promise(requestAnimationFrame)
          if(i>10&&detail.resident.size&&detail.activeGrids.size&&
            ![...detail.tiles.values()].some(t=>t.pending||t.reliefPending))break
        }
        if(!detail.resident.size||!detail.activeGrids.size)throw Error('Missing near terrain')
        // Lift, lean, ease off the collective, release both sticks.
        for(let i=0;i<190;i++){
          const t=i/30
          const lift=t<2.5?.67:t>3.9&&t<5.8?-.38:0
          const right=t>3&&t<4.45?sign*.55:0
          Object.assign(game.input.value,{forward:0,yaw:0,lift,right})
          game.flightStep(1/30)
        }
        document.querySelector('#toast').style.display='none'
        render()
        if(f.failed||f.grounded||document.querySelector('#approach').hidden)throw Error('No descent')
        const rect=selector=>document.querySelector(selector).getBoundingClientRect()
        const centre=selector=>{const r=rect(selector);return r.left+r.width/2}
        const offset=selector=>centre(selector)-centre('.drift')
        // A vector orthogonal to the projected forward direction. Do not
        // reuse the HUD's angle or sign convention to check the result.
        const right=f.position.clone().set(0,0,-1).applyQuaternion(f.quaternion)
          .cross(heli.root.up).normalize()
        const goal=f.position.clone().set(f.goal.x,f.goal.y,f.goal.z)
        const v=f.velocity.dot(right),dx=goal.sub(f.position).dot(right)
        return {simTime:f.simTime,agl:f.agl,v,dx,sink:f.velocity.y,
          dot:offset('#lateral'),circle:offset('#helipoint'),pointer:rect('#sink').y-rect('.vertical').y,
          scaleHeight:rect('.vertical').height,sinkLabel:document.querySelector('#sink-rate').textContent}
      },{start,sign,hour})
      const row={device,trial,start,...reading}
      console.log(device,trial,reading.v.toFixed(2),'m/s',reading.dot.toFixed(2),'px')
      assert(reading.v*sign>2&&reading.dot*sign>8,'White dot represents lateral velocity')
      assert(reading.dx*sign<0&&reading.circle*sign<0,'Ring represents the landing point')
      assert(reading.sink<-.5&&reading.pointer>reading.scaleHeight/2,'Descent pointer')
      assert.equal(reading.sinkLabel,reading.sink.toFixed(1)+' m/s')
      await page.screenshot({path:out+'/'+device+'-'+trial+'.jpg',quality:91})
      records.push(row)
    }
    assert.deepEqual(issues,[])
    await page.close()
  }
  await writeFile(out+'/results.json',JSON.stringify(records,null,2)+'\n')
}finally{await browser.close()}
