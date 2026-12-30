import * as T from 'three'
import { add, box, cable, finish, ink, join, oval, rod, type Point } from './parts'
import { Cabin } from './cabin'
import { fuselage } from './fuselage'
import type { Atmosphere } from '../graphics/atmosphere'
import type { Flight } from '../sim/flight'
import { AW139 } from '../sim/airframe'
import { PI2, smoothstep } from '../sim/weather'

function glowMap(){
  const c=document.createElement('canvas')
  c.width=c.height=96
  const ctx=c.getContext('2d')!
  const g=ctx.createRadialGradient(48,48,0,48,48,48)
  g.addColorStop(0,'#ffffff')
  g.addColorStop(.105,'#ffffff')
  g.addColorStop(.2,'#ffffff9a')
  g.addColorStop(.4,'#ffffff30')
  g.addColorStop(1,'#ffffff00')
  ctx.fillStyle=g;ctx.fillRect(0,0,96,96)
  return new T.CanvasTexture(c)
}

class Rotor {
  readonly group=new T.Group()
  private readonly hub=new T.Group()
  private readonly real=new T.Group()
  private readonly blades:T.Group[]=[]
  private readonly blurred:T.Mesh<T.RingGeometry,T.ShaderMaterial>
  private readonly solid:T.MeshStandardMaterial
  constructor(private tail=false){
    const r=tail?AW139.tailRadius:AW139.rotor
    const s=tail?.37:1
    const white=finish(0xe0e4e8,.24,.28),titanium=finish(0x455263,.24,.72)
    const nano=finish(0x162534,.3,.35),gold=finish(0xe3b147,.28,.18)
    const black=finish(0x242d35,.49,.3),red=finish(0xa51b37)
    this.solid=tail?white:black
    const hub=this.hub
    rod(hub,titanium,[0,-.241*s,0],[0,.119*s,0],.265*s,.26*s,24)
    rod(hub,nano,[0,-.223*s,0],[0,-.182*s,0],.372*s,.365*s,24)
    rod(hub,titanium,[0,-.11*s,0],[0,-.051*s,0],.359*s,.378*s,24)
    oval(hub,white,[0,.131*s,0],[.437*s,.115*s,.437*s])
    const n=tail?4:5
    for(let i=0;i<n;i++){
      const fork=new T.Group()
      fork.rotation.y=i*PI2/n
      hub.add(fork)
      fork.scale.setScalar(s)
      rod(fork,titanium,[.12,0,0],[.765,0,0],.132,.057)
      rod(fork,nano,[.374,0,0],[.451,0,0],.137,.136)
      rod(fork,titanium,[.56,-.069,.13],[.269,-.304,.09],.027)
      rod(fork,nano,[.31,-.186,-.115],[.728,.038,.014],.041)
      rod(fork,gold,[.695,-.06,.066],[.695,.076,.066],.032)
      rod(fork,white,[.573,.03,-.095],[.868,.04,-.121],.027)
      const pivot=new T.Group()
      pivot.rotation.y=i*PI2/n
      const blade=new T.Group()
      pivot.add(blade)
      this.real.add(pivot)
      this.blades.push(blade)
      const start=s*.756,len=r-start
      const chord=tail?.129:.352
      box(blade,this.solid,[start+len*.5,0,0],[len,.047*s,chord],.016*s).rotation.x=.052
      if(tail) {
        for(let j=0;j<3;j++)box(blade,red,[r-.127-j*.21,.002,0],[.093,.023,chord+.004])
      }else{
        box(blade,gold,[r-.082,0,0],[.145,.048,chord+.002])
        box(blade,titanium,[start+len*.5,.008,chord*.48],[len,.018,.024])
        box(blade,white,[r-1.42,.001,0],[.284,.049,chord])
      }
      join(blade)
    }
    join(hub)
    const mat=new T.ShaderMaterial({
      uniforms:{uAngle:{value:0},uRpm:{value:0},uTail:{value:tail},uDay:{value:1}},
      transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true,
      vertexShader:`
       #include <common>
       #include <logdepthbuf_pars_vertex>
       varying vec2 vUv;
       void main(){
        vUv=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        #include <logdepthbuf_vertex>
       }`,
      fragmentShader:`
       #include <logdepthbuf_pars_fragment>
       varying vec2 vUv;
       uniform float uAngle,uRpm,uDay;
       uniform bool uTail;
       void main(){
        #include <logdepthbuf_fragment>
        float r=length(vUv);
        float sectors=uTail?4.:5.;
        float a=(atan(vUv.y,vUv.x)-uAngle)*sectors;
        float dist=abs(fract(a/6.283185+.5)-.5);
        float streak=exp(-dist*dist*98.);
        float stripe=1.-smoothstep(.013,.028,abs(r-.79));
        vec3 col=mix(vec3(.067,.085,.108),vec3(.79,.81,.76),stripe);
        if(r>.978)col=vec3(.93,.646,.21);
        if(uTail)col=mix(vec3(.92),vec3(.5,.04,.09),smoothstep(.15,.78,cos(r*36.+1.)));
        gl_FragColor=vec4(col*(.28+.72*uDay),(.037+streak*.31+.063*stripe)*smoothstep(.075,.15,r)*uRpm);
       }`
    })
    this.blurred=new T.Mesh(new T.RingGeometry(s*.52,r,112),mat)
    this.blurred.rotation.x=-Math.PI*.5
    this.blurred.renderOrder=6
    this.group.add(this.hub,this.real,this.blurred)
  }
  update(angle:number,rpm:number,torque:number,day:number){
    this.hub.rotation.y=angle
    this.real.rotation.y=angle
    const alpha=smoothstep(rpm,.18,.5)
    this.real.visible=alpha<1
    if(this.real.visible&&!this.tail)for(const blade of this.blades)blade.rotation.z=-(1-rpm)*.065+torque*.025
    this.blurred.visible=alpha>0
    const u=this.blurred.material.uniforms
    u.uRpm.value=alpha
    u.uAngle.value=angle
    u.uDay.value=day
  }
}

