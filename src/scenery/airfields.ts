import * as T from 'three'
import {add,box,drawTexture,finish,ink,rod,oval} from '../aircraft/parts'
import {Site} from './site'
import {aogaPaint,hachiPaint} from './markings'
import {random} from '../graphics/atmosphere'
import {AIRPORT_ORIGIN,HELIPORT} from '../world/terrain'
import type {World} from '../graphics/world'

const enamel=finish(0xe3e5e0,.51,.14),steel=finish(0x747e84,.53,.55)
const black=finish(0x182630,.66,.25),tangerine=finish(0xd95b26),grey=finish(0x869498)
const ocean=finish(0x32779c,.29,.32),rubber=finish(0x192126,.78)
const contact=new T.MeshBasicMaterial({color:0x020812,transparent:true,opacity:.29,depthWrite:false})
const light=ink(0xffefd3),teal=finish(0x408480,.38)
const windowMat=finish(0x254458,.15,.51)

function wallSign(g:T.Group,at:[number,number,number],width:number,height:number,name:string,
  bg:string,front:string,reverse=false){
  const map=drawTexture(1024,256,c=>{
    c.fillStyle=bg;c.fillRect(0,0,1024,256)
    c.fillStyle=front
    c.textAlign='center';c.textBaseline='middle'
    c.font='600 150px sans-serif';c.fillText(name,512,128,955)
  },8)
  const sign=add(g,new T.PlaneGeometry(width,height),new T.MeshStandardMaterial({map,roughness:.46}),...at)
  if(reverse)sign.rotation.y=Math.PI
}

export function van(site:Site,x:number,z:number,angle:number,coat:T.Material){
  const base=site.height(x,z),g=new T.Group()
  g.position.set(x,base,z)
  const c=Math.cos(angle),a=Math.sin(angle)
  const contactHeight=(u:number,v:number)=>site.height(x+u*c+v*a,z-u*a+v*c)
  const pitch=Math.atan2(contactHeight(0,-1.39)-contactHeight(0,1.39),2.78)
  const roll=Math.atan2(contactHeight(.84,0)-contactHeight(-.84,0),1.68)
  g.rotation.set(pitch,angle,roll,'YXZ')
  box(g,coat,[0,.628,0],[1.83,.742,4.38],.145)
  box(g,windowMat,[0,1.2,.283],[1.73,.827,3.55],.172)
  box(g,coat,[0,1.633,.305],[1.786,.157,3.56],.079)
  box(g,coat,[0,1.278,1.345],[1.757,.813,1.433],.061)
  box(g,black,[0,.404,-2.185],[1.57,.175,.086])
  box(g,black,[0,.765,-2.189],[.957,.231,.035])
  for(const s of [-1,1]){
    box(g,coat,[s*.869,1.28,-.271],[.039,.653,.116])
    box(g,light,[s*.611,.79,-2.179],[.38,.152,.043])
    box(g,tangerine,[s*.718,.82,2.161],[.2,.375,.04])
    box(g,black,[s*.97,1.162,-1.267],[.207,.17,.093])
    for(const a of [-1,1]){
      rod(g,rubber,[.74*s,.325,a*1.39],[.939*s,.325,a*1.39],.331,.331,12)
      rod(g,steel,[.94*s,.325,a*1.39],[.956*s,.325,a*1.39],.199,.199,12)
    }
  }
  site.fixed.add(g)
  const shade=add(g,new T.PlaneGeometry(2.3,4.68),contact,0,.088,0)
  shade.rotation.x=-Math.PI*.5
}

