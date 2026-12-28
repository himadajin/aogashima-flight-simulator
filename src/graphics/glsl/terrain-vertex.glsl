#include <common>
#include <logdepthbuf_pars_vertex>
uniform sampler2D uHeight;
uniform vec4 uRect;
uniform vec2 uTexel;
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
 vNormal=normalize(vec3(sampleZ(point-d.xy)-sampleZ(point+d.xy),2.*e,
                        sampleZ(point-d.yx)-sampleZ(point+d.yx)));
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