function wheel(nose:boolean){
  const group=new T.Group()
  const black=finish(0x101417,.77,.02),rim=finish(0xb8babc,.33,.67),steel=finish(0x404a52,.32,.61)
  const rubber=finish(0x222323,.67,0)
  rod(group,rim,[0,.486,0],[0,.075,0],.06,.052,16)
  rod(group,steel,[0,.147,0],[0,.54,0],.045,.04,12)
  rod(group,rim,[0,.354,-.11],[0,.015,.05],.031)
  const r=nose?.197:.246
  for(const x of nose?[-.093,.093]:[0]){
    const tire=add(group,new T.TorusGeometry(r*.723,r*.277,10,32),rubber,x,0,0)
    tire.rotation.y=Math.PI*.5
    tire.scale.z=1.35
    for(const offset of [-.022,.022]){
      const groove=add(group,new T.TorusGeometry(r*.991,.004,4,32),black,x+offset,0,0)
      groove.rotation.y=Math.PI*.5
    }
    rod(group,rim,[x-.072,0,0],[x+.072,0,0],r*.58,r*.58,28)
    rod(group,steel,[x-.08,0,0],[x+.08,0,0],r*.371,r*.371,20)
    rod(group,rim,[x-.09,0,0],[x+.09,0,0],r*.188,r*.188,14)
    for(let n=0;n<8;n++){
      const y=r*.44*Math.sin(n*PI2/8),z=r*.44*Math.cos(n*PI2/8)
      rod(group,black,[x-.078,y,z],[x+.078,y,z],.011,.011,6)
    }
  }
  join(group)
  return group
}

