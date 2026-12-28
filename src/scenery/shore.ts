import * as T from 'three'
import type {HeightField} from '../world/terrain'
import {shore,type Breaker} from '../world/shore'
import type {World} from '../graphics/world'
import {random} from '../graphics/atmosphere'
import common from '../graphics/glsl/common.glsl?raw'
import clouds from '../graphics/glsl/cloud-layer.glsl?raw'

const rockVert=common+`
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 base;
  attribute vec4 stretch;
  varying vec3 vWorld;
  varying float vTone;
  varying float vExposure;
  void main(){
    float d=length(uEye-base.xyz);
    float fade=1.-smoothstep(380.+230.*uQuality,660.+510.*uQuality,d);
    vec3 scaled=position;
    float seed=stretch.z;
    float ridge=n3(scaled*2.17+seed*107.);
    scaled*=.823+.391*ridge;
    scaled.x+=.218*position.y;
    scaled.y=min(scaled.y,.71+.17*seed);
    scaled.xy*=stretch.xy;
    float c=cos(seed*31.),s=sin(seed*31.);
    scaled.xz=mat2(c,s,-s,c)*scaled.xz;
    vWorld=base.xyz+scaled*base.w*fade;
    vWorld.y-=(1.-fade)*base.w;
    vTone=stretch.w;
    vExposure=position.y*.46+.54;
    vec3 ray=vWorld-uEye;
    gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
    #include <logdepthbuf_vertex>
  }`
const rockFrag=common+clouds+`
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D uRock,uStrata;
  varying vec3 vWorld;
  varying float vTone,vExposure;
  void main(){
    #include <logdepthbuf_fragment>
    vec3 ray=vWorld-uEye;
    float d=length(ray);
    vec3 n=normalize(cross(dFdx(ray),dFdy(ray)));
    vec2 p=vWorld.xz+vec2(.46,.71)*vWorld.y;
    vec3 grain=texture2D(uRock,p*.36).rgb;
    vec3 detail=texture2D(uStrata,p*.112).rgb;
    float splash=.87+sin(uTime*1.33+vWorld.x*.216+vWorld.z*.209)*.42;
    float wet=1.-smoothstep(splash-.24,splash+.21,vWorld.y);
    float level=.72*grain.g+.31*detail.b;
    vec3 albedo=mix(vec3(.393,.456,.521),vec3(.92,.84,.76),vTone)*level;
    vec3 dir=ray/max(.001,d);
    float direct=sat(dot(n,uSun))*sunPatch(vWorld)*(1.-overcast()*.64);
    vec3 sky=vec3(.52,.65,.798)*(.52+.48*n.y);
    vec3 reflected=skyBase(reflect(dir,n));
    vec3 c=albedo*(.32+vExposure*.71)*(sky+sunRGB()*direct*.91);
    c=mix(c,c*.38+reflected*.139,wet);
    c+=sunRGB()*wet*pow(sat(dot(reflect(dir,n),uSun)),82.)*.89*direct;
    c*=.13+.87*uDay;
    gl_FragColor=vec4(applyClouds(haze(c,dir,d,vWorld.y),dir,d),1.);
  }`

