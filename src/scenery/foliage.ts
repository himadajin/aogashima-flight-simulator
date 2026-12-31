import * as T from 'three'
import {type Cover} from '../world/cover'
import type {World} from '../graphics/world'
import {random} from '../graphics/atmosphere'
import common from '../graphics/glsl/common.glsl?raw'
import shade from '../graphics/glsl/shade.glsl?raw'
import clouds from '../graphics/glsl/cloud-layer.glsl?raw'

const vertex=common+`
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 root;
  attribute float shape,relief;
  uniform float uReliefRadius;
  varying vec2 vUV;
  varying vec3 vPosition,vNorm;
  varying vec4 vMix;
  varying vec3 vTint;
  uniform float uRadius;
  void main(){
    vec3 anchor=root.xyz;
    anchor.y+=relief*(1.-smoothstep(.57*uReliefRadius,uReliefRadius,distance(uEye,anchor)));
    vec3 eye=uEye-anchor;
    float dist=length(eye);
    float scale=1.-smoothstep(uRadius*.58,uRadius,dist);
    float id=floor(shape),s=fract(shape);
    float blade=step(5.5,id);
    // The camera should pass through the gaps in a canopy without a flat
    // cutout filling its lens. Short grass remains visible by the wheels.
    float clearance=mix(.84+root.w*.479,.093,blade);
    scale*=smoothstep(clearance,clearance*1.544,dist);
    float h=root.w*(.38+.62*scale);
    float width=(id<3.5?.81+s*.43:1.16+s*.56)*h;
    if(id==2.)width*=.71;
    if(id==7.)h*=1.43;
    #ifdef CROWN_SHADOW
      vec3 front=normalize(uSun);
    #else
      vec3 front=normalize(eye);
    #endif
    vec3 right=normalize(vec3(front.z+.0001,0.,-front.x));
    // Incline the crown towards the camera when seen from the air.
    float overhead=smoothstep(.31,.95,front.y);
    vec3 up=normalize(mix(vec3(0.,1.,0.),cross(front,right),overhead));
    float sway=sin(uTime*2.56+dot(root.xz,vec2(.066,.051))+s*4.65);
    vec2 bend=uWind*(sway*.0021+.0027)*h*uv.y;
    vec2 rotor=root.xz-uRotor.xz;
    float wash=uRotor.w*(1.-smoothstep(5.,23.,length(rotor)))*(1.-smoothstep(5.,32.,uRotor.y-anchor.y));
    bend+=normalize(rotor+vec2(.0001))*(.38+.061*sway)*wash*h*uv.y*blade;
    float offset=id==1.?-.29:0.;
    vPosition=anchor+right*((position.x+offset)*width)+up*h*(uv.y-.158-.4*overhead);
    vPosition.y+=overhead*h*.51-.22*(1.-blade)*scale;
    vPosition.xz+=bend;
    vec3 p=vPosition-uEye;
    p.y-=dot(p.xz,p.xz)*uEarth;
    vec2 tile=vec2(mix(uv.x,1.-uv.x,step(.5,fract(s*8.))*step(.1,abs(id-1.))),1.-uv.y);
    vUV=(vec2(mod(id,4.),floor(id/4.))+.009+.982*tile)*vec2(.25,.5);
    vNorm=right*(uv.x-.5)+up*(uv.y-.18)+front*.23;
    vMix=vec4(s,scale,uv.y,blade);
    // Hue varies in stands of trees and in individuals. The pattern stays
    // fixed to the roots when the canopy sways or the observer turns.
    float stand=n2(.026*root.xz+13.)*.75+n2(.092*root.xz)*.25;
    float variant=clamp(stand*1.32+.35*s-.34,0.,1.);
    vTint=mix(vec3(.573,.703,.799),vec3(1.054,1.009,.798),variant);
    vTint*=.878+.165*fract(s*7.37);
    #ifdef CROWN_SHADOW
      gl_Position=projectionMatrix*viewMatrix*vec4(vPosition,1.);
    #else
      gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*p,1.);
      #include <logdepthbuf_vertex>
    #endif
  }`
