import {STARTS,type Assist,type Start} from '../sim/flight'
import {FUEL,FULL_CABIN,STANDARD_SEATS,standardSeats} from '../sim/load'
import {clamp,INITIAL_WEATHER,skies,type Conditions} from '../sim/weather'

export const GRAPHICS={auto:'自動',low:'軽量',medium:'標準',high:'高精細'}
export const ASSIST={relaxed:'やさしい',standard:'標準',direct:'ダイレクト'}
export const TOUCH_LAYOUTS={game:'ゲーム操作',drone:'ドローン操作（従来）'}
export type TouchLayout=keyof typeof TOUCH_LAYOUTS
export type Preferences={
  touchLayout:TouchLayout
  touchHintSeen:boolean
  departure:Start
  weather:Conditions
  graphics:keyof typeof GRAPHICS
  assist:Assist
  reducedMotion:boolean
  autoCenter:boolean
  seats:number // nine-bit occupancy mask, front left at bit 0
  fuel:number
  volume:number
  muted:boolean
  metric:boolean
}
const KEY='aogashima-flight/v1'
export function defaults():Preferences{
  return {departure:'ocean',weather:{...INITIAL_WEATHER},graphics:'auto',assist:'standard',touchLayout:'game',touchHintSeen:false,
    reducedMotion:typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches,
    autoCenter:true,seats:STANDARD_SEATS,fuel:FUEL.standard,volume:65,muted:false,metric:false}
}
export function parseOptions(raw:string):Preferences {
  const p=defaults()
  const num=(n:number,lo:number,hi:number,fallback:number)=>Number.isFinite(n)?clamp(n,lo,hi):fallback
  try{
    const v=JSON.parse(raw)
    if(typeof v.departure==='string'&&Object.hasOwn(STARTS,v.departure)){
      p.departure=v.departure
      // Earlier saves always included a departure, but had no layout selector.
      if(!Object.hasOwn(v,'touchLayout'))p.touchLayout='drone'
    }
    if(typeof v.touchLayout==='string'&&Object.hasOwn(TOUCH_LAYOUTS,v.touchLayout))p.touchLayout=v.touchLayout
    if(typeof v.assist==='string'&&Object.hasOwn(ASSIST,v.assist))p.assist=v.assist
    if(typeof v.graphics==='string'&&Object.hasOwn(GRAPHICS,v.graphics))p.graphics=v.graphics
    for(const id of ['metric','autoCenter','reducedMotion','muted','touchHintSeen'] as const)if(typeof v[id]==='boolean')p[id]=v[id]
    // A valid seat mask takes precedence over the count-only passengers format.
    p.seats=Number.isInteger(v.seats)&&v.seats>=0&&v.seats<=FULL_CABIN?
      v.seats:standardSeats(num(v.passengers,0,9,5))
    p.fuel=FUEL.step*Math.round(num(v.fuel,FUEL.min,FUEL.max,FUEL.standard)/FUEL.step)
    p.volume=num(v.volume,0,100,p.volume)
    const a=v.weather,w=p.weather
    if(a){
      if(typeof a.sky==='string'&&Object.hasOwn(skies,a.sky))w.sky=a.sky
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
