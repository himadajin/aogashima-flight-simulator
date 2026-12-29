import type {Vector3} from 'three'
import type {Weather} from './weather'

/** The three travelling swells in sea-vertex.glsl, before distance fading.
 * Keep the displacement in world coordinates, independent of the camera. */
export function waterline(w:Weather,x:number,z:number,rotor?:Vector3,rpm=0){
  const u=w.wind.x+.0001,v=w.wind.z+.0001
  const inverse=1/Math.sqrt(u*u+v*v)
  const along=(x*u+z*v)*inverse,cross=(z*u-x*v)*inverse
  const t=w.elapsed
  let level=(.43*Math.sin(along*.114-t*1.058)
    +.248*Math.sin((.9*along+.436*cross)*.213-t*1.445)
    +.113*Math.sin(cross*.387-t*1.948))*(.34+Math.hypot(w.wind.x,w.wind.z)*.135)
  if(rotor&&rpm>0&&rotor.y<38){
    const d=Math.hypot(rotor.x-x,rotor.z-z)
    level+=rpm*Math.min(1,1-rotor.y/38)*(-.64*Math.exp(-d*d*.014)
      +.19*Math.sin(d*1.6-t*4.4)*Math.exp(-Math.abs(d-7)*.21))
  }
  return level
}
