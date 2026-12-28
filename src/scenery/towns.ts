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
            vec2 footprint=fwidth(uv)*vec2(.49,2.2);
            vec2 detail=1.-smoothstep(vec2(.017),vec2(.205),footprint);
            albedo*=.891+.26*grain-detail.x*.25*(1.-smoothstep(.008,.03,seam));
            albedo*=1.-.22*detail.y*(1.-smoothstep(.013,.047,bands));
          }
          spec=.29*pow(sat(dot(reflect(dir,n),uSun)),95.)*sunlight;
        }else{
          vec2 q=fract(vData.xy);
          vec2 k=floor(vData.xy);
          float w=n2(vec2(fract(vData.z)*547.78,191.)+k*4.1);
          bool door=vData.z>=1.&&k.x==0.&&k.y==.0;
          float occlusion=smoothstep(.0,.13,q.y)*(1.-smoothstep(.84,1.,q.y));
          float glazing=(1.-smoothstep(.26,.28,abs(q.x-.5)))*(1.-smoothstep(.20,.24,abs(q.y-.51)));
          if(d<620.){
            float rain=texture2D(uConcrete,vData.xy*vec2(.31,.037)).g;
            float trim=abs(fract(q.x*2.)-.5);
            albedo*=.77+.48*rain;
            albedo*=1.-.22*(1.-smoothstep(.012,.032,trim))*(1.-smoothstep(.016,.131,fwidth(vData.x)));
            float stains=texture2D(uConcrete,vData.xy*vec2(.87,1.229)).g;
            albedo*=.89+.321*stains;
          }
          albedo*=.79+.21*occlusion;
          if(q.y>.842&&vData.y>.0)albedo*=.75;
          if(vData.y<0.){
            albedo*=vec3(.54,.57,.61);
          }else if(door){
            float jamb=abs(q.x-.5);
            float trim=(1.-smoothstep(.201,.213,jamb))*(1.-smoothstep(.746,.759,q.y));
            float panel=(1.-smoothstep(.165,.178,jamb))*(1.-smoothstep(.702,.723,q.y));
            float glass=panel*step(.37,q.y)*step(jamb,.129)*step(q.y,.645);
            vec3 wood=mix(vec3(.154,.223,.243),vec3(.35,.198,.119),w);
            wood*=1.-.22*step(.952,fract(21.*q.x));
            albedo=mix(albedo,vec3(.183,.198,.207),trim);
            albedo=mix(albedo,wood,panel);
            albedo=mix(albedo,vec3(.107,.175,.222),glass);
            emit=.56*glass;
            albedo+=vec3(.47)*step(.99,1.-abs(q.x-.634))*step(.24,q.y)*step(q.y,.369);
          }else if(w>.118&&vData.z>=0.){
            vec3 r=reflect(dir,n);
            float frame=1.-smoothstep(.007,.021,abs(q.x-.5));
            float sill=1.-smoothstep(.006,.024,abs(q.y-.310));
            vec3 glass=mix(vec3(.04,.095,.125),skyBase(r)*.51,.51+.38*w);
            float blinds=smoothstep(.68,.84,w);
            glass=mix(glass,vec3(.41,.417,.41),blinds*(1.-frame));
            float lintel=max(abs(q.y-.51)/.22,abs(q.x-.5)/.273);
            float mullion=smoothstep(.764,.801,lintel);
            glass*=.67+.33*smoothstep(.31,.52,q.y);
            glass=mix(glass,vec3(.55,.584,.597),max(mullion,max(frame,sill))*fade);
            albedo*=1.-fade*.52*(1.-smoothstep(1.,1.25,lintel));
            albedo*=1.-fade*.28*step(abs(q.x-.5),.326)*step(.73,q.y)*step(q.y,.803);
            albedo=mix(albedo,glass,glazing);
            spec=glazing*pow(sat(dot(r,uSun)),143.)*1.86*sunlight;
            emit=glazing*(1.-mullion)*smoothstep(.38,.47,w)*(1.-frame*.88)*(.37+.49*w);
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
    const roof=b.paint||roofColors[Math.floor(rng()*roofColors.length)]
    const seed=rng()
    const w=length(points[0],points[1]),l=length(points[1],points[2])
    const pitched=points.length===4&&w>3&&l>3&&Math.max(w,l)<28&&b.height<10.9&&rng()<.86
    const peak=b.profile?b.profile[1]*.01:pitched?clamp(Math.min(w,l)*.16,.68,b.height*.269):0
    const eave=b.top-peak
    const storeyHeight=(eave-b.ground)/b.floors
    const below=(b.bottom-b.ground)/storeyHeight
    let entry=0
    for(let i=1;i<points.length;i++){
      if(length(points[i],points[(i+1)%points.length])>length(points[entry],points[(entry+1)%points.length]))entry=i
    }
    for(let i=0;i<points.length;i++){
      const left=points[i],right=points[(i+1)%points.length]
      const span=Math.max(1,Math.round(length(left,right)/3.5))
      const id=seed+(length(left,right)<1.52||b.height<2.48?-1:entry===i?1:0)
      const base=this.add(left,b.bottom,0,below,id,false,walls)
      this.add(left,eave,0,b.floors,id,false,walls)
      this.add(right,eave,span,b.floors,id,false,walls)
      this.add(right,b.bottom,span,below,id,false,walls)
      this.quad(base)
    }
    const a=points[entry],end=points[(entry+1)%points.length]
    const inv=1/Math.max(.01,length(a,end))
    const dx=(end[0]-a[0])*inv,dz=(end[1]-a[1])*inv
    const roofPoint=(p:GroundPoint,y:number)=>this.add(p,y,
      dx*(p[0]-b.x)+dz*(p[1]-b.z),dx*(p[1]-b.z)-dz*(p[0]-b.x),seed,true,roof)
    if(b.profile){
      // The measured ridge clips the original PLATEAU footprint. Fill the
      // ends above the last storey, then create a thin lip under the cladding.
      for(const [x,z,y,x1,z1,y1] of b.profile[2]){
        const a:GroundPoint=[x*.01,z*.01],c:GroundPoint=[x1*.01,z1*.01]
        const n=this.add(a,eave,0,0,seed,true,walls)
        this.add(a,b.top-y*.01,0,peak,seed,true,walls)
        this.add(c,b.top-y1*.01,length(a,c),peak,seed,true,walls)
        this.add(c,eave,length(a,c),0,seed,true,walls)
        this.quad(n)
      }
      for(const face of b.profile[3]){
        const off=this.vertices.length/3
        const outline:T.Vector2[]=[]
        for(let k=0;k<face.length;k+=3){
          const x=face[k]*.01,z=face[k+1]*.01
          outline.push(new T.Vector2(x,z))
          roofPoint([x,z],b.top-face[k+2]*.01)
        }
        for(const [a,c,d] of T.ShapeUtils.triangulateShape(outline,[]))this.indices.push(off+a,off+c,off+d)
        for(let k=0;k<outline.length;k++){
          const j=(k+1)%outline.length
          const a=outline[k],c=outline[j]
          const y=b.top-face[k*3+2]*.01,y1=b.top-face[j*3+2]*.01
          const lip=0x5e6160
          const n=this.add([a.x,a.y],y,0,0,seed,true,lip)
          this.add([a.x,a.y],y-.151,0,.15,seed,true,lip)
          this.add([c.x,c.y],y1-.151,1,.15,seed,true,lip)
          this.add([c.x,c.y],y1,1,0,seed,true,lip)
          this.quad(n)
        }
      }
    }else if(pitched){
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
