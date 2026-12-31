#include <logdepthbuf_pars_fragment>
uniform sampler2D uOutside;
uniform vec2 uResolution,uFrontSlide,uSideSlide;
uniform float uDay,uRain,uTime,uSpeed;
uniform vec3 uGravity;
varying vec3 vLocal;


vec3 random3(vec2 cell){
  vec3 p=fract(vec3(cell.xyx)*vec3(.1379,.1237,.1043));
  p+=dot(p,p.yzx+23.31);
  return fract((p.xxy+p.yzz)*p.zyx);
}

// Each bead stores its offset from the lens centre and its visible thickness.
// Larger beads slide and stretch with gravity and the passing airstream.
vec3 beads(vec2 pane,vec2 drift,float frequency,vec2 slide,float density){
  vec2 p=pane*frequency;
  float t=uTime;
  p-=slide*frequency;
  vec2 cell=floor(p);
  vec3 rnd=random3(cell);
  float age=fract(t*(.16+.073*rnd.z)+rnd.x+.177*cell.x);
  float grow=smoothstep(.0,.126,age)*(1.-smoothstep(.774,1.,age));
  float size=(.041+.119*rnd.z*rnd.z)*(.26+.74*grow);
  vec2 f=fract(p)-.5-(rnd.xy-.5)*.56;
  f-=drift*(.114*age+.013*sin(t*2.+cell.x));
  vec2 axis=normalize(drift+vec2(.0001));
  f-=axis*dot(f,axis)*(.03+.071*rnd.y+.341*step(.001,dot(slide,slide)));
  f+=vec2(f.y,f.x)*(.183*rnd.x-.085);
  f.x+=.008*sin(42.*f.y+14.*rnd.z);
  vec2 local=f/max(.015,size);

  float aa=clamp(length(fwidth(p))*.36,.004,.15);
  float edge=1.-smoothstep(max(.001,size-aa),size+aa,length(f));
  float presence=1.-smoothstep(density-.088,density+.104,rnd.y);
  return vec3(local,edge*grow*presence);
}
void main(){
  #include <logdepthbuf_fragment>
  bool front=vLocal.z< -2.528+.073*abs(vLocal.x);
  vec2 pane=front?vec2(vLocal.x,(vLocal.y+vLocal.z+2.84)*.722):vLocal.zy;
  float side=front?1.:sign(vLocal.x);
  float speed=smoothstep(1.,67.,uSpeed);
  vec2 airflow=front?vec2(vLocal.x*.63,.77):vec2(1.,.012);
  vec2 gravity=vec2(front?uGravity.x:uGravity.z,uGravity.y);
  vec2 drift=normalize(gravity+airflow*speed*2.33+vec2(.0001));
  float density=.21+uRain*.74;
  float blade=0.;
  // The two arcs sweep only the front glazing. Beads reform in the swept
  // zone according to the angle recently cleared by the rubber strip.
  if(front&&uRain>.21){
    vec2 fan=vec2(abs(pane.x)-.78,pane.y+.601);
    float radius=length(fan);
    float angle=atan(fan.y,-fan.x);
    float cycle=fract(uTime*.574);
    float travel=.5-.5*cos(6.283185*cycle);
    float arm=.173+travel*1.29;
    float reach=smoothstep(.186,.221,radius)*(1.-smoothstep(.968,.981,radius));
    float wiped=reach*smoothstep(.135,.19,angle)*(1.-smoothstep(1.438,1.51,angle));
    float after=(arm-angle)*(cycle<.5?1.:-1.);
    float arc=abs(arm-angle)*radius;
    float line=1.-smoothstep(.0041,.0064,arc);
    blade=max(line*reach,(1.-smoothstep(.006,.011,arc))*step(radius,.55));
    density*=1.-wiped*mix(.46,.995,step(.0,after)*(1.-smoothstep(.0,.81,after)));
  }
  vec3 a=beads(pane,drift,29.,vec2(0.),density);
  vec3 b=beads(pane+7.,drift,17.,front?uFrontSlide:uSideSlide,density*.32);
  vec3 c=beads(pane+2.33,drift,68.,vec2(0.),density*.51);
  vec3 drop=a.z>b.z?a:b;
  drop=drop.z>c.z?drop:c;
  float strength=smoothstep(.05,.72,uRain);
  float mask=drop.z*strength*.816;
  if(mask<.012&&blade<.008)discard;
  vec2 uv=gl_FragCoord.xy/uResolution;
  vec2 normal=drop.xy*vec2(side,1.);
  float r=min(1.,length(normal));
  vec2 bend=(.0045+.0175*r)*normal*vec2(uResolution.y/uResolution.x,1.);
  vec3 thru=texture2D(uOutside,clamp(uv-bend,vec2(.001),vec2(.999))).rgb;
  float edge=smoothstep(.44,.965,r);
  float light=1.-smoothstep(.0,.32,length(normal-vec2(.23,.369)));
  float bottom=1.-smoothstep(.0,.265,length(normal+vec2(.123,.681)));
  vec3 tint=vec3(.79,.886,.972)*(.189+.82*uDay);
  vec3 lit=thru*(.965-.53*edge)+tint*(.117+.614*light+.446*bottom);
  vec4 view=texture2D(uOutside,uv);
  vec3 base=view.rgb;
  vec3 col=mix(base,lit,mask*.98);
  col=mix(col,vec3(.026,.04,.057)+tint*.066,blade*.96);
  #ifdef MASKED
    col=mix(col,base,view.a);
  #endif
  gl_FragColor=vec4(col,1.);
}
