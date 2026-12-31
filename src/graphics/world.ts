import {MaritimeTraffic} from '../world/vessels'
import {Seascape} from '../scenery/traffic'
import {nightLights} from '../scenery/windows'
import {Rain} from './rain'
import * as T from 'three'
import {Coast} from '../scenery/shore'
import {port} from '../scenery/port'
import {hachijoLandmarks} from '../scenery/hachijo'
import {radioMast} from '../scenery/mast'
import {airfields} from '../scenery/airfields'
import type {Site} from '../scenery/site'
import {ObstaclesGrid} from '../world/obstacles'
import {Environment} from './environment'
import {islandAt,Terrain} from '../world/terrain'
import type {Weather} from '../sim/weather'
import {Cover} from '../world/cover'
import {Vegetation} from '../scenery/foliage'
import {communities} from '../scenery/communities'
import {Fittings} from '../scenery/fittings'
import {Town} from '../scenery/towns'
import {readCity} from '../world/city'
import {Surfaces} from './surfaces'
import {Land} from './land'
import {Sea} from './sea'
import {Sky} from './sky'
import {Atmosphere} from './atmosphere'

export class World {
  readonly renderer:T.WebGLRenderer
  readonly scene=new T.Scene()
  readonly camera=new T.PerspectiveCamera(52,1,.22,157000)
  readonly atmo=new Atmosphere()
  readonly environment=new Environment(this.atmo)
  readonly sky=new Sky(this.atmo)
  readonly rain=new Rain(this.atmo)
  readonly islands:{aoga:Land,hachi:Land}
  readonly surfaces=new Surfaces()
  readonly sea:Sea
  readonly sunlight=new T.DirectionalLight()
  readonly ambient=new T.HemisphereLight(0xcdeaff,0x556e77)
  readonly obstacles=new ObstaclesGrid()
  readonly traffic=new MaritimeTraffic(this.obstacles)
  readonly ships=new Seascape(this.traffic)
  private airfields!:ReturnType<typeof airfields>
  sites:Site[]=[]
  towns:Town[]=[]
  lamps?:T.Points
  fittings?:Fittings
  vegetation?:Vegetation
  coast?:Coast
  quality=1
  constructor(canvas:HTMLCanvasElement,readonly terrain:Terrain) {
    const r=this.renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,
      powerPreference:'high-performance',logarithmicDepthBuffer:true})
    r.autoClear=false
    r.shadowMap.enabled=true
    r.shadowMap.type=T.PCFShadowMap
    this.sunlight.castShadow=true
    this.sunlight.shadow.mapSize.set(1024,1024)
    Object.assign(this.sunlight.shadow.camera,{left:-9,right:9,bottom:-9,top:9,near:.2,far:40})
    this.sunlight.shadow.camera.updateProjectionMatrix()
    this.sunlight.shadow.normalBias=.012
    this.sunlight.shadow.bias=-.00009
    r.info.autoReset=false
    const a=new Land(terrain.aoga,this.atmo,this.sky,this.surfaces)
    const b=new Land(terrain.hachi,this.atmo,this.sky,this.surfaces)
    this.islands={aoga:a,hachi:b}
    this.sea=new Sea(this.atmo,this.sky,a)
    this.sea.mesh.material.uniforms.uFerry={value:this.traffic.ferry.wake}
    this.sea.mesh.material.uniforms.uFishing={value:this.traffic.boat.wake}
    this.scene.add(this.sky.screen,this.ships.group,a.mesh,b.mesh,this.sea.mesh,this.rain.mesh,this.sunlight,this.sunlight.target,this.ambient)
    this.resize()
  }
  async load(progress?:(done:number,total:number)=>void){
    let done=0,total=0
    const track=<T>(task:Promise<T>)=>{
      total++
      return task.then(result=>{
        progress?.(++done,total)
        return result
      })
    }
    // Register every request before awaiting any of them. Each cover waits
    // for its own city, and the detailed map waits for its fallback.
    const cities=[this.terrain.aoga,this.terrain.hachi].map(field=>{
      const city=track(readCity(field,this.obstacles))
      const cover=track(city.then(buildings=>Cover.load(field,buildings)))
      return Promise.all([city,cover]).then(([city,cover])=>({city,cover}))
    })
    const overview=track(this.islands.aoga.texture(false))
    const assets=Promise.all([
      Promise.all(cities),track(this.surfaces.load()),track(this.sea.load()),
      track(overview.then(()=>this.islands.aoga.texture(true))),
      track(this.islands.hachi.texture(false)),
    ])
    progress?.(0,total)
    const [islands]=await assets
    const buildings=islands.map(i=>i.city),covers=islands.map(i=>i.cover)
    for(const cover of covers)this.islands[cover.field.spec.id].mesh.material.uniforms.uBiomes.value=cover.texture
    this.coast=new Coast(this)
    this.scene.add(this.coast.group)
    this.vegetation=new Vegetation(this,covers)
    this.scene.add(this.vegetation.group)
    this.towns=buildings.map(city=>new Town(this,city))
    const shade=this.atmo.shadows
    for(const town of this.towns){
      this.scene.add(town.group)
      shade.capture(town.group)
    }
    this.lamps=nightLights(this,buildings)
    this.scene.add(this.lamps)
    this.fittings=new Fittings(this,buildings)
    this.scene.add(this.fittings.group)
    this.airfields=airfields(this)
    this.sites=[this.airfields.heliport,this.airfields.airport,radioMast(this),port(this),...communities(this),...hachijoLandmarks(this)]
    for(const s of this.sites){
      this.scene.add(s.root)
      shade.capture(s.fixed)
      shade.capture(s.structures)
      for(const item of s.root.children)if(item instanceof T.InstancedMesh)shade.capture(item)
      shade.receive(s.root)
    }
  }
  restore(){
    // Render targets have lost their contents even when the camera hasn't moved.
    this.environment.invalidate()
    this.atmo.shadows.invalidate()
    this.sky.invalidate()
    this.renderer.info.autoReset=false
  }
  resize(){
    const w=Math.max(1,window.innerWidth),h=Math.max(1,window.innerHeight)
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
    this.ships.update(weather,cam.position)
    this.environment.update(r,this.scene,weather)
    this.vegetation?.update(cam,this.quality)
    this.atmo.shadows.update(r,cam,this.terrain,weather,this.quality)
    this.sky.render(r,cam,this.quality)
    this.sunlight.target.position.copy(body)
    const afterDark=weather.sun.y<0
    const moon=T.MathUtils.smoothstep(-weather.sun.y,0,.33)*(.336-.193*weather.rainfall)
    this.sunlight.position.copy(weather.sun).multiplyScalar(afterDark?-20:20).add(body)
    this.sunlight.intensity=moon+T.MathUtils.smoothstep(weather.sun.y,0,.045)*weather.daylight*(2.48-weather.rainfall*1.95)
    if(afterDark)this.sunlight.color.setRGB(.524,.715,1)
    else this.sunlight.color.setRGB(1,1-weather.lowSun*.58,1-weather.lowSun*.85)
    if(this.lamps)this.lamps.visible=weather.daylight<.89
    const apron=1-T.MathUtils.smoothstep(body.distanceToSquared(this.airfields.airport.center),120*120,360*360)
    const pad=1-T.MathUtils.smoothstep(body.distanceToSquared(this.airfields.heliport.center),30*30,90*90)
    this.ambient.intensity=.202+weather.daylight*1.076+(1-weather.daylight)*(.294*apron+.227*pad)
    islands.aoga.update(cam,this.quality)
    islands.hachi.update(cam,this.quality)
    this.sea.nearest(islands[islandAt(cam.position.z)],r,cam,this.quality)
    this.fittings?.update(cam,this.quality)
    this.rain.update(weather,cam.position,this.quality)
    this.coast?.update(cam,r.domElement.height)
    for(const city of this.towns)city.update(cam,this.quality,weather.range)
    for(const site of this.sites)site.update(cam,weather,r.domElement.height)
    r.render(this.scene,cam)
  }
}
