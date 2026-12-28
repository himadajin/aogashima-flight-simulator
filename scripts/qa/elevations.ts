/** Sample the production terrain (including graded surfaces) at the centres
 * of the ORIGINAL 50 cm survey cells. Feed both grids to geo/verify.py. */
import {closeSync, mkdirSync, openSync, readFileSync, writeSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {terrainFixture} from '../../tests/fixtures'
import {reliefKey} from '../../src/world/relief'

const world=terrainFixture()
const land=world.aoga
const grid=land.spec
const output='.cache/reports'
mkdirSync(output,{recursive:true})
const tilePath='public/geo/detail/aoga'
const keys:[number,number][]=JSON.parse(readFileSync(tilePath+'.json','utf8'))
for(const label of ['base','play']){
  if(label==='play'){
    for(const [i,j] of keys){
      const bytes=gunzipSync(readFileSync(tilePath+'-'+i+'-'+j+'.bin'))
      land.relief!.set(reliefKey(i,j),bytes)
    }
  }
  const file=openSync(output+'/aoga-'+label+'.f32','w')
  const line=new Float32Array((grid.cols-1)*grid.step*2)
  try {
    for(let r=0;r<(grid.rows-1)*grid.step*2;r++){
      const z=grid.z+r*.5+.25
      for(let c=0;c<line.length;c++)line[c]=world.height(grid.x+c*.5+.25,z)
      const bytes=Buffer.from(line.buffer)
      let written=0
      while(written<bytes.length)written+=writeSync(file,bytes.subarray(written))
    }
    console.log(label,land.relief?.data.size,'tiles',line.length*(grid.rows-1)*grid.step*2,'checks')
  }finally{
    closeSync(file)
  }
}
