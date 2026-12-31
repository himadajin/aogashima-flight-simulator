import * as T from 'three'
import {decode} from './aerial'

const files={uRock:'rock',uRockN:'rock-n',uStrata:'strata',uTurf:'turf',
  uAsphalt:'asphalt',uAsphaltN:'asphalt-n',uConcrete:'concrete',uCanopy:'vegetation'}
type Surface=keyof typeof files
/** The island on the title is too far away to show paving or single trees. */
export const NATURAL:Surface[]=['uRock','uRockN','uStrata','uTurf']
export const NEARBY:Surface[]=['uAsphalt','uAsphaltN','uConcrete','uCanopy']

/** Shared assets are loaded once for the two terrain fields, runway, rocks and helipad. */
export class Surfaces {
  readonly maps={
    uRock:{value:new T.Texture()},uRockN:{value:new T.Texture()},uStrata:{value:new T.Texture()},
    uTurf:{value:new T.Texture()},uAsphalt:{value:new T.Texture()},uAsphaltN:{value:new T.Texture()},
    uConcrete:{value:new T.Texture()},uCanopy:{value:new T.Texture()},
  }
  async load(ids:Surface[]){
    await Promise.all(ids.map(async id=>{
      const url=new URL('surface/'+files[id]+'.webp',document.baseURI)
      const response=await fetch(url)
      if(!response.ok)throw Error('地表の画像の読み込みに失敗しました')
      // Decode before the first draw, which would otherwise wait for it.
      const flip=id!=='uCanopy'
      const texture=new T.Texture(await decode(await response.blob(),flip))
      texture.flipY=flip
      texture.wrapS=texture.wrapT=T.RepeatWrapping
      texture.anisotropy=4
      texture.needsUpdate=true
      if(id==='uCanopy'){
        texture.wrapS=texture.wrapT=T.ClampToEdgeWrapping
        texture.anisotropy=2
      }
      texture.name=files[id]
      this.maps[id].value=texture
    }))
  }
}