const mistVert=common+`
  #include <common>
  #include <logdepthbuf_pars_vertex>
  uniform float uViewHeight;
  attribute vec4 seed;
  varying vec4 vapor;
  varying vec3 vTint;
  void main(){
    float time=seed.z;
    float dist=length(position-uEye);
    float wind=length(uWind);
    float age=fract(uTime*(.168+.074*seed.w)+time);
    float strength=seed.w;
    float size=1.,alpha=.0;
    vec3 center=position;
    if(seed.w<.0){
      // Geothermal steam. Rising motion gives way to wind drift and diffusion.
      float age=fract(uTime*(.048+.034*fract(seed.z*4.7))+time);
      float duration=age*(.72-seed.w*.29);
      center.y+=duration*(21.+6.*seed.x);
      center.xz+=uWind*(duration*duration*5.4)+seed.xy*age*7.;
      size=(3.1+age*18.)*(.72-.48*seed.w);
      alpha=.236*smoothstep(.0,.14,age)*(1.-smoothstep(.18,.99,age));
      alpha*=1.-smoothstep(1370.,3200.,dist);
      time=age;
    }else if(seed.w>1.){
      float angle=seed.x+uTime*.379;
      float span=fract(seed.z+uTime*.86);
      float r=5.51+span*11.7+seed.y*2.8;
      center=uRotor.xyz;
      center.y=.29+span*(1.13+seed.y*1.43);
      center.xz+=vec2(cos(angle),sin(angle))*r+uWind*span*.29;
      size=1.4+span*4.1;
      float wash=smoothstep(.39,.93,uRotor.w)*(1.-smoothstep(5.,32.,uRotor.y));
      alpha=wash*.27*sin(span*3.14159)*(1.-smoothstep(80.,265.,length(center-uEye)));
      time=span;
    }else{
      // Each wave arrives on the geographic shoreline, irrespective of camera position.
      float onshore=dot(seed.xy,normalize(uWind+vec2(.001)));
      float force=(.62+.077*wind)*(.861+.32*onshore)*(.5+.79*strength);
      float arc=sin(age*PI);
      center.y+=max(0.,arc)*force*2.25-.17;
      center.xz+=seed.xy*(age*3.9-1.69)+uWind*age*.071;
      size=(4.1+age*6.1)*force;
      alpha=force*.421*smoothstep(.0,.13,age)*(1.-smoothstep(.17,.62,age));
      alpha*=1.-smoothstep(491.,1510.,dist);
      time=age;
    }
    vec4 mv=vec4(mat3(viewMatrix)*(center-uEye),1.);
    gl_Position=projectionMatrix*mv;
    #include <logdepthbuf_vertex>
    gl_PointSize=clamp(uViewHeight*size/max(.1,-mv.z),1.,214.);
    if(alpha<.01||mv.z>0.)gl_Position=vec4(2.,2.,2.,1.);
    vapor=vec4(time,seed.z,alpha,seed.w);
    vTint=mix(vec3(.12,.165,.219),vec3(.84,.91,.96),uDay)+sunRGB()*sunPatch(center)*.19*uDay;
  }`
const mistFrag=common+`
  #include <logdepthbuf_pars_fragment>
  varying vec4 vapor;
  varying vec3 vTint;
  void main(){
    #include <logdepthbuf_fragment>
    vec2 p=gl_PointCoord-.5;
    float r=dot(p,p);
    if(r>.25)discard;
    vec2 h=p*4.42+vec2(vapor.y*6.44,vapor.x*1.79);
    float cloud=fbm(h+.45*n2(h*2.));
    float edge=1.-smoothstep(.009,.239,r);
    float a=vapor.z*edge*smoothstep(.19,.76,cloud);
    if(vapor.w>=.0)a*=.61+1.24*n2(h*13.);
    gl_FragColor=vec4(vTint,a);
  }`

interface Chunk {x:number;z:number;rocks:number[];mist:number[]}

function anchors(field:HeightField,blocks:Map<number,Chunk>,result:Breaker[]){
  const rng=random(62871)
  for(const p of result){
    const i=Math.floor(p.x/256),j=Math.floor(p.z/256),id=i+j*256
    let b=blocks.get(id)
    if(!b){b={x:256*i+128,z:256*j+128,rocks:[],mist:[]};blocks.set(id,b)}
    const size=.67+Math.sin(p.x*.038-p.z*.023)*.26+.17*Math.cos(p.z*.177)
    if(rng()<(field.spec.step===2?.53:.94))b.mist.push(p.x,.02,p.z,p.nx,p.nz,
      (p.x*.073+p.z*.052)%7+rng()*.21,p.steep*.58+rng()*.38)
    const n=field.spec.step===2?2:4
    for(let k=0;k<n;k++){
      if(rng()>.28+size*.66)continue
      const reach=(rng()-.46)*(k?8.6:3.1),side=(rng()-.5)*field.spec.step
      const x=p.x+p.nx*reach-p.nz*side,z=p.z+p.nz*reach+p.nx*side
      const y=field.baseAt(x,z)
      const rad=(.27+rng()**2*1.923)*(.51+size*.69)
      if(y<-rad||y>6)continue
      b.rocks.push(x,y-rad*.151,z,rad,.86+rng()*.96,.59+rng()*.714,rng(),rng())
    }
  }
}

