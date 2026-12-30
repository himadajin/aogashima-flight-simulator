import test from 'node:test'
import assert from 'node:assert/strict'
import {Object3D, PerspectiveCamera, Vector3} from 'three'
import {Weather} from '../src/sim/weather'
import {Flight, NEUTRAL, STEP} from '../src/sim/flight'
import {CAMERAS, CameraRig, showcase, type View} from '../src/player/camera'
import {PassengerApproach} from '../src/player/passenger'
import {mixStick} from '../src/player/controls'
import {CALDERA} from '../src/world/terrain'
import {terrainFixture} from './fixtures'

const terrain=terrainFixture()
test('departure shot stays clear of the toolbar icons and start strip in short landscape viewports',()=>{
  const f=new Flight(terrain)
  const tips=[new Vector3(0,-.82,-4.41),new Vector3(0,-1.13,-3.56),
    f.frame.tail.clone().add(new Vector3(0,f.frame.tailRadius,0))]
  const projected=new Vector3()
  for(const [width,height,extra] of [[568,256,0],[667,294,0],[780,295,12],[844,320,12],[932,367,12],[844,390,12]]){
    const camera=new PerspectiveCamera(45,width/height,.1,140000)
    for(let t=0;t<90;t+=.5){
      showcase(camera,f,t,false,height)
      camera.updateMatrixWorld()
      for(const tip of tips){
        projected.copy(tip).applyQuaternion(f.quaternion).add(f.position).project(camera)
        const y=(1-projected.y)*height/2
        assert.ok(y>41&&y<height-118-extra,`${width}×${height}, ${t}s: y=${y}`)
      }
    }
  }
})

test('switching CameraRig views preserves the flight snapshot and frames the caldera in the right window',()=>{
  const f=new Flight(terrain)
  f.reset('orbit')
  const snapshot=f.snapshot(),body=new Object3D()
  body.position.copy(f.position);body.quaternion.copy(f.quaternion)
  const camera=new PerspectiveCamera(44,1.74,1,140000),rig=new CameraRig(camera)
  for(const v of Object.keys(CAMERAS) as View[]){
    rig.switch(v)
    rig.update(f,body,1/60,NEUTRAL)
    assert.deepEqual(f.snapshot(),snapshot)
    assert.ok(Number.isFinite(camera.position.y))
    assert.ok(camera.position.y>terrain.height(camera.position.x,camera.position.z))
    if(v==='right'){
      camera.updateMatrixWorld()
      const target=new Vector3(CALDERA.x,225,CALDERA.z).project(camera)
      assert.ok(Math.abs(target.x)<.3&&Math.abs(target.y)<.3)
    }
  }
})
test('look targets report requested angles independently of smoothing and reset on centering',()=>{
  const rig=new CameraRig(new PerspectiveCamera())
  rig.magnify(2)
  rig.look(.8,-.4)
  const target=rig.lookTarget
  assert.deepEqual(target,{offset:-.4,tilt:-.2})
  rig.center()
  assert.deepEqual(rig.lookTarget,{offset:0,tilt:0})
  assert.deepEqual(target,{offset:-.4,tilt:-.2})
})
test('controller drift stays inside the dead zone and mixed axes are bounded',()=>{
  assert.equal(mixStick(0,-.12,.11),0)
  assert.equal(mixStick(0,1,0),1)
  assert.equal(mixStick(-1,-.64,0),-1)
  assert.equal(mixStick(0,0,.9),mixStick(0,.9,0))
})

test('sight lines stay above a steep ridge when orbiting or tracking the helicopter',()=>{
  const f=new Flight({height:(x,z)=>Math.hypot(x,z)>11?39:0})
  f.reset('orbit')
  f.position.set(0,12,0)
  const body=new Object3D()
  body.position.copy(f.position)
  const camera=new PerspectiveCamera(51,1.53,1,140000),rig=new CameraRig(camera)
  for(const view of ['chase','cinema','free','ground'] as const){
    rig.switch(view)
    for(let j=0;j<137;j++){
      rig.look(.079,.012)
      rig.update(f,body,1/30,{...NEUTRAL,right:1})
      const eye=camera.position
      assert.ok(eye.y>f.surface.height(eye.x,eye.z))
      assert.ok(Number.isFinite(camera.quaternion.w))
    }
  }
})

test('tour starts tangent to the orbit and keeps the caldera framed on the first turn',()=>{
  const f=new Flight(terrain)
  f.reset('orbit')
  const body=new Object3D()
  const w=new Weather({windSpeed:4,windFrom:232})
  const camera=new PerspectiveCamera(44,844/390,1,140000),rig=new CameraRig(camera)
  rig.switch('right')
  const target=new Vector3()
  for(let i=0;i<600;i++){
    for(let k=0;k<4;k++){
      w.update(STEP,f.position.x,f.position.y,f.position.z)
      f.step(NEUTRAL,STEP,w)
    }
    body.position.copy(f.position);body.quaternion.copy(f.quaternion)
    rig.update(f,body,1/30,NEUTRAL)
    camera.updateMatrixWorld()
    target.set(CALDERA.x,225,CALDERA.z).project(camera)
    assert(Math.abs(f.bank)<.11)
    assert(Math.abs(target.x)<.16&&Math.abs(target.y)<.17)
  }
})

test('the default inbound cruise gives advance notice and brings the caldera into the right window',()=>{
  const f=new Flight(terrain),w=new Weather()
  const advice=new PassengerApproach()
  const body=new Object3D(),target=new Vector3()
  const camera=new PerspectiveCamera(44,16/9,1,140000),rig=new CameraRig(camera)
  f.reset('ocean')
  rig.switch('right')
  let notice=0,turn=0,first=0
  for(let i=0;i<30*235;i++){
    for(let k=0;k<4;k++){
      const p=f.position
      w.update(STEP,p.x,p.y,p.z)
      f.step(NEUTRAL,STEP,w)
    }
    const event=advice.update(f,rig.passenger)
    if(event==='notice')notice=f.simTime
    if(event==='turn'){
      turn=f.simTime
      f.setMode('tour')
    }
    body.position.copy(f.position);body.quaternion.copy(f.quaternion)
    rig.update(f,body,1/30,NEUTRAL)
    camera.updateMatrixWorld()
    target.set(CALDERA.x,225,CALDERA.z).project(camera)
    if(!first&&target.z<1&&Math.abs(target.x)<.8&&Math.abs(target.y)<.9)first=f.simTime
    assert.ok(!f.failed&&f.agl>150)
  }
  assert.ok(notice>115&&turn-notice>=5.2)
  assert.ok(first>turn&&first<205)
  assert.equal(f.mode,'tour')
  assert.ok(target.z<1&&Math.abs(target.x)<.58&&Math.abs(target.y)<.6)
})
