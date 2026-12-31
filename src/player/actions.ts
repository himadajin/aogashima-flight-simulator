import {STARTS} from '../sim/flight'
import {skies} from '../sim/weather'
import {DESTINATIONS} from '../world/terrain'
import {MODES} from '../ui/hud'
import {HEADINGS,hours} from '../ui/panels'
import {CAMERAS} from './camera'
import {ASSIST,GRAPHICS,TOUCH_LAYOUTS} from './options'

const keys=<T extends object>(record:T)=>Object.keys(record) as (keyof T & string)[]
const commands=[
  ...keys(HEADINGS),...keys(MODES),
  'accept','back','resume','apply','depart','recover','confirm-restart','confirm-quit','fullscreen',
  'side','cycle','hud','center','photo','grid','capture','gear','engine','lights','mute','auto-center','reduce',
] as const

// These identifiers are shared by data-act, input bindings and browser checks.
// "assist" opens the mode picker. "response" sets the persisted control response.
const argumentsByAction={
  device:['keys','pad','touch'],start:keys(STARTS),seat:['reset','0','1','2','3','4','5','6','7','8'],
  sky:keys(skies),sethour:hours.map((_,i)=>String(i) as `${number}`),rate:['0','1','10','60','360'],
  destination:keys(DESTINATIONS),view:keys(CAMERAS),zoom:['in','out'],
  layout:keys(TOUCH_LAYOUTS),response:keys(ASSIST),quality:keys(GRAPHICS),metric:['0','1'],
} as const
export type ActionFamily=keyof typeof argumentsByAction
type Argument<K extends ActionFamily>=(typeof argumentsByAction)[K][number]
type Command=typeof commands[number]
export type Action=Command|{[K in ActionFamily]:`${K}-${Argument<K>}`}[ActionFamily]
type ParsedAction=[Command]|{[K in ActionFamily]:[K,Argument<K>]}[ActionFamily]

// Check whole commands first so hyphenated IDs such as auto-center stay intact.
export function parseAction(raw:string):ParsedAction|undefined{
  if((commands as readonly string[]).includes(raw))return [raw as Command]
  const separator=raw.indexOf('-')
  if(separator<1)return
  const family=raw.slice(0,separator) as ActionFamily
  if(!Object.hasOwn(argumentsByAction,family))return
  const arg=raw.slice(separator+1)
  if((argumentsByAction[family] as readonly string[]).includes(arg))return [family,arg] as ParsedAction
}
