import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cadence,FrameBudget} from '../src/player/budget'

test('auto quality respects a 30 Hz display cap, a 60 Hz target and startup stalls',()=>{
  const capture=[.002,.032,.0333,.10,.0334,.0333,.0334,.95,.0333]
  const target=cadence(capture,false)
  assert.equal(target,.0333)
  assert.equal(cadence([.008,.008,.008,.008,.008],false),1/60)
  assert.equal(cadence([.016,.016,.016,.016,.016],true),1/30)
  const budget=new FrameBudget(target)
  for(let i=0;i<1500;i++)assert.equal(budget.evaluate(i%86===0?.109:1/30,.82,.82),.82)
})

test('a prolonged slowdown lowers resolution and recovery takes two windows',()=>{
  const b=new FrameBudget(1/60)
  let q=.82
  for(let i=0;i<121;i++)q=b.evaluate(1/30,q,.82)
  assert.ok(q<.82)
  b.reset()
  const low=q
  for(let i=0;i<475;i++)q=b.evaluate(1/60,q,.82)
  assert.equal(q,low)
  for(let i=0;i<18;i++)q=b.evaluate(1/60,q,.82)
  assert.ok(q>low&&q<.82)
})
