import * as T from 'three'
import {add,box,drawTexture,finish,ink,rod,type Point} from '../aircraft/parts'
import {van} from './airfields'
import type {Site} from './site'

const steel=finish(0xa4aaa6,.56,.31),base=finish(0x787a73,.98)
const line=finish(0xc8cbc1,.72),reflector=finish(0xe59929)
const lamp=ink(0xffdb93),sign=finish(0x243534,.47)
// A very short recess in front of the solid hillside. Successive, foreshortened
// lining sections approach a dark end cap without opening a navigable tunnel.
const lining=new T.MeshBasicMaterial({side:T.DoubleSide,map:drawTexture(128,256,c=>{
  const fade=c.createLinearGradient(0,0,0,256)
  fade.addColorStop(0,'#514f49');fade.addColorStop(.275,'#1f2223')
  fade.addColorStop(.607,'#0c0e10');fade.addColorStop(1,'#020505')
  c.fillStyle=fade;c.fillRect(0,0,128,256)
  c.fillStyle='rgba(0,0,0,.37)';c.fillRect(0,0,58,256)
  for(let j=0;j<6;j++)c.fillRect(59,j*42,69,2)
})})
const stripe=ink(0x555654)
const ceiling=ink(0xefbd78)
const verge=finish(0xa36445,.83),post=finish(0xa19888,.75)
const tag=new T.MeshStandardMaterial({map:drawTexture(768,160,c=>{
  c.fillStyle='#253434';c.fillRect(0,0,768,160)
  c.strokeStyle='#cfcec0';c.lineWidth=4;c.strokeRect(9,9,750,142)
  c.fillStyle='#e8e6d6';c.font='bold 98px sans-serif'
  c.textAlign='center';c.textBaseline='middle';c.fillText('青宝トンネル',384,84)
})})

/** Visible portals only. The full rotor cannot fit between these jambs.
 * Local +Z extends into the slope. No part of the hill is hollowed out. */
function arch(site:Site,material:T.Material,x:number,y:number,z:number,angle:number) {
  const parent=new T.Group()
  parent.position.set(x,y,z)
  parent.rotation.y=angle
  const cut=new T.Shape()
  const radius=3.47,height=2.42
  cut.moveTo(-5.11,-2);cut.lineTo(-5.11,6.99);cut.lineTo(5.11,6.99)
  cut.lineTo(5.11,-2);cut.lineTo(radius,-2);cut.lineTo(radius,height)
  cut.absarc(0,height,radius,0,Math.PI,false)
  cut.lineTo(-radius,-2);cut.closePath()
  add(parent,new T.ExtrudeGeometry(cut,{depth:6.44,bevelSegments:1,bevelSize:.068,bevelThickness:.079,curveSegments:14}),material)
  box(parent,base,[0,6.99,1.54],[10.92,.34,3.56])
  box(parent,sign,[0,6.5,-.174],[2.61,.571,.25])
  const plaque=add(parent,new T.PlaneGeometry(2.59,.54),tag,0,6.5,-.313)
  plaque.rotation.y=Math.PI
  const profile=[[3.55,.003]]
  for(let i=0;i<=22;i++){
    const a=Math.PI*i/22
    profile.push([3.55*Math.cos(a),height+3.55*Math.sin(a)])
  }
  profile.push([-3.55,.02])
  for(let i=0;i<6;i++){
    const scale=Math.pow(.658,i)
    const inner=i===5?0:scale*.658
    const depth=.46+i*.42
    const pos:number[]=[],idx:number[]=[],uv:number[]=[]
    for(let j=0;j<profile.length;j++){
      for(const [x,y] of [profile[j],profile[(j+1)%profile.length]]){
        pos.push(x*scale,2.27+(y-2.27)*scale,depth,x*inner,2.27+(y-2.27)*inner,depth+.42)
        const u=j===profile.length-1?.25:.63
        uv.push(u,1-i/6,u,1-(i+1)/6)
      }
      const a=j*4,b=a+2
      idx.push(a,b,a+1,b,b+1,a+1)
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    add(parent,geo,lining)
    if(i<5)for(const d of [-1,1]){
      box(parent,ceiling,[d*2.32*scale,2.27+1.72*scale,depth+.18],[.194*scale,.079*scale,.087])
      rod(parent,stripe,
        [d*2.73*scale,2.27-2.196*scale,depth],[d*2.73*inner,2.27-2.196*inner,depth+.42],.041*scale,.041*inner,4)
    }
  }
  box(parent,base,[0,-.23,.16],[7.23,.61,1.3])
  const rim=add(parent,new T.TorusGeometry(radius+.19,.172,6,32,Math.PI),post,0,height,-.089)
  rim.scale.z=.57
  for(const d of [-1,1]){
    box(parent,post,[d*(radius+.19),.95,-.077],[.344,3.01,.204])
    box(parent,base,[d*5.58,.068,1.514],[1.28,7.4,4.62])
    box(parent,steel,[d*3.94,1.5,-.18],[.46,1.86,.17])
    for(let i=0;i<4;i++){
      box(parent,reflector,[d*3.94,.831+i*.41,-.281],[.466,.208,.04])
    }
    box(parent,lamp,[d*2.48,4.39,.203],[.164,.074,.484])
    for(let i=0;i<4;i++){
      const a=d*(3.56+i*.483)
      rod(parent,steel,[a,7,0],[a,8.38,0],.046,.04,5)
    }
    for(let j=1;j<=5;j++)rod(parent,steel,[d*3.56,7.04+j*.25,0],[d*5.01,7.04+j*.25,0],.017,.017,5)
  }
  site.structures.add(parent)
  site.barrier(x,z,9.23,9.2,7.21,y)
  for(const u of [-2.38,2.38]){
    site.lamp(x+u*Math.cos(angle),y+4.31,z-u*Math.sin(angle),0xffd399,.79)
  }
}

function terrace(site:Site,deck:T.MeshStandardMaterial,points:Point[],width:number,depth:number){
  const path=new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v)))
  // Keep the concrete smooth through the two tight turns. Bollards are
  // spaced separately so the spacing stays believable around a hairpin.
  const stations=path.getSpacedPoints(Math.ceil(path.getLength()/.986))
  const positions:number[]=[],indices:number[]=[]
  const f=site.fixed
  const left=new T.Vector3()
  let previous:Point[]=[]
  for(let i=0;i<stations.length;i++){
    const p=stations[i],a=stations[Math.max(0,i-1)],b=stations[Math.min(stations.length-1,i+1)]
    left.set(b.z-a.z,0,a.x-b.x).normalize()
    const pt=(w:number,dy:number):Point=>[p.x+w*left.x,p.y+dy,p.z+w*left.z]
    const ends:Point[]=[]
    const bottom=Math.max(depth,p.y-site.height(p.x,p.z)+1.09)
    for(const [u,v] of [[-.51,-bottom],[-.5,0],[0,.063],[.5,0],[.51,-bottom]]){
      positions.push(...pt(u*width,v))
    }
    if(i>0)for(let j=0;j<4;j++){
      const n=i*5+j
      indices.push(n-5,n,n+1,n+1,n-4,n-5)
    }
    for(const side of [-1,1]){
      const u=side*(width/2-.15)
      const upper=pt(u,.817),lower=pt(u,.464),paint=pt(u-side*.397,.061)
      const edge=side<0?0:3
      if(i%3===0)rod(f,post,pt(u,-.81),pt(u,.929),.081,.068,6)
      if(i%12===0)box(f,reflector,pt(u,.951),[.196,.205,.144])
      if(i){
        rod(f,steel,previous[edge],upper,.117,.119,6)
        rod(f,verge,previous[edge+1],lower,.064,.064,5)
        rod(f,line,previous[edge+2],paint,.055,.054,5)
        site.obstacles.segment(previous[edge],upper,.22)
      }
      ends.push(upper,lower,paint)
    }
    if(i){
      const rim=[previous[0],previous[3],ends[3],ends[0]]
      site.obstacles.add(rim.map(p=>[p[0],p[2]]),Math.min(a.y,p.y)-bottom,Math.max(a.y,p.y)+.1)
    }
    if(i%55===14){
      const u=width*.5-.165,pole=pt(u,5.55),head=pt(u-1.02,5.8)
      rod(f,steel,pt(u,.06),pole,.091,.046,7)
      rod(f,steel,pole,head,.058,.052,7)
      box(f,lamp,head,[.44,.095,.221])
      site.lamp(...head,0xffca82,1.28)
      site.obstacles.segment(pt(u,0),pole,.1)
    }
    previous=ends
  }
  const mesh=new T.BufferGeometry()
  mesh.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  mesh.setIndex(indices);mesh.computeVertexNormals()
  const pavement=deck.clone()
  pavement.onBeforeCompile=deck.onBeforeCompile
  pavement.side=T.DoubleSide
  pavement.color.set(0x817e77)
  add(site.structures,mesh,pavement)
}

