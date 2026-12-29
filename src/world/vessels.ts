import {Euler,Quaternion,Vector3,Vector4} from 'three'
import type {Obstacles} from '../sim/flight'
import {waterline} from '../sim/ocean'
import type {Weather} from '../sim/weather'
import {ObstaclesGrid} from './obstacles'

/** Fictional voyages far enough offshore to stay in deep water. A vessel
 * follows a continuous circuit, so looking back never resets its position. */
export class Vessel {
  readonly position=new Vector3()
  readonly rotation=new Quaternion()
  readonly wake=new Vector4()
  private readonly local=new Vector3()
  private readonly normal=new Vector3()
  private readonly inverse=new Quaternion()
  private readonly angles=new Euler(0,0,0,'YXZ')
  private readonly grid=new ObstaclesGrid()
  private readonly reach:number

  constructor(readonly ferry:boolean){
    this.reach=ferry?53:16
    const volume=(width:number,z0:number,z1:number,low:number,high:number)=>{
      this.grid.add([[-width,z0],[width,z0],[width,z1],[-width,z1]],low,high)
    }
    if(ferry){
      this.grid.add([[0,-35],[-4.2,-28],[-6.5,-18],[-6.5,23],[-5.3,31],[5.3,31],[6.5,23],[6.5,-18],[4.2,-28]],-3,5.4)
      volume(5.79,-20.3,21.6,5.2,9.16)
      volume(5.22,-16.73,17.32,9.1,12.35)
      volume(6.56,-16.2,-8.2,12.1,15.73)
      volume(2.18,5.31,11.66,12.18,17.82)
      this.grid.segment([0,15,-11.67],[0,22.61,-11.67],.22)
      this.grid.segment([0,5,-27],[0,11.6,-27],.15)
    }else{
      volume(1.35,-5.9,5.12,-1,.94)
      volume(1.04,-1.4,1.6,.85,2.27)
      this.grid.segment([.1,2.1,.74],[.1,4.53,.74],.125)
    }
  }
  update(w:Weather){
    const rate=this.ferry?.000784:.00118
    const t=(w.elapsed-(this.ferry?625:81))*rate
    const rx=this.ferry?11200:-3810,rz=this.ferry?7400:2230
    const x=(this.ferry?1880:-219)+rx*Math.sin(t)
    const z=(this.ferry?-36000:-8500)+rz*(1-Math.cos(t))
    const vx=rx*Math.cos(t),vz=rz*Math.sin(t)
    const speed=Math.hypot(vx,vz)
    const dx=vx/speed,dz=vz/speed
    const long=this.ferry?19:3.84,wide=this.ferry?5.37:1.12
    const bow=waterline(w,x+dx*long,z+dz*long)
    const stern=waterline(w,x-dx*long,z-dz*long)
    const starboard=waterline(w,x-dz*wide,z+dx*wide)
    const port=waterline(w,x+dz*wide,z-dx*wide)
    const strength=this.ferry?.45:.86
    const heave=(bow+stern+port+starboard)*strength*.25
    this.wake.set(x,z,dx,dz)
    this.position.set(x,heave+(this.ferry?0:-.23),z)
    this.rotation.setFromEuler(this.angles.set(
      Math.atan2(bow-stern,long*2)*strength,Math.atan2(-dx,-dz),
      Math.atan2(starboard-port,wide*2)*strength,'YXZ'))
    this.inverse.copy(this.rotation).invert()
  }
  hits(x:number,y:number,z:number,r:number){
    const p=this.local.set(x,y,z).sub(this.position)
    if(p.lengthSq()>(this.reach+r)**2)return false
    p.applyQuaternion(this.inverse)
    return this.grid.hits(p.x,p.y,p.z,r)
  }
  disc(center:Vector3,axis:Vector3,r:number){
    if(this.position.distanceToSquared(center)>(this.reach+r)**2)return false
    return this.grid.disc(this.local.copy(center).sub(this.position).applyQuaternion(this.inverse),
      this.normal.copy(axis).applyQuaternion(this.inverse),r)
  }
}

export class MaritimeTraffic implements Obstacles{
  readonly ferry=new Vessel(true)
  readonly boat=new Vessel(false)
  constructor(readonly land:Obstacles){}
  advance(w:Weather){
    this.ferry.update(w)
    this.boat.update(w)
  }
  hits(x:number,y:number,z:number,r:number){
    return this.land.hits(x,y,z,r)||this.ferry.hits(x,y,z,r)||this.boat.hits(x,y,z,r)
  }
  disc(p:Vector3,n:Vector3,r:number){
    return this.land.disc(p,n,r)||this.ferry.disc(p,n,r)||this.boat.disc(p,n,r)
  }
}
