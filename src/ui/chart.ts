import {GRIDS, type Island} from '../world/terrain'
import {clamp,lerp} from '../sim/weather'

/** The two insets retain the real local projection. Compress the open water
 * continuously, keeping north up at the boundaries of both terrain grids. */
function inset(id:Island,x:number,y:number,width:number){
  const g=GRIDS[id],scale=width/((g.cols-1)*g.step)
  const height=scale*(g.rows-1)*g.step
  return {id,x,y,width,height,scale,east:x-g.x*scale,north:y-g.z*scale}
}
const h=inset('hachi',3,5,146),a=inset('aoga',36,243,80)
export const insets=[h,a]
const seaNorth=GRIDS.hachi.z+(GRIDS.hachi.rows-1)*GRIDS.hachi.step
const seaSouth=-3450
const bands=[
  [seaNorth,h.y+h.height,h.east,h.scale],
  [-60000,132,71,.005],
  [-14000,178,65,.005],
  [seaSouth,a.north+seaSouth*a.scale,a.east,a.scale],
]
export function chartPosition(x:number,z:number):[number,number]{
  let u:number,v:number
  if(z<=seaNorth||z>=seaSouth){
    const r=z<=seaNorth?h:a
    u=r.east+x*r.scale
    v=r.north+z*r.scale
  }else{
    const i=bands.findIndex(row=>row[0]>=z)
    const p=bands[i-1],q=bands[i]
    const t=(z-p[0])/(q[0]-p[0])
    u=lerp(p[2]+x*p[3],q[2]+x*q[3],t)
    v=lerp(p[1],q[1],t)
  }
  return [clamp(u,8,146),clamp(v,9,361)]
}
