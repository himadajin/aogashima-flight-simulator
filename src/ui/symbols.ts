import type {Action} from '../player/actions'
import {
  Volume2, VolumeX, Gamepad2, Settings2, Maximize, Minimize, Info, Map, MapPin, Navigation2, Wind, Sun,
  Sunrise, Sunset, Moon, CloudSun, Cloud, Cloudy, CloudRain, CloudFog, CloudMoon,
  ChevronDown, ChevronRight, ChevronLeft, ChevronUp, ChevronsRight, ArrowRight, ArrowLeft, X, Check,
  Camera, SwitchCamera, Play, Pause, Power, Lightbulb, Orbit, Route, Gauge, LocateFixed, Move,
  Keyboard, Joystick, Mouse, Fingerprint, CircleDot, RotateCcw, CirclePause, Waypoints, Compass,
  Waves, Timer, PlaneTakeoff, Telescope, Helicopter, Home, Focus, ZoomIn, ZoomOut, Eye, EyeOff,
  ChevronsUpDown, Images, Aperture, Download, Users, ExternalLink, MountainSnow, Crosshair, Clock,
  type IconNode
} from 'lucide'
import {type Sky} from '../sim/weather'

const symbols={
  Volume2,VolumeX,Gamepad2,Settings2,Maximize,Minimize,Info,Map,MapPin,Navigation2,Wind,Sun,Sunrise,
  Sunset,Moon,CloudSun,Cloud,Cloudy,CloudRain,CloudFog,CloudMoon,ChevronDown,ChevronRight,ChevronLeft,
  ChevronUp,ChevronsRight,ArrowRight,ArrowLeft,X,Check,Camera,SwitchCamera,Play,Pause,Power,Lightbulb,
  Orbit,Route,Gauge,LocateFixed,Move,Keyboard,Joystick,Mouse,Fingerprint,CircleDot,RotateCcw,
  CirclePause,Waypoints,Compass,Waves,Timer,PlaneTakeoff,Telescope,Helicopter,Home,Focus,ZoomIn,
  ZoomOut,Eye,EyeOff,ChevronsUpDown,Images,Aperture,Download,Users,ExternalLink,MountainSnow,Crosshair,Clock,
} satisfies Record<string,IconNode>
export type Icon=keyof typeof symbols
const cache=new globalThis.Map<Icon,string>()
export function ico(name:Icon){
  const entry=cache.get(name)
  if(entry)return entry
  let text='<svg viewBox="0 0 24 24" class="icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  for(const [type,values] of symbols[name]){
    text+='<'+type+' '+Object.entries(values).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>'
  }
  text+='</svg>'
  cache.set(name,text)
  return text
}
export function iconButton(action:Action,label:string,icon:Icon,cls=''){
  return '<button class="glyph '+cls+'" aria-label="'+label+'" title="'+label+'" data-act="'+action+'">'+ico(icon)+'</button>'
}
export function skyIcon(name:Sky,hour:number):Icon{
  const night=hour<5.2||hour>18.9
  const table:Record<Sky,Icon>={clear:night?'Moon':'Sun',fair:night?'CloudMoon':'CloudSun',cumulus:'Cloudy',overcast:'Cloud',rain:'CloudRain',mist:'CloudFog'}
  return table[name]
}
// A double ridgeline and a single reflected flight path, drawn for this route.
export const mark='<svg viewBox="0 0 102 38" fill="currentColor" class="crest" aria-hidden="true"><path d="M0 10h25l12 12L59 1h7L43 25H33zm100 0H77L66 21l-9-9-4 4 10 10h5z"/><path d="M22 27h58L68 30H34zm16 6h26L51 36z"/></svg>'
