import * as T from 'three'
import type {Flight} from '../sim/flight'
import type {Atmosphere} from '../graphics/atmosphere'
import type {Frame} from '../graphics/frame'
import {skin} from './fuselage'
import {loft} from './parts'
import drops from '../graphics/glsl/drops.glsl?raw'

/** Render the curved glass over the finished view. The instrument panel, seats,
 * pillars and window reveals mask it, through the alpha of the frame or, without
 * one, through the existing depth buffer. */
export class WetGlass {
  private readonly panes=new T.Group()
  private readonly inverse=new T.Quaternion()
  private readonly size=new T.Vector2()
  private readonly outside={value:null as T.Texture|null}
  private readonly frontSlide={value:new T.Vector2()}
  private readonly sideSlide={value:new T.Vector2()}
  private copy?:T.FramebufferTexture
  private last=-1
  private readonly speed={value:0}
  private readonly gravity={value:new T.Vector3()}
  constructor(private readonly atmo:Atmosphere,private readonly frame?:Frame){
    const material=new T.ShaderMaterial({
      side:T.BackSide,depthWrite:false,depthTest:!frame,
      defines:frame?{MASKED:''}:{},
      uniforms:{...atmo.uniforms,uOutside:this.outside,uResolution:{value:this.size},
        uSpeed:this.speed,uGravity:this.gravity,uFrontSlide:this.frontSlide,uSideSlide:this.sideSlide},
      vertexShader:`
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec3 vLocal;
        void main(){
          vLocal=position;
          vec4 p=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*p;
          #include <logdepthbuf_vertex>
        }
      `,fragmentShader:drops
    })
    for(const side of [-1,1] as const)this.panes.add(new T.Mesh(loft(skin,side,40,5),material))
    if(!frame)return
    // Clear the alpha and leave the colour as it is.
    const mask=new T.MeshBasicMaterial({
      side:T.BackSide,depthWrite:false,transparent:true,blending:T.CustomBlending,
      blendSrc:T.ZeroFactor,blendDst:T.OneFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.ZeroFactor
    })
    for(const pane of this.panes.children as T.Mesh[]){
      const mesh=new T.Mesh(pane.geometry,mask)
      mesh.renderOrder=1e6
      frame.glass.add(mesh)
    }
  }
  draw(renderer:T.WebGLRenderer,cam:T.PerspectiveCamera,body:T.Group,flight:Flight){
    if(!this.atmo.wetsGlass)return
    renderer.getDrawingBufferSize(this.size)
    const {x:w,y:h}=this.size
    this.panes.position.copy(body.position)
    this.panes.quaternion.copy(body.quaternion)
    this.inverse.copy(body.quaternion).invert()
    this.gravity.value.set(0,-1,0).applyQuaternion(this.inverse)
    this.speed.value=flight.airspeed
    const now=this.atmo.uniforms.uTime.value
    const dt=T.MathUtils.clamp(now-this.last,0,.14)
    const speed=T.MathUtils.smoothstep(flight.airspeed,1,67)
    const g=this.gravity.value
    this.frontSlide.value.x+=(g.x-.018)*dt*.058
    this.frontSlide.value.y+=(g.y*.066+.153*speed)*dt
    this.sideSlide.value.x+=(g.z*.053+.19*speed)*dt
    this.sideSlide.value.y+=g.y*dt*.061
    this.last=now
    if(!this.atmo.showsDrops)return
    if(this.frame){
      // The finished view is already a texture, and a copy of it on the canvas.
      this.outside.value=this.frame.target.texture
      renderer.render(this.panes,cam)
      return
    }
    let copy=this.copy
    if(!copy||copy.image.width!==w||copy.image.height!==h){
      copy?.dispose()
      copy=this.copy=new T.FramebufferTexture(w,h)
      copy.minFilter=copy.magFilter=T.LinearFilter
      this.outside.value=copy
    }
    renderer.copyFramebufferToTexture(copy)
    renderer.render(this.panes,cam)
  }
}