export class Aircraft {
  readonly furniture=new Cabin()
  readonly root=new T.Group()
  readonly body=new T.Group()
  readonly cabin=new T.Group()
  private main=new Rotor()
  private tail=new Rotor(true)
  private wheels:T.Group[]=[]
  private readonly anchor=new T.Vector3()
  private lamps:T.Sprite[]=[]
  private glow=glowMap()
  lights=true
  constructor(private atmo:Atmosphere){
    const skin=this.body
    fuselage(atmo,skin,this.cabin)
    const dark=finish(0x112334,.56,.18),metal=finish(0x7c8a9b,.31,.66)
    for(let i=0;i<3;i++){
      const foot=AW139.feet[i]
      const nose=i===0
      const w=wheel(nose)
      this.wheels.push(w)
      this.root.add(w)
      const x=foot.x*.921,z=foot.z
      box(skin,dark,[x,nose?-1.16:-1.116,z],[nose?.41:.34,.135,.661],.046)
      rod(skin,metal,[x,-.88,z],[foot.x,-1.208,z],.086,.057)
      if(!nose)cable(skin,metal,[[x,-.969,z-.377],[x*1.064,-1.068,z-.36],[x*1.065,-1.13,z-.065]],.022)
    }
    const lamp=(at:Point,color:number,size:number)=>{
      oval(skin,ink(color),at,[.045,.041,.056],10)
      const sprite=new T.Sprite(new T.SpriteMaterial({
        map:this.glow,blending:T.AdditiveBlending,transparent:true,depthWrite:false,color
      }))
      sprite.scale.setScalar(size)
      sprite.position.set(...at)
      this.lamps.push(sprite)
      this.root.add(sprite)
    }
    lamp([-2.085,.24,7.44],0xff443f,.62)
    lamp([2.085,.24,7.44],0x43ffb7,.62)
    lamp([0,2.331,8.543],0xff2d27,1.12)
    lamp([0,-1.221,.142],0xff3c20,.97)
    lamp([0,.717,7.092],0xfbffff,.91)
    lamp([-.376,-.888,-4.186],0xfff4d9,1.)
    lamp([.376,-.888,-4.186],0xfff4d9,1.)
    join(skin)
    join(this.cabin)
    this.cabin.add(this.furniture.root)
    this.cabin.visible=false
    this.root.add(skin,this.cabin,this.main.group,this.tail.group)
    this.main.group.position.copy(AW139.rotorHub)
    this.tail.group.position.copy(AW139.tail)
    this.tail.group.rotation.z=Math.PI*.5
  }
  update(f:Flight,alpha:number,inside:boolean) {
    this.root.position.lerpVectors(f.lastPosition,f.position,alpha)
    this.root.quaternion.slerpQuaternions(f.lastQuaternion,f.quaternion,alpha)
    this.body.visible=!inside
    this.cabin.visible=inside
    this.main.group.quaternion.copy(f.rotorTilt)
    const day=this.atmo.uniforms.uDay.value
    this.main.update(f.rotorAngle,f.rotorSpeedRatio,f.torque,day)
    this.tail.update(f.rotorAngle*4,f.rotorSpeedRatio,f.torque,day)
    this.wheels.forEach((w,i)=>{
      const foot=f.frame.feet[i]
      w.position.copy(foot)
      w.position.y+=(i===0?.197:.246)+f.compression[i]+(1-f.gear)*.642
      w.position.x*=.86+f.gear*.14
      w.rotation.x=(1-f.gear)*1.46
      w.visible=!inside&&f.gear>.076
    })
    const u=this.atmo.uniforms
    const point=this.anchor
    for(let i=0;i<3;i++){
      const foot=u.uWheels.value[i].copy(f.frame.feet[i])
      foot.y+=f.compression[i]+(1-f.gear)*1.53
      foot.applyQuaternion(this.root.quaternion).add(this.root.position)
    }
    point.set(0,-.85,-4.22).applyQuaternion(this.root.quaternion).add(this.root.position)
    u.uLandingLamp.value.set(point.x,point.y,point.z,this.lights&&f.gear>.8?.682:0)
    u.uForward.value.set(0,-.241,-1).normalize().applyQuaternion(this.root.quaternion)
    point.set(0,-1.22,.14).applyQuaternion(this.root.quaternion).add(this.root.position)
    const flash=this.lights?Math.max(0,1-Math.abs(f.simTime%1.16-.066)*13.4):0
    u.uBeacon.value.set(point.x,point.y,point.z,flash)
    this.lamps.forEach((lamp,i)=>{
      lamp.visible=this.lights&&!inside&&(i<2||i<=3&&f.simTime%1.16<.12||
        i===4&&f.simTime%.96<.075||i>=5&&f.gear>.8)
      lamp.material.opacity=i>1?1:.37+.63*(1-day)
    })
  }
}
