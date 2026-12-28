import test from 'node:test'
import assert from 'node:assert/strict'
import {Object3D, PerspectiveCamera, Vector3} from 'three'
import {Flight, NEUTRAL} from '../src/sim/flight'
import {CAMERAS, CameraRig, type View} from '../src/player/camera'
import {mixStick} from '../src/player/controls'
import {CALDERA} from '../src/world/terrain'
import {terrainFixture} from './fixtures'

const terrain=terrainFixture()
test('seat changes do not change the helicopter course and the right window faces Maruyama on tour',()=>{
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
test('controller drift stays inside the dead zone and mixed axes are bounded',()=>{
  assert.equal(mixStick(0,-.12,.11),0)
  assert.equal(mixStick(0,1,0),1)
  assert.equal(mixStick(-1,-.64,0),-1)
  assert.equal(mixStick(0,0,.9),mixStick(0,.9,0))
})