export class Coast {
  readonly group=new T.Group()
  private readonly blocks=new Map<number,Chunk>()
  private readonly stones:T.InstancedInterleavedBuffer
  private readonly particles:T.InterleavedBuffer
  private readonly height={value:0}
  private readonly mesh:T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>
  private readonly spray:T.Points<T.BufferGeometry,T.ShaderMaterial>
  private readonly previous=new T.Vector3(0,-9999,0)
  private readonly steam:number[]=[]
  constructor(w:World){
    for(const field of [w.terrain.aoga,w.terrain.hachi])anchors(field,this.blocks,shore(field))
    const rng=random(53511)
    // Small plumes on open ground in the southern part of Ikenosawa.
    for(const [x,z,intensity] of [[544,876,.97],[524,842,.73],[563,868,.82],[619,882,.56],[652,868,.44],[513,863,.72]]){
      const y=w.terrain.height(x,z)
      for(let i=0;i<32;i++){
        const a=(rng()-.5)*2,b=(rng()-.5)*2
        this.steam.push(x+a,y+.57,z+b,a,b,i/32,-intensity)
      }
    }
    const g=new T.InstancedBufferGeometry()
    g.setAttribute('position',new T.IcosahedronGeometry(1,0).getAttribute('position'))
    this.stones=new T.InstancedInterleavedBuffer(new Float32Array(8300*8),8).setUsage(T.DynamicDrawUsage)
    g.setAttribute('base',new T.InterleavedBufferAttribute(this.stones,4,0))
    g.setAttribute('stretch',new T.InterleavedBufferAttribute(this.stones,4,4))
    this.mesh=new T.Mesh(g,new T.ShaderMaterial({uniforms:{...w.atmo.uniforms,...w.sky.uniforms,...w.surfaces.maps},
      vertexShader:rockVert,fragmentShader:rockFrag}))
    this.mesh.frustumCulled=false
    this.mesh.renderOrder=3
    const v=new T.BufferGeometry()
    this.particles=new T.InterleavedBuffer(new Float32Array(5800*7),7).setUsage(T.DynamicDrawUsage)
    v.setAttribute('position',new T.InterleavedBufferAttribute(this.particles,3,0))
    v.setAttribute('seed',new T.InterleavedBufferAttribute(this.particles,4,3))
    this.spray=new T.Points(v,new T.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:{...w.atmo.uniforms,uViewHeight:this.height},
      vertexShader:mistVert,fragmentShader:mistFrag
    }))
    this.spray.frustumCulled=false
    this.spray.renderOrder=6
    this.group.add(this.mesh,this.spray)
    for(let k=0;k<90;k++)this.particles.array.set([0,0,0,rng()*6.283,rng(),rng(),2],k*7)
  }
  update(cam:T.PerspectiveCamera,buffer:number){
    const p=cam.position
    this.height.value=buffer*.5*cam.projectionMatrix.elements[5]
    if(p.distanceToSquared(this.previous)<24*24)return
    this.previous.copy(p)
    let count=0,events=90*7
    const stones=this.stones.array,vapor=this.particles.array
    if(p.distanceToSquared(new T.Vector3(548,95,836))<3300**2){
      vapor.set(this.steam,events)
      events+=this.steam.length
    }
    const distance=(b:Chunk)=>(p.x-b.x)**2+p.y*p.y+(p.z-b.z)**2
    const blocks=Array.from(this.blocks.values()).filter(b=>distance(b)<1670**2)
    blocks.sort((a,b)=>distance(a)-distance(b))
    for(const b of blocks){
      if(count+b.rocks.length<=stones.length&&distance(b)<1370**2){
        stones.set(b.rocks,count);count+=b.rocks.length
      }
      if(events+b.mist.length<=vapor.length){
        vapor.set(b.mist,events);events+=b.mist.length
      }
    }
    this.mesh.visible=count>0
    this.mesh.geometry.instanceCount=count/8
    this.spray.geometry.setDrawRange(0,events/7)
    for(const [attr,n] of [[this.stones,count],[this.particles,events]] as const){
      if(!n)continue
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,n)
      attr.needsUpdate=true
    }
  }
}
