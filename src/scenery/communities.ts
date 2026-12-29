import * as T from 'three'
import {add,box,drawTexture,finish,rod,type Point} from '../aircraft/parts'
import type {World} from '../graphics/world'
import type {GroundPoint} from '../world/obstacles'
import {Site,circle,stripe} from './site'
import {fence,van} from './airfields'

const enamel=finish(0xd3dad8),iron=finish(0x5b6462,.61,.3),green=finish(0x205c57)
const timber=finish(0x765e48,.85),porcelain=finish(0xadbbb4,.32)
const concrete=finish(0x91928f,.812),wire=finish(0x252931,.65,.69)
const rust=finish(0xab4842),straw=finish(0xedb448),blue=finish(0x354960,.32,.33)

function sector(w:World,x:number,z:number){
  const s=new Site(w.terrain.aoga,{x:0,y:0,z:0,bearing:0},w.surfaces,w.atmo,w.obstacles)
  s.center.set(x,s.height(x,z),z)
  return s
}

function railing(s:Site,points:GroundPoint[],farm=false){
  const g=s.fixed
  let previous:Point|undefined
  for(let i=1;i<points.length;i++){
    const [x,z]=points[i-1],[a,b]=points[i]
    const count=Math.ceil(Math.hypot(a-x,b-z)/(farm?4.57:3.49))
    for(let k=i===1?0:1;k<=count;k++){
      const px=x+(a-x)*k/count,pz=z+(b-z)*k/count,y=s.height(px,pz)
      const h=farm?1.28:.83
      const p:Point=[px,y,pz]
      rod(g,farm?timber:enamel,[px,y-.69,pz],[px,y+h,pz],.072,.064,6)
      if(!farm&&k%3===0)rod(g,straw,[px,y+h-.063,pz],[px,y+h,pz],.076,.076,6)
      if(previous){
        for(const lift of farm?[.29,.71,1.08]:[.48,.67]){
          const a:Point=[previous[0],previous[1]+lift,previous[2]],b:Point=[px,y+lift,pz]
          const r=farm?.014:.086
          rod(g,farm?iron:enamel,a,b,r,r,4)
          if(lift>.62&&lift<.8)s.obstacles.segment(a,b,.22)
        }
      }
      previous=p
    }
  }
}

function distribution(s:Site,locations:Point[]){
  let ends:Point[]=[]
  const g=s.fixed
  for(let i=0;i<locations.length;i++){
    const [x,z,height]=locations[i],y=s.height(x,z),top=y+height
    const next=locations[Math.min(i+1,locations.length-1)],prev=locations[Math.max(0,i-1)]
    const span=Math.hypot(next[0]-prev[0],next[1]-prev[1])
    const dx=(next[1]-prev[1])/span,dz=(prev[0]-next[0])/span
    const p=(u:number,h:number):Point=>[x+u*dx,top+h,z+u*dz]
    rod(g,concrete,[x,y-.56,z],p(0,.041),.183,.117,8)
    rod(g,iron,p(-1.16,-.39),p(1.16,-.39),.064,.064,5)
    rod(g,iron,p(0,-1.15),p(.946,-.397),.026,.026,5)
    rod(g,iron,p(0,-1.15),p(-.946,-.397),.026,.026,5)
    rod(g,iron,p(-.792,-2),p(.792,-2),.047,.047,5)
    for(const a of [1.13,1.58,2.25])
      rod(g,a===1.58?straw:iron,[x,y+a,z],[x,y+a+.11,z],.191,.191,8)
    if(i%3===0){
      rod(g,iron,p(.42,-2.82),p(.42,-2.14),.242,.242,10)
      rod(g,porcelain,p(.42,-2.17),p(.42,-2.02),.261,.261,10)
      rod(g,iron,p(0,-3.35),p(-1.27,-3.12),.027,.027,5)
      const l=p(-1.264,-3.15)
      box(g,porcelain,l,[.488,.118,.308]).rotation.y=Math.atan2(-dz,dx)
      s.lamp(l[0],l[1]-.086,l[2],0xffdda0,1.88)
    }
    s.obstacles.segment([x,y-.1,z],p(0,0),.167)
    const contacts:Point[]=[]
    for(const [j,a] of [-.96,0,.96,-.39].entries()){
      const h=j===3?-2: j===1?.16:-.15
      const b=p(a,h)
      contacts.push(b)
      if(j!==3)rod(g,porcelain,p(a,h-.235),b,.071,.068,7)
      if(!ends.length)continue
      const origin=ends[j]
      const knots=5
      const distance=Math.hypot(origin[0]-b[0],origin[2]-b[2])
      let last=origin
      for(let k=1;k<=knots;k++){
        const t=k/knots
        const point:Point=[origin[0]+(b[0]-origin[0])*t,
          origin[1]+(b[1]-origin[1])*t-.089*distance*t*(1-t),
          origin[2]+(b[2]-origin[2])*t]
        const radius=j===3?.027:.015
        rod(g,wire,last,point,radius,radius,4)
        s.obstacles.segment(last,point,radius)
        last=point
      }
    }
    ends=contacts
  }
}

