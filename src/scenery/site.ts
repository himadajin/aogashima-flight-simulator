import * as T from 'three'
import {add,box,drawTexture,finish,join,oval,rod,type Point} from '../aircraft/parts'
import {DEG,clamp,type Weather} from '../sim/weather'
import type {HeightField} from '../world/terrain'
import type {GroundPoint, ObstaclesGrid} from '../world/obstacles'
import type {Surfaces} from '../graphics/surfaces'
import type {Atmosphere} from '../graphics/atmosphere'

export type Paint=CanvasRenderingContext2D
export function circle(c:Paint,x:number,z:number,radius:number,stroke:string,width:number){
  c.beginPath();c.arc(x,z,radius,0,Math.PI*2)
  c.strokeStyle=stroke;c.lineWidth=width;c.stroke()
}
export function stripe(c:Paint,pts:GroundPoint[],color:string,width:number){
  c.beginPath()
  for(const [x,z] of pts)c.lineTo(x,z)
  c.lineWidth=width;c.strokeStyle=color;c.stroke()
}
export function text(c:Paint,value:string,x:number,z:number,height:number,color:string,angle=0,weight=760){
  c.save();c.translate(x,z);c.rotate(angle);c.scale(.01,.01)
  c.fillStyle=color;c.textAlign='center';c.textBaseline='middle'
  c.font=weight+' '+Math.round(height*100)+'px Arial, sans-serif'
  c.fillText(value,0,0)
  c.restore()
}

class Windsock{
  readonly pole=new T.Group()
  readonly sleeve=new T.Group()
  private readonly tubes:T.Mesh[]=[]
  private readonly hoops:T.Mesh[]=[]
  constructor(readonly height:number) {
    const steel=finish(0x999da1,.37,.72),white=finish(0xf6f4e3),red=finish(0xf14a12)
    const g=this.pole
    rod(g,steel,[0,0,0],[0,height,0],.071,.038)
    for(let i=0;i<6;i++)rod(g,i%2===0?red:white,[0,height*i/6,0],[0,height*(i+1)/6,0],.086,.086)
    box(g,steel,[0,.15,0],[.62,.38,.62])
    oval(g,red,[0,height+.22,0],[.121,.12,.121])
    join(g)
    this.sleeve.position.y=height-.48
    g.add(this.sleeve)
    for(const side of [-1,1]){
      rod(this.sleeve,steel,[0,0,0],[.5,0,side*.43],.016)
      rod(this.sleeve,steel,[0,0,0],[.5,side*.43,0],.016)
    }
    const rim=add(this.sleeve,new T.TorusGeometry(.434,.019,5,24),steel,.51,0,0)
    rim.rotation.y=Math.PI*.5
    const r=(n:number)=>.435-.045*n
    for(let i=0;i<5;i++){
      const cloth=i%2?white:red
      cloth.side=T.DoubleSide
      const tube=add(this.sleeve,new T.CylinderGeometry(r(i+1),r(i),.632,18,1,true),cloth)
      const hem=add(this.sleeve,new T.TorusGeometry(r(i+1),.015,4,18),cloth)
      hem.rotation.y=Math.PI*.5
      this.hoops.push(hem)
      this.tubes.push(tube)
    }
  }
  update(w:Weather,angle:number){
    const t=w.elapsed,s=clamp(w.config.windSpeed/10,0,1)
    this.sleeve.rotation.y=angle-w.config.windFrom*DEG-Math.PI*.5+.093*Math.sin(t*1.31)
    let x=.51,y=0
    for(let i=0;i<5;i++){
      const pitch=(1-s)*(-.38-.267*i)+Math.sin(t*6.34-i*.92)*(.05+.13*s)+.014
      const dx=.611*Math.cos(pitch),dy=.611*Math.sin(pitch)
      this.tubes[i].position.set(x+dx*.5,y+dy*.5,0)
      this.tubes[i].rotation.z=pitch-Math.PI*.5
      x+=dx;y+=dy
      this.hoops[i].position.set(x,y,0)
    }
  }
}
const v=new T.Vector3()
export class Site {
  readonly root=new T.Group()
  readonly center=new T.Vector3()
  readonly fixed=new T.Group()
  readonly structures=new T.Group()
  private readonly socks:Windsock[]=[]
  private readonly lamps:{p:Point;c:T.Color;scale:number}[]=[]
  private lights?:T.Points<T.BufferGeometry,T.ShaderMaterial>
  readonly angle:number
  private readonly cos:number
  private readonly sin:number
  constructor(readonly field:HeightField,readonly site:{x:number;y:number;z:number;bearing:number},
    readonly surfaces:Surfaces,readonly atmo:Atmosphere,readonly obstacles:ObstaclesGrid){
    this.angle=site.bearing*DEG
    this.cos=Math.cos(this.angle);this.sin=Math.sin(this.angle)
    this.root.position.set(site.x,site.y,site.z)
    this.center.copy(this.root.position)
    this.root.rotation.y=-this.angle
    this.root.add(this.fixed,this.structures)
  }
  world(x:number,z:number):GroundPoint{
    return [this.site.x+this.cos*x-this.sin*z,this.site.z+this.sin*x+this.cos*z]
  }
  height(x:number,z:number){return this.field.at(...this.world(x,z))-this.site.y}
  barrier(x:number,z:number,width:number,depth:number,height:number,base?:number){
    const y=this.site.y+(base??this.height(x,z))
    this.obstacles.add([this.world(x-width*.5,z-depth*.5),this.world(x-width*.5,z+depth*.5),
      this.world(x+width*.5,z+depth*.5),this.world(x+width*.5,z-depth*.5)],y-1,y+height)
  }
  lamp(x:number,y:number,z:number,color:number,scale=.36){
    this.lamps.push({p:[x,y,z],c:new T.Color(color),scale})
  }
  windsock(x:number,z:number,height:number){
    const sock=new Windsock(height),base=this.height(x,z)
    sock.pole.position.set(x,base,z)
    this.barrier(x,z,.35,.35,height)
    this.root.add(sock.pole)
    this.lamp(x,base+height+.25,z,0xff382d,.89)
    this.socks.push(sock)
  }

