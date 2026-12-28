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
