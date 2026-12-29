import assert from 'node:assert/strict'
import test from 'node:test'
import {ObstaclesGrid} from '../src/world/obstacles'
import {hachijoLandmarks} from '../src/scenery/hachijo'
import type {World} from '../src/graphics/world'
import {terrainFixture} from './fixtures'

test('the two summit masts and the paired domes keep their measured silhouette',()=>{
  const terrain=terrainFixture(),obstacles=new ObstaclesGrid()
  const sites=hachijoLandmarks({terrain,obstacles,atmo:{uniforms:{}}} as World)
  assert.equal(sites.length,3)
  for(const [x,y,z] of [[4796.62,726.1,-70465.25],[4820.86,727.2,-70492.76],
    [5033.26,359.58,-69026.12],[5067.58,359.58,-69030.46],[1656.55,168.9,-73665.61]]){
    assert(obstacles.hits(x,y,z,.22))
    assert(!obstacles.hits(x,y+1,z,.22))
  }
  assert(!obstacles.hits(5050,345,-69029,6.9))
  assert(!obstacles.hits(4787,710,-70464,.4))
  for(const site of sites)for(const group of [site.fixed,site.structures]){
    assert(group.children.length>0&&group.children.length<=5)
  }
})
