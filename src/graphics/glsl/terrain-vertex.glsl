#include <common>
#include <logdepthbuf_pars_vertex>
uniform sampler2D uHeight;
uniform vec4 uRect;
uniform sampler2D uFine0,uFine1,uFine2,uFine3;
uniform vec3 uGrid0,uGrid1,uGrid2,uGrid3;
float residual(vec2 p,vec3 region,sampler2D heights) {
 vec2 d=(p-region.xy)*2.;
 if(region.z==0.||min(d.x,d.y)<0.||max(d.x,d.y)>=1536.)return 0.;
 float b=texelFetch(heights,ivec2(d),0).r*255.-128.;
 return b*abs(b)/409.6;
}
float reliefAt(vec2 p) {
 return residual(p,uGrid0,uFine0)+residual(p,uGrid1,uFine1)
    +residual(p,uGrid2,uFine2)+residual(p,uGrid3,uFine3);
}
uniform float uStep;
attribute vec4 patchLoc;
varying vec3 vWorld,vNormal;
varying float vShadow;
float sampleZ(vec2 p){
 vec2 uv=(p-uRect.xy)/uRect.zw;
 return (dot(texture2D(uHeight,uv).rg,vec2(256.,1.))*255.-32768.)/32.;
}
void main(){
 vec2 point=patchLoc.xy+position.xz*patchLoc.z;
 float h=sampleZ(point);
 float skirt=position.y*patchLoc.w;
 float e=uStep*max(1.,patchLoc.z/(32.*uStep)*.34);
 vec2 d=vec2(e,0.);
 vec2 tilt=vec2(sampleZ(point-d.xy)-sampleZ(point+d.xy),
                sampleZ(point-d.yx)-sampleZ(point+d.yx));
 if(patchLoc.z<64.) {
   float fade=1.-smoothstep(82.,144.,distance(vec3(point.x,h,point.y),uEye));
   h+=reliefAt(point)*fade;
   vec2 off=vec2(patchLoc.z/32.,.0);
   vec2 close=vec2(reliefAt(point-off.xy)-reliefAt(point+off.xy),
                   reliefAt(point-off.yx)-reliefAt(point+off.yx));
   tilt+=close*fade*min(2.86,e/off.x);
 }
 vNormal=normalize(vec3(tilt.x,2.*e,tilt.y));
 vShadow=1.;
 if (uQuality>.22 && uSun.y>.0 && h>0.) {
    vec2 slope=uSun.xz;
    float dist=e*3.;
    for(int i=0;i<8;i++){
      float diff=(sampleZ(point+dist*slope)-h)/dist-uSun.y;
      vShadow=min(vShadow,1.-smoothstep(.01,.18,diff));
      dist*=1.93;
    }
 }
 vec2 rel=point-uEye.xz;
 vWorld=vec3(point.x,h+skirt,point.y);
 vec3 p=vWorld-uEye;
 p.y-=dot(rel,rel)*uEarth;
 gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*p,1.);
 #include <logdepthbuf_vertex>
}