const fragment=common+shade+clouds+`
  #include <logdepthbuf_pars_fragment>
  varying vec2 vUV;
  varying vec3 vPosition,vNorm;
  varying vec4 vMix;
  varying vec3 vTint;
  uniform sampler2D uCanopy;
  void main(){
    #include <logdepthbuf_fragment>
    vec4 leaf=texture2D(uCanopy,vUV);
    vec2 border=abs(fract(vUV*vec2(4.,2.))-.5);
    float coverage=leaf.a*smoothstep(.0,.079,.5-max(border.x,border.y));
    if(coverage<.45+.41*(1.-vMix.y)||vMix.y<.012)discard;
    vec3 dir=vPosition-uEye;
    float d=length(dir);
    dir/=d;
    float shade=max(.0,dot(normalize(vNorm),uSun));
    // Diffuse light still reaches the underside of the crown through nearby leaves.
    float leafLight=mix(.32,1.,siteShadow(vPosition));
    float sun=sunPatch(vPosition)*leafLight*(.21+shade*.76)*(1.-overcast()*.79);
    float ambient=mix(.50,1.,smoothstep(.10,.89,vMix.z));
    float shadow=1.-smoothstep(.1,.6,vMix.z);
    sun*=1.-.63*shadow;
    vec3 albedo=leaf.rgb*mix(vec3(.844,.942,.84),vec3(1.01,1.072,.85),vMix.x);
    albedo=mix(albedo,vec3(.159,.26,.141),.33*(1.-vMix.y));
    albedo*=mix(vTint,vec3(.839,.919,.742),vMix.w);
    albedo*=1.-vMix.w*(1.-smoothstep(.25,.78,vMix.z))*.23;
    vec3 col=albedo*(vec3(.537,.645,.781)*mix(ambient,.9,vMix.w)+sunRGB()*sun)*mix(.063,1.,max(uDay,uLow*.71));
    vec3 distant=mix(vec3(.18,.252,.144),vec3(.294,.342,.203),vMix.w);
    col=mix(col,distant*mix(.082,1.,uDay),(.56+.36*vMix.w)*(1.-vMix.y));
    if(d<450.)col+=albedo*(airfieldLight(vPosition)+aircraftLight(vPosition))*(.29+.78*uNight);
    col=haze(col,dir,d,vPosition.y);
    gl_FragColor=vec4(applyClouds(col,dir,d),1.);
  }`

const shadowFragment=`
  varying vec2 vUV;
  uniform sampler2D uCanopy;
  void main(){
    if(texture2D(uCanopy,vUV).a<.54)discard;
    gl_FragColor=vec4(1.);
  }`

const CHUNK=120,STRIDE=6
const empty=new Float32Array()
interface Tile {time:number;data:Float32Array;volume:T.Sphere;revision:number}
class Grove {
  private cache=new Map<number,Tile>()
  private readonly attr:T.InstancedInterleavedBuffer
  private readonly range={value:0}
  readonly mesh:T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>
  private readonly frustum=new T.Frustum()
  private readonly clip=new T.Matrix4()
  private readonly last=new T.Vector3(-100000,0,0)
  private readonly lastQ=new T.Quaternion()
  private age=0
  private revision=-1
  private step:number
  private geometry(count:number){
    const plane=new T.PlaneGeometry(1,1)
    const g=new T.InstancedBufferGeometry()
    g.setIndex(plane.getIndex())
    g.setAttribute('position',plane.getAttribute('position'))
    g.setAttribute('uv',plane.getAttribute('uv'))
    const attr=new T.InstancedInterleavedBuffer(new Float32Array(count*STRIDE),STRIDE)
    attr.setUsage(T.DynamicDrawUsage)
    g.setAttribute('root',new T.InterleavedBufferAttribute(attr,4,0))
    g.setAttribute('shape',new T.InterleavedBufferAttribute(attr,1,4))
    g.setAttribute('relief',new T.InterleavedBufferAttribute(attr,1,5))
    return {g,attr}
  }
  constructor(w:World,readonly info:Cover,atlas:T.Texture,private near:boolean){
    const {g,attr}=this.geometry(near?52000:160000)
    this.attr=attr
    this.step=near?24:CHUNK
    const mat=new T.ShaderMaterial({uniforms:{...w.atmo.uniforms,...w.sky.uniforms,uCanopy:{value:atlas},uRadius:this.range,uReliefRadius:{value:info.field.relief.radius}},vertexShader:vertex,fragmentShader:fragment})
    this.mesh=new T.Mesh(g,mat)
    this.mesh.frustumCulled=false
    // Before the land and sea, so that the ground behind a tree is not shaded.
    this.mesh.renderOrder=.5
    if(!near)this.cast(w,mat.uniforms)
  }
  private updateRelief(block:Tile){
    const surface=this.info.field
    if(block.revision===surface.relief.revision)return
    const source=block.data
    for(let i=0;i<source.length;i+=STRIDE)source[i+5]=surface.relief.at(source[i],source[i+2])
    block.revision=surface.relief.revision
  }

