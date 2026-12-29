import * as T from 'three'
import {add,box,cable,finish,hull,ink,join,oval,rod,type Point,type Section} from '../aircraft/parts'
import {QUAYS,SPLASH_WALL,RETAINING} from '../world/quays'
import type {World} from '../graphics/world'
import {random} from '../graphics/atmosphere'
import {Site} from './site'
import {mountainRoad} from './tunnel'

const light=finish(0xb3b3a7,.92),dark=finish(0x747874,.91),steel=finish(0x627077,.43,.52)
const rubber=finish(0x212728,.73),tangerine=finish(0xc56931,.57,.34),gold=finish(0xecbd51)
const white=finish(0xe6e5de),orange=finish(0xca491c),teal=finish(0x57afac)
const glass=finish(0x1d4456,.21,.33),lightbulb=ink(0xffeabd)
const deckFinish=()=>{
  const mat=finish(0xa6a398,.81)
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vDeck;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvDeck=position;')
    shader.fragmentShader='varying vec3 vDeck; uniform sampler2D uGrain;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 axis=abs(normalize(cross(dFdx(vDeck),dFdy(vDeck))));
      vec2 p=axis.y>.55?vDeck.xz:vec2(axis.x>axis.z?vDeck.z:vDeck.x,vDeck.y);
      vec2 tile=abs(fract(p*.118)-.5);
      float wet=1.-smoothstep(.6,2.1,vDeck.y);
      float ragged=texture2D(uGrain,p*.077).g;
      float grain=texture2D(uGrain,p*.361).r;
      float crack=smoothstep(.003,.014,min(tile.x,tile.y));
      diffuseColor.rgb*=(.36+ragged*1.12+grain*.55)*(.64+.36*crack)*(1.-.68*wet);
    `)
  }
  return mat
}
function foundation(site:Site){
  const mat=deckFinish()
  const setup=mat.onBeforeCompile
  mat.onBeforeCompile=function(shader,renderer){
    setup.call(this,shader,renderer)
    shader.uniforms.uGrain=site.surfaces.maps.uConcrete
  }
  return mat
}

function pier(site:Site,q:typeof QUAYS[number],deck:T.Material){
  const g=new T.Group(),l=q.length,w=q.width,h=q.h
  g.position.set(q.x,h,q.z)
  g.rotation.y=-Math.atan2(q.s,q.c)
  // Solid caissons with a cap, fenders, bollards, drainage slots and a safety stripe.
  box(g,deck,[0,-3.71,-l*.5],[w-.19,7.23,l+.24])
  box(g,deck,[0,-.29,-l*.5],[w,.58,l+.32])
  box(g,dark,[0,-2.57,-l*.5],[w+.12,.27,l+.44])
  box(g,gold,[0,.024,-.46],[w-.46,.048,.16])
  for(const side of [-1,1]){
    const x=side*w/2
    box(g,white,[x-side*.6,.018,-l*.5],[.141,.036,l-.97])
    for(let i=0;i<l-4;i+=9.1){
      box(g,rubber,[x,-1.59,-i-2.73],[.74,2.97,1.57])
      for(const k of [-1,0,1])box(g,rubber,[x+side*.281,-1.61,-i-2.72+k*.47],[.39,2.57,.242])
      box(g,steel,[x-side*1.2,.084,-i-2.66],[.937,.168,1.261])
      rod(g,rubber,[x-side*1.2,.16,-i-2.66],[x-side*1.2,.68,-i-2.66],.25,.166)
      oval(g,rubber,[x-side*1.2,.678,-i-2.66],[.34,.133,.31],8)
      for(let j=0;j<5;j++){
        box(g,j%2?rubber:gold,[x-side*.192,.091,-i-5.13-j*.904],[.35,.19,.86])
      }
    }
    for(let j=0;j<2;j++){
      const a=side*(w*.5-.88-j*.36)
      rod(g,gold,[a,-2.235,.27],[a,.295,.27],.041)
      for(let k=0;k<7;k++)rod(g,gold,[a,-.012-k*.34,.27],[a+side*.307,-.012-k*.34,.27],.039)
    }
    site.lamp(q.x+(w/2-1)*q.c*side,h+.4,q.z+(w/2-1)*q.s*side,0xff9951,1.5)
  }
  site.structures.add(g)
}

function girder(group:T.Group,mat:T.Material,a:Point,b:Point,width:number,height:number){
  const start=new T.Vector3(...a),end=new T.Vector3(...b)
  const span=end.clone().sub(start)
  const block=box(group,mat,a,[width,height,span.length()+.063])
  block.position.lerpVectors(start,end,.5)
  block.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),span.normalize())
  return block
}

/** The two marine towers and sag curve follow first returns on sheet 09XD1832. */
function hoist(site:Site){
  const g=site.structures
  for(const [x,z,base,peak] of [[-54.6,1040.1,18.32,65.98],[-105.4,1155.4,1.5,28.2]]){
    const span=peak-base
    const n=Math.floor(span/3.12)
    box(g,dark,[x,base+1.3,z],[6.97,8.48,6.68])
    for(let j=0;j<n;j++){
      const y=base+j*span/n,high=y+span/n
      const r=2.14-j*.83/n,next=r-.83/n
      for(const a of [-1,1])for(const b of [-1,1]){
        const at:Point=[x+a*r,y,z+b*r]
        rod(g,tangerine,at,[x+a*next,high,z+b*next],.18,.152,8)
        rod(g,tangerine,at,[x-a*next,high,z+b*next],.084,.085,6)
        rod(g,tangerine,at,[x+a*next,high,z-b*next],.083,.081,6)
        if(a===1)rod(g,tangerine,at,[x-r,y,z+b*r],.102,.103,7)
        if(b===1)rod(g,tangerine,at,[x+a*r,y,z-r],.101,.099,7)
      }
      if(j%5===2)box(g,steel,[x,y,z],[5.16,.19,5.16])
    }
    box(g,tangerine,[x,peak-.5,z],[5.9,1.19,3.74])
    for(const s of [-1,1]){
      rod(g,steel,[x+s*1.11,peak-.15,z],[x+s*1.67,peak-.15,z],.835,.835,16)
      box(g,lightbulb,[x+2.58*s,peak+.21,z],[.283,.361,.283])
      site.lamp(x+s*2.58,peak+.44,z,0xff4625,1.76)
    }
    site.barrier(x,z,4.35,4.35,span+2,base-1)
  }
  for(const side of [-1,1]){
    const x=side*1.42
    const points:Point[]=[[-54.6+x,65.78,1040.1],[-60+x,57.1,1053],[-69.2+x,48.7,1074],
      [-79.8+x,41.78,1098],[-91.5+x,35.1,1125],[-105.4+x,28.1,1155.4]]
    cable(g,steel,points,.081)
    cable(g,steel,points.map(([u,y,v])=>[u,y-.48,v] as Point),.041)
    for(let i=1;i<points.length;i++)site.obstacles.segment(points[i-1],points[i],.117)
    rod(g,steel,[-54.6+x,65.18,1040.1],[-39+x*3,site.height(-39+x*3,1012.35)-1.6,1012.35],.098)
    rod(g,steel,[-105.4+x,27.82,1155.4],[-116+x,2.43,1181.4],.097)
    rod(g,rubber,[-68+x,49.1,1071],[-68+x,40.7,1071],.036)
  }
  box(g,gold,[-68,49.26,1071],[3.71,.72,2.32])
  box(g,tangerine,[-68,40.59,1071],[3.31,.69,.98])
  add(g,new T.TorusGeometry(.398,.097,6,16,Math.PI*1.67),steel,-68,40.07,1071)
  box(g,tangerine,[-51.1,29.8,1040.5],[3.1,3.76,3.3])
  box(g,glass,[-51.1,30.4,1040.5],[3.18,1.52,3.38])
  box(g,white,[-51.1,31.8,1040.5],[3.41,.24,3.67])
}

export function fishingBoat(){
  const g=new T.Group()
  const keel:Section[]=[[-6.54,.013,1.28,1.38],[-5.49,.86,.12,1.26],[-3.18,1.35,-.47,1.03],
    [0,1.376,-.52,.843],[3.17,1.313,-.28,.841],[5.12,1.192,-.15,.793],[5.14,.001,.16,.753]]
  hull(g,white,keel,5)
  hull(g,orange,keel.map(([z,r,low,high])=>[z,r*.977,low-.075,Math.min(low+(high-low)*.49,.03)] as Section),5)
  hull(g,teal,keel.map(([z,r,,high])=>[z,r,high-.083,high+.094] as Section),6)
  box(g,teal,[0,.81,.18],[2.61,.209,9.53])
  box(g,white,[0,1.347,.09],[1.77,.83,2.86])
  box(g,glass,[0,1.91,.09],[1.72,.52,2.77])
  box(g,white,[0,2.24,.21],[1.98,.164,3.29])
  for(const s of [-1,1]){
    rod(g,white,[s*.82,1.69,-1.275],[s*.72,2.23,-1.31],.071,.042,6)
    rod(g,white,[s*.83,1.69,1.42],[s*.86,2.23,1.42],.064,.047,6)
    for(const i of [-2,-1,1,2]){
      const z=i*1.983
      rod(g,steel,[s*1.118,.88,z],[s*1.118,1.46,z],.03,.03,5)
      const tire=add(g,new T.TorusGeometry(.23,.074,5,10),rubber,s*1.368,.64,z)
      tire.rotation.y=Math.PI/2
    }
    rod(g,steel,[s*1.118,1.46,-3.96],[s*1.118,1.46,3.96],.038,.038,5)
  }
  box(g,white,[0,1.066,3.264],[1.66,.32,1.6])
  box(g,teal,[0,1.261,3.264],[1.72,.13,1.67])
  rod(g,steel,[.1,2.25,.74],[.1,4.53,.74],.053,.041,6)
  rod(g,white,[-.58,3.41,.74],[.78,3.41,.74],.077,.077,6)
  oval(g,orange,[.58,2.5,.29],[.27,.281,.278],7)
  return g
}

function boatYard(site:Site,deck:T.Material){
  const base=new T.Group()
  base.position.set(-69.4,20.94,1063.8)
  base.rotation.y=.413
  box(base,deck,[0,-3.03,0],[13.4,6.03,48])
  for(const side of [-1,1]){
    box(base,white,[6.46*side,.22,0],[.34,.52,47.89])
    box(base,dark,[6.46*side,1.24,0],[.073,.095,48])
    for(let i=-24;i<=24;i+=3)rod(base,steel,[6.46*side,.47,i],[6.46*side,1.24,i],.061,.061,6)
  }
  const prototype=fishingBoat()
  const boats=new T.Group()
  for(let n=-1;n<2;n++){
    const x=n*3.87
    for(const s of [-1,1]){
      const z=14.51*s
      const boat=prototype.clone()
      boat.position.set(x,.99,z+.729*(s-n))
      boat.rotation.y=s<0?Math.PI:0
      boats.add(boat)
      for(const e of [-1,1]){
        if(s<0)box(base,steel,[x+e*.83,.269,0],[.183,.54,46.66])
        box(base,dark,[x,.435,z+e*3.34],[3.279,.407,.392])
      }
    }
  }
  site.fixed.add(boats)
  boats.position.copy(base.position)
  boats.quaternion.copy(base.quaternion)
  site.structures.add(base)
  for(let k=-19;k<=19;k+=3)site.barrier(-69.4+.401*k,1063.8+.916*k,13.1,4.1,9.7,15.3)
}

function access(site:Site,deck:T.MeshStandardMaterial){
  // Rising switchback over the seawall. Points are (east, top elevation, south).
  const path:Point[]=[[-219,3.03,1019],[-197,4.31,995],[-175,6.52,972],[-164,7.2,962],
    [-152,8.71,962],[-132,11.83,979],[-113,14.18,995],[-111,15.16,1003],
    [-123,16.2,1017],[-125,16.7,1026],[-119,17.98,1035],[-95,21.57,1059],
    [-67,25.43,1083],[-50,27.17,1095],[-33,29.32,1099],[-16,30.68,1100]]
  const curve=new T.CatmullRomCurve3(path.map(p=>new T.Vector3(...p)))
  const stations=curve.getSpacedPoints(68)
  const cross=new T.Vector3()
  const g=site.structures,f=site.fixed
  const width=9.25
  const pos:number[]=[],idx:number[]=[],uv:number[]=[]
  const lane:Point[][]=[[],[],[],[]]
  for(let i=0;i<stations.length;i++){
    const p=stations[i]
    const a=stations[Math.max(0,i-1)],b=stations[Math.min(stations.length-1,i+1)]
    cross.set(b.z-a.z,0,a.x-b.x).normalize()
    const point=(w:number,y:number):Point=>[p.x+w*cross.x,p.y+y,p.z+w*cross.z]
    for(const [w,y] of [[-width/2,-1],[-width/2,0],[width/2,0],[width/2,-1]]){
      pos.push(...point(w,y));uv.push(w,i*5.02)
    }
    if(i>0)for(let j=0;j<4;j++){
      const k=i*4+j,l=i*4+((j+1)%4)
      idx.push(k-4,k,l,l,l-4,k-4)
    }
    for(let k=0;k<2;k++){
      const side=k===0?-1:1
      lane[k].push(point((width*.5-.17)*side,.26))
      lane[k+2].push(point((width*.5-.87)*side,.044))
      if(i>0){
        girder(g,light,lane[k][i-1],lane[k][i],.372,.63)
        girder(f,white,lane[k+2][i-1],lane[k+2][i],.122,.052)
        const start=lane[k][i-1],end=lane[k][i]
        const post=(p:Point):Point=>[p[0],p[1]+.96,p[2]]
        rod(f,steel,start,post(start),.063,.056,5)
        rod(f,steel,post(start),post(end),.063,.06,6)
      }
    }
    if(i){
      site.obstacles.add([[lane[0][i-1][0],lane[0][i-1][2]],[lane[0][i][0],lane[0][i][2]],
        [lane[1][i][0],lane[1][i][2]],[lane[1][i-1][0],lane[1][i-1][2]]],
      Math.min(stations[i-1].y,p.y)-1,Math.max(stations[i-1].y,p.y)+.83)
    }
    if(i%4===2){
      const ground=site.height(p.x,p.z)
      if(ground+1.17<p.y){
        rod(g,dark,[p.x,ground-.63,p.z],[p.x,p.y-.159,p.z],1.39,1.27,10)
        girder(g,light,point(-3.98,-1.2),point(3.98,-1.2),1.72,1.65)
        site.barrier(p.x,p.z,2.71,2.71,p.y-ground)
      }
      const mount=point(-4.44,.32)
      rod(f,steel,mount,point(-4.44,6.65),.083,.059,7)
      rod(f,steel,point(-4.44,6.65),point(-3.18,6.92),.063)
      const lamp=point(-3.21,6.77)
      box(f,lightbulb,lamp,[.741,.143,.32])
      site.lamp(...lamp,0xffc576,1.66)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(idx);geo.computeVertexNormals()
  const road=deck.clone()
  road.onBeforeCompile=deck.onBeforeCompile
  road.side=T.DoubleSide
  road.color.set(0x85817c)
  add(g,geo,road)
}

function seaWall(site:Site,deck:T.Material){
  const g=site.structures
  const rng=random(7389)
  const shape=new T.Group()
  for(let i=0;i<4;i++){
    const angle=i*2.094395
    const tip:Point=i===3?[0,2.71,0]:[Math.cos(angle)*2.49,-.896,Math.sin(angle)*2.49]
    rod(shape,dark,[0,0,0],tip,1.04,.61,6)
  }
  join(shape)
  const geo=(shape.children[0] as T.Mesh).geometry
  const blocks=new T.InstancedMesh(geo,light,512)
  const tmp=new T.Object3D()
  let count=0
  function wall(a:Point,b:Point,rows:number,complete=true){
    const from=new T.Vector3(...a),to=new T.Vector3(...b)
    const d=to.clone().sub(from),n=Math.floor(d.length()/2.81)
    const normal=new T.Vector3(-d.z,0,d.x).normalize()
    if(complete){
      girder(g,deck,[a[0],1.13,a[2]],[b[0],1.13,b[2]],3.72,10.52)
      girder(g,light,[a[0],6.74,a[2]],[b[0],6.74,b[2]],1.26,.75)
      const edge=(p:Point,m:number):[number,number]=>[p[0]+normal.x*m,p[2]+normal.z*m]
      site.obstacles.add([edge(a,-1.86),edge(b,-1.86),edge(b,1.86),edge(a,1.86)],-3.9,7.11)
    }
    for(let j=0;j<rows;j++)for(let k=0;k<n;k++){
      tmp.position.lerpVectors(from,to,(k+rng()*.83)/n)
      tmp.position.addScaledVector(normal,2.7+j*3.16+rng()*.61)
      tmp.position.y+=1.12+rng()*1.79-j*1.02
      tmp.rotation.set(rng()*5.3,rng()*4.6,rng()*6.23)
      tmp.scale.setScalar(1.021+.26*rng())
      tmp.updateMatrix()
      blocks.setMatrixAt(count,tmp.matrix)
      const m=tmp.matrix.elements
      const point=(x:number,y:number,z:number):Point=>[
        m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]
      const origin=point(0,0,0)
      // A capsule on each projecting arm also covers the part below the spray.
      for(let arm=0;arm<4;arm++){
        const t=arm*2.094395
        const end=arm===3?point(0,2.56,0):point(Math.cos(t)*2.35,-.85,Math.sin(t)*2.35)
        if(Math.max(origin[1],end[1])>-.82)site.obstacles.segment(origin,end,tmp.scale.x*.764)
      }
      const tone=.48+rng()*.35
      blocks.setColorAt(count++,new T.Color(tone,tone*.97,tone*.93))
    }
  }
  for(const [x,z,u,v,rows] of SPLASH_WALL){
    wall([x,rows>2?2.91:.89,z],[u,rows>2?3.1:.52,v],rows,rows>2)
  }
  for(let i=1;i<RETAINING.length;i++){
    const [x0,z0,y0]=RETAINING[i-1],[x1,z1,y1]=RETAINING[i]
    const span=Math.max(y0,y1)-3
    const base=(y0+y1)*.5-span*.5
    girder(g,deck,[x0,base,z0],[x1,base,z1],3.87,span)
    girder(g,dark,[x0,base+span*.5-.5,z0],[x1,base+span*.5-.5,z1],4.09,.61)
    box(g,deck,[x0,base,z0],[3.19,span,3.17])
  }
  // The outer row is partly submerged in the breakers.
  wall([-193,.08,1009],[-82,.05,1107],2,false)
  blocks.count=count
  blocks.computeBoundingSphere()
  site.root.add(blocks)
  // Diamond-shaped reinforcement on the steep rock face above the first curve.
  for(let k=-6;k<=6;k++){
    for(const sign of [-1,1]){
      let prev:Point|undefined
      for(let i=-22;i<=22;i++){
        const x=-101+i*.54+k*2.41,z=961+sign*i*1.059-k*1.29
        const y=site.height(x,z)
        if(y<15||y>76){prev=undefined;continue}
        const next:Point=[x-.19,y+.21,z+.18]
        if(prev)rod(site.fixed,dark,prev,next,.135,.147,5)
        prev=next
      }
    }
  }
}
export function port(world:World){
  const site=new Site(world.terrain.aoga,{x:0,y:0,z:0,bearing:0},world.surfaces,world.atmo,world.obstacles)
  site.center.set(-140,12,1075)
  const deck=foundation(site)
  for(const q of QUAYS)pier(site,q,deck)
  seaWall(site,deck)
  access(site,deck)
  mountainRoad(site,deck)
  boatYard(site,deck)
  hoist(site)
  site.finish()
  return site
}