export function fence(site:Site,x:number,z:number,x2:number,z2:number,h=1.28,solid=false){
  const g=site.fixed,n=Math.ceil(Math.hypot(x2-x,z2-z)/3.47)
  let prev:[number,number,number]=[x,site.height(x,z),z]
  const material=solid?enamel:steel
  for(let i=0;i<=n;i++){
    const u=x+(x2-x)*i/n,v=z+(z2-z)*i/n,y=site.height(u,v)
    const r=solid?.066:.041
    rod(g,material,[u,y-.21,v],[u,y+h,v],r,r,7)
    if(i){
      for(const dh of solid?[h*.53,h*.93]:[h*.15,h*.55,h*.92]){
        const r=solid?.063:.013
        rod(g,material,[prev[0],prev[1]+dh,prev[2]],[u,y+dh,v],r,r,5)
      }
      if(!solid){
        for(let k=1;k<6;k++){
          const px=prev[0]+(u-prev[0])*k/6,pz=prev[2]+(v-prev[2])*k/6
          const py=prev[1]+(y-prev[1])*k/6
          rod(g,material,[px,py+h*.15,pz],[px,py+h*.92,pz],.008,.008,4)
        }
      }
    }
    prev=[u,y,v]
  }
}

function buildHeliport(site:Site){
  const g=site.fixed
  aogaPaint(site)
  site.windsock(23.8,22.2,5.4)
  for(const a of [-1,1]){
    for(const b of [-1,1]){
      const x=20*a,z=23*b,y=site.height(x,z)
      box(g,grey,[x,y+.1,z],[.94,.24,.82])
      rod(g,tangerine,[x,y+.17,z],[x,y+.72,z],.067)
      box(g,tangerine,[x,y+.68,z],[.42,.257,.23],.04)
      box(g,light,[x,y+.701,z-b*.121],[.326,.157,.026])
      site.lamp(x,y+.75,z,0xffefb4,.92)
    }
    for(let j=-2;j<=2;j++){
      const x=16.23*a,z=j*7.46
      rod(g,steel,[x,.039,z],[x,.065,z],.095,.087,10)
      oval(g,light,[x,.087,z],[.052,.043,.052],8)
      site.lamp(x,.131,z,0x4dffc7,.7)
    }
  }
  fence(site,-24,-27,-24,29,1.23)
  fence(site,26,-27,26,21,1.23)
  fence(site,-24,29,6,29,1.23)
  fence(site,17.5,28,24,28,1.19)
  // A low equipment shelter by the access gate, painted stripes and enclosure.
  const x=-2,z=28.65,base=site.height(x,z)
  box(g,enamel,[x,base+.69,z],[1.09,1.38,.95])
  box(g,steel,[x,base+1.414,z],[1.22,.136,1.11])
  for(let i=0;i<6;i++)box(g,steel,[x,base+.254+.086*i,z-.483],[.752,.023,.017])
  const signY=site.height(2,29)
  for(const u of [-2.2,2.2])rod(g,steel,[2+u,signY-.21,29],[2+u,signY+2.13,29],.059)
  box(g,teal,[2,signY+1.59,29],[5.1,1.06,.115])
  wallSign(g,[2,signY+1.59,28.936],4.94,1.024,'青 ヶ 島　 AOGASHIMA','#206261','#f4f7f4',true)
  for(const a of [-1,1]){
    const x=11.91+a*4.4,z=28.35,y=site.height(x,z)
    rod(g,tangerine,[x,y,z],[x,y+.941,z],.084)
    rod(g,enamel,[x,y+.59,z],[x,y+.814,z],.087)
  }
  van(site,20,36,Math.PI*.96,enamel)
  van(site,6,71,Math.PI*.09,ocean)
  site.finish()
}

