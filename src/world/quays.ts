/** Quay outlines in the same survey frame as the terrain. A gridded DEM rounds
 * the pier edges and omits parts of the outer deck. Keep the deck top analytic. */
function quay(x:number,z:number,endX:number,endZ:number,width:number,h:number){
  const length=Math.hypot(x-endX,z-endZ)
  const c=(z-endZ)/length,s=(endX-x)/length
  return {x,z,width,length,h,c,s,
    contains(px:number,pz:number,margin=0){
      const u=(px-x)*c+(pz-z)*s, v=(px-x)*s-(pz-z)*c
      return Math.abs(u)<=width*.5+margin&&v>=-margin&&v<=length+margin
    }}
}
export const QUAYS=[
  quay(-285.7,1091.8,-208.9,1009.2,27.9,2.90),
  quay(-181.2,1219.4,-119.1,1151.0,38.2,2.97)
]

export function quayHeight(x:number,z:number,raw:number){
  if(x>-85||z<980||z>1248||x<-310)return raw
  for(const q of QUAYS)if(q.contains(x,z))return Math.max(raw,q.h)
  return raw
}

export const SPLASH_WALL=[
  [-181,997,-78,1088,4],[-239,978,-208,1004,3],[-210,944,-240,978,3],
  [-80,1087,-64,1122,2],[-68,1141,-29,1148,3],
] as const

export const RETAINING=[
  [-149,972,8.6],[-133,984,11.3],[-124,992,13.26],[-121,1002,14.26],
  [-129,1014,15.37],[-132,1020,15.93],[-130,1028,16.58],[-125,1037,17.83],
  [-116,1046,18.09],[-104,1057,20.19],[-96,1064,20.76],
] as const

/** Cap rough water-edge survey returns immediately below the engineered surfaces.
 * In particular the wave breakers otherwise appear twice, once as a solid ridge. */
export function quayBase(x:number,z:number,raw:number){
  for(const q of QUAYS){
    if(!q.contains(x,z,2.35))continue
    const u=(x-q.x)*q.s-(z-q.z)*q.c
    if(u<q.length-3&&raw<5){
      const height=q.contains(x,z,-1.8)?q.h-.14:-2.5
      return Math.min(raw,height)
    }
  }
  // The outcrop at the end of the breakwater is visible on 09XD1832.
  // Preserve its flanks as well as the summit above the concrete blocks.
  const spur=Math.hypot((x+99.4)/5.8,(z-1102.3)/6.6)
  if(spur<=1)return raw
  for(const [x0,z0,x1,z1,rows] of SPLASH_WALL){
    const dx=x1-x0,dz=z1-z0,span=Math.hypot(dx,dz)
    const side=((z-z0)*dx-(x-x0)*dz)/span
    const along=((x-x0)*dx+(z-z0)*dz)/span
    if(along<-2||along>span+3||side<.2||side>rows*4.35+9||raw>10)continue
    // End the treatment where the eastern row meets the steep shore.
    if(x0===-68&&x<-66)continue
    const carved=Math.min(raw,4.21-side*.37)
    const preserve=Math.max(0,1-(spur-1)*2.26,(raw-7.8)/2.2)
    return carved+(raw-carved)*preserve
  }
  return raw
}
