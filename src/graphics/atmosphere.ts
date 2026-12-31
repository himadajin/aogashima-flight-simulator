import * as T from 'three'
import type { Weather } from '../sim/weather'
import {DROPS_HIDDEN,DROPS_MOVE} from './drops'
import {Shadows} from './shadows'
import { EARTH_RADIUS } from '../world/terrain'

export const random=(seed=123)=>{
  let s=seed>>>0
  return ()=>((s=Math.imul(1664525,s)+1013904223>>>0)/4294967296)
}
function noiseMap() {
  const size=256, data=new Uint8Array(size*size*4)
  const rng=random(123456)
  for(let i=0;i<size*size;i++) {
    data[4*i]=rng()*256
    data[4*i+2]=rng()*256
    data[4*i+3]=rng()*256
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)
    data[(y*size+x)*4+1]=data[(((y+17)%size)*size+(x+37)%size)*4]
  const tex=new T.DataTexture(data,size,size)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.magFilter=tex.minFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

export class Atmosphere {
  readonly shadows=new Shadows()
  readonly uniforms={
    ...this.shadows.uniforms,
    uNoise:{value:noiseMap()},
    uSun:{value:new T.Vector3()},
    uTime:{value:0},
    uDay:{value:1},
    uLow:{value:0},
    uCover:{value:.35},
    uBase:{value:1200},
    uDepth:{value:700},
    uWind:{value:new T.Vector2()},
    uWeatherOffset:{value:new T.Vector2()},
    uRain:{value:0},
    uRange:{value:40000},
    uEarth:{value:1/(2*EARTH_RADIUS)},
    uEye:{value:new T.Vector3()},
    uRotor:{value:new T.Vector4()},
    uQuality:{value:1},
  }
  /** Enough rain for drops to slide on the cabin windows. */
  get wetsGlass(){return this.uniforms.uRain.value>=DROPS_MOVE}
  /** Enough rain to draw those drops after the scene. */
  get showsDrops(){return this.uniforms.uRain.value>DROPS_HIDDEN}
  update(weather:Weather,eye:T.Vector3,quality:number,position:T.Vector3,rpm:number) {
    const u=this.uniforms
    u.uSun.value.copy(weather.sun)
    u.uDay.value=weather.daylight
    u.uLow.value=weather.lowSun
    u.uRain.value=weather.rainfall
    u.uWind.value.set(weather.wind.x,weather.wind.z)
    u.uWeatherOffset.value.set(weather.offset.x,weather.offset.z)
    u.uRange.value=weather.range
    u.uTime.value=weather.elapsed
    u.uCover.value=weather.cover
    u.uBase.value=weather.cloudBase
    u.uDepth.value=weather.cloudDepth
    u.uEye.value.copy(eye)
    u.uQuality.value=quality
    u.uRotor.value.set(position.x,position.y,position.z,rpm)
  }
}
