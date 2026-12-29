import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PatchEdges} from '../src/graphics/patches'
import {GRIDS} from '../src/world/terrain'

for(const spec of Object.values(GRIDS)){
  test(spec.id+' terrain edges match coarser neighbours in all four directions',()=>{
    const edges=new PatchEdges(spec,129)
    const unit=spec.step*8
    let count=0
    const add=(x:number,z:number,size:number)=>edges.add(count++,
      spec.x+.5*spec.step+x*unit,spec.z+.5*spec.step+z*unit,size*unit)
    for(const ratio of [2,4,8,16,32]){
      count=0
      edges.begin()
      add(32,32,ratio)
      for(let k=0;k<ratio;k++){
        add(32+ratio,32+k,1) // Coarser neighbour to the west
        add(31,32+k,1)
        add(32+k,32+ratio,1)
        add(32+k,31,1)
      }
      edges.finish(count)
      assert.deepEqual([...edges.steps.slice(0,4)],[1,1,1,1])
      for(let i=1;i<count;i++){
        const expected=[1,1,1,1]
        expected[(i-1)%4]=ratio
        assert.deepEqual([...edges.steps.slice(4*i,4*i+4)],expected)
      }
    }
    // A turn of the camera may cull one or both neighbours.
    edges.begin()
    count=0
    add(32,32,1)
    add(28,32,4)
    add(32,30,2)
    edges.finish(count)
    assert.deepEqual([...edges.steps.slice(0,4)],[4,1,2,1])
    edges.begin()
    count=0
    add(32,32,1)
    add(0,0,1)
    add((spec.cols-1)/8-1,(spec.rows-1)/8-1,1)
    edges.finish(count)
    assert.ok(edges.steps.slice(0,4*count).every(s=>s===1))
  })
}
