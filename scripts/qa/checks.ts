import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'

export const DEV_URL=process.env.GAME_URL??'http://127.0.0.1:5188/'
export const STATIC_URL='http://127.0.0.1:5189/aogashima-flight-simulator/'

// Static checks may compare multiple ports, subpaths and deployed builds.
export function siteOutput(base:string|URL,suite:string){
  const url=new URL(base)
  const id=createHash('sha256').update(url.href).digest('hex').slice(0,16)
  const host=url.hostname.replace(/[^a-z0-9.-]/gi,'_')
  const dir='.cache/qa/sites/'+host+'-'+id+'/'+suite
  console.log('Output',dir)
  return dir
}

export function isTouch(device:string){
  assert(device==='desktop'||device==='touch','Expected desktop or touch')
  return device==='touch'
}

// Decimal bytes. Transfer totals are Resource Timing sums excluding the navigation.
export const READY_TRANSFER_BYTES=20_000_000
export const FLIGHT_TRANSFER_BYTES=80_000_000
export const DISTRIBUTION_BYTES=80_000_000
