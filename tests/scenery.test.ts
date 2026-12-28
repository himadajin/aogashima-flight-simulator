import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {terrainFixture} from './fixtures'
import {placeBuildings} from '../src/world/city'
import {Cover} from '../src/world/cover'
import {ObstaclesGrid} from '../src/world/obstacles'
import {AIRPORT,HELIPORT} from '../src/world/terrain'

const data=(key:string)=>gunzipSync(readFileSync('public/geo/'+key+'.bin'))
const terrain=terrainFixture()
for(const field of [terrain.aoga,terrain.hachi]){
  const id=field.spec.id
  const obstacles=new ObstaclesGrid()
  const buildings=placeBuildings(field,JSON.parse(data(id+'-city').toString()),obstacles)
  const cover=new Cover(field,data(id+'-cover'),buildings)
  const origin=id==='aoga'?HELIPORT:AIRPORT
  test(id+' foundations overlap the ground and do not obstruct the landing site',()=>{
    assert.equal(obstacles.count,id==='aoga'?450:9025)
    assert.equal(obstacles.hits(origin.x,origin.y+2,origin.z,7),false)
    for(const b of buildings){
      assert.ok(b.height>=2&&b.bottom<b.ground&&b.top>b.ground)
      for(const [x,z] of b.corners)assert.ok(b.bottom<field.at(x,z))
      const [x,z]=b.corners[0]
      assert.ok(obstacles.hits(x,b.top,z,.05))
    }
    if(id==='aoga')assert.equal(buildings[237].height,5.25)
  })
  test(id+' canopy grid respects paved surfaces and out-of-bounds queries',()=>{
    assert.equal(cover.at(origin.x,origin.z),62)
    assert.equal(cover.at(-19000,0),0)
    assert.equal(cover.at(0,12000),0)
    if(id==='aoga')assert.equal(cover.at(-75,1050)>0&&cover.at(-75,1050)<62,false)
    const [x,z]=cover.coord(cover.column(origin.x),cover.row(origin.z))
    assert.ok(Math.abs(x-origin.x)<=cover.step/2&&Math.abs(z-origin.z)<=cover.step/2)
  })
  test(id+' near-field material index has a decodable WebP container for every entry',()=>{
    const root='public/geo/detail/'+id
    const index=JSON.parse(readFileSync(root+'.json','utf8'))
    assert.equal(index.length,id==='aoga'?19:167)
    for(const [x,z] of index){
      const file=readFileSync(root+'-'+x+'-'+z+'.webp')
      assert.equal(file.toString('ascii',8,12),'WEBP')
      assert.equal(file.readUInt32LE(4)+8,file.length)
    }
  })
}
