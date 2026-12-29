#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vWorld;
varying float vHeight;
void main(){
 // Radial mesh. Put the most vertices under and just ahead of a low observer.
 float altitude=max(2.,abs(uEye.y));
 float start=max(6.,altitude*.62);
 float r=start*(pow(1.+135000./start,position.z)-1.);
 vec2 p=uEye.xz+position.xy*r;
 vec2 flow=normalize(uWind+vec2(.0001,.0001));
 float wind=length(uWind);
 vec2 swell=mat2(.90,.436,-.436,.90)*flow;
 // Also sampled by the airframe and marine traffic in sim/ocean.ts.
 float wave=sin(dot(p,flow)*.114-uTime*1.058)*.43
            +sin(dot(p,swell)*.213-uTime*1.445)*.248
            +sin(dot(p,vec2(-flow.y,flow.x))*.387-uTime*1.948)*.113;
 wave*=.34+wind*.135;
 wave*=1.-smoothstep(400.,1900.,r+altitude);
 float wash=sat(1.-uRotor.y/38.)*uRotor.w;
 float d=length(uRotor.xz-p);
 wave+=wash*(-.64*exp(-d*d*.014)+.19*sin(d*1.6-uTime*4.4)*exp(-abs(d-7.)*.21));
 vWorld=vec3(p.x,wave,p.y);
 vHeight=wave;
 vec3 world=vWorld-uEye;
 world.y-=r*r*uEarth;
 gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*world,1.);
 #include <logdepthbuf_vertex>
}
