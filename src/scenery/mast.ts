import {box,finish,oval,rod} from '../aircraft/parts'
import type {World} from '../graphics/world'
import {Site} from './site'

/** LAS sheet 09XD0872. The 41.2 m attribute includes a lattice mast above a 5 m building. */
export function radioMast(w:World){
  const base={x:-31,y:302.34,z:-823.3,bearing:-24}
  const site=new Site(w.terrain.aoga,base,w.surfaces,w.atmo,w.obstacles)
  const steel=finish(0x858c92,.39,.42),white=finish(0xe1e8eb,.29,.19)
  const g=site.structures
  for(const side of [-1,1])for(const back of [-1,1]){
    for(let n=0;n<7;n++){
      const span=3.98-.337*n,next=span-.337,y=n*4.19+5.06
      rod(g,steel,[side*span,y,back*span],[side*next,y+4.19,back*next],.148,.149,8)
      rod(g,steel,[side*span,y,back*span],[-side*next,y+4.19,back*next],.076,.076,6)
      rod(g,steel,[side*span,y,back*span],[side*next,y+4.19,-back*next],.076,.076,6)
      if(side>0)rod(g,steel,[span,y,back*span],[-span,y,back*span],.107,.107,8)
      if(back>0)rod(g,steel,[side*span,y,-span],[side*span,y,span],.107,.107,8)
    }
  }
  box(g,steel,[0,31.56,0],[7.69,.28,7.69])
  for(const s of [-1,1]){
    for(let n=0;n<3;n++){
      rod(g,steel,[s*3.8,31.7,n*3.8-3.8],[s*3.8,32.68,n*3.8-3.8],.047)
      rod(g,steel,[n*3.8-3.8,31.7,s*3.8],[n*3.8-3.8,32.68,s*3.8],.047)
    }
    rod(g,steel,[s*3.8,32.66,-3.8],[s*3.8,32.66,3.8],.049)
    rod(g,steel,[-3.8,32.66,s*3.8],[3.8,32.66,s*3.8],.049)
    rod(g,steel,[1.22,32,s*1.955],[1.22,40.03,s*1.955],.213)
    rod(g,steel,[1.2,38.83,s*1.955],[3.1,39.83,s*1.955],.127)
    oval(g,white,[2.23,39.82,s*1.879],[.64,1.77,1.743]).rotation.z=.07
    oval(g,steel,[-2.55,34.22,s*1.428],[.49,1.17,1.107])
  }
  rod(g,steel,[0,32,0],[0,42.36,0],.174,.051)
  site.lamp(0,42.45,0,0xff311c,2.85)
  site.barrier(0,0,7.85,7.85,42.38,0)
  site.finish()
  return site
}
