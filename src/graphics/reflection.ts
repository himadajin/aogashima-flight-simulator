import * as T from 'three'
import common from './glsl/common.glsl?raw'
import {gridPatch,type Land} from './land'

/** One reduced-resolution draw of the currently visible terrain patches, mirrored
 * about sea level. The main pass distorts this image with the wave slopes. */
export class Reflection {
  private readonly map=new T.WebGLRenderTarget(4,4,{minFilter:T.LinearFilter})
  private readonly geometry=new Map<Land,T.Mesh<T.InstancedBufferGeometry>>()
  readonly uniforms={
    uMirror:{value:this.map.texture},uMirrorWeight:{value:0},uFocal:{value:new T.Vector2()}
  }
  private readonly previousColor=new T.Color()
  private stage(land:Land){
    let mesh=this.geometry.get(land)
    if(mesh){
      mesh.geometry.instanceCount=land.mesh.geometry.instanceCount
      return mesh
    }
    const material=new T.ShaderMaterial({
      uniforms:land.mesh.material.uniforms,side:T.DoubleSide,
      vertexShader:common+`
        uniform sampler2D uHeight;
        uniform vec4 uRect;
        attribute vec4 patchLoc;
        varying vec3 vWorld;
        varying vec2 vUv;
        void main(){
          vec2 p=patchLoc.xy+position.xz*patchLoc.z;
          vUv=(p-uRect.xy)/uRect.zw;
          float h=(dot(texture2D(uHeight,vUv).rg,vec2(256.,1.))*255.-32768.)/32.;
          vWorld=vec3(p.x,h+position.y*patchLoc.w,p.y);
          vec3 ray=vec3(p.x,-vWorld.y,p.y)-uEye;
          ray.y-=dot(ray.xz,ray.xz)*uEarth;
          gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
          gl_Position.xy*=.883;
        }`,
      fragmentShader:common+`
        uniform sampler2D uColor;
        varying vec3 vWorld;
        varying vec2 vUv;
        void main(){
          if(vWorld.y<-.04)discard;
          vec3 albedo=texture2D(uColor,vUv).rgb;
          vec3 dir=vWorld-uEye;
          float light=sunPatch(vWorld)*(.52+.36*uDay);
          vec3 color=min(vec3(.38),albedo)*vec3(.68,.82,.79)*light*(.17+.83*uDay);
          color=haze(color,normalize(dir),length(dir),vWorld.y);
          gl_FragColor=vec4(color,1.);
        }`
    })
    // Ripple distortion hides sub-metre features. Share the same patch stream
    // but sample every fourth vertex to avoid drawing the full island twice.
    const {g}=gridPatch(8,land.patches)
    g.instanceCount=land.mesh.geometry.instanceCount
    mesh=new T.Mesh(g,material)
    mesh.frustumCulled=false
    this.geometry.set(land,mesh)
    return mesh
  }
  render(r:T.WebGLRenderer,cam:T.PerspectiveCamera,land:Land,q:number){
    const u=this.uniforms
    u.uFocal.value.set(cam.projectionMatrix.elements[0],cam.projectionMatrix.elements[5])
    const p=cam.position,s=land.field.spec
    const d=Math.max(s.x-p.x,s.z-p.z,p.x-s.x-s.cols*s.step,p.z-s.z-s.rows*s.step)
    const strength=(1-T.MathUtils.smoothstep(p.y,168,490))*(1-T.MathUtils.smoothstep(d,1700,5400))
    if(!land.mesh.visible||strength<.005||q<.255||p.y<0){
      u.uMirrorWeight.value=0
      return
    }
    u.uMirrorWeight.value=strength*.934
    const w=q>.69?512:320
    this.map.setSize(w,Math.min(620,Math.ceil(w/cam.aspect)))
    const a=r.getClearAlpha()
    r.getClearColor(this.previousColor)
    r.setRenderTarget(this.map)
    r.setClearColor(0x000000,0)
    r.clear()
    r.render(this.stage(land),cam)
    r.setRenderTarget(null)
    r.setClearColor(this.previousColor,a)
  }
}
