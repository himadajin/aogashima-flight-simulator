import test from 'node:test'
import assert from 'node:assert/strict'
import {ObstaclesGrid} from '../src/world/obstacles'

test('obstacle height and concave footprint at a grid boundary',()=>{
  const grid=new ObstaclesGrid()
  grid.add([[44,-53],[53,-53],[53,-50],[48,-50],[48,-45],[44,-45]],91,100)
  assert.ok(!grid.hits(49.5,95,-48,.21))
  assert.ok(grid.hits(47.8,95,-48,.1))
  assert.ok(grid.hits(48.3,95,-48,.35))
  assert.ok(!grid.hits(46,101,-47,.35))
  assert.ok(grid.hits(46,100.05,-47,.35))
  assert.ok(!grid.hits(46,90,-47,.1))
})

test('a diagonal cable is an obstacle only near the wire',()=>{
  const g=new ObstaclesGrid()
  g.segment([-80,42,1098],[-105,28,1156],.08)
  assert.ok(g.hits(-92.5,35,1127,.2))
  assert.ok(!g.hits(-92.5,30,1127,1))
  assert.ok(!g.hits(-84,41,1147,.5))
})

const center={x:44,y:5,z:-46}
const up={x:0,y:1,z:0}
test('a rotor strikes a thin line between blade-tip probes and ignores it above or beyond the rim',()=>{
  const grid=new ObstaclesGrid()
  grid.segment([48,4.2,-50],[48,5.8,-42],.022)
  assert.ok(grid.disc(center,up,6.9))
  assert.ok(!grid.disc({...center,y:6.2},up,6.9))
  assert.ok(!grid.disc(center,up,3.87))
  grid.segment([41,0,-46],[41,14,-46],.14)
  assert.ok(grid.disc(center,up,3))
})

test('a banked disc can intersect a roof or clear the same obstacle on its opposite bank',()=>{
  const grid=new ObstaclesGrid()
  const axis={x:.6,y:.8,z:0}
  grid.add([[48,-47],[49,-47],[49,-45],[48,-45]],0,3)
  assert.ok(grid.disc(center,axis,6.9))
  assert.ok(!grid.disc(center,{...axis,x:-.6},6.9))
  assert.ok(!grid.disc(center,up,6.9))
  assert.ok(!grid.disc(center,axis,4.9))
  grid.add([[29,-60],[60,-60],[60,-34],[29,-34]],-9,1.5)
  assert.ok(grid.disc(center,axis,6.9))
})

test('the vertical tail plane clips a wall without its hub entering it',()=>{
  const grid=new ObstaclesGrid()
  const normal={x:1,y:0,z:0}
  grid.add([[40,-44.9],[48,-44.9],[48,-43],[40,-43]],-10,10)
  assert.ok(grid.disc(center,normal,1.2))
  assert.ok(!grid.disc(center,normal,1.02))
  assert.ok(!grid.disc({...center,x:48.3},normal,1.2))
})

test('a rotor disc grazes a round dome near the equator but clears its shoulder',()=>{
  const grid=new ObstaclesGrid()
  grid.segment([0,354,0],[0,354,0],5.58)
  const axis={x:0,y:1,z:0}
  assert(grid.disc({x:12.42,y:354,z:0},axis,6.9))
  assert(grid.disc({x:6.87,y:359.65,z:0},axis,6.9))
  assert(!grid.disc({x:12.42,y:359.65,z:0},axis,6.9))
  assert(!grid.disc({x:0,y:359.73,z:0},axis,6.9))
  assert(grid.disc({x:5.5,y:359,z:0},{x:1,y:0,z:0},6.9))
})
