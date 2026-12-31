#include <common>
#include <logdepthbuf_pars_vertex>
uniform sampler2D uHeight;
uniform vec4 uRect;
uniform float uStep,uReliefRadius;
uniform highp sampler2DArray uFine;
uniform vec3 uGrid0,uGrid1,uGrid2,uGrid3;
float residual(vec2 p,vec3 region,int layer) {
 vec2 d=(p-region.xy)*(4./uStep);
 if(region.z==0.||min(d.x,d.y)<0.||max(d.x,d.y)>=float(textureSize(uFine,0).x-1))return 0.;
 float b=texelFetch(uFine,ivec3(ivec2(d),layer),0).r*255.-128.;
 return b*abs(b)/409.6;
}
float reliefAt(vec2 p) {
 return residual(p,uGrid0,0)+residual(p,uGrid1,1)
    +residual(p,uGrid2,2)+residual(p,uGrid3,3);
}
attribute vec4 patchLoc,edgeSteps;
varying vec3 vWorld,vNormal;
varying float vShadow;
float sampleZ(vec2 p){
 vec2 uv=(p-uRect.xy)/uRect.zw;
 return (dot(texture2D(uHeight,uv).rg,vec2(256.,1.))*255.-32768.)/32.;
}
// Subdivided vertices must lie on the exact same diagonal as HeightField.
// Hardware bilinear filtering rounds off the ridges even with a zero residual.
float vertexHeight(ivec2 cell) {
 vec2 bytes=texelFetch(uHeight,clamp(cell,ivec2(0),textureSize(uHeight,0)-1),0).rg;
 return (dot(round(bytes*255.),vec2(256.,1.))-32768.)/32.;
}
float triangleHeight(vec2 point) {
 vec2 uv=(point-uRect.xy)/uStep-.5;
 ivec2 cell=ivec2(floor(uv));
 vec2 ab=fract(uv);
 float span=ab.x+ab.y;
 float east=vertexHeight(cell+ivec2(1,0));
 float south=vertexHeight(cell+ivec2(0,1));
 if(span<=1.)return (1.-span)*vertexHeight(cell)+ab.x*east+ab.y*south;
 return (span-1.)*vertexHeight(cell+1)+(1.-ab.y)*east+(1.-ab.x)*south;
}
void main(){
 // Both cells along a seam must share identical world coordinates. Collapse
 // the extra vertices of the finer edge onto the adjacent 32-segment mesh.
 vec2 cell=position.xz*32.;
 float sx=cell.y==0.?edgeSteps.z:cell.y==32.?edgeSteps.w:1.;
 float sz=cell.x==0.?edgeSteps.x:cell.x==32.?edgeSteps.y:1.;
 vec2 stride=vec2(sx,sz);
 vec2 point=patchLoc.xy+floor(cell/stride+.5)*stride*(patchLoc.z/32.);
 bool fine=patchLoc.z<32.*uStep;
 float h=fine?triangleHeight(point):vertexHeight(ivec2(round((point-uRect.xy)/uStep-.5)));
 float e=uStep*max(1.,patchLoc.z/(32.*uStep)*.34);
 vec2 d=vec2(e,0.);
 vec2 tilt=vec2(sampleZ(point-d.xy)-sampleZ(point+d.xy),
                sampleZ(point-d.yx)-sampleZ(point+d.yx));
 float band=uReliefRadius;
 float range=distance(vec3(point.x,h,point.y),uEye);
 if(fine&&range<band) {
   float fade=1.-smoothstep(.57*band,band,range);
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
      if(vShadow==0.)break;
      dist*=1.93;
    }
 }
 vec2 rel=point-uEye.xz;
 vWorld=vec3(point.x,h,point.y);
 vec3 p=vWorld-uEye;
 p.y-=dot(rel,rel)*uEarth;
 gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*p,1.);
 #include <logdepthbuf_vertex>
}