function terminal(site:Site){
  const g=site.structures,fine=site.fixed
  const body=(x:number,z:number,w:number,d:number,h:number,mat:T.Material=enamel)=>{
    box(g,mat,[x,h*.5-1.7,z],[w,h+3.4,d])
    site.barrier(x,z,w,d,h+2,-2)
    box(g,grey,[x,h+.167,z],[w+.74,.37,d+.74])
  }
  body(11.3,-83,61.34,29.85,10.27)
  body(25,-83.24,33.7,7.5,13.18)
  body(7.6,-105,40.57,15.4,9.1)
  // Terminal sun shades and recessed glazing face the apron.
  for(const floor of [0,1]){
    box(g,windowMat,[11.3,2.325+floor*4.57,-67.98],[60.68,2.98,.31])
    for(let i=0;i<25;i++){
      box(g,enamel,[-18+i*2.43,2.297+floor*4.57,-67.72],[.174,3.3,.448])
      box(fine,steel,[-16.793+i*2.43,2.297+floor*4.57,-67.76],[.046,3.1,.196])
    }
    box(g,grey,[11.3,4.21+floor*4.47,-67.38],[61.5,.243,1.73])
  }
  wallSign(g,[-.65,11.03,-67.94],26.4,2.48,'八 丈 島 空 港　 HACHIJOJIMA AIRPORT','#d7dbda','#133954')
  for(const x of [-17,-5,9,21,34]){
    box(fine,steel,[x,10.82,-74.4],[6.1,.728,3.12])
    for(let k=-1;k<=1;k++)rod(fine,black,[x+1.72*k,11.16,-74.4],[x+1.72*k,11.28,-74.4],.641,.64,12)
  }
  // Passenger bridge, support columns and bellows.
  for(const z of [-64,-54,-45.5]){
    box(g,steel,[8,2.88,z],[.65,5.76,.68])
    box(g,grey,[8,5.44,z],[3.19,.441,1.48])
  }
  box(g,enamel,[8,6.585,-56.15],[3.32,2.61,24.4])
  box(g,windowMat,[8,6.93,-55.925],[3.374,.797,23.915])
  box(g,enamel,[1.57,6.32,-45.61],[16.41,2.82,3.67])
  box(g,steel,[-6.83,6.27,-45.63],[1.18,2.96,3.77])
  box(g,ocean,[-6.893,6.28,-45.63],[1.61,2.21,3.11])
  site.barrier(8,-56.2,3.5,24.4,8.12,0)
  // Control tower, sloped windowed cab, railings and antennas.
  body(92,-70,31.57,14.3,6.3)
  body(112.4,-70,15.3,14.3,7.1)
  body(81.87,-68.7,8,9.74,14.7)
  for(let n=0;n<4;n++){
    box(g,windowMat,[81.88,2.098+3.26*n,-63.77],[5.72,1.82,.18])
    for(const s of [-1,1])box(g,windowMat,[81.88+4.03*s,2.097+n*3.26,-68.16],[.18,1.7,4.57])
  }
  for(let n=0;n<8;n++)box(fine,windowMat,[89.2+n*3.76,3.69,-62.712],[2.68,2.67,.45])
  const t=81.87
  rod(g,enamel,[t,14.13,-68.7],[t,15.73,-68.7],5.36,6.27,8)
  rod(g,windowMat,[t,15.73,-68.7],[t,19.235,-68.7],4.071,5.304,8)
  rod(g,enamel,[t,19.25,-68.7],[t,19.71,-68.7],5.761,5.42,8)
  rod(g,steel,[t,19.74,-68.7],[t,24.22,-68.7],.133,.071)
  site.lamp(t,24.29,-68.7,0xff4345,2.2)
  site.barrier(t,-68.7,10,10,20,0)
  for(let n=0;n<8;n++){
    const a=Math.PI*n/4,c=Math.cos(a),s=Math.sin(a)
    rod(g,steel,[t+c*4.07,15.51,-68.7+s*4.07],[t+c*5.35,19.37,-68.7+s*5.35],.112)
    rod(fine,steel,[t+c*6.11,15.64,-68.7+s*6.11],[t+c*6.11,16.58,-68.7+s*6.11],.045)
    const b=a+Math.PI/4
    rod(fine,steel,[t+c*6.11,16.58,-68.7+s*6.11],[t+Math.cos(b)*6.11,16.58,-68.7+Math.sin(b)*6.11],.032)
  }
  // East hangar.
  body(172.55,-71.41,32.4,24.5,12.81)
  for(let j=0;j<6;j++){
    const x=161.04+4.6*j
    box(g,grey,[x,4.93,-59.14],[4.43,9.8,.25])
    box(g,windowMat,[x,7.31,-58.99],[4.12,1.21,.08])
    box(fine,steel,[x+2.17,4.89,-58.93],[.14,9.65,.18])
  }
  wallSign(g,[172.55,11.11,-59.02],16,1.41,'HACHIJOJIMA','#e1e5e3','#154264')
  const rng=random(18924)
  for(let i=0;i<12;i++){
    const x=i*4.5-67,z=-56.89+rng()*1.8
    van(site,x,z,0,i%5===2?ocean:enamel)
  }
  for(let i=0;i<4;i++)van(site,46.4+i*4.26,-58,.04*i,i===1?tangerine:enamel)
  for(let i=0;i<28;i++){
    const x=-87.5+Math.floor(rng()*4+i*1.87)*2.98
    if(Math.abs(x+12)<7||Math.abs(x-52)<6)continue
    van(site,x,[-154.5,-142.5,-129.5,-118.5][i%4],0,[steel,ocean,enamel,enamel,black][Math.floor(rng()*5)])
  }
}
function buildAirport(site:Site){
  hachiPaint(site)
  terminal(site)
  site.windsock(-617,101,7.4)
  site.windsock(1127,103,7.4)
  const g=site.fixed
  for(const sign of [-1,1]){
    for(let i=-33;i<=33;i++){
      const x=221+i*30,z=159+23.83*sign,y=site.height(x,z)
      rod(g,yellowCase,[x,y-.1,z],[x,y+.23,z],.091,.091,7)
      site.lamp(x,y+.34,z,Math.abs(i)>27?0xffae3a:0xffefdf,1.44)
    }
    for(let j=-9;j<=9;j++){
      const x=221+sign*1000,z=159+2.36*j
      site.lamp(x,site.height(x,z)+.3,z,0x69ffa6,1.04)
    }
    for(let i=0;i<7;i++){
      const x=221+sign*(1000+30*i)
      for(let j=-2;j<=2;j++){
        const z=159+j*1.78
        site.lamp(x,site.height(x,z)+.93,z,0xffeed6,1.36)
      }
    }
    for(let j=0;j<7;j++){
      const z=65+j*9,x=sign*13
      site.lamp(x,site.height(x,z)+.36,z,0x387eff,1.02)
    }
  }
  for(const x of [-83,-40,57,89]){
    const z=-53.5,y=site.height(x,z)
    rod(g,steel,[x,y,z],[x,y+15.3,z],.168,.09)
    box(g,steel,[x,y+15.4,z],[3.564,.09,.46])
    for(const sign of [-1,1]){
      box(g,steel,[x+sign*1.17,y+15.61,z],[.629,.395,.344])
      box(g,light,[x+sign*1.17,y+15.61,z+.173],[.572,.296,.05])
      site.lamp(x+sign*1.17,y+15.61,z+.27,0xffedcb,1.95)
    }
    site.barrier(x,z,.45,.45,15.7)
  }
  for(const side of [-1,1]){
    const x=side*98
    fence(site,x,-49,x,51,1.75)
    fence(site,x,51,x*1.28,81,1.75)
  }
  for(const x of [-39,38]){
    const y=site.height(x,64)
    box(g,yellowCase,[x,y+.66,64],[2.82,1.34,.46])
    wallSign(g,[x,y+.682,63.76],2.727,1.247,'08 - 26','#982927','#f2f4ec',true)
  }
  site.finish()
}
const yellowCase=finish(0xd79827)

export function heliport(w:World){
  const site=new Site(w.terrain.aoga,HELIPORT,w.surfaces,w.atmo,w.obstacles)
  buildHeliport(site)
  return site
}
export function airport(w:World){
  const site=new Site(w.terrain.hachi,AIRPORT_ORIGIN,w.surfaces,w.atmo,w.obstacles)
  buildAirport(site)
  return site
}
