#include <logdepthbuf_pars_fragment>
uniform sampler2D uColor,uRock,uRockN,uStrata,uTurf,uAsphalt,uBiomes;
uniform vec4 uRect;
uniform float uStep;
varying vec3 vWorld,vNormal;
varying float vShadow;

float luma(vec3 a){return dot(a,vec3(.245,.67,.085));}
void main(){
 #include <logdepthbuf_fragment>
 vec3 n=normalize(vNormal);
 vec3 dir=vWorld-uEye;
 float d=length(dir);
 dir/=max(.01,d);
 vec2 p=vWorld.xz;
 vec2 uv=(p-uRect.xy)/uRect.zw;
 vec3 albedo=texture2D(uColor,uv).rgb;
 vec3 biome=texture2D(uBiomes,uv).rgb;
 float road=smoothstep(.28,.72,biome.g);
 float slope=1.-smoothstep(.40,.75,n.y);
 float forest=sat((albedo.g-min(albedo.r,albedo.b))*6.4-.22);
 float shore=1.-smoothstep(.0,5.2,vWorld.y);
 float macro=fbm(p*.052);
 float growth=smoothstep(.018,.45,biome.r);
 vec3 grass=mix(vec3(.112,.198,.089),vec3(.36,.485,.153),macro);
 albedo=mix(albedo,grass*(.49+albedo.g),forest*.57);
 albedo=mix(albedo,vec3(.122,.253,.139)*(.71+albedo.g+.36*(macro-.5)),growth*.73);

 // Volcanic outcrops. Fixed-space planar projections prevent smears and swimming
 // across steep walls. Split vertical strata and fine rock over different spans.
 float cliff=max(shore,smoothstep(.08,.95,slope+.53*(macro-.5)));
 if(cliff>.001){
    vec2 a=vWorld.zy*vec2(.018,.026),b=vWorld.xy*vec2(.018,.026);
    float axis=smoothstep(.18,.9,abs(n.z));
    vec3 sampleA=texture2D(uRock,a).rgb, sampleB=texture2D(uRock,b).rgb;
    vec3 rocks=mix(sampleA,sampleB,axis);
    float strata=mix(texture2D(uStrata,a*.63).g,texture2D(uStrata,b*.63).g,axis);
    float warm=fbm(p*.022+vWorld.y*.038);
    float exposed=clamp((luma(rocks)*1.57+.71*strata-.40)*(.77+.44*macro),.08,.82);
    vec3 basalt=exposed*mix(vec3(.45,.53,.645),vec3(.969,.86,.686),smoothstep(.28,.73,warm));
    if(d<2200.){
      float close=1.-smoothstep(300.,2200.,d);
      vec2 na=texture2D(uRockN,a).rg-.5,nb=texture2D(uRockN,b).rg-.5;
      vec3 side=mix(vec3(0.,na.y,na.x),vec3(nb.x,nb.y,0.),axis);
      n=normalize(n+side*1.18*close*cliff);
      float detailA=texture2D(uRock,a*5.32).g,detailB=texture2D(uRock,b*5.32).g;
      basalt*=1.+(mix(detailA,detailB,axis)-.35)*close*.97;
    }
    float wet=1.-smoothstep(.41,4.+macro*1.45,vWorld.y);
    basalt*=mix(1.,.36,wet);
    albedo=mix(albedo,basalt,cliff*.96);
 }
 if(d<850.){
    float close=1.-smoothstep(130.,850.,d);
    float nearWeight=1.-smoothstep(10.,200.,d);
    vec3 ground=texture2D(uTurf,p*.084).rgb;
    vec3 finer=texture2D(uTurf,p*.413).rgb;
    float lawn=clamp(forest*1.47+.26*smoothstep(.005,.09,biome.r),0.,1.)*(1.-cliff);
    vec3 mulch=vec3(ground.g*.86,ground.g*1.24,ground.b*1.19);
    float relief=(ground.g-.234)*1.35+(finer.g-.234)*nearWeight*1.37;
    albedo=mix(albedo,albedo*(1.+relief)+mulch*.115,lawn*close);
    n=normalize(n+vec3(finer.g-.21,0.,ground.g-.25)*lawn*nearWeight*.65);
 }
 if (road>.01) {
    float factor=1.-smoothstep(200.,1300.,d);
    float street=texture2D(uAsphalt,p*.095).g;
    vec3 asphalt=vec3(.26,.282,.29)+(.089*macro)+(street-.308)*factor*.86;
    albedo=mix(albedo,asphalt,road*(1.-shore)*mix(.84,.52,smoothstep(2.,7.,uStep)));
 }
 float direct=max(.0,dot(n,uSun))*vShadow*sunPatch(vWorld);
 vec3 skyTint=mix(vec3(.22,.318,.50),vec3(.52,.64,.754),uDay);
 vec3 sun=direct*sunRGB()*(1.-overcast()*.79)*1.06;
 vec3 lit=albedo*(skyTint*(.556+.444*n.y)+sun);
 lit*=mix(.26,1.,max(uDay,.72*uLow))*(1.-.18*uRain);
 // Directional ambient occlusion at building/forest edges.
 lit*=mix(1.,.73,biome.b);
 float rotorShadow=length((p-uRotor.xz)+uSun.xz*(uRotor.y-vWorld.y)/max(.26,uSun.y));
 lit*=1.-.31*(1.-smoothstep(1.,5.,rotorShadow))*uDay*(1.-smoothstep(8.,150.,uRotor.y-vWorld.y));
 vec3 color=haze(lit,dir,d,vWorld.y);
 gl_FragColor=vec4(applyClouds(color,dir,d),1.);
}
