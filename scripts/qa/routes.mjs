/** Deterministic flight through the full obstacle set. Uses the development
 * hook to decouple physics validation from frame speed. Run with Vite. */
import {chromium} from 'playwright-core'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const browser=await chromium.launch({headless:true,channel:'chrome',args:['--enable-webgl']})
try{
  const page=await browser.newPage({viewport:{width:960,height:540}})
  await page.goto(process.argv[2]??'http://127.0.0.1:5188/')
  await page.waitForSelector('body[data-ready=true]',{state:'attached',timeout:30000})
  const trials=await page.evaluate(async()=>{
    const {f,w}=game
    game.stop()
    const details=world.terrain.aoga.relief
    const index=await (await fetch('geo/detail/aoga.json')).json()
    await Promise.all(index.map(async([i,j])=>{
      const res=await fetch('geo/detail/aoga-'+i+'-'+j+'.bin')
      const data=await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      details.set(i+256*j,new Uint8Array(data))
    }))
    const cases=[]
    const dt=1/120
    const neutral={right:0,forward:0,lift:0,yaw:0}
    for(const start of ['ocean','approach','orbit','return','aoga','hachi']){
      for(const [sky,windSpeed,windFrom,passengers,hour] of [
        ['fair',0,0,5,11],['mist',9,30,0,5.2],['cumulus',15,90,8,18.4],
        ['rain',20,285,9,22],['overcast',20,165,1,12.5],['rain',20,350,9,10],
      ]){
        Object.assign(w.config,{sky,windSpeed,windFrom,hour,day:202,rate:1})
        w.offset.set(0,0,0)
        w.elapsed=0
        f.passengers=passengers
        f.reset(start)
        f.setMode('route')
        let clearance=1e4,maxSpeed=0,descent=0
        for(let i=0;i<120*1700;i++){
          const p=f.position
          w.update(dt,p.x,p.y,p.z)
          f.step(neutral,dt,w)
          if(i>20*120&&f.range>500)clearance=Math.min(clearance,f.agl)
          maxSpeed=Math.max(maxSpeed,f.groundSpeed)
          if(f.agl<3)descent=Math.max(descent,-f.verticalRate)
          if(f.failed||f.grounded&&i>360)break
        }
        const round=n=>+n.toFixed(2)
        cases.push({start,sky,windSpeed,windFrom,passengers,hour,seconds:round(f.simTime),
          clearance:round(clearance),maxSpeed:round(maxSpeed),descent:round(descent),
          distance:round(f.totalDistance),error:round(f.range),failed:f.failed,
          arrived:f.grounded&&f.events.some(e=>e.type==='arrived')})
      }
    }
    return {obstacles:world.obstacles.count,grids:details.data.size,cases}
  })
  await mkdir('.cache/qa',{recursive:true})
  await writeFile('.cache/qa/routes.json',JSON.stringify(trials,null,2))
  const problems=trials.cases.filter(c=>c.failed||!c.arrived||c.error>1.5)
  console.log(trials.obstacles,'obstacles,',trials.grids,'height tiles,',trials.cases.length,'routes')
  console.table(problems)
  assert.equal(problems.length,0)
}finally{await browser.close()}
