import * as T from 'three'
import common from './glsl/common.glsl?raw'
import cloudShader from './glsl/sky.glsl?raw'
import type {Atmosphere} from './atmosphere'
const screenVertex=`
varying vec2 vUv;
void main(){
 vUv=uv;
 gl_Position=vec4(position.xy,1.,1.);
}
`

/** The costly volumetric layer can be scaled separately from the ground and cockpit. */
export class Sky {
  private target=new T.WebGLRenderTarget(640,360,{depthBuffer:false, minFilter:T.LinearFilter})
  private previous=this.target.clone()
  private readonly back=new T.Matrix3()
  private readonly temporal={
    uHistory:{value:this.previous.texture},uMemory:{value:0},uPhase:{value:0},uBack:{value:this.back}
  }
  private readonly last=new T.Vector3(0,-9999,0)
  private readonly prevSun=new T.Vector3()
  private readonly lastQuaternion=new T.Quaternion()
  private prevFov=0
  private readonly cloud:T.Mesh
  private readonly rotation=new T.Matrix3()
  private readonly scale=new T.Vector2()
  /** Full-screen copy of the clouds, drawn behind everything in the main scene. */
  readonly screen:T.Mesh
  readonly uniforms={uSky:{value:this.target.texture},uPixels:{value:new T.Vector2()}}
  invalidate(){this.prevFov=0}
  constructor(private atmosphere:Atmosphere){
    const geo=new T.PlaneGeometry(2,2)
    this.cloud=new T.Mesh(geo,new T.ShaderMaterial({
      uniforms:{...atmosphere.uniforms,...this.temporal,uRotation:{value:this.rotation},uScale:{value:this.scale}},
      vertexShader:screenVertex,fragmentShader:common+cloudShader,depthTest:false,depthWrite:false
    }))
    this.cloud.frustumCulled=false
    this.screen=new T.Mesh(geo,new T.ShaderMaterial({
      uniforms:this.uniforms,vertexShader:screenVertex,
      fragmentShader:`varying vec2 vUv; uniform sampler2D uSky;
       void main(){gl_FragColor=vec4(texture2D(uSky,vUv).rgb,1.);}`,
      depthTest:false,depthWrite:false
    }))
    this.screen.frustumCulled=false
    this.screen.renderOrder=-1
    // Clear here rather than before the scene, whose shadow pass comes first.
    // autoClear would also apply to the environment maps built during the scene.
    this.screen.onBeforeRender=renderer=>renderer.clear()
  }
  /** Update the cloud image. The main scene displays it after the other offscreen passes. */
  render(renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,quality:number) {
    renderer.getDrawingBufferSize(this.uniforms.uPixels.value)
    const {x:w,y:h}=this.uniforms.uPixels.value
    const targetWidth=Math.round(Math.min(w,400+quality*850))
    const first=this.target.width!==targetWidth||this.target.height!==Math.round(targetWidth*h/w)
    this.target.setSize(targetWidth,Math.round(targetWidth*h/w))
    this.previous.setSize(this.target.width,this.target.height)
    this.uniforms.uSky.value=this.target.texture
    this.temporal.uHistory.value=this.previous.texture
    const sun=this.atmosphere.uniforms.uSun.value
    const cut=first||Math.abs(camera.fov-this.prevFov)>.6||this.last.distanceTo(camera.position)>40||sun.distanceTo(this.prevSun)>.005
    this.temporal.uMemory.value=cut?0:Math.max(.48,.93-this.lastQuaternion.angleTo(camera.quaternion)*6)
    this.temporal.uPhase.value=(this.temporal.uPhase.value+.618033989)%1
    this.prevFov=camera.fov
    this.last.copy(camera.position)
    this.prevSun.copy(sun)
    this.lastQuaternion.copy(camera.quaternion)
    this.back.copy(this.rotation).transpose()
    this.scale.y=1/camera.projectionMatrix.elements[5]
    this.scale.x=1/camera.projectionMatrix.elements[0]
    this.rotation.setFromMatrix4(camera.matrixWorld)
    renderer.setRenderTarget(this.target)
    renderer.render(this.cloud,camera)
    renderer.setRenderTarget(null)
    const next=this.previous
    this.previous=this.target
    this.target=next
  }
}
