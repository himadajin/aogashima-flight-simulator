import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {GRIDS,HeightField,Terrain,decodeHeights,type Island} from '../src/world/terrain'

export function terrainFixture(){
  function load(id:Island){
    const bytes=gunzipSync(readFileSync('public/geo/'+id+'.bin'))
    return new HeightField(GRIDS[id],decodeHeights(GRIDS[id], Uint8Array.from(bytes).buffer))
  }
  return new Terrain(load('aoga'),load('hachi'))
}
