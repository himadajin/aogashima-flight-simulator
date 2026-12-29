import assert from 'node:assert/strict'
import test from 'node:test'
import {chartPosition,insets} from '../src/ui/chart'
import {DESTINATIONS,GRIDS} from '../src/world/terrain'
import {STARTS,TOUR} from '../src/sim/flight'

test('inset coordinates reproduce both surveyed landing points on the relief images',()=>{
  for(const {id,x,y,width,height} of insets){
    const pad=DESTINATIONS[id],g=GRIDS[id]
    const [u,v]=chartPosition(pad.x,pad.z)
    assert.ok(Math.abs((u-x)/width-(pad.x-g.x)/((g.cols-1)*g.step))<1e-9)
    assert.ok(Math.abs((v-y)/height-(pad.z-g.z)/((g.rows-1)*g.step))<1e-9)
    assert.ok(Math.abs(u-chartPosition(pad.x+500,pad.z)[0])>3)
  }
})
test('the same bearing on opposite sides of the caldera has distinct map positions',()=>{
  const east=chartPosition(TOUR.x+TOUR.radius,TOUR.z)
  const west=chartPosition(TOUR.x-TOUR.radius,TOUR.z)
  assert.ok(east[0]-west[0]>120)
  assert.equal(east[1],west[1])
  const points=Object.values(STARTS).map(s=>chartPosition(s.position[0],s.position[2]).join(','))
  assert.equal(new Set(points).size,6)
})
test('compressed open water joins both insets without a jump',()=>{
  for(let z=-74000;z<1600;z+=10){
    const [x0,y0]=chartPosition(350,z),[x1,y1]=chartPosition(350,z+10)
    assert(y1>y0)
    assert(Math.hypot(x1-x0,y1-y0)<.31)
  }
})
