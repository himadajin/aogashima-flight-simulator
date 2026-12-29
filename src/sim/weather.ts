import { MathUtils, Vector3 } from 'three'
import type {Surface} from '../world/terrain'

export const DEG = Math.PI / 180
export const PI2 = Math.PI * 2
export const {clamp,lerp,smoothstep,damp}=MathUtils
export const wrapAngle=(v:number)=>Math.atan2(Math.sin(v),Math.cos(v))
export const degrees=(angle:number)=>(angle/DEG%360+360)%360
export const pad=(n:number,length=2)=>String(Math.floor(n)).padStart(length,'0')
export function localTime(hours:number) {
  const total=Math.floor((hours%24+24)%24*60+1e-6)%1440
  return pad(total/60)+':'+pad(total%60)
}

export const skies = {
  clear:    {name:'快晴',cloud:.12, storm:0, visibility:90, base:1850,depth:430,wind:2},
  fair:     {name:'晴れ',cloud:.38, storm:0, visibility:54, base:1180,depth:920,wind:4},
  cumulus:  {name:'積雲',cloud:.59, storm:0, visibility:38, base:710,depth:1550,wind:7},
  overcast: {name:'曇り',cloud:.84, storm:.12,visibility:19, base:550,depth:990,wind:8},
  rain:     {name:'雨',  cloud:.94, storm:1, visibility:10, base:410,depth:1400,wind:11},
  mist:     {name:'霧',  cloud:.62, storm:.04,visibility:2.3,base:260,depth:500,wind:3},
} as const
export type Sky=keyof typeof skies

export interface Conditions {
  hour:number
  rate:number
  day:number
  windFrom:number
  windSpeed:number
  sky:Sky
}
export const INITIAL_WEATHER:Conditions={hour:15.7,rate:1,day:202,windFrom:232,windSpeed:4,sky:'fair'}

export class Weather {
  readonly config:Conditions
  elapsed=0
  readonly sun=new Vector3()
  readonly wind=new Vector3()
  readonly offset=new Vector3()
  daylight=1
  lowSun=0
  rainfall=0
  cover=.3
  range=50_000
  cloudBase=1200
  cloudDepth=800

  constructor(overrides:Partial<Conditions>={}) {
    this.config={...INITIAL_WEATHER,...overrides}
    this.update(0,0,0,0)
  }

  private cell(x:number,z:number){
    const p=x-this.offset.x,q=z-this.offset.z
    return .25*Math.sin(p*.00086+q*.00031)+.25*Math.sin(q*.00046-p*.00023+1.2)
  }
  cloudAt(x:number,y:number,z:number){
    const sky=skies[this.config.sky],patch=this.cell(x,z)
    const base=sky.base+110*patch
    return sky.cloud+patch*.14>.48&&y>base-20&&y<base+sky.depth
  }
  update(dt:number,x:number,y:number,z:number) {
    const c=this.config
    this.elapsed+=dt
    const time=c.hour+dt*c.rate/3600
    if(time>=24)c.day=(c.day%365)+1
    c.hour=time%24
    const lat=(32.46-z/110900)*DEG,lon=139.761+x/94000
    const dec=23.44*DEG*Math.sin(PI2*(284+c.day)/365)
    const h=((c.hour-12)*15+lon-135)*DEG
    this.sun.set(-Math.sin(h)*Math.cos(dec),
      Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(h),
      Math.sin(lat)*Math.cos(dec)*Math.cos(h)-Math.cos(lat)*Math.sin(dec))
    this.daylight=smoothstep(this.sun.y,-.15,.16)
    this.lowSun=smoothstep(this.sun.y,-.17,-.018)*(1-smoothstep(this.sun.y,.01,.42))
    this.wind.set(-Math.sin(c.windFrom*DEG),0,Math.cos(c.windFrom*DEG)).multiplyScalar(c.windSpeed)
    this.offset.addScaledVector(this.wind,dt)
    // Weather cells are stationary relative to the advected air, not the viewer.
    const patch=.5+this.cell(x,z)
    const sky=skies[c.sky]
    const target=clamp(sky.cloud+(patch-.5)*.14,.06,1)
    const change=dt===0?1:1-Math.exp(-dt*1.35)
    this.cover=lerp(this.cover,target,change)
    this.cloudBase=lerp(this.cloudBase,sky.base+110*(patch-.5),change)
    this.cloudDepth=lerp(this.cloudDepth,sky.depth,change)
    const above=smoothstep(y,this.cloudBase+.15*this.cloudDepth,this.cloudBase+this.cloudDepth)
    this.rainfall=lerp(this.rainfall,sky.storm*clamp(.25+patch*1.07,0,1)*(1-above),change)
    this.range=lerp(this.range,lerp(sky.visibility*1000*(.8+.4*patch),94000,above),change)
  }

  windAt(x:number,y:number,z:number,out:Vector3,terrain?:Surface) {
    const p=x-this.offset.x,q=z-this.offset.z,t=this.elapsed
    const gust=this.config.windSpeed*(.05+.16*this.rainfall)
    const shear=.83+.24*smoothstep(y,0,1200)
    out.copy(this.wind).multiplyScalar(shear)
    out.x+=gust*(Math.sin(p*.013+q*.018+t*.51)+.31*Math.sin(q*.075-t*1.9))
    out.z+=gust*(Math.sin(p*.016-q*.012-t*.36)+.24*Math.sin(t*2.4+p*.032))
    out.y=gust*(.4*Math.cos(p*.023-q*.02+t*.86)+.13*Math.sin(t*4+q*.092))
    if(terrain?.windHeight&&this.config.windSpeed>.04&&y<1520){
      // Resolve broad relief along the wind, independently of the 50 cm
      // collision tiles. Combine a short slope at the lip of a cliff with a
      // longer slope so lift begins before the aircraft crosses the coast.
      const speed=this.config.windSpeed
      const dx=this.wind.x/speed,dz=this.wind.z/speed
      const ground=terrain.windHeight(x,z),agl=y-ground
      const nearGround=smoothstep(agl,1.8,19)
      const exposure=nearGround*(1-smoothstep(agl,55,605))
      if(exposure>0){
        const ahead=terrain.windHeight(x+dx*83,z+dz*83)
        const behind=terrain.windHeight(x-dx*83,z-dz*83)
        const forward=terrain.windHeight(x+dx*258,z+dz*258)
        const back=terrain.windHeight(x-dx*258,z-dz*258)
        const grade=(ahead-behind)*.00365+(forward-back)*.00074
        const lee=exposure*smoothstep(Math.max(back,behind)-ground,10,176)
        const wave=Math.tanh(1.84*grade)
        const buffet=Math.sin(t*2.23+q*.04)*Math.cos(t*.84+p*.046)+.33*Math.sin(t*3.7+q*.12)
        const sideways=lee*speed*.14*buffet
        const gain=1-lee*.369+exposure*wave*.045
        out.x=out.x*gain-dz*sideways
        out.z=out.z*gain+dx*sideways
        out.y+=speed*(exposure*wave*(wave>0?.229:.136)+lee*.118*buffet)
      }
    }
    return out
  }
}
