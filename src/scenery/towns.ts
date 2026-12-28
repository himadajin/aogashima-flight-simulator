import * as T from 'three'
import {random} from '../graphics/atmosphere'
import common from '../graphics/glsl/common.glsl?raw'
import shade from '../graphics/glsl/shade.glsl?raw'
import clouds from '../graphics/glsl/cloud-layer.glsl?raw'
import type {World} from '../graphics/world'
import type {Building} from '../world/city'
import type {GroundPoint} from '../world/obstacles'
import {clamp} from '../sim/weather'

const SIDE=512
const wallColors=[0xd0cbbc,0xb1b1aa,0x939e9b,0xbdcacc,0xddded9,0xe5d8bf,0xbcb5a5,0x967666,0x7d979a,0xbbbaa7]
const roofColors=[0x565e64,0x627e8f,0x668788,0x9b6959,0x6e6f78,0x4a5561,0x70828b,0x476587,0x929497,0x8c6a57]
const center=(a:GroundPoint,b:GroundPoint):GroundPoint=>[(a[0]+b[0])*.5,(a[1]+b[1])*.5]
const length=(a:GroundPoint,b:GroundPoint)=>Math.hypot(a[0]-b[0],a[1]-b[1])

function shader(world:World){
  return new T.ShaderMaterial({
    uniforms:{...world.atmo.uniforms,...world.sky.uniforms,...world.surfaces.maps},
    side:T.DoubleSide,
    vertexShader:common+`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vWorld,vPaint;
      varying vec4 vData;
      attribute vec4 meta;
      attribute vec3 paint;
      void main(){
        vWorld=position;
        vPaint=paint;
        vData=meta;
        vec3 p=position-uEye;
        p.y-=dot(p.xz,p.xz)*uEarth;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*p,1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader:common+shade+clouds+`
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uConcrete;
      varying vec3 vWorld,vPaint;
      varying vec4 vData;
      void main(){
        #include <logdepthbuf_fragment>
        vec3 ray=vWorld-uEye;
        float d=length(ray);
        vec3 dir=ray/d;
        vec3 n=normalize(cross(dFdx(ray),dFdy(ray)));
        float fade=1.-smoothstep(230.,950.,d);
        vec3 albedo=vPaint;
        float sunlight=clamp(dot(n,uSun),0.,1.)*sunPatch(vWorld)*siteShadow(vWorld)*(1.-overcast()*.82);
        float emit=0.;
        float spec=0.;
        vec3 litWindow=vec3(1.,.734,.39);
        if(vData.w>0.5){
          if(d<680.){
            vec2 uv=vData.xy;
            float seam=abs(fract(uv.x*.49)-.5);
            float grain=texture2D(uConcrete,uv*.093).g;
            float bands=abs(fract(uv.y*2.2)-.5);
            albedo*=.92+.27*grain-fade*.29*(1.-smoothstep(.008,.028,seam));
            albedo*=1.-.21*fade*(1.-smoothstep(.012,.044,bands));
          }
          spec=.29*pow(sat(dot(reflect(dir,n),uSun)),95.)*sunlight;
        }else{
          vec2 q=fract(vData.xy);
          vec2 k=floor(vData.xy);
          float w=n2(vec2(vData.z*547.78,191.)+k*4.1);
          float occlusion=smoothstep(.0,.13,q.y)*(1.-smoothstep(.84,1.,q.y));
          float glazing=(1.-smoothstep(.26,.28,abs(q.x-.5)))*(1.-smoothstep(.20,.24,abs(q.y-.51)));
          if(d<620.){
            float rain=texture2D(uConcrete,vData.xy*vec2(.31,.037)).g;
            float trim=abs(fract(q.x*2.)-.5);
            albedo*=.77+.48*rain;
            albedo*=.75+.25*smoothstep(.014,.037,trim);
          }
          albedo*=.79+.21*occlusion;
          if(q.y>.842&&vData.y>.0)albedo*=.75;
          if(vData.y<0.){
            albedo*=vec3(.54,.57,.61);
          }else if(w>.118){
            vec3 r=reflect(dir,n);
            float frame=1.-smoothstep(.007,.021,abs(q.x-.5));
            float sill=1.-smoothstep(.006,.024,abs(q.y-.310));
            vec3 glass=mix(vec3(.04,.095,.125),skyBase(r)*.51,.51+.38*w);
            float blinds=smoothstep(.68,.84,w);
            glass=mix(glass,vec3(.41,.417,.41),blinds*(1.-frame));
            glass=mix(glass,vec3(.69),max(frame,sill)*fade);
            albedo=mix(albedo,glass,glazing);
            spec=glazing*pow(sat(dot(r,uSun)),143.)*1.86*sunlight;
            emit=glazing*smoothstep(.38,.47,w)*(1.-frame*.88)*(.37+.49*w);
            litWindow=mix(litWindow,vec3(.667,.874,1.),smoothstep(.68,.96,w));
          }
        }
        float daylight=mix(.125,1.,max(uDay,uLow*.67));
        vec3 ambient=vec3(.61,.682,.775)*(.747+.253*n.y);
        vec3 col=daylight*(albedo*(ambient+sunlight*sunRGB()*.72)+spec*sunRGB());
        col+=litWindow*(1.-smoothstep(.12,.78,uDay))*emit;
        col=haze(col,dir,d,vWorld.y);
        gl_FragColor=vec4(applyClouds(col,dir,d),1.);
      }`
  })
}

class Block {
  vertices:number[]=[]
  data:number[]=[]
  colors:number[]=[]
  indices:number[]=[]
  add(p:GroundPoint,height:number,u:number,v:number,seed:number,roof:boolean,color:number){
    this.vertices.push(p[0],height,p[1])
    this.data.push(u,v,seed,Number(roof))
    this.colors.push((color>>16)&255,(color>>8)&255,color&255)
    return this.vertices.length/3-1
  }
  quad(n:number){
    this.indices.push(n,n+1,n+2,n,n+2,n+3)
  }
  building(b:Building){
    const rng=random(58971*b.id+2801703)
    const points=b.corners
    const walls=wallColors[Math.floor(rng()*wallColors.length)]
    const roof=roofColors[Math.floor(rng()*roofColors.length)]
    const seed=rng()
    const w=length(points[0],points[1]),l=length(points[1],points[2])
    const pitched=points.length===4&&w>3&&l>3&&Math.max(w,l)<28&&b.height<10.9&&rng()<.86
    const peak=pitched?clamp(Math.min(w,l)*.16,.68,b.height*.269):0
    const eave=b.top-peak
    const storeyHeight=(eave-b.ground)/b.floors
    const below=(b.bottom-b.ground)/storeyHeight
    for(let i=0;i<points.length;i++){
      const left=points[i],right=points[(i+1)%points.length]
      const span=Math.max(1,Math.round(length(left,right)/3.5))
      const base=this.add(left,b.bottom,0,below,seed,false,walls)
      this.add(left,eave,0,b.floors,seed,false,walls)
      this.add(right,eave,span,b.floors,seed,false,walls)
      this.add(right,b.bottom,span,below,seed,false,walls)
      this.quad(base)
    }
    const roofPoint=(p:GroundPoint,y:number)=>this.add(p,y,p[0]-b.x,p[1]-b.z,seed,true,roof)
    if(pitched){
      const a=w>l?1:0
      const [p,q,r,s]=[points[a],points[a+1],points[a+2],points[(a+3)%4]]
      const first=center(p,q),second=center(r,s)
      let i=roofPoint(p,eave)
      roofPoint(first,b.top);roofPoint(second,b.top);roofPoint(s,eave)
      this.quad(i)
      i=roofPoint(q,eave)
      roofPoint(first,b.top);roofPoint(second,b.top);roofPoint(r,eave)
      this.quad(i)
      this.indices.push(i-4,i,i+1,i-1,i+2,i+3)
    }else{
      const tris=T.ShapeUtils.triangulateShape(points.map(pt=>new T.Vector2(...pt)),[])
      const off=this.vertices.length/3
      for(const c of points)roofPoint(c,b.top)
      for(const face of tris)this.indices.push(face[0]+off,face[1]+off,face[2]+off)
    }
  }
  mesh(mat:T.Material){
    const g=new T.BufferGeometry()
    g.setIndex(this.indices)
    g.setAttribute('position',new T.Float32BufferAttribute(this.vertices,3))
    g.setAttribute('meta',new T.Float32BufferAttribute(this.data,4))
    g.setAttribute('paint',new T.Uint8BufferAttribute(this.colors,3,true))
    g.computeBoundingSphere()
    return new T.Mesh(g,mat)
  }
}

export class Town {
  readonly group=new T.Group()
  private tiles:T.Mesh[]=[]
  constructor(w:World,buildings:Building[]){
    const cells=new Map<number,Block>()
    for(const b of buildings){
      const key=Math.floor(b.x/SIDE)+1024*Math.floor(b.z/SIDE)
      let block=cells.get(key)
      if(!block){block=new Block();cells.set(key,block)}
      block.building(b)
    }
    const mat=shader(w)
    for(const b of cells.values()){
      const object=b.mesh(mat)
      this.group.add(object)
      this.tiles.push(object)
    }
  }
  update(cam:T.PerspectiveCamera,q:number,visibility:number){
    const range=Math.min(visibility,3300+q*3600)
    for(const tile of this.tiles){
      const bounds=tile.geometry.boundingSphere!
      tile.visible=cam.position.distanceToSquared(bounds.center)<(range+bounds.radius)**2
    }
  }
}
