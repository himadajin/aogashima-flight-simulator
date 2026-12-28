#include <logdepthbuf_pars_fragment>
uniform sampler2D uColor;
uniform vec4 uRect;
varying vec3 vWorld,vNormal;
varying float vShadow;

void main(){
 #include <logdepthbuf_fragment>
 vec3 n=normalize(vNormal);
 vec3 dir=vWorld-uEye;
 float d=length(dir);
 dir=dir/d;
 vec2 p=vWorld.xz;
 vec3 albedo=texture2D(uColor,(p-uRect.xy)/uRect.zw).rgb;
 float slope=1.-smoothstep(.36,.76,n.y);
 float forest=sat((albedo.g-min(albedo.r,albedo.b)) * 6.4 - .22);
 float land=1.-smoothstep(.0,4.,vWorld.y);
 float macro=fbm(p*.076);
 vec3 grass=mix(vec3(.08,.179,.075),vec3(.31,.469,.107),macro);
 albedo=mix(albedo,grass*(.54+albedo.g),forest*.52);
 if(slope>.03||land>.03){
    vec2 cliff=vec2((p.x+p.y*.38)*abs(n.z)+(p.y-p.x*.62)*abs(n.x),vWorld.y);
    float facets=fbm(cliff*vec2(.17,.072)+macro*.6);
    float strata=n2(cliff*vec2(.018,.71)+facets*1.9);
    vec3 basalt=mix(vec3(.086,.111,.135),vec3(.484,.455,.413),sat(facets*.92+strata*.31));
    albedo=mix(albedo,basalt,max(slope*.94,land));
    albedo*=mix(.56,1.,smoothstep(.18,2.6,vWorld.y));
 }
 if(d<1600.){
    vec2 k=mix(p,vWorld.xy+vec2(vWorld.z,0.),slope);
    float texture1=fbm(k*1.77);
    float grain=n2(k*18.1);
    float fade=1.-smoothstep(60.,1600.,d);
    albedo*=1.+fade*((texture1-.5)*.54+(grain-.5)*.27*(1.-smoothstep(10.,110.,d)));
    n=normalize(n+fade*vec3(texture1-.5,0.,grain-.5)*.14);
 }
 float direct=max(.0,dot(n,uSun))*vShadow*sunPatch(vWorld);
 vec3 skyTint=mix(vec3(.22,.318,.50),vec3(.59,.69,.788),uDay);
 vec3 sun=direct*sunRGB()*(1.-overcast()*.78)*.95;
 vec3 lit=albedo*(skyTint*(.58+.42*n.y)+sun);
 lit*=mix(.26,1.,max(uDay,.72*uLow));
 float rotorShadow=length((p-uRotor.xz)+uSun.xz*(uRotor.y-vWorld.y)/max(.26,uSun.y));
 lit*=1.-.38*(1.-smoothstep(1.,5.,rotorShadow))*uDay*(1.-smoothstep(8.,150.,uRotor.y-vWorld.y));
 vec3 color=haze(lit,dir,d,vWorld.y);
 gl_FragColor=vec4(applyClouds(color,dir,d),1.);
}