/** Surveyed road alignments, representative fittings. Vertical clusters along
 * the western access road guide pole placement. Span and cable count are art. */
function uplands(w:World){
  const s=sector(w,-228,-1372)
  distribution(s,[[-305.35,-1299.35,10],[-283.85,-1248.85,11.7],[-274.35,-1223.85,10.2],
    [-253.35,-1196.35,10],[-232.85,-1170.85,10.1],[-199.35,-1152.35,10.1],
    [-164.85,-1145.35,9.52],[-138.35,-1137.35,9.35]])
  railing(s,[[-414,-1629],[-373,-1667],[-351,-1667],[-316,-1656],[-301,-1651],[-311,-1581],[-414,-1629]],true)
  railing(s,[[-415,-1626],[-429,-1604],[-429,-1577],[-352,-1533],[-325,-1519],[-302,-1516],[-311,-1581]],true)
  railing(s,[[-345,-1494],[-314,-1506],[-297,-1513],[-289,-1499]],true)
  railing(s,[[-314,-1506],[-307,-1494],[-300,-1489]],true)
  railing(s,[[-366,-1435],[-368,-1448],[-366,-1453],[-360,-1458],[-326,-1476]])
  railing(s,[[-285,-1239],[-291,-1256],[-295,-1269],[-304,-1291]])
  railing(s,[[-268,-1210],[-261,-1200],[-239,-1174],[-231,-1167],[-220,-1161],[-205,-1153]])
  s.finish()
  return s
}

function playfield(s:Site){
  const g=s.fixed
  s.surface(181,-1084,47,59,512,768,c=>{
    c.fillStyle='#82905b'
    c.fillRect(164,-1111,37.5,52.2)
    for(let i=0;i<9;i++){
      c.fillStyle=i%2===0?'#a5a26d4a':'#cccb9631'
      c.fillRect(164+i*4.16,-1111,4.17,52.2)
    }
    const white='#e4e7c7c7'
    c.strokeStyle=white;c.lineWidth=.112
    c.strokeRect(165.6,-1097.3,34.4,29.3)
    c.strokeRect(165.6,-1089,4.8,12.5)
    c.strokeRect(195.2,-1089,4.8,12.5)
    circle(c,182.8,-1082.7,4.58,white,.107)
    stripe(c,[[182.8,-1097.3],[182.8,-1068]],white,.106)
  },false,.037)
  for(const side of [-1,1]){
    const x=182.8+side*17.2,z=-1082.7,y=s.height(x,z)
    for(const t of [-1,1]){
      const b=z+t*1.91
      rod(g,enamel,[x,y-.21,b],[x,y+1.98,b],.056)
      rod(g,iron,[x+side*1.51,y,b],[x,y+1.98,b],.026)
      rod(g,iron,[x+side*1.51,y,b],[x,y,b],.033)
    }
    rod(g,enamel,[x,y+1.98,z-1.91],[x,y+1.98,z+1.91],.053)
    s.obstacles.segment([x,y+1.98,z-1.91],[x,y+1.98,z+1.91],.059)
    // Ball net support, outside the playing surface.
    let last=0
    for(let j=0;j<10;j++){
      const u=x+side*1.2,v=-1109+j*5.38,b=s.height(u,v)
      rod(g,green,[u,b-.31,v],[u,b+5.6,v],.094,.068,7)
      if(j>0){
        for(const offset of [.85,2.85,5.57])
          rod(g,green,[u,last+offset,v-5.38],[u,b+offset,v],.029,.029,5)
        s.obstacles.segment([u,last+5.57,v-5.38],[u,b+5.57,v],.034)
      }
      s.obstacles.segment([u,b,v],[u,b+5.59,v],.091)
      last=b
    }
  }
  // Retaining wall on the uphill (southern) side.
  box(g,concrete,[185.3,284.22,-1054.7],[38,5.77,1.31])
  box(g,iron,[185.3,287.18,-1054.7],[38.52,.215,1.51])
  for(let i=0;i<20;i++)box(g,iron,[166.82+i*1.942,284.48,-1055.39],[.039,5.25,.091])
  s.barrier(185.3,-1054.7,38,1.32,5.85,281.36)
  fence(s,166.25,-1054.7,204.06,-1054.7,1.17,true)
  s.surface(214,-1105,28,34,384,512,c=>{
    c.save()
    c.translate(212.5,-1106.25)
    c.rotate(.193)
    for(let i=0;i<7;i++){
      c.fillStyle='#e9e4d7ed'
      c.fillRect(-2.68,-2.7+i*.84,5.45,.394)
    }
    c.fillRect(-3.9,4.11,7.75,.301)
    c.restore()
  },true,.041)
}