  /** The paved overlay shares vertices and diagonal splits with the contact mesh.
   * Only the 15 mm paint offset separates it from the surveyed ground. */
  surface(x:number,z:number,width:number,length:number,texW:number,texH:number,draw:(c:Paint)=>void,
    asphalt=false,lift=.015){
    const paint=drawTexture(texW,texH,c=>{
      c.save()
      c.scale(texW/width,texH/length)
      c.translate(width/2-x,length/2-z)
      draw(c);c.restore()
      c.clearRect(0,0,texW,2);c.clearRect(0,texH-2,texW,2)
      c.clearRect(0,0,2,texH);c.clearRect(texW-2,0,2,texH)
    },8)
    const maps=this.surfaces.maps
    const concrete=asphalt?maps.uAsphalt.value:maps.uConcrete.value
    const normal=maps.uAsphaltN.value.clone()
    normal.repeat.set(width*.137,length*.137);normal.needsUpdate=true
    const mat=new T.MeshStandardMaterial({map:paint,normalMap:normal,
      normalScale:new T.Vector2(.24,.24),roughness:.84,metalness:.036,alphaTest:.45})
    mat.onBeforeCompile=shader=>{
      shader.uniforms.uPavement={value:concrete}
      shader.uniforms.uSize={value:new T.Vector2(width,length)}
      shader.uniforms.uWet=this.atmo.uniforms.uRain
      shader.fragmentShader='uniform sampler2D uPavement; uniform vec2 uSize;uniform float uWet;\n'+
        shader.fragmentShader.replace('#include <map_fragment>',`
          if(min(vMapUv.x,vMapUv.y)<.0||max(vMapUv.x,vMapUv.y)>1.)discard;
          #include <map_fragment>
          vec2 tile=vMapUv*uSize;
          float dirt=texture2D(uPavement,tile*.084).g;
          float grain=texture2D(uPavement,tile*.241).r;
          float age=(dirt-.37)*1.15+(grain-.39)*.51;
          diffuseColor.rgb*=clamp(.95+age,.48,1.43)*(1.-uWet*.29);
        `).replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          roughnessFactor=mix(roughnessFactor,.23+dirt*.19,uWet);
        `)
    }
    const {spec:s}=this.field
    const pos=[],uv=[],indices=[]
    const [wx,wz]=this.world(x,z)
    const hx=Math.abs(this.cos)*width/2+Math.abs(this.sin)*length/2
    const hz=Math.abs(this.cos)*length/2+Math.abs(this.sin)*width/2
    const grid=(x:number,min:number)=>min+(Math.floor((x-min)/s.step-.5)+.5)*s.step
    const xmin=grid(wx-hx,s.x),zmin=grid(wz-hz,s.z)
    const cols=Math.ceil((wx+hx-xmin)/s.step)+1,rows=Math.ceil((wz+hz-zmin)/s.step)+1
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const px=xmin+s.step*i,pz=zmin+s.step*j
      const dx=px-this.site.x,dz=pz-this.site.z
      const gx=dx*this.cos+dz*this.sin,gz=-dx*this.sin+dz*this.cos
      pos.push(gx,this.field.at(px,pz)-this.site.y+lift,gz)
      uv.push((gx-x)/width+.5,.5-(gz-z)/length)
      if(j<rows-1&&i<cols-1&&Math.abs(gx-x)<width/2+2*s.step&&Math.abs(gz-z)<length/2+2*s.step){
        const n=j*cols+i
        indices.push(n,n+cols,n+1,n+cols,n+cols+1,n+1)
      }
    }
    const geom=new T.BufferGeometry()
    geom.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geom.setIndex(indices)
    geom.computeVertexNormals()
    const area=add(this.root,geom,mat)
    area.receiveShadow=true
    area.renderOrder=2
  }
  finish(){
    join(this.fixed)
    join(this.structures)
    const geo=new T.BufferGeometry(),pos=[],col=[],s=[]
    for(const lamp of this.lamps){
      pos.push(...lamp.p)
      col.push(lamp.c.r,lamp.c.g,lamp.c.b)
      s.push(lamp.scale)
    }
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    geo.setAttribute('tint',new T.Float32BufferAttribute(col,3))
    geo.setAttribute('size',new T.Float32BufferAttribute(s,1))
    const mat=new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      uniforms:{uDay:this.atmo.uniforms.uDay,uScale:{value:800},uVisibility:this.atmo.uniforms.uRange},
      vertexShader:`
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float size;attribute vec3 tint;
        uniform float uScale,uDay,uVisibility;
        varying vec3 vColor; varying float vBrightness;
        void main(){
         vec4 view=modelViewMatrix*vec4(position,1.);
         gl_Position=projectionMatrix*view;
         #include <logdepthbuf_vertex>
         float d=length(view.xyz);
         gl_PointSize=clamp(uScale*size*(1.-uDay*.64)/max(1.,d),3.,121.);
         vColor=tint;
         vBrightness=mix(1.54,.59,uDay)*exp(-d/max(600.,uVisibility)*1.8);
        }`,
      fragmentShader:`
        #include <logdepthbuf_pars_fragment>
        varying vec3 vColor;varying float vBrightness;
        void main(){
         #include <logdepthbuf_fragment>
         vec2 d=gl_PointCoord-.5;
         float r=dot(d,d);
         float a=exp(-r*28.)*.49+exp(-r*181.);
         gl_FragColor=vec4(vColor+exp(-r*295.)*.32,a*vBrightness);
        }`
    })
    this.lights=new T.Points(geo,mat)
    this.root.add(this.lights)
  }
  update(cam:T.PerspectiveCamera,w:Weather,bufferHeight:number){
    const d=v.subVectors(cam.position,this.center).length()
    this.root.visible=d<(this.field.spec.id==='aoga'?2300:5800)
    if(!this.root.visible)return
    this.fixed.visible=d<(this.field.spec.id==='aoga'?700:2100)
    for(const sock of this.socks)sock.update(w,this.angle)
    if(this.lights)this.lights.material.uniforms.uScale.value=bufferHeight*.5*cam.projectionMatrix.elements[5]
  }
}
