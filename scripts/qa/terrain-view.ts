import {TILE_SIZE} from '../../src/world/relief'
import type {GridSpec} from '../../src/world/terrain'

type Position={x:number,z:number}
type Layer={value:{x:number,y:number,z:number}}

/** Inspect what the terrain shader has bound for this view. The CPU cache can
 * also contain grids retained for the aircraft or for earlier camera poses. */
export function terrainView(spec:GridSpec,uniforms:Record<string,Layer>,eye:Position){
  function tile(x:number,z:number){
    const i=Math.floor((x-spec.x)/TILE_SIZE),j=Math.floor((z-spec.z)/TILE_SIZE)
    return spec.id+'-'+i+'-'+j
  }
  const inside=eye.x>=spec.x&&eye.x<spec.x+(spec.cols-1)*spec.step&&
    eye.z>=spec.z&&eye.z<spec.z+(spec.rows-1)*spec.step
  const target=inside?tile(eye.x,eye.z):null
  function layers(prefix:string){
    const ids:string[]=[]
    for(let index=0;index<4;index++){
      const origin=uniforms[prefix+index].value
      // Shader vectors store world X, world Z, then opacity or enabled flag.
      if(origin.z>0)ids.push(tile(origin.x,origin.y))
    }
    return ids
  }
  const grids=layers('uGrid'),images=layers('uArea')
  return {island:spec.id,target,grids,images,
    hasGrid:target!==null&&grids.includes(target),hasImage:target!==null&&images.includes(target)}
}
