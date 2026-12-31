import assert from 'node:assert/strict'
import test from 'node:test'
import {parseAction} from '../src/player/actions'
import {defaults,parseOptions} from '../src/player/options'
import {Flight, STARTS, type Start} from '../src/sim/flight'
import {DEG} from '../src/sim/weather'
import {instruments, photoHUD} from '../src/ui/hud'
import {HEADINGS, panel, type Panel} from '../src/ui/panels'
import {title,type Readiness} from '../src/ui/title'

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
  const screens=[instruments(p.touchLayout),photoHUD(p.touchLayout)]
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
  }
})

test('new players move on the left and previous saves keep movement on the right',()=>{
  assert.equal(defaults().touchLayout,'game')
  assert.equal(parseOptions('{}').touchLayout,'game')
  const old=parseOptions('{"departure":"hachi","volume":22,"muted":true}')
  assert.equal(old.touchLayout,'drone')
  assert.equal(old.volume,22)
  assert.equal(old.muted,true)
  assert.equal(old.touchHintSeen,false)
  assert.equal(parseOptions(JSON.stringify({...old,touchHintSeen:true})).touchHintSeen,true)
  assert.equal(parseOptions('{"touchHintSeen":"false"}').touchHintSeen,false)
  for(const touchLayout of ['game','drone']){
    assert.equal(parseOptions(JSON.stringify({...old,touchLayout})).touchLayout,touchLayout)
    assert.deepEqual(parseAction('layout-'+touchLayout),['layout',touchLayout])
  }
  for(const touchLayout of ['unknown','constructor',['drone'],null]){
    assert.equal(parseOptions(JSON.stringify({...old,touchLayout})).touchLayout,'game')
  }
  assert.equal(parseAction('layout-other'),undefined)
})

test('flight, photo, settings and help agree on the selected stick layout',()=>{
  const p=defaults(),flight=new Flight({height:()=>0})
  for(const layout of ['game','drone'] as const){
    p.touchLayout=layout
    const game=layout==='game'
    for(const screen of [instruments(layout),photoHUD(layout)]){
      assert.ok(screen.includes('data-stick="left" data-axis="'+(game?'move':'lift')+'"'))
      assert.ok(screen.includes('data-stick="right" data-axis="'+(game?'lift':'move')+'"'))
    }
    const settings=panel('options',p,p.weather,flight,'chase','touch',true)
    assert.ok(settings.includes('data-act="layout-'+layout+'" aria-pressed="true"'))
    assert.ok(!settings.includes('data-stick='))
    assert.equal(settings.indexOf('前進')<settings.indexOf('上昇'),game)
    const help=panel('controls',p,p.weather,flight,'chase','touch',true)
    for(const action of ['機体を傾ける','カメラの移動']){
      assert.ok(help.includes(action+'</span><kbd>'+(game?'左':'右')+'パッド'))
    }
    assert.ok(help.includes('上昇・下降</span><kbd>'+(game?'右':'左')+'パッド ↕'))
  }
})

test('metric units are the default and saved choices are kept',()=>{
  assert.equal(defaults().metric,true)
  for(const raw of ['{}','','broken','null','{"departure":"hachi","volume":22}','{"metric":"false"}','{"metric":0}','{"metric":null}']){
    assert.equal(parseOptions(raw).metric,true,raw)
  }
  for(const metric of [true,false]){
    assert.equal(parseOptions(JSON.stringify({...defaults(),metric})).metric,metric)
  }
})

test('settings and the recovery altitude follow the selected units',()=>{
  const p=defaults(),flight=new Flight({height:()=>0})
  flight.position.y=100
  flight.checkpoint=flight.snapshot()
  for(const [metric,altitude] of [[true,'高度 100 m'],[false,'高度 328 ft']] as const){
    p.metric=metric
    const settings=panel('options',p,p.weather,flight,'chase','keys',true)
    assert.ok(settings.includes('data-act="metric-'+Number(metric)+'" aria-pressed="true"'))
    assert.ok(settings.indexOf('metric-1')<settings.indexOf('metric-0'))
    assert.ok(panel('crash',p,p.weather,flight,'chase','keys',true).includes(altitude+'<'))
  }
})

test('the departure button shows a pending or failed load and keeps its action',()=>{
  Object.assign(globalThis,{document:{fullscreenEnabled:false}})
  try{
    const button=(state?:Readiness,progress?:number)=>title(defaults(),state,progress).match(/<button class="go"[^]*?<\/button>/)![0]
    for(const html of [button(),button('waiting',.4),button('failed')])assert.match(html,/data-act="depart"/)
    assert.match(button(),/aria-busy="false"[^]*フライト開始/)
    assert.match(button('waiting',.4),/aria-busy="true"[^]*<progress[^>]*value="0.4"/)
    assert.match(button('failed'),/再読み込み/)
  }finally{Reflect.deleteProperty(globalThis,'document')}
})
