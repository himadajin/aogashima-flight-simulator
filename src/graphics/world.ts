import {MaritimeTraffic} from '../world/vessels'
import {Seascape} from '../scenery/traffic'
import {nightLights} from '../scenery/windows'
import {Frame,supportsReversedDepth} from './frame'
import {Rain} from './rain'
import * as T from 'three'
import {Coast} from '../scenery/shore'
import {port} from '../scenery/port'
import {hachijoLandmarks} from '../scenery/hachijo'
import {radioMast} from '../scenery/mast'
import {airport,heliport} from '../scenery/airfields'
import type {Site} from '../scenery/site'
import {ObstaclesGrid} from '../world/obstacles'
import {Environment} from './environment'
import {AIRPORT_ORIGIN,HELIPORT,islandAt,Terrain} from '../world/terrain'
import type {Weather} from '../sim/weather'
import {Cover} from '../world/cover'
import {Vegetation} from '../scenery/foliage'
import {communities} from '../scenery/communities'
import {Fittings} from '../scenery/fittings'
import {Town} from '../scenery/towns'
import {readCity,type Building} from '../world/city'
import {NATURAL,NEARBY,Surfaces} from './surfaces'
import {Land} from './land'
import {Sea} from './sea'
import {Sky} from './sky'
import {Atmosphere} from './atmosphere'

type Progress=(done:number,total:number)=>void
/** Count requests as they are registered, before awaiting any of them. */
function tracker(progress?:Progress){
  let done=0,total=0
  return <T>(task:Promise<T>)=>{
    total++
    return task.then(result=>{
      progress?.(++done,total)
      return result
    })
  }
}
/** Resolve after the next frame. A hidden tab draws none, so do not wait long. */
const nextFrame=()=>new Promise<void>(resolve=>{
  setTimeout(resolve,100)
  requestAnimationFrame(()=>setTimeout(resolve))
})
const apronCenter=new T.Vector3(AIRPORT_ORIGIN.x,AIRPORT_ORIGIN.y,AIRPORT_ORIGIN.z)
const padCenter=new T.Vector3(HELIPORT.x,HELIPORT.y,HELIPORT.z)

