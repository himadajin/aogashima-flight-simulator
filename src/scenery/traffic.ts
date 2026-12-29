import * as T from 'three'
import {box,finish,hull,ink,join,oval,rod,type Section} from '../aircraft/parts'
import type {Weather} from '../sim/weather'
import {EARTH_RADIUS} from '../world/terrain'
import type {MaritimeTraffic,Vessel} from '../world/vessels'
import {fishingBoat} from './port'

/** Original 66 m island supply vessel. Stations increase from bow to stern. */
function packet(){
  const ship=new T.Group(),deck=new T.Group(),detail=new T.Group()
  const ice=finish(0xe5e6df,.64),navy=finish(0x153954,.39),red=finish(0x99392b,.62)
  const top=finish(0xa3adaa,.71),black=finish(0x222832,.64),steel=finish(0x767f85,.4,.63)
  const orange=finish(0xe96528,.49),aqua=finish(0x289ea8,.33,.17)
  const lights=finish(0x153b50,.17,.37)
  lights.emissive.setHex(0xffcf82)
  const starboard=ink(0x47e394),port=ink(0xff533c),white=ink(0xfff3cd)
  const stations:Section[]=[
    [-35,.04,5.12,6.89,.51],[-33,.83,1.46,6.72,.75],[-30,2.88,-2.68,6.37,.78],
    [-23,5.61,-3.43,5.93,.51],[-14,6.46,-3.43,5.55,.39],[12,6.46,-3.43,5.43,.26],
    [23,6.36,-3.16,5.32,.22],[29.9,5.62,-2.34,5.3,.24],[30.83,5.1,-1.55,5.3,.38],
    [30.9,.04,.09,4.96,.56],
  ]
  hull(ship,navy,stations,12)
  hull(ship,red,stations.map(([z,w,b,t,k])=>[z,w*1.013,b-.05,b+(t-b)*.482,k]),11)
  hull(ship,aqua,stations.map(([z,w,b,t])=>[z,w*.986,b+(t-b)*.751,b+(t-b)*.809,.26]),8)
  hull(ship,ice,stations.map(([z,w,,t])=>[z,w*.963,t-.71,t+.48,.26]),8)
  box(ship,top,[0,5.82,4.88],[11.42,.31,48.13])
  // Main saloon, promenade, bridge and sun decks.
  for(const [y,z,width,len] of [[7.49,.31,11.48,41.66],[10.55,.27,10.2,34.68],[13.92,-11.91,9.45,7.77]]){
    box(ship,ice,[0,y,z],[width,2.98,len],.28)
    box(ship,top,[0,y+1.51,z],[width+.36,.252,len+.52])
    box(ship,ice,[0,y+1.35,z],[width+.62,.26,len+.76])
    box(ship,lights,[0,y+.224,z-len*.5],[width-.34,1.24,.061])
    for(let c=-3;c<=3;c++){
      box(detail,ice,[c*1.24,y+.22,z-len*.5-.04],[.101,1.35,.108])
    }
    for(const d of [-1,1]){
      const x=d*width*.5
      box(ship,navy,[x,y-.677,z],[.097,.171,len-.74])
      const panes=Math.floor((len-1.12)/1.97)
      for(let i=0;i<panes;i++){
        const a=(i-(panes-1)*.5)*1.97
        box(ship,lights,[x,y+.19,z+a],[.08,1.18,i%9===2?.79:1.62])
      }
      for(let i=0;i<4;i++){
        const u=z+len*.5-1-i*2.04
        rod(detail,ice,[x,y+1.6,u],[x,y+2.5,u],.037,.037,5)
      }
      rod(detail,steel,[x,y+2.5,z+len*.5-7.1],[x,y+2.5,z+len*.5-1],.042,.042,5)
    }
  }
  // Sloping funnel, bridge wings, radar, foremast and antennas.
  const funnel=new T.Group()
  ship.add(funnel)
  funnel.position.set(0,14.62,8.44)
  funnel.rotation.x=.216
  box(funnel,navy,[0,0,0],[4.01,5.54,5.02],.466)
  box(funnel,aqua,[0,.57,0],[4.12,.74,5.16])
  box(funnel,black,[0,2.71,0],[4.08,1.11,5.13])
  for(const side of [-1,1]){
    rod(funnel,black,[side*.94,3.18,.26],[side*.94,3.89,.26],.761,.719,10)
    box(ship,ice,[5.59*side,12.92,-12.9],[2.14,1.12,5.87])
    box(ship,side>0?starboard:port,[6.66*side,13.54,-14.66],[.26,.16,.34])
    // Davits and enclosed life rafts, two places per side.
    for(const z of [-3,13]){
      oval(deck,orange,[5.62*side,11.67,z],[1.12,.79,3.17],10)
      for(const k of [-1,1]){
        const x=4.73*side
        rod(detail,ice,[x,12.11,z+1.81*k],[6.13*side,13.53,z+1.81*k],.131,.128,6)
        rod(detail,steel,[6.13*side,13.52,z+1.81*k],[5.68*side,11.89,z+1.81*k],.052,.052,5)
      }
    }
    for(let i=0;i<18;i++){
      const z=-19.81+i*2.68
      oval(detail,black,[6.31*side,2.32,z],[.28,.479,.458],6)
      if(i%4===0)rod(detail,black,[6.45*side,.54,z],[6.45*side,5.08,z],.189,.179,6)
    }
    for(const [x,y,a,b] of [[5.52,6.09,21.5,29.3],[5.96,9.12,-19.35,19.1],[5.12,12.16,-8.5,16.81]]){
      for(const h of [.45,.87])rod(detail,ice,[side*x,y+h,a],[side*x,y+h,b],.046,.046,5)
      for(let z=a;z<b;z+=2.48)rod(detail,steel,[side*x,y,z],[side*x,y+.93,z],.044,.044,5)
    }
    // Ports, capstans and railings narrow towards the raised bow.
    const run=[[-19.6,5.76,6.12],[-23,5.21,6.29],[-26.45,4,6.48],[-30,2.52,6.73],[-32.8,1,7.04],[-34.69,.103,7.23]]
    for(const [i,[z,x,y]] of run.entries()){
      rod(detail,ice,[side*x,y-.35,z],[side*x,y+1.13,z],.061,.057,6)
      if(i){
        const [u,v,h]=run[i-1]
        for(const dh of [.42,1.07])rod(detail,ice,[side*v,h+dh,u],[side*x,y+dh,z],.047,.046,5)
      }
    }
    for(const z of [-23,-25.2]){
      rod(deck,black,[side*2.09,6.37,z],[side*2.09,7.23,z],.37,.37,8)
      rod(deck,steel,[side*2.09,7.23,z],[side*2.09,7.39,z],.51,.51,8)
    }
    for(const z of [-.1,3.23,14.92])oval(deck,ice,[side*3.3,12.96,z],[.862,.933,.862],10)
    rod(deck,ice,[side*1.41,15.47,-11.67],[side*.19,19.88,-11.67],.13,.097,7)
    rod(deck,steel,[side*2.01,15.49,-10.1],[side*2.01,18.54,-10.1],.083,.052,6)
  }
  for(const [z,y,h] of [[-11.67,15.26,22.61],[-27,6.18,11.6]]){
    rod(deck,ice,[0,y,z],[0,h,z],.188,.076,7)
    rod(deck,steel,[-1.47,h-1.25,z],[1.47,h-1.25,z],.11,.11,6)
    oval(deck,white,[0,h,z],[.146,.194,.146],7)
  }
  for(let i=0;i<4;i++){
    box(deck,i===1?orange:top,[(i-1.5)*2.24,6.79,25.1],[2.05,1.53,4.68],.127)
  }
  join(detail);join(deck);join(ship)
  const radar=new T.Group()
  radar.position.set(0,19.81,-11.67)
  box(radar,ice,[0,0,0],[3.74,.456,.431])
  ship.add(detail,deck,radar)
  return {ship,lights,detail,deck,radar}
}

