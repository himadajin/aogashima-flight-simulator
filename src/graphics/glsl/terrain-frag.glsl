#include <logdepthbuf_pars_fragment>
uniform sampler2D uColor,uRock,uRockN,uStrata,uTurf,uAsphalt,uBiomes;
uniform vec4 uRect;
uniform float uStep;
uniform sampler2D uTile0,uTile1,uTile2,uTile3;
uniform vec3 uArea0,uArea1,uArea2,uArea3;

vec3 nearPhoto(vec3 fallback,vec2 p,vec3 region,sampler2D tile,vec2 dx,vec2 dy,float fade){
 vec2 uv=(p-region.xy)/768.;
 if(region.z>0.&&min(uv.x,uv.y)>=.0&&max(uv.x,uv.y)<1.)
   return mix(fallback,textureGrad(tile,uv,dx,dy).rgb,fade*region.z);
 return fallback;
}
varying vec3 vWorld,vNormal;
varying float vShadow;

float luma(vec3 a){return dot(a,vec3(.245,.67,.085));}
// Cover packs roof or canopy height in R (12 counts/m), and a surface class
// in G (0 unmarked, 54 building, 255 road). A normalised R of 1 is 255/12 m.
float reliefHeight(vec2 mask){
 return mask.r*21.25;
}
vec2 contactLight(vec2 uv,vec2 extent,vec2 mask,float d) {
 float own=reliefHeight(mask);
 float ao=smoothstep(.55,7.,own);
 if(d>3400.||uSun.y<.012)return vec2(.0,ao);
 float scale=max(1.,uStep*.45);
 float shadow=0.;
 float t=1.91*scale;
 vec2 ray=uSun.xz/extent;
 for(int i=0;i<5;i++){
    float blocker=reliefHeight(texture2D(uBiomes,uv+t*ray).rg);
    float intercept=blocker-t*max(.11,uSun.y);
    shadow=max(shadow,smoothstep(.15,1.16+t*.16,intercept));
    if(i<2)ao=max(ao,.57*smoothstep(.7,10.,blocker));
    t*=1.89;
 }
 return vec2(shadow*(1.-smoothstep(1040.,3400.,d)),ao);
}
void main(){
 #include <logdepthbuf_fragment>
 vec3 n=normalize(vNormal);
 vec3 dir=vWorld-uEye;
 float d=length(dir);
 dir/=max(.01,d);
 vec2 p=vWorld.xz;
 vec2 uv=(p-uRect.xy)/(uRect.zw-vec2(uStep));
 vec3 albedo=texture2D(uColor,uv).rgb;
 vec2 photoDx=dFdx(p)/768.,photoDy=dFdy(p)/768.;
 float detail=(1.-smoothstep(185.,371.,length(p-uEye.xz)))*(1.-smoothstep(495.,973.,d));
 if(detail>.003){
   albedo=nearPhoto(albedo,p,uArea0,uTile0,photoDx,photoDy,detail);
   albedo=nearPhoto(albedo,p,uArea1,uTile1,photoDx,photoDy,detail);
   albedo=nearPhoto(albedo,p,uArea2,uTile2,photoDx,photoDy,detail);
   albedo=nearPhoto(albedo,p,uArea3,uTile3,photoDx,photoDy,detail);
 }
 vec2 extent=uRect.zw-vec2(uStep);
 vec2 coverUV=(p-uRect.xy)/extent;
 vec2 biome=texture2D(uBiomes,coverUV).rg;
 vec2 occlusion=contactLight(coverUV,extent,biome,d);
 float road=smoothstep(.465,.752,biome.g);
 float nearStreet=smoothstep(.05,.40,biome.g);
 float slope=1.-smoothstep(.41,.839,n.y);
 float forest=sat((albedo.g-min(albedo.r,albedo.b))*6.4-.22);
 float shore=1.-smoothstep(.0,5.2,vWorld.y);
 float macro=fbm(p*.052);
 float growth=smoothstep(.026,.32,biome.r)*(1.-smoothstep(.02,.16,biome.g));
 vec3 grass=mix(vec3(.174,.222,.126),vec3(.454,.48,.252),macro);
 albedo=mix(albedo,grass*(.49+albedo.g),forest*.57);
 albedo=mix(albedo,vec3(.208,.286,.164)*(.70+albedo.g+.59*(macro-.5)),growth*.86);

 // Volcanic outcrops. Fixed-space planar projections prevent smears and swimming
 // across steep walls. Split vertical strata and fine rock over different spans.
 float cliff=max(shore,smoothstep(.03,.84,slope+.49*(macro-.5)));
 float bare=1.-smoothstep(.018,.145,biome.r);
 float coast=1.-smoothstep(14.,74.,vWorld.y);
 float exposure=max(cliff,bare*max(slope,.36*coast));
 float pad=mix(.96,.74,coast);
 albedo=min(albedo*pad,vec3(.70,.715,.697));
 float quay=1.-smoothstep(145.,205.,length(p-vec2(-139.,1069.)));
 float pavement=quay*bare*smoothstep(.63,.946,n.y)*smoothstep(1.8,3.12,vWorld.y);
 albedo=mix(albedo,vec3(.43,.417,.39)*(1.+(texture2D(uTurf,p*.1).r-.33)*.94),pavement*.81);
 cliff=max(cliff,exposure*.88)*(1.-pavement*.78);
 if(cliff>.001){
    float bank=fbm(vec2(p.x+p.y,vWorld.y)*.011);
    vec2 a=vWorld.zy*vec2(.019,.029),b=vWorld.xy*vec2(.019,.029);
    a.y+=bank*.201;
    b.y+=bank*.201;
    float axis=smoothstep(.18,.9,abs(n.z));
    // Include the upward plane on scree and boulder beaches. Only using
    // vertical projections here would stretch a stripe across the terrace.
    float level=smoothstep(.46,.908,n.y);
    vec2 gravelUV=p*.044+vec2(bank*.31,macro*.125);
    vec3 sampleA=texture2D(uRock,a).rgb, sampleB=texture2D(uRock,b).rgb;
    vec3 rocks=mix(sampleA,sampleB,axis);
    float strata=mix(texture2D(uStrata,a*.63).g,texture2D(uStrata,b*.63).g,axis);
    float warm=fbm(p*.022+vWorld.y*.038);
    float windward=.82+.28*macro+.20*(bank-.5);
    float exposed=clamp((luma(rocks)*1.128+.63*strata-.259)*windward,.095,.72);
    vec3 basalt=exposed*mix(vec3(.517,.574,.624),vec3(.902,.781,.661),smoothstep(.235,.77,warm));
    if(d<2200.){
      float close=1.-smoothstep(300.,2200.,d);
      vec2 na=texture2D(uRockN,a).rg-.5,nb=texture2D(uRockN,b).rg-.5;
      vec3 side=mix(vec3(0.,na.y,na.x),vec3(nb.x,nb.y,0.),axis);
      n=normalize(n+side*1.18*close*cliff);
      float detailA=texture2D(uRock,a*5.32).g,detailB=texture2D(uRock,b*5.32).g;
      basalt*=1.+(mix(detailA,detailB,axis)-.41)*close*1.37;
      float minerals=texture2D(uStrata,mix(a,b,axis)*vec2(4.3,8.)).g;
      basalt*=1.+(minerals-.326)*close*.79;
    }
    if(level>.005){
      vec3 top=texture2D(uRock,gravelUV).rgb;
      float detail=texture2D(uStrata,p*.233).g;
      vec2 normalTop=texture2D(uRockN,gravelUV).rg-.5;
      float grain=clamp(.16+1.13*luma(top)+.44*(detail-.416),.12,.74);
      vec3 gravel=mix(vec3(.515,.551,.58),vec3(.71,.645,.582),warm)*grain;
      basalt=mix(basalt,gravel,level);
      n=normalize(n+level*cliff*vec3(normalTop.x,.0,normalTop.y)*1.14);
    }
    float wet=1.-smoothstep(.41,4.+macro*1.45,vWorld.y);
    basalt*=mix(1.,.36,wet);
    albedo=mix(albedo,basalt,cliff*.989);
 }
 if(d<850.){
    float close=1.-smoothstep(130.,850.,d);
    float nearWeight=1.-smoothstep(10.,200.,d);
    vec3 ground=texture2D(uTurf,p*.084).rgb;
    vec3 finer=texture2D(uTurf,p*.413).rgb;
    float lawn=clamp(forest*1.47+.26*smoothstep(.005,.09,biome.r),0.,1.)*(1.-cliff);
    float lot=(1.-lawn)*(1.-cliff)*close;
    float gravel=texture2D(uAsphalt,p*.053+17.).r;
    float grime=fbm(.83*p+ground.rg*.36);
    albedo*=1.+lot*(1.22*(gravel-.401)+.83*(grime-.5)+1.01*(finer.g-.229));
    float edge=nearStreet*lot*(.69+.31*grime);
    albedo=mix(albedo,vec3(.311,.317,.324)*(1.+(gravel-.32)+.84*(grime-.5)),edge*.48);
    vec3 mulch=vec3(ground.g*.86,ground.g*1.24,ground.b*1.19);
    float relief=(ground.g-.234)*1.35+(finer.g-.234)*nearWeight*1.37;
    albedo=mix(albedo,albedo*(1.+relief)+mulch*.115,lawn*close);
    n=normalize(n+vec3(finer.g-.21,0.,ground.g-.25)*lawn*nearWeight*.65);
 }
 // Wind-scoured Hachijo ridges. Broad bands follow the terrain, while fine
 // tussocks vary within a six-metre canopy cell and fade before they alias.
 if(uStep>4.&&vWorld.y>430.&&d<2700.){
   float scrub=smoothstep(430.,620.,vWorld.y)*(1.-smoothstep(.10,.285,biome.r));
   scrub*=smoothstep(.0,.015,biome.r)*(1.-cliff)*(1.-nearStreet)*(1.-smoothstep(1550.,2700.,d));
   vec2 verge=mat2(.84,.543,-.543,.84)*p;
   float reed=fbm(verge*vec2(.018,.0064)+macro*.167);
   float bunch=fbm(verge*vec2(.155,.058)+vec2(macro,reed)*.51);
   float stems=texture2D(uTurf,verge*vec2(.071,.037)).g;
   float grain=(n2(verge*vec2(.853,.465)+bunch)-.5)*(1.-smoothstep(250.,760.,d));
   float gold=smoothstep(.287,.748,.56*reed+.23*macro+.21*bunch);
   vec3 meadow=mix(vec3(.82,.889,.756),vec3(1.26,1.14,.91),gold);
   float mass=(bunch-.5)*.58+(macro-.5)*.287+(stems-.236)*1.26+grain*.47;
   albedo*=mix(vec3(1.),meadow*(1.+mass),scrub*.73);
   n=normalize(n+scrub*vec3(bunch-.5+grain*.8,0.,stems-.236)*.28);
 }
 if (road>.01) {
    float factor=1.-smoothstep(200.,1300.,d);
    mat2 rot=mat2(.823,.568,-.568,.823);
    float age=fbm(p*.081);
    vec2 tire=p*.071;
    float street=mix(texture2D(uAsphalt,tire).g,texture2D(uAsphalt,rot*tire*1.783).r,
                     smoothstep(.27,.67,age));
    float fine=texture2D(uAsphalt,rot*p*.498).g-.34;
    float wear=.162*(age-.446)+(street-.308)*factor*.71+fine*factor*.385;
    vec3 asphalt=vec3(.247,.264,.274)+wear;
    albedo=mix(albedo,asphalt,road*(1.-shore)*mix(.91,.52,smoothstep(2.,7.,uStep)));
 }
 float shelter=siteShadow(vWorld);
 float direct=max(.0,dot(n,uSun))*vShadow*sunPatch(vWorld)*(1.-occlusion.x*.84)*shelter;
 // Retain a fine canopy and forest shadow texture beyond the last individual tree.
 float farWood=growth*smoothstep(450.,1300.,d);
 if(farWood>0.){
   float tips=fbm(p*.291);
   albedo*=1.+(tips-.49)*1.37*farWood;
   direct*=1.-farWood*(.37-.33*tips);
 }
 vec3 skyTint=mix(vec3(.22,.318,.50),vec3(.52,.64,.754),uDay);
 vec3 sun=direct*sunRGB()*(1.-overcast()*.79)*1.06;
 vec3 lit=albedo*(skyTint*(.556+.444*n.y)*(.819+.181*shelter)+sun);
 lit*=mix(.36,1.,max(uDay,.72*uLow))*(1.-.18*uRain);
 // Directional ambient occlusion at building/forest edges.
 lit*=1.-occlusion.y*mix(.34,.03,smoothstep(450.,1400.,d));
 float rotorShadow=length((p-uRotor.xz)+uSun.xz*(uRotor.y-vWorld.y)/max(.26,uSun.y));
 lit*=1.-.31*(1.-smoothstep(1.,5.,rotorShadow))*uDay*(1.-smoothstep(8.,150.,uRotor.y-vWorld.y));
 vec3 spill=aircraftLight(vWorld)+airfieldLight(vWorld);
 if(uNight>.005&&nearStreet>.04){
   float lamps=smoothstep(.41,.774,n2(p*.0592)+n2(p*.1321)*.30);
   float district=uStep<4.?1.-smoothstep(-540.,-340.,p.y):1.;
   spill+=vec3(1.,.643,.314)*nearStreet*lamps*district*uNight*.227;
 }
 lit=(lit+albedo*spill*(.33+.91*uNight))*wheelContact(vWorld);
 vec3 color=haze(lit,dir,d,vWorld.y);
 gl_FragColor=vec4(applyClouds(color,dir,d),1.);
}
