import * as T from 'three'
import {random,type Atmosphere} from './atmosphere'
import type {Weather} from '../sim/weather'

/** A repeating volume of wind-driven streaks, anchored in the moving air.
 * Motion blur follows the observer's actual velocity, including a ground
 * camera at rest. No streak is drawn between an interior camera and its glass. */
export class Rain {
  readonly mesh:T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>
  private readonly velocity=new T.Vector3()
  private readonly previous=new T.Vector3()
  private last=-1
  constructor(atmo:Atmosphere){
    const rng=random(236410)
    const geo=new T.InstancedBufferGeometry()
    const count=9600
    const data=new Float32Array(count*4)
    for(let i=0;i<data.length;i++)data[i]=rng()
    geo.setAttribute('drop',new T.InstancedBufferAttribute(data,4))
    geo.setIndex([0,1,2,2,3,0])
    geo.setAttribute('position',new T.Float32BufferAttribute([-1,0,0,1,0,0,1,1,0,-1,1,0],3))
    const mat=new T.ShaderMaterial({
      uniforms:{...atmo.uniforms,uObserver:{value:this.velocity}},
      transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
      vertexShader:`
        #include <common>
        #include <logdepthbuf_pars_vertex>
        uniform vec3 uEye,uObserver,uSun;
        uniform vec2 uWind,uWeatherOffset;
        uniform vec4 uRotor;
        uniform float uDay,uRain,uTime;
        attribute vec4 drop;
        varying vec4 vColor;
        varying vec2 vLine;
        void main(){
          float size=22.+drop.w*27.;
          float fall=6.+4.*drop.w;
          vec3 time=vec3(uWeatherOffset.x,-uTime*fall,uWeatherOffset.y);
          vec3 center=(fract(drop.xyz+(time-uEye)/size)-.5)*size;
          float dist=length(center);
          vec3 velocity=vec3(uWind.x,-fall,uWind.y)-uObserver;
          vec3 arm=center+(uEye-uRotor.xyz);
          float wash=uRotor.w*(1.-smoothstep(6.,17.,length(arm.xz)))*(1.-smoothstep(-1.,3.,arm.y));
          velocity+=wash*vec3(arm.x*.51,-12.,arm.z*.51);
          vec3 view=mat3(viewMatrix)*center;
          vec3 streak=mat3(viewMatrix)*velocity*(.012+.006*drop.w);
          vec2 width=normalize(vec2(-streak.y,streak.x)+.00001);
          float r=(.0029+dist*.00106)*(.77+.53*drop.w);
          view+=streak*(position.y-.5);
          view.xy+=width*position.x*r;
          gl_Position=projectionMatrix*vec4(view,1.);
          #include <logdepthbuf_vertex>
          float fade=smoothstep(2.11,4.1,dist)*(1.-smoothstep(.29,.515,dist/size));
          float bright=pow(max(.0,dot(normalize(center),uSun)),21.);
          vColor=vec4(vec3(.719,.809,.876)*(.296+.71*uDay)+bright*.22,
            fade*(.34+.26*drop.w)*sqrt(uRain)*(.27+.73*uDay));
          vLine=position.xy;
        }
      `,
      fragmentShader:`
        #include <logdepthbuf_pars_fragment>
        varying vec4 vColor;
        varying vec2 vLine;
        void main(){
          #include <logdepthbuf_fragment>
          float alpha=(1.-abs(vLine.x))*(1.-abs(2.*vLine.y-1.));
          gl_FragColor=vec4(vColor.rgb,vColor.a*alpha);
        }
      `
    })
    this.mesh=new T.Mesh(geo,mat)
    this.mesh.frustumCulled=false
    this.mesh.renderOrder=7
  }
  update(w:Weather,position:T.Vector3,q:number){
    const dt=w.elapsed-this.last
    if(dt>0){
      if(this.last<0||dt>.18||this.previous.distanceToSquared(position)>dt*dt*210**2)this.velocity.set(0,0,0)
      else this.velocity.subVectors(position,this.previous).divideScalar(dt)
    }
    this.last=w.elapsed
    this.previous.copy(position)
    this.mesh.visible=w.rainfall>.042
    this.mesh.geometry.instanceCount=Math.round((3700+5900*q)*w.rainfall)
  }
}
