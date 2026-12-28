import * as T from 'three'
import type {World} from '../graphics/world'
import type {Building} from '../world/city'
import {random} from '../graphics/atmosphere'

/** Preserve a few warm sources when lit windows are smaller than a pixel.
 * Everything remains depth tested against the actual island silhouette. */
export function nightLights(w:World,cities:Building[][]){
  const positions:number[]=[],seeds:number[]=[]
  const rng=random(21439841)
  for(const blocks of cities)for(const b of blocks){
    if(b.height<2.6||rng()<.18)continue
    const ring=b.corners
    const area=ring.reduce((a,p,i)=>{
      const q=ring[(i+1)%ring.length]
      return a+p[0]*q[1]-p[1]*q[0]
    },0)
    for(let j=0;j<ring.length;j++){
      const a=ring[j],c=ring[(j+1)%ring.length]
      const x=c[0]-a[0],z=c[1]-a[1],width=Math.hypot(x,z)
      if(width<4||rng()<.41)continue
      const count=Math.ceil(width/17)
      for(let k=0;k<count;k++){
        const u=(k+.27+.38*rng())/count
        const offset=(area>0?1:-1)*.242/width
        const floor=Math.floor(rng()*b.floors)
        positions.push(a[0]+u*x+z*offset,b.ground+(floor+.52)*(b.height-b.rise)/b.floors,a[1]+z*u-x*offset)
        seeds.push(rng(),rng())
      }
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('seed',new T.Float32BufferAttribute(seeds,2))
  const mat=new T.ShaderMaterial({
    uniforms:{...w.atmo.uniforms,...w.sky.uniforms},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform vec3 uEye;
      uniform float uRange,uNight,uRain,uEarth,uCover,uBase,uDepth;
      uniform vec2 uPixels;
      attribute vec2 seed;
      varying vec3 vColor;
      void main(){
        vec3 d=position-uEye;
        float dist=length(d);
        d.y-=dot(d.xz,d.xz)*uEarth;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*d,1.);
        #include <logdepthbuf_vertex>
        float above=smoothstep(uBase,uBase+uDepth*.67,uEye.y);
        float transmission=exp(-dist*2.28/uRange)*(1.-above*smoothstep(.3,.96,uCover));
        float power=uNight*transmission*smoothstep(38.,230.,dist)*(1.-smoothstep(9200.,23100.,dist));
        float glow=mix(.51,.99,seed.x)*(1.+.51*uRain);
        gl_PointSize=clamp(uPixels.y*.007+4600./max(50.,dist),4.,21.)*glow;
        vColor=mix(vec3(1.,.545,.216),vec3(.626,.837,1.),smoothstep(.75,.94,seed.y))*
          power*mix(.36,1.32,seed.x);
      }
    `,
    fragmentShader:`
      #include <logdepthbuf_pars_fragment>
      varying vec3 vColor;
      void main(){
        #include <logdepthbuf_fragment>
        vec2 p=gl_PointCoord-.5;
        float r=dot(p,p);
        gl_FragColor=vec4(vColor,.166*exp(-r*20.)+.91*exp(-r*242.));
      }
    `
  })
  const mesh=new T.Points(geo,mat)
  mesh.renderOrder=5
  return mesh
}
