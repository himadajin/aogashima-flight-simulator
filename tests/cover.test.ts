import {test,type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync,gzipSync} from 'node:zlib'
import {setImmediate} from 'node:timers/promises'
import {terrainFixture} from './fixtures'
import {readCity,type Building} from '../src/world/city'
import {Cover} from '../src/world/cover'
import {GRIDS,HeightField,SEA_FLOOR} from '../src/world/terrain'
import {ObstaclesGrid} from '../src/world/obstacles'

const terrain=terrainFixture()
const fields=[terrain.aoga,terrain.hachi]

/** Serve public/geo to fetch, with replacement responses by file name. */
function serve(t:TestContext,replace:Record<string,()=>Response>={}){
  const requests:string[]=[]
  Object.assign(globalThis,{document:{baseURI:'http://localhost/'}})
  t.after(()=>{Reflect.deleteProperty(globalThis,'document')})
  t.mock.method(globalThis,'fetch',async(url:URL)=>{
    const name=url.pathname.split('/').pop()!
    requests.push(name)
    return replace[name]?.()??new Response(readFileSync('public'+url.pathname))
  })
  return requests
}

for(const field of fields){
  const id=field.spec.id
  test(id+' cover is requested before its city is ready and built only after it',async t=>{
    const requests=serve(t)
    let finish!:(buildings:Building[])=>void
    const city=new Promise<Building[]>(resolve=>{finish=resolve})
    let built=false
    const loading=Cover.load(field,city).then(cover=>{built=true;return cover})
    assert.deepEqual(requests,[id+'-cover.bin'])
    // The response has been read by now. Only the city is missing.
    for(let i=0;i<200;i++)await setImmediate()
    assert.equal(built,false)
    const buildings=await readCity(field,new ObstaclesGrid())
    finish(buildings)
    const cover=await loading
    const expected=new Cover(field,gunzipSync(readFileSync('public/geo/'+id+'-cover.bin')),buildings)
    assert.ok(Buffer.from(cover.samples).equals(expected.samples))
    assert.ok(Buffer.from(cover.texture.image.data as Uint8Array).equals(expected.texture.image.data as Uint8Array))
    assert.equal(requests.filter(name=>name===id+'-cover.bin').length,1)
  })
}

test('a failed city or damaged cover rejects without an unhandled rejection',async t=>{
  const field=terrain.aoga
  const unhandled:unknown[]=[]
  const record=(error:unknown)=>{unhandled.push(error)}
  process.on('unhandledRejection',record)
  t.after(()=>{process.off('unhandledRejection',record)})
  const missing=()=>new Response(null,{status:503})
  const cases:[Record<string,()=>Response>,RegExp][]=[
    [{'aoga-city.bin':missing},/aoga-city/],
    [{'aoga-cover.bin':missing},/aoga-cover/],
    [{'aoga-city.bin':missing,'aoga-cover.bin':missing},/aoga-c/],
    [{'aoga-cover.bin':()=>new Response(gzipSync(Buffer.alloc(16)))},/植生データ/],
  ]
  for(const [replace,message] of cases){
    await t.test(Object.keys(replace).join(' and '),async t=>{
      serve(t,replace)
      const city=readCity(field,new ObstaclesGrid())
      await assert.rejects(Promise.all([city,Cover.load(field,city)]),message)
      await Promise.allSettled([city])
      for(let i=0;i<20;i++)await setImmediate()
    })
  }
  assert.deepEqual(unhandled,[])
})

test('hachi is open sea until it loads and its city waits for the ground',async t=>{
  const requests=serve(t)
  const field=new HeightField(GRIDS.hachi)
  assert.equal(field.at(2172,-73129),SEA_FLOOR)
  const obstacles=new ObstaclesGrid()
  let finish!:()=>void
  let placed=false
  const city=readCity(field,obstacles,new Promise<void>(resolve=>{finish=resolve})).then(result=>{placed=true;return result})
  assert.deepEqual(requests,['hachi-city.bin','hachi-roofs.bin'])
  for(let i=0;i<200;i++)await setImmediate()
  assert.equal(placed,false)
  assert.equal(obstacles.count,0)
  await field.load()
  assert.ok(Buffer.from(field.data.buffer).equals(Buffer.from(terrain.hachi.data.buffer)))
  finish()
  assert.deepEqual(await city,await readCity(terrain.hachi,new ObstaclesGrid()))
})
