/** Sample the production terrain (including graded surfaces) at the centres
 * of the 0.5 m Aogashima or aggregated 2 m Hachijo survey cells. */
import {closeSync, mkdirSync, openSync, readFileSync, writeSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {terrainFixture} from '../../tests/fixtures'
import {reliefKey} from '../../src/world/relief'

const id=process.argv[2]??'aoga'
if(id!=='aoga'&&id!=='hachi')throw Error('Expected aoga or hachi')
const world=terrainFixture()
const land=world[id],spacing=land.relief.spacing
const grid=land.spec
const output='.cache/reports'
mkdirSync(output,{recursive:true})
const tilePath='public/geo/detail/'+id
const keys:[number,number][]=JSON.parse(readFileSync(tilePath+'.json','utf8'))
for(const label of ['base','play']){
  if(label==='play'){
    for(const [i,j] of keys){
      const bytes=gunzipSync(readFileSync(tilePath+'-'+i+'-'+j+'.bin'))
      land.relief.set(reliefKey(i,j),bytes)
    }
  }
  const file=openSync(output+'/'+id+'-'+label+'.f32','w')
  const line=new Float32Array((grid.cols-1)*grid.step/spacing)
  try {
    for(let r=0;r<(grid.rows-1)*grid.step/spacing;r++){
      const z=grid.z+(r+.5)*spacing
      for(let c=0;c<line.length;c++)line[c]=world.height(grid.x+(c+.5)*spacing,z)
      const bytes=Buffer.from(line.buffer)
      let written=0
      while(written<bytes.length)written+=writeSync(file,bytes.subarray(written))
    }
    console.log(label,land.relief.data.size,'tiles',line.length*(grid.rows-1)*grid.step/spacing,'checks')
  }finally{
    closeSync(file)
  }
}