/** Positions read from the Tokyo orthomosaic. Vertical stations on both
 * hairpins are intentionally independent of the upper parallel road. */
export function mountainRoad(site:Site,deck:T.MeshStandardMaterial){
  arch(site,deck,337.73,77.06,730.32,-.264)
  arch(site,deck,195.73,83.48,1095.24,1.47)
  box(site.structures,deck,[193.79,81.48,1095.58],[4.32,4.16,10.91])
  box(site.structures,deck,[195.1,77.12,1095.58],[5.22,8.73,11.22])
  terrace(site,deck,[[-16,30.91,1100],[-14,30.37,1107],[-7,29.32,1114],[4,28.07,1120],
    [17,30.57,1124],[35,36.77,1121.4],[53,42.19,1120],[64,45.59,1118],
    [71.5,48.17,1114.5],[73.3,48.99,1111.84],[72.4,49.78,1109.17],[69.3,51.11,1108.01],[61,53.69,1108],
    [56.34,54.52,1107.74],[54.24,54.83,1105.61],[54.94,55.32,1102.26],[61,56.24,1100],[72,59.05,1097.4],
    [88,63.04,1099],[100,66.61,1096],[112,69.83,1088],[124,71.89,1082],
    [132,72.51,1084],[144,74.35,1090],[160,77.86,1094],[178,81.09,1098],[195.05,83.66,1099]],5.63,5.83)
  terrace(site,deck,[[40,97.32,1057],[45,97.35,1065],[56,96.51,1059],[68,95.09,1056.7],
    [84,93.11,1060],[102,91.12,1063],[126,88.84,1068],[150,86.67,1077],
    [165,85.29,1084],[181,84.34,1089.3],[195.73,83.71,1092.68]],5.77,6.83)
  terrace(site,deck,[[225,92.83,659.93],[248,89.86,670.83],[283,85.49,686.2],[304,82.93,695.2],
    [322,80.69,701.3],[332.84,79.52,707.48],[338.31,78.21,719.67],[337.7,77.34,730.49]],7.28,2.16)
  van(site,286,687,.99,line)
}
