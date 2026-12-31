import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DROPS_HIDDEN,DROPS_MOVE} from '../src/graphics/drops'
import {smoothstep} from '../src/sim/weather'

test('the windows are skipped only while the shader discards every fragment',()=>{
  const shader=readFileSync('src/graphics/glsl/drops.glsl','utf8')
  const numbers=(pattern:RegExp)=>{
    const match=shader.match(pattern)
    assert.ok(match,'drops.glsl no longer matches '+pattern)
    return match.slice(1).map(Number)
  }
  const [low,high]=numbers(/float strength=smoothstep\(([\d.]+),([\d.]+),uRain\);/)
  const [opacity]=numbers(/float mask=drop\.z\*strength\*([\d.]+);/)
  const [cutoff,bladeCutoff]=numbers(/if\(mask<([\d.]+)&&blade<([\d.]+)\)discard;/)
  const [wipers]=numbers(/if\(front&&uRain>([\d.]+)\)/)
  assert.ok(bladeCutoff>0)
  // A drop's thickness, drop.z, is at most 1.
  const visible=(rain:number)=>smoothstep(rain,low,high)*opacity>=cutoff||rain>wipers

  assert.ok(DROPS_MOVE<DROPS_HIDDEN)
  for(let i=0;i<=1000;i++){
    const rain=i/1000*DROPS_HIDDEN
    assert.ok(!visible(rain),'drops would be missing at '+rain)
  }
  assert.ok(visible(.11),'the skipped range is much shorter than it could be')
})
