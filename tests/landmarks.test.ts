import assert from 'node:assert/strict'
import test from 'node:test'
import {ObstaclesGrid} from '../src/world/obstacles'
import {hachijoLandmarks} from '../src/scenery/hachijo'
import type {World} from '../src/graphics/world'
import {terrainFixture} from './fixtures'

test('Hachijo masts, domes and chimney have bounded collision heights and geometry groups',()=>{
  const terrain=terrainFixture(),obstacles=new ObstaclesGrid()
  const sites=hachijoLandmarks({terrain,obstacles,atmo:{uniforms:{}}} as World)
  assert.equal(sites.length,3)
  // Probe the modeled tips in src/scenery/hachijo.ts, in simulator metres.
  for(const [site,x,y,z] of [
    ['Mihara summit mast',4796.62,726.1,-70465.25],
    ['Mihara north mast',4820.86,727.2,-70492.76],
    ['west dome',5033.26,359.58,-69026.12],
    ['east dome',5067.58,359.58,-69030.46],
    ['chimney',1656.55,168.9,-73665.61],
  ] as const){
    assert(obstacles.hits(x,y,z,.22),site)
    assert(!obstacles.hits(x,y+1,z,.22),site)
  }
  assert(!obstacles.hits(5050,345,-69029,6.9))
  assert(!obstacles.hits(4787,710,-70464,.4))
  for(const site of sites)for(const group of [site.fixed,site.structures]){
    assert(group.children.length>0&&group.children.length<=5)
  }
})
