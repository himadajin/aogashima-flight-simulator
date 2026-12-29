import * as T from 'three'
import type {Weather} from '../sim/weather'
import type {Atmosphere} from './atmosphere'
import common from './glsl/common.glsl?raw'

/** A compact sky reflection probe for painted metal, lenses, gears and wet surfaces. */
export class Environment {
  private readonly stage=new T.Scene()
  private readonly cube=new T.WebGLCubeRenderTarget(128,{type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  private readonly camera=new T.CubeCamera(.1,30,this.cube)
  private last=NaN
  invalidate(){this.last=NaN}
  private cover=0
  constructor(atmo:Atmosphere){
    const mat=new T.ShaderMaterial({
      side:T.BackSide,uniforms:atmo.uniforms,
      vertexShader:`varying vec3 vDir;
        void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:common+`
       varying vec3 vDir;
       void main(){
         vec3 d=normalize(vDir);
         float clouds=smoothstep(.72-uCover*.47,.88-uCover*.48,fbm(d.xz*5./max(.21,d.y)));
         vec3 c=skyBase(d);
         c=mix(c,vec3(1.)*uDay,clouds*.7);
         c=mix(mix(vec3(.026,.048,.071),vec3(.082,.253,.352),uDay),c,smoothstep(-.029,.019,d.y));
         c+=sunRGB()*uDay*3.*pow(max(0.,dot(d,uSun)),370.);
         gl_FragColor=vec4(c*c,1.);
       }`
    })
    this.stage.add(new T.Mesh(new T.BoxGeometry(2,2,2),mat))
  }
  update(renderer:T.WebGLRenderer,scene:T.Scene,w:Weather) {
    if(Math.abs(this.last-w.config.hour)<.11&&Math.abs(this.cover-w.cover)<.15)return
    this.camera.update(renderer,this.stage)
    this.last=w.config.hour
    this.cover=w.cover
    scene.environment=this.cube.texture
    scene.environmentIntensity=.62
  }
}