  // Re-project the same crowns from the sun. Include off-screen trees that
  // can shade the visible slope. Refresh the list only with the shadow map.
  private cast(w:World,uniforms:T.ShaderMaterial['uniforms']){
    const {g,attr}=this.geometry(40000)
    const mesh=new T.Mesh(g,new T.ShaderMaterial({
      vertexShader:vertex,fragmentShader:shadowFragment,uniforms,
      defines:{CROWN_SHADOW:1},colorWrite:false,side:T.DoubleSide
    }))
    mesh.frustumCulled=false
    w.atmo.shadows.addCaster(mesh,center=>{
      let size=0
      const nearby:Tile[]=[]
      if(this.range.value)for(const block of this.cache.values()){
        const {data,volume}=block
        if(block.time!==this.age||!data.length||center.distanceToSquared(volume.center)>(340+volume.radius)**2)continue
        nearby.push(block)
      }
      nearby.sort((a,b)=>center.distanceToSquared(a.volume.center)-center.distanceToSquared(b.volume.center))
      for(const block of nearby){
        const data=block.data
        if(size+data.length>attr.array.length)break
        this.updateRelief(block)
        attr.array.set(data,size)
        size+=data.length
      }
      mesh.visible=size>0
      if(!mesh.visible)return
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,size)
      attr.needsUpdate=true
      g.instanceCount=size/STRIDE
    })
  }
  private build(i:number,j:number):Tile{
    const {field}=this.info
    const d=this.step,x0=i*d,z0=j*d
    const size=this.near?39:field.spec.id==='aoga'?31:21
    const space=d/size
    const rng=random(32129*i+974651*j+43381)
    const patches=!this.near&&field.spec.id==='hachi'?random(17471*i-59871*j+25127):null
    const points:number[]=[]
    let low=Infinity,high=-Infinity
    for(let n=0;n<size;n++)for(let m=0;m<size;m++){
      const jitter=this.near?1.09:1.57
      const x=x0+(m+.5+(rng()-.5)*jitter)*space,z=z0+(n+.5+(rng()-.5)*jitter)*space
      if(field.spec.id==='aoga'){
        if(x>328&&x<346&&z>707&&z<738)continue // valley portal and verge
        if(x>181&&x<205&&z>1084&&z<1104)continue // seaward portal
        if(x>159&&x<205&&z>-1114&&z< -1055)continue // pitch
        if(x>168&&x<210&&z>-1158&&z< -1135)continue // pool terrace
        if(x> -185&&x< -133&&z>-1159&&z< -1140)continue // service yard
      }
      const code=this.info.at(x,z)
      if(code<=0||code>61)continue
      const seed=rng()
      let shape:number,h:number
      if(this.near){
        if(code>8&&seed<.75||code<5&&seed<.324)continue
        const garden=code===1
        h=garden?.07+rng()*.147:.197+rng()*.63
        shape=(garden||seed>.76?7:6)+seed
      }else{
        if(code<4)continue
        h=(code/3)*(.82+.44*rng())
        shape=(h>3.54?Math.floor(rng()*4):4+Math.floor(rng()*2))+seed
      }
      const y=field.baseAt(x,z)
      if(y<1.32)continue
      if(!this.near&&field.spec.id==='aoga'){
        // Keep out of near-vertical walls. The ground classification is
        // sampled every two metres and cannot see sub-cell cliffs.
        if(Math.abs(field.baseAt(x+.92,z)-field.baseAt(x-.92,z))>2.52||
           Math.abs(field.baseAt(x,z+.92)-field.baseAt(x,z-.92))>2.52)continue
      }
      if(this.near&&field.spec.id==='aoga'&&(
        Math.abs(field.baseAt(x+.44,z)-y)>.31||Math.abs(field.baseAt(x,z+.44)-y)>.31))continue
      low=Math.min(low,y)
      high=Math.max(high,y+h)
      points.push(x,y,z,h,shape,0)
      // Multiple overlapping crowns fill a measured patch of short scrub.
      // Sample every new root independently to keep trails and bare rock clear.
      if(patches&&y>350&&h<5.4){
        const density=T.MathUtils.smoothstep(y,350,545)*(1-T.MathUtils.smoothstep(h,2.3,5.4))
        const count=Math.floor((2+patches()*4.25)*density)
        const bearing=patches()*2*Math.PI
        for(let k=0;k<count;k++){
          const a=bearing+2.4*k
          const span=.67+patches()*2.84
          const px=x+Math.sin(a)*span,pz=z+Math.cos(a)*span
          const bush=this.info.at(px,pz)
          if(bush<3||bush>15)continue
          const ph=Math.min(bush/3,h)*(.61+.53*patches())
          const root=field.baseAt(px,pz)
          low=Math.min(low,root)
          high=Math.max(high,root+ph)
          points.push(px,root,pz,ph,4+patches()*2,0)
        }
      }
    }
    const center=new T.Vector3(x0+d/2,(low+high)/2,z0+d/2)
    return {time:this.age,revision:-1,data:points.length?new Float32Array(points):empty,
      volume:new T.Sphere(center,points.length?Math.hypot(d*.75,(high-low)*.5)+13:0)}
  }
  update(cam:T.PerspectiveCamera,q:number){
    const p=cam.position,s=this.info.field.spec,d=this.step
    const radius=this.near?53+q*43:980+q*640
    if(p.x<s.x-radius||p.x>s.x+s.cols*s.step+radius||p.z<s.z-radius||
      p.z>s.z+s.rows*s.step+radius||p.y>radius+910){
      this.mesh.visible=false
      this.range.value=0
      return
    }
    if(this.near&&this.info.field.at(p.x,p.z)+185<p.y){this.mesh.visible=false;this.range.value=0;return}
    const surface=this.info.field
    const {revision,radius:reliefRadius}=surface.relief
    if(revision===this.revision&&p.distanceToSquared(this.last)<(this.near?.83:36)&&cam.quaternion.angleTo(this.lastQ)<.056&&radius===this.range.value)return
    this.revision=revision
    this.range.value=radius
    this.age++
    this.clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.clip,T.WebGLCoordinateSystem,cam.reversedDepth)
    this.last.copy(p);this.lastQ.copy(cam.quaternion)
    const blocks:Tile[]=[]
    for(let j=Math.floor((p.z-radius)/d);j<=Math.floor((p.z+radius)/d);j++){
      if((j+1)*d<s.z||j*d>s.z+s.rows*s.step)continue
      for(let i=Math.floor((p.x-radius)/d);i<=Math.floor((p.x+radius)/d);i++){
        if((i+1)*d<s.x||i*d>s.x+s.cols*s.step)continue
        if(Math.hypot((i+.5)*d-p.x,(j+.5)*d-p.z)>radius+.72*d)continue
        const key=i+4096*j
        let block=this.cache.get(key)
        if(!block){
          block=this.build(i,j)
          this.cache.set(key,block)
        }
        block.time=this.age
        const bound=block.volume
        if(!block.data.length||p.distanceTo(bound.center)>radius+bound.radius||!this.frustum.intersectsSphere(bound))continue
        blocks.push(block)
      }
    }
    blocks.sort((a,b)=>p.distanceToSquared(a.volume.center)-p.distanceToSquared(b.volume.center))
    const dest=this.attr.array
    let offset=0
    for(const block of blocks){
      const source=block.data
      if(offset+source.length>dest.length)break
      // Evaluate the same height correction as the land shader. Keeping
      // base and delta separate lets roots follow the fade back to coarse LOD.
      if(p.distanceTo(block.volume.center)<reliefRadius+20+block.volume.radius)this.updateRelief(block)
      dest.set(source,offset);offset+=source.length
    }
    this.attr.clearUpdateRanges()
    if(offset>0)this.attr.addUpdateRange(0,offset)
    this.attr.needsUpdate=true
    this.mesh.geometry.instanceCount=offset/STRIDE
    this.mesh.visible=!!offset
    if(this.age%14===0)for(const [k,b] of this.cache)if(this.age-b.time>19)this.cache.delete(k)
  }
}

export class Vegetation {
  readonly group=new T.Group()
  private readonly groves:Grove[]=[]
  constructor(w:World,covers:Cover[]){
    const atlas=w.surfaces.maps.uCanopy.value
    for(const info of covers) for(const near of [false,true]){
      const g=new Grove(w,info,atlas,near)
      this.groves.push(g)
      this.group.add(g.mesh)
    }
  }
  update(cam:T.PerspectiveCamera,q:number){
    for(const g of this.groves)g.update(cam,q)
  }
}