function pool(s:Site){
  // A level, raised terrace on a steep slope just north of the school.
  const g=s.structures,level=280.34
  box(g,concrete,[188,level-3.47,-1146.8],[37.8,6.8,15.94])
  box(g,porcelain,[188,level-.054,-1146.8],[38.02,.136,16.08])
  s.barrier(188,-1146.8,37.8,16.08,6.86,level-6.8)
  const map=drawTexture(512,256,c=>{
    c.fillStyle='#5bc1cc';c.fillRect(0,0,512,256)
    c.fillStyle='#357392'
    for(let i=0;i<5;i++){
      const y=25+i*51.2
      c.fillRect(17,y,478,3)
      for(const x of [17,490])c.fillRect(x,y-9,3,19)
    }
    c.fillStyle='#ebfcf415'
    for(let k=1;k<52;k++){
      c.fillRect(0,10*k,512,1);c.fillRect(10*k,0,1,256)
    }
  })
  const water=new T.MeshStandardMaterial({map,roughness:.173,metalness:.142})
  water.onBeforeCompile=shader=>{
    shader.uniforms.uTime=s.atmo.uniforms.uTime
    shader.fragmentShader='uniform float uTime;\n'+shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec2 p=vMapUv*vec2(215.,133.);
        normal=normalize(normal+.056*vec3(sin(p.y+uTime*1.2+sin(p.x*.76)),0.,sin(.85*p.x+uTime*1.62+cos(p.y))));
      `)
  }
  const plane=add(s.root,new T.PlaneGeometry(25,11.7),water,193.2,level+.039,-1146.48)
  plane.rotation.x=-Math.PI*.5
  for(const side of [-1,1]){
    for(let k=0;k<5;k++){
      const x=193.2+12.76*side,z=-1151.17+k*2.34
      box(g,blue,[x,level+.24,z],[.552,.47,.541])
      box(g,enamel,[x,level+.506,z],[.633,.094,.626])
    }
    const z=-1146.8+side*7.89
    rod(g,iron,[169.11,level+1.55,z],[206.91,level+1.55,z],.044)
    for(let k=0;k<=12;k++)rod(g,iron,[169.11+3.15*k,level,z],[169.11+3.15*k,level+1.55,z],.049)
  }
  for(let k=0;k<4;k++)rod(g,k===0||k===3?rust:enamel,[180.7,level+.061,-1150+k*2.34],[205.7,level+.061,-1150+k*2.34],.041,.041,5)
  rod(g,blue,[175.2,level,-1146.85],[175.2,level+.04,-1146.85],3.21,3.21,32)
}

function okabe(w:World){
  const s=sector(w,180,-1060)
  playfield(s)
  pool(s)
  distribution(s,[[241,-1163,10.1],[267.15,-1143.35,9.4],[290.35,-1126.85,10.12],[311,-1105,9.44]])
  distribution(s,[[217.15,-1087.35,12.55],[211.3,-1059.8,10.75],[202.42,-1033.3,10.67],[201.85,-1004.35,10.38]])
  distribution(s,[[102.8,-1124,10.7],[101.7,-1096,11.3],[100.7,-1064.3,10.8],
    [100.2,-1039.25,10.3],[101.7,-1009,10.81],[102.5,-984.7,10.9],[103.15,-960.35,11]])
  railing(s,[[214.3,-1101],[211,-1083],[209,-1059],[207,-1052],[202,-1044]])
  s.surface(232,-1036,19,12,384,256,c=>{
    c.fillStyle='#717775';c.fillRect(224.1,-1040,15.8,9.03)
    c.fillStyle='#e2e6dc'
    for(let i=0;i<=5;i++)c.fillRect(224.6+i*2.91,-1039.15,.104,5.07)
  },true,.031)
  for(let i=0;i<5;i++){
    if(i===3)continue
    van(s,226.14+i*2.91,-1036.3,.017,[porcelain,blue,enamel,rust,iron][i])
  }
  for(let i=0;i<2;i++)van(s,238.4+5.3*i,-1148.6,-.27,i?porcelain:blue)
  s.finish()
  return s
}

export function communities(w:World){return [uplands(w),okabe(w)]}