export class Seascape {
  readonly group=new T.Group()
  private readonly packet=packet()
  private readonly boat=fishingBoat()
  constructor(private traffic:MaritimeTraffic){
    join(this.boat)
    this.group.add(this.packet.ship,this.boat)
    this.group.traverse(o=>{o.castShadow=false})
  }
  private pose(mesh:T.Object3D,v:Vessel,eye:T.Vector3,range:number){
    const distance=v.position.distanceTo(eye)
    mesh.visible=distance<range
    if(mesh.visible){
      mesh.position.copy(v.position)
      const dx=eye.x-v.position.x,dz=eye.z-v.position.z
      mesh.position.y-=(dx*dx+dz*dz)/(2*EARTH_RADIUS)
      mesh.quaternion.copy(v.rotation)
    }
    return distance
  }
  update(w:Weather,eye:T.Vector3){
    this.traffic.advance(w)
    const p=this.packet
    const d=this.pose(p.ship,this.traffic.ferry,eye,Math.min(w.range*.72,9850))
    this.pose(this.boat,this.traffic.boat,eye,Math.min(w.range*.7,4380))
    p.lights.emissiveIntensity=.57*(1-w.daylight)
    p.radar.rotation.y=w.elapsed*2.42
    p.detail.visible=d<984
    p.deck.visible=d<2650
    p.radar.visible=d<1430
  }
}