export class World {
  readonly renderer:T.WebGLRenderer
  /** Drawn before the canvas where reversed depth is available. */
  readonly frame?:Frame
  readonly scene=new T.Scene()
  readonly camera=new T.PerspectiveCamera(52,1,.22,157000)
  readonly atmo=new Atmosphere()
  readonly environment=new Environment(this.atmo)
  readonly sky=new Sky(this.atmo)
  readonly rain=new Rain(this.atmo)
  readonly islands:{aoga:Land,hachi?:Land}
  readonly surfaces=new Surfaces()
  readonly sea:Sea
  readonly sunlight=new T.DirectionalLight()
  readonly ambient=new T.HemisphereLight(0xcdeaff,0x556e77)
  readonly obstacles=new ObstaclesGrid()
  readonly traffic=new MaritimeTraffic(this.obstacles)
  readonly ships=new Seascape(this.traffic)
  /** Both islands are complete. Until then only the title can be drawn. */
  loaded=false
  private aogaCity:Building[]=[]
  private aogaCover!:Cover
  sites:Site[]=[]
  towns:Town[]=[]
  lamps?:T.Points
  fittings?:Fittings
  vegetation?:Vegetation
  coast?:Coast
  quality=1
  constructor(canvas:HTMLCanvasElement,readonly terrain:Terrain) {
    const reversed=supportsReversedDepth()
    if(reversed)this.scene.add((this.frame=new Frame()).finish)
    const r=this.renderer=new T.WebGLRenderer({canvas,antialias:!reversed,alpha:false,
      powerPreference:'high-performance',reversedDepthBuffer:reversed,logarithmicDepthBuffer:!reversed})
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
    this.islands={aoga:a}
    this.sea=new Sea(this.atmo,this.sky,a)
    this.sea.mesh.material.uniforms.uFerry={value:this.traffic.ferry.wake}
    this.sea.mesh.material.uniforms.uFishing={value:this.traffic.boat.wake}
    this.scene.add(this.sky.screen,this.ships.group,a.mesh,this.sea.mesh,this.rain.mesh,this.sunlight,this.sunlight.target,this.ambient)
    this.resize()
  }
  /** Load what the title shows: Aogashima from a distance and the sea. */
  async loadTitle(progress?:Progress){
    const track=tracker(progress)
    const {aoga}=this.islands,field=this.terrain.aoga
    const city=track(readCity(field,this.obstacles))
    const overview=track(aoga.texture(false))
    const [buildings,cover]=await Promise.all([
      city,track(Cover.load(field,city)),track(this.surfaces.load(NATURAL)),track(this.sea.load()),
      // The detailed map waits for its fallback.
      track(overview.then(()=>aoga.texture(true))),
    ])
    this.aogaCity=buildings
    this.aogaCover=cover
    aoga.mesh.material.uniforms.uBiomes.value=cover.texture
    this.addTown(buildings)
    this.lamps=nightLights(this,[buildings])
    this.scene.add(this.lamps)
  }
  /** Load everything else while the title is on screen. The scenery is built
   * between frames, or all at once as soon as someone is waiting for it. */
  async load(waiting:()=>boolean,progress?:Progress){
    const track=tracker(progress)
    const field=this.terrain.hachi
    const ground=track(field.load())
    const land=ground.then(async()=>{
      if(!waiting())await nextFrame()
      return new Land(field,this.atmo,this.sky,this.surfaces)
    })
    const city=track(readCity(field,this.obstacles,ground))
    const [hachi,buildings,cover]=await Promise.all([
      land,city,track(Cover.load(field,city)),track(this.surfaces.load(NEARBY)),
      track(land.then(land=>land.texture(false))),
    ])
    hachi.mesh.material.uniforms.uBiomes.value=cover.texture
    let started=performance.now(),frame=0
    for(const _ of this.furnish(hachi,buildings,cover)){
      // Spend no longer than the last frame took, however slow the device.
      const now=performance.now()
      if(waiting()||now-started<frame)continue
      await nextFrame()
      started=performance.now()
      frame=started-now
    }
    this.loaded=true
  }
  /** Start compiling the shaders that the first frame at an airfield needs.
   * The browser continues in the background, and a departure may overtake it. */
  prepare(){
    if(this.loaded)this.renderer.compile(this.scene,this.camera)
  }
  private *furnish(hachi:Land,buildings:Building[],cover:Cover){
    yield
    this.islands.hachi=hachi
    this.scene.add(hachi.mesh)
    yield
    this.addTown(buildings)
    yield
    // The first lamps are the same ones the title already shows.
    const cities=[this.aogaCity,buildings],lamps=nightLights(this,cities)
    if(this.lamps){
      this.scene.remove(this.lamps)
      this.lamps.geometry.dispose()
    }
    this.lamps=lamps
    this.scene.add(lamps)
    this.fittings=new Fittings(this,cities)
    this.scene.add(this.fittings.group)
    yield
    this.coast=new Coast(this)
    this.scene.add(this.coast.group)
    this.vegetation=new Vegetation(this,[this.aogaCover,cover])
    this.scene.add(this.vegetation.group)
    for(const build of [heliport,airport,radioMast,port,communities,hachijoLandmarks]){
      yield
      for(const site of [build(this)].flat())this.addSite(site)
    }
  }
  private addTown(buildings:Building[]){
    const town=new Town(this,buildings)
    this.towns.push(town)
    this.scene.add(town.group)
    this.atmo.shadows.capture(town.group)
  }
  private addSite(s:Site){
    const shade=this.atmo.shadows
    this.sites.push(s)
    this.scene.add(s.root)
    shade.capture(s.fixed)
    shade.capture(s.structures)
    for(const item of s.root.children)if(item instanceof T.InstancedMesh)shade.capture(item)
    shade.receive(s.root)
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
    const apron=1-T.MathUtils.smoothstep(body.distanceToSquared(apronCenter),120*120,360*360)
    const pad=1-T.MathUtils.smoothstep(body.distanceToSquared(padCenter),30*30,90*90)
    this.ambient.intensity=.202+weather.daylight*1.076+(1-weather.daylight)*(.294*apron+.227*pad)
    islands.aoga.update(cam,this.quality)
    islands.hachi?.update(cam,this.quality)
    this.sea.nearest(islands[islandAt(cam.position.z)]??islands.aoga,r,cam,this.quality)
    this.fittings?.update(cam,this.quality)
    this.rain.update(weather,cam.position,this.quality)
    this.coast?.update(cam,this.quality,r.domElement.height)
    for(const city of this.towns)city.update(cam,this.quality,weather.range)
    for(const site of this.sites)site.update(cam,weather,r.domElement.height)
    if(this.frame){
      this.frame.glass.visible=this.atmo.showsDrops
      this.frame.begin(r)
    }
    r.render(this.scene,cam)
    if(this.frame){
      // Keep it out of the environment maps.
      this.frame.glass.visible=false
      this.frame.present(r)
    }
  }
}
