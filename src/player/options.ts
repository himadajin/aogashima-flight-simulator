import {STARTS,type Assist,type Start} from '../sim/flight'
import {clamp,INITIAL_WEATHER,skies,type Conditions} from '../sim/weather'

export const GRAPHICS={auto:'自動',low:'軽量',medium:'標準',high:'高精細'}
export const ASSIST={relaxed:'やさしい',standard:'標準',direct:'ダイレクト'}
export type Preferences={
  departure:Start
  weather:Conditions
  graphics:keyof typeof GRAPHICS
  assist:Assist
  reducedMotion:boolean
  autoCenter:boolean
  passengers:number
  volume:number
  muted:boolean
  metric:boolean
}
const KEY='aogashima-flight/v1'
export function defaults():Preferences{
  return {departure:'ocean',weather:{...INITIAL_WEATHER},graphics:'auto',assist:'standard',
    reducedMotion:typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches,
    autoCenter:true,passengers:5,volume:65,muted:false,metric:false}
}
export function parseOptions(raw:string):Preferences {
  const p=defaults()
  const num=(n:number,lo:number,hi:number,fallback:number)=>Number.isFinite(n)?clamp(n,lo,hi):fallback
  try{
    const v=JSON.parse(raw)
    if(Object.hasOwn(STARTS,v.departure))p.departure=v.departure
    if(Object.hasOwn(ASSIST,v.assist))p.assist=v.assist
    if(Object.hasOwn(GRAPHICS,v.graphics))p.graphics=v.graphics
    for(const id of ['metric','autoCenter','reducedMotion','muted'] as const)if(typeof v[id]==='boolean')p[id]=v[id]
    p.passengers=Math.round(num(v.passengers,0,9,p.passengers))
    p.volume=num(v.volume,0,100,p.volume)
    const a=v.weather,w=p.weather
    if(a){
      if(Object.hasOwn(skies,a.sky))w.sky=a.sky
      w.windSpeed=num(a.windSpeed,0,20,w.windSpeed)
      w.windFrom=num(a.windFrom,0,359,w.windFrom)
      w.hour=num(a.hour,0,23.999,w.hour)
      w.rate=num(a.rate,0,360,w.rate)
      w.day=Math.round(num(a.day,1,365,w.day))
    }
  }catch{/* A broken stored value must not prevent the game from opening. */}
  return p
}
export function readOptions(){
  try{return parseOptions(localStorage.getItem(KEY)??'{}')}catch{return defaults()}
}
export function save(p:Preferences){
  try{localStorage.setItem(KEY,JSON.stringify(p));return true}catch{return false}
}
