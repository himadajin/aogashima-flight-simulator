import * as T from 'three'

/** Shared assets are loaded once for the two terrain fields, runway, rocks and helipad. */
export class Surfaces {
  readonly maps={
    uRock:{value:new T.Texture()},uRockN:{value:new T.Texture()},uStrata:{value:new T.Texture()},
    uTurf:{value:new T.Texture()},uAsphalt:{value:new T.Texture()},uAsphaltN:{value:new T.Texture()},
    uConcrete:{value:new T.Texture()},uCanopy:{value:new T.Texture()},
  }
  async load(){
    const textures={uRock:'rock',uRockN:'rock-n',uStrata:'strata',uTurf:'turf',
      uAsphalt:'asphalt',uAsphaltN:'asphalt-n',uConcrete:'concrete',uCanopy:'vegetation'}
    const loader=new T.TextureLoader()
    await Promise.all((Object.keys(textures) as (keyof typeof textures)[]).map(async id=>{
      const url=new URL('surface/'+textures[id]+'.webp',document.baseURI)
      const texture=await loader.loadAsync(url.href)
      texture.wrapS=texture.wrapT=T.RepeatWrapping
      texture.anisotropy=4
      if(id==='uCanopy'){
        texture.flipY=false
        texture.wrapS=texture.wrapT=T.ClampToEdgeWrapping
        texture.anisotropy=2
      }
      texture.name=textures[id]
      this.maps[id].value=texture
    }))
  }
}
