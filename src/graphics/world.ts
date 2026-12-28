import * as T from 'three'
import {Terrain} from '../world/terrain'
import type {Weather} from '../sim/weather'
import {Land} from './land'
import {Sea} from './sea'
import {Sky} from './sky'
import {Atmosphere} from './atmosphere'

export class World {
  readonly renderer:T.WebGLRenderer
  readonly scene=new T.Scene()
  readonly camera=new T.PerspectiveCamera(52,1,.22,157000)
  readonly atmo=new Atmosphere()
  readonly sky=new Sky(this.atmo)
  readonly islands:{aoga:Land,hachi:Land}
  readonly sea:Sea
  readonly sunlight=new T.DirectionalLight()
  readonly ambient=new T.HemisphereLight(0xcdeaff,0x556e77)
  quality=1
  constructor(canvas:HTMLCanvasElement,readonly terrain:Terrain) {
    const r=this.renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,
      powerPreference:'high-performance',logarithmicDepthBuffer:true})
    r.autoClear=false
    r.info.autoReset=false
    const a=new Land(terrain.aoga,this.atmo,this.sky)
    const b=new Land(terrain.hachi,this.atmo,this.sky)
    this.islands={aoga:a,hachi:b}
    this.sea=new Sea(this.atmo,this.sky,a)
    this.scene.add(a.mesh,b.mesh,this.sea.mesh,this.sunlight,this.sunlight.target,this.ambient)
    this.resize()
  }
  async load(){
    await Promise.all([this.sea.load(),this.islands.aoga.texture(false),this.islands.hachi.texture(false)])
    await this.islands.aoga.texture(true)
    this.islands.hachi.texture(true).catch(e=>console.warn(e))
  }
  resize(){
    const w=window.innerWidth,h=window.innerHeight
    this.camera.aspect=w/h
    this.camera.updateProjectionMatrix()
    const budget=410000+this.quality*1860000
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,Math.sqrt(budget/(w*h))))
    this.renderer.setSize(w,h)
  }
  draw(weather:Weather,body:T.Vector3,rpm:number){
    const {renderer:r,camera:cam,islands}=this
    r.info.reset()
    cam.updateMatrixWorld()
    this.atmo.update(weather,cam.position,this.quality,body,rpm)
    this.sky.render(r,cam,this.quality)
    this.sunlight.target.position.copy(body)
    this.sunlight.position.copy(weather.sun).multiplyScalar(500).add(body)
    this.sunlight.intensity=weather.daylight*(3.05-weather.rainfall*2.5)
    this.sunlight.color.setRGB(1,1-weather.lowSun*.58,1-weather.lowSun*.85)
    this.ambient.intensity=.19+weather.daylight*1.6
    islands.aoga.update(cam,this.quality)
    islands.hachi.update(cam,this.quality)
    this.sea.nearest(cam.position.z<-35000?islands.hachi:islands.aoga)
    r.render(this.scene,cam)
  }
}
