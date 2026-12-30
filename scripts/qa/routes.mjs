/** Deterministic flight through the full obstacle set. Uses the development
 * hook to decouple physics validation from frame speed. Run with Vite. */
import {DEV_URL} from './checks.ts'
import {chromium} from 'playwright-core'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const conditions=[
  {name:'calm-fair',sky:'fair',windSpeed:0,windFrom:0,passengers:5,hour:11},
  {name:'mist-dawn',sky:'mist',windSpeed:9,windFrom:30,passengers:0,hour:5.2},
  {name:'cumulus-dusk',sky:'cumulus',windSpeed:15,windFrom:90,passengers:8,hour:18.4},
  {name:'rain-night',sky:'rain',windSpeed:20,windFrom:285,passengers:9,hour:22},
  {name:'overcast-noon',sky:'overcast',windSpeed:20,windFrom:165,passengers:1,hour:12.5},
  {name:'rain-north',sky:'rain',windSpeed:20,windFrom:350,passengers:9,hour:10},
  {name:'calm-clear',sky:'clear',windSpeed:0,windFrom:0,passengers:0,hour:6,fuel:200},
  {name:'rain-full',sky:'rain',windSpeed:20,windFrom:225,passengers:9,hour:18,fuel:1200},
  {name:'mist-left',sky:'mist',windSpeed:18,windFrom:70,passengers:3,hour:9,fuel:200,seats:0b001001001},
  {name:'cumulus-right',sky:'cumulus',windSpeed:17,windFrom:250,passengers:3,hour:13,fuel:1200,seats:0b100100100},
  {name:'overcast-front',sky:'overcast',windSpeed:12,windFrom:330,passengers:3,hour:4,fuel:200,seats:0b000000111},
  {name:'rain-rear',sky:'rain',windSpeed:19,windFrom:85,passengers:3,hour:15,fuel:1200,seats:0b111000000},
]

const browser=await chromium.launch({headless:true,channel:'chrome',args:['--enable-webgl']})
try{
  const page=await browser.newPage({viewport:{width:960,height:540}})
  await page.goto(process.argv[2]??DEV_URL)
  await page.waitForSelector('body[data-ready=true]',{state:'attached',timeout:30000})
  const trials=await page.evaluate(async conditions=>{
    const {flight:f,weather:w}=game
    game.stop()
    const {STEP,NEUTRAL}=await import('/src/sim/flight.ts')
    const {reliefKey}=await import('/src/world/relief.ts')
    let grids=0
    for(const island of ['aoga','hachi']){
      const details=world.terrain[island].relief
      const stem='geo/detail/'+island
      const index=await (await fetch(stem+'.json')).json()
      for(let k=0;k<index.length;k+=8)await Promise.all(index.slice(k,k+8).map(async([i,j])=>{
        const res=await fetch(stem+'-'+i+'-'+j+'.bin')
        const data=await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
        details.set(reliefKey(i,j),new Uint8Array(data))
      }))
      grids+=details.data.size
    }
    const cases=[]
    for(const start of ['ocean','approach','orbit','return','aoga','hachi']){
      for(const {name,sky,windSpeed,windFrom,passengers,hour,fuel=720,seats} of conditions){
        Object.assign(w.config,{sky,windSpeed,windFrom,hour,day:202,rate:1})
        w.offset.set(0,0,0)
        w.elapsed=0
        f.passengers=passengers
        if(seats!==undefined)f.seats=seats
        f.initialFuel=fuel
        f.reset(start)
        f.setMode('route')
        let clearance=1e4,maxSpeed=0,descent=0
        for(let i=0;i<1700/STEP;i++){
          const p=f.position
          w.update(STEP,p.x,p.y,p.z)
          f.step(NEUTRAL,STEP,w)
          if(i>20/STEP&&f.range>500)clearance=Math.min(clearance,f.agl)
          maxSpeed=Math.max(maxSpeed,f.groundSpeed)
          if(f.agl<3)descent=Math.max(descent,-f.verticalRate)
          if(f.failed||f.grounded&&i>3/STEP)break
        }
        const round=n=>+n.toFixed(2)
        cases.push({start,name,sky,windSpeed,windFrom,passengers,hour,seats:f.seats,fuel,seconds:round(f.simTime),
          clearance:round(clearance),maxSpeed:round(maxSpeed),descent:round(descent),
          distance:round(f.totalDistance),error:round(f.range),failed:f.failed,
          arrived:f.grounded&&f.events.some(e=>e.type==='arrived')})
      }
    }
    return {obstacles:world.obstacles.count,grids,cases}
  },conditions)
  await mkdir('.cache/qa',{recursive:true})
  await writeFile('.cache/qa/routes.json',JSON.stringify(trials,null,2))
  const problems=trials.cases.filter(c=>c.failed||!c.arrived||c.error>1.5)
  console.log(trials.obstacles,'obstacles,',trials.grids,'height tiles,',trials.cases.length,'routes')
  console.table(problems)
  assert.equal(problems.length,0)
}finally{await browser.close()}
