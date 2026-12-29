import * as T from 'three'
import {add,box,finish,oval,rod,type Point} from '../aircraft/parts'
import {Site} from './site'
import type {World} from '../graphics/world'

// Exposed profiles of 09UD7954/55, 09UD7995 and 09UD6847. The dimensions
// of the braces, aerials, signals and service access are artistic estimates.
const steel=finish(0x93a0a4,.49,.42)
const white=finish(0xdbdfe1,.58,.14)
const dark=finish(0x445358,.61,.12)
const rust=finish(0xad583c,.63,.27)

function frame(site:Site,x:number,z:number,base:number,top:number,width:number,neck:number,bays:number){
  const g=site.structures
  const gauge=width*.013
  const span=(top-base)/bays
  const radius=(i:number)=>(width+(neck-width)*i/bays)/2
  for(let i=0;i<bays;i++){
    const y=base+span*i
    const corner=(side:number,upper=false):Point=>{
      const r=radius(i+Number(upper))
      return [x+((side+1)&2?r:-r),upper?y+span:y,z+(side&2?r:-r)]
    }
    for(let k=0;k<4;k++){
      rod(g,steel,corner(k),corner(k,true),gauge*1.32,gauge*1.21,7)
      rod(g,white,corner(k),corner(k+1,true),gauge*.52,gauge*.52,5)
      rod(g,steel,corner(k+1),corner(k,true),gauge*.52,gauge*.52,5)
      rod(g,steel,corner(k,true),corner(k+1,true),gauge*.71,gauge*.71,5)
    }
    site.barrier(x,z,2*radius(i),2*radius(i),span,y)
  }
  const deck=neck*1.25
  box(g,dark,[x,top,z],[deck,.21,deck])
  site.barrier(x,z,deck,deck,.42,top-.23)
  const f=site.fixed
  // Thin members only appear at close range.
  for(const s of [-1,1]){
    const d=deck*.487
    for(let i=-2;i<=2;i++){
      const a=d*i/2
      rod(f,steel,[x+a,top,z+s*d],[x+a,top+.97,z+s*d],.034)
      if(Math.abs(i)<2)rod(f,steel,[x+s*d,top,z+a],[x+s*d,top+.97,z+a],.034)
    }
    for(const y of [top+.54,top+.98]){
      rod(f,white,[x-d,y,z+s*d],[x+d,y,z+s*d],.027)
      rod(f,white,[x+s*d,y,z-d],[x+s*d,y,z+d],.027)
    }
    rod(f,steel,[x+s*.26,base,z+.6],[x+s*.26,top,z+.6],.045)
  }
  for(let y=base+.32;y<top;y+=.38)box(f,steel,[x,y,z+.6],[.54,.045,.045])
}
function support(site:Site,x:number,z:number,bottom:number,top:number,r:number){
  rod(site.structures,steel,[x,bottom,z],[x,top,z],r,r*.72)
  const [px,pz]=site.world(x,z),y=site.site.y
  site.obstacles.segment([px,bottom+y,pz],[px,top+y,pz],r)
  site.lamp(x,top,z,0xf93619,1.5)
}

function summit(w:World){
  const site=new Site(w.terrain.hachi,{x:4796.62,y:692.2,z:-70465.25,bearing:0},w.surfaces,w.atmo,w.obstacles)
  const g=site.structures
  box(g,white,[-6.39,.57,.74],[3.84,1.62,5.13])
  site.barrier(-6.39,.74,3.84,5.13,1.38,0)
  frame(site,0,0,-.33,20.43,6.5,5.6,6)
  support(site,0,0,20.43,33.95,.32)
  for(const side of [-1,1]){
    rod(g,steel,[side*2.48,20.4,-2.45],[side*2.48,24.1,-2.45],.109)
    rod(g,white,[side*.46,30.7,0],[side*.46,33.83,0],.123)
    oval(g,white,[side*2.75,22.53,-1.72],[.416,1.17,1.17])
    oval(g,steel,[side*2.8,16.27,1.44],[.275,.849,.849])
  }
  site.barrier(0,0,6.11,6.11,3.6,20.43)
  // A separate narrower tower rises above the track on the northern slope.
  const x=24.24,z=-27.51
  frame(site,x,z,-4.1,10.18,6.15,4.74,4)
  frame(site,x,z,10.18,25.4,2.9,1.56,5)
  support(site,x,z,25.4,35.04,.241)
  for(const offset of [-.56,.56]){
    rod(g,white,[x+offset,31.15,z],[x+offset,34.28,z],.157)
    box(g,white,[x+offset*2.6,21.5,z],[.24,2.7,.426])
    oval(g,white,[x+offset*3.79,11.74,z],[.37,1.46,1.46])
  }
  site.finish()
  return site
}

function domes(w:World){
  const site=new Site(w.terrain.hachi,{x:5050.42,y:315.57,z:-69028.29,bearing:-7.22},w.surfaces,w.atmo,w.obstacles)
  const g=site.structures
  const shell=finish(0xf2f3f1,.84,.02)
  shell.flatShading=true
  for(const x of [-17.3,17.3]){
    frame(site,x,0,-1.23,34.19,10.53,10.02,7)
    for(const a of [-1,1])for(const b of [-1,1]){
      box(g,white,[x+a*5.18,.09,b*5.18],[1.26,1.4,1.26])
    }
    rod(g,white,[x,34.24,0],[x,35.42,0],4.123,4.9,32)
    add(g,new T.IcosahedronGeometry(5.58,5),shell,x,38.47,0)
    // A zero-length capsule is a sphere and follows the actual radome.
    const [px,pz]=site.world(x,0)
    const centre:Point=[px,site.site.y+38.47,pz]
    site.obstacles.segment(centre,centre,5.58)
    site.lamp(x,44.05,0,0xff4324,2.26)
    for(let n=0;n<12;n++){
      const a=n*Math.PI/6
      rod(site.fixed,steel,[x+4.85*Math.cos(a),34.22,4.85*Math.sin(a)],
        [x+4.93*Math.cos(a),35.88,4.93*Math.sin(a)],.044)
    }
  }
  site.finish()
  return site
}

function chimney(w:World){
  const site=new Site(w.terrain.hachi,{x:1655.36,y:136.4,z:-73665.85,bearing:0},w.surfaces,w.atmo,w.obstacles)
  const g=site.structures
  rod(g,white,[0,-1.7,0],[0,30.21,0],1.72,1.46,20)
  rod(g,dark,[0,30.21,0],[0,30.49,0],.68,.68,20)
  for(const y of [13.91,18.57,23.23,27.89]){
    rod(g,rust,[0,y,0],[0,y+2.12,0],1.631,1.627,20)
  }
  site.barrier(0,0,3.22,3.22,31.71,-1.5)
  support(site,1.19,.24,29,32.54,.042)
  for(let y=.28;y<29.8;y+=.34)box(site.fixed,dark,[0,y,-1.73],[.56,.043,.18])
  site.finish()
  return site
}

export function hachijoLandmarks(w:World){return [summit(w),domes(w),chimney(w)]}
