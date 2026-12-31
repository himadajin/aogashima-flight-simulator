import * as T from 'three'
import type {Terrain} from '../world/terrain'
import type {Weather} from '../sim/weather'
import glsl from './glsl/shade.glsl?raw'

/** Cache a static neighbourhood from the sun's perspective. The camera can
 * travel dozens of metres before this map needs to be refreshed. The animated
 * helicopter uses a separate high-resolution, body-centred light camera. */
export class Shadows {
  private readonly depth=new T.DepthTexture(1,1,T.UnsignedIntType)
  readonly uniforms={
    uLandingLamp:{value:new T.Vector4()},uBeacon:{value:new T.Vector4()},
    uForward:{value:new T.Vector3()},uNight:{value:0},
    uWheels:{value:[new T.Vector3(),new T.Vector3(),new T.Vector3()]},
    uTownShadow:{value:this.depth},uFromSun:{value:new T.Matrix4()},
    uSunRadius:{value:0},uShadowTap:{value:0},uShadowMix:{value:0}
  }
  private readonly stage=new T.Scene()
  private readonly camera=new T.OrthographicCamera(-212,212,212,-212,.5,1200)
  private readonly target=new T.WebGLRenderTarget(1,1,{format:T.RedFormat,depthTexture:this.depth})
  private readonly material=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false})
  private readonly sun=new T.Vector3()
  private readonly pos=new T.Vector3()
  private readonly last=new T.Vector3(0,-9999,0)
  private readonly updated=new Set<T.Material>()
  private size=0
  private revision=-1
  private readonly prepare:((center:T.Vector3)=>void)[]=[]
  addCaster(mesh:T.Mesh,refresh:(center:T.Vector3)=>void){
    this.stage.add(mesh)
    this.prepare.push(refresh)
  }
  invalidate(){
    this.size=0
    this.last.set(0,-9999,0)
  }
  constructor(){
    this.depth.compareFunction=T.LessEqualCompare
    this.depth.minFilter=this.depth.magFilter=T.LinearFilter
  }
  capture(root:T.Object3D){
    root.updateWorldMatrix(true,true)
    root.traverse(o=>{
      if(!(o instanceof T.Mesh))return
      // A single non-skinned draw variant per geometry keeps the depth pass cheap.
      const shadow=o instanceof T.InstancedMesh?o.clone(false):new T.Mesh(o.geometry)
      shadow.material=this.material
      shadow.matrixAutoUpdate=false
      shadow.matrix.copy(o.matrixWorld)
      this.stage.add(shadow)
    })
  }
  receive(root:T.Object3D){
    root.traverse(o=>{
      if(!(o instanceof T.Mesh)||!(o.material instanceof T.MeshStandardMaterial))return
      const mat=o.material
      if(this.updated.has(mat))return
      this.updated.add(mat)
      const old=mat.onBeforeCompile
      const key=mat.customProgramCacheKey()
      mat.customProgramCacheKey=()=>key+'-site-shadow'
      mat.onBeforeCompile=(shader,r)=>{
        old.call(mat,shader,r)
        Object.assign(shader.uniforms,this.uniforms)
        shader.vertexShader='varying vec3 shadowPoint;\n'+shader.vertexShader.replace(
          '#include <project_vertex>',`
          #include <project_vertex>
          vec4 pStatic=vec4(transformed,1.);
          #ifdef USE_INSTANCING
            pStatic=instanceMatrix*pStatic;
          #endif
          shadowPoint=(modelMatrix*pStatic).xyz;
        `)
        shader.fragmentShader=glsl+'\nvarying vec3 shadowPoint;\n'+shader.fragmentShader.replace(
          '#include <opaque_fragment>',`
          outgoingLight*=mix(.38,1.,siteShadow(shadowPoint));
          vec3 localLight=aircraftLight(shadowPoint)+airfieldLight(shadowPoint);
          outgoingLight+=diffuseColor.rgb*localLight*(.36+.79*uNight);
          outgoingLight*=wheelContact(shadowPoint);
          #include <opaque_fragment>
        `)
      }
    })
  }
  update(r:T.WebGLRenderer,cam:T.PerspectiveCamera,terrain:Terrain,w:Weather,q:number){
    const u=this.uniforms,p=cam.position
    if(!this.size){
      this.size=matchMedia('(any-pointer:coarse)').matches?768:1536
      this.target.setSize(this.size,this.size)
      this.target.depthTexture=this.depth
      r.initRenderTarget(this.target)
      u.uSunRadius.value=253/this.size/1200
      u.uShadowTap.value=1/this.size
    }
    u.uNight.value=1-T.MathUtils.smoothstep(w.daylight,.08,.88)
    const g=Math.max(0,terrain.height(p.x,p.z))
    const above=p.y-g
    u.uShadowMix.value=0
    if(w.sun.y<.026||above>675||q<.042||(p.z<-3600&&p.z>-63500))return
    const sunFactor=T.MathUtils.smoothstep(w.sun.y,.026,.12)*(1.-w.rainfall*.79)
    u.uShadowMix.value=sunFactor*(1.-T.MathUtils.smoothstep(above,353,675))
    cam.getWorldDirection(this.pos)
    this.pos.y=0
    this.pos.normalize().multiplyScalar(Math.min(94,52+above*.21)).add(p)
    this.pos.y=Math.max(0,terrain.height(this.pos.x,this.pos.z))
    const revision=terrain.aoga.relief.revision+terrain.hachi.relief.revision
    if(this.pos.distanceToSquared(this.last)<28*28&&w.sun.distanceToSquared(this.sun)<.000048&&revision===this.revision)return
    this.revision=revision
    for(const prepare of this.prepare)prepare(this.pos)
    this.last.copy(this.pos)
    this.sun.copy(w.sun)
    this.camera.position.copy(w.sun).multiplyScalar(600).add(this.pos)
    this.camera.lookAt(this.pos)
    this.camera.updateMatrixWorld()
    u.uFromSun.value.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse)
    const before=r.getRenderTarget()
    // The receivers compare ordinary depth, whichever kind the view uses.
    const {depth}=r.state.buffers,reversed=depth.getReversed()
    depth.setReversed(false)
    r.setRenderTarget(this.target)
    r.clearDepth()
    r.render(this.stage,this.camera)
    r.setRenderTarget(before)
    depth.setReversed(reversed)
  }
}
