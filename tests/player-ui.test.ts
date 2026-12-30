import assert from 'node:assert/strict'
import test from 'node:test'
import {parseAction} from '../src/player/actions'
import {defaults} from '../src/player/options'
import {Flight, STARTS, type Start} from '../src/sim/flight'
import {DEG} from '../src/sim/weather'
import {instruments, photoHUD} from '../src/ui/hud'
import {HEADINGS, panel, type Panel} from '../src/ui/panels'

test('commands and parameterized actions preserve their exact identifiers',()=>{
  assert.deepEqual(parseAction('auto-center'),['auto-center'])
  assert.deepEqual(parseAction('confirm-restart'),['confirm-restart'])
  assert.deepEqual(parseAction('assist'),['assist'])
  assert.deepEqual(parseAction('response-direct'),['response','direct'])
  assert.deepEqual(parseAction('view-left'),['view','left'])
  for(const id of ['view','view-left-extra','start-tour','seat-9','sethour-5','destination-orbit','unknown']){
    assert.equal(parseAction(id),undefined,id)
  }
})

test('all flight, photo and dialog actions resolve to input commands',()=>{
  const p=defaults(),flight=new Flight({height:()=>0})
  flight.checkpoint=flight.snapshot()
  const screens=[instruments(),photoHUD()]
  for(const id of Object.keys(HEADINGS) as Panel[]){
    screens.push(panel(id,p,p.weather,flight,'chase','keys',true))
  }
  for(const html of screens){
    const ids=[...html.matchAll(/data-act="([^"]+)"/g)]
    assert.ok(ids.length)
    for(const [,id] of ids)assert.ok(parseAction(id),id)
  }
})

test('departure speeds are in m/s and headings convert from degrees to radians',()=>{
  const flight=new Flight({height:()=>90})
  for(const id of Object.keys(STARTS) as Start[]){
    flight.reset(id)
    const start=STARTS[id]
    assert.equal(flight.mode,start.mode)
    assert.equal(flight.destination,start.destination)
    assert.ok(Math.abs(flight.groundSpeed-start.speedMps)<1e-9)
    assert.ok(Math.cos(flight.heading-start.headingDeg*DEG)>1-1e-9)
    if(flight.grounded)assert.equal(flight.position.y,90+flight.frame.datumHeightM.spawn)
    assert.equal(flight.rotorSpeedRatio,1)
    assert.equal(flight.rotorRPM,flight.rotorSpeedRatio)
  }
})
