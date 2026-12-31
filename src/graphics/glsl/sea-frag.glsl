#include <logdepthbuf_pars_fragment>
uniform sampler2D uCoast,uWaves,uMirror;
uniform vec2 uFocal;
uniform float uMirrorWeight;
uniform vec4 uArea,uFerry,uFishing;
varying vec3 vWorld;
varying float vHeight;

float bathy(vec2 p) {
 vec2 coord=(p-uArea.xy)/uArea.zw;
 if(any(lessThan(coord,vec2(.0)))||any(greaterThan(coord,vec2(1.))))return -45.;
 return (dot(texture2D(uCoast,coord).rg,vec2(256.,1.))*255.-32768.)/32.;
}

vec2 surface(vec2 p,float span,float velocity) {
 vec2 travel=vec2(uTime*velocity,uTime*.32);
 vec2 a=texture2D(uWaves,(p-travel)/span).rg-.5;
 vec2 b=texture2D(uWaves,(p-.63*travel+.17*p.yx)/span).ba-.5;
 return a+b*.72;
}
// In the moving vessel frame, the turbulent propeller stream and the
// divergent bow waves spread and decay at different rates.
float trail(vec4 ship,vec2 p,float k,float pix,vec2 slope,inout vec3 water){
  vec2 d=(p-ship.xy)/k;
  vec2 axis=ship.zw;
  float a=-dot(d,axis);
  float lateral=dot(d,vec2(-axis.y,axis.x));
  lateral-=dot(uWind,vec2(-axis.y,axis.x))*max(0.,a)*.00673;
  if(a< -40.||a>650.||abs(lateral)>max(19.,22.+a*.345))return 0.;
  float back=max(.0,a+34.);
  float fade=(1.-smoothstep(121.,628.,back))*smoothstep(.0,6.1,back);
  float v=abs(lateral);
  float sight=1.-smoothstep(.39,.69,length(uEye.xz-ship.xy)/max(1.,uRange));
  vec2 bulk=vec2(lateral,back);
  float grain=fbm(bulk*vec2(.138,.068)+vec2(.122,-1.33)*uTime);
  float lace=n2(p*.47+slope*2.54-uWeatherOffset*.083);
  float s=(grain-.49)*2.+(lace-.5)*.62;
  float w=3.15+.028*back+pix*.35/k;
  float foam=0.;
  for(int i=0;i<3;i++){
    float front=back-float(i)*17.;
    float spread=(.318-float(i)*.041)*front;
    float edge=abs(v-spread+s*min(7.,1.+.032*back));
    float ripple=1.-smoothstep(.27,w,edge);
    foam+=ripple*smoothstep(0.,6.,front)*(.946-.225*float(i));
  }
  float propeller=1.-smoothstep(.66,max(.85,4.1+a*.063+2.14*s+pix*.34),v);
  propeller*=smoothstep(18.,38.,a)*(1.-smoothstep(118.,380.,a));
  float bubble=smoothstep(.04,.86,grain*.77+lace*.47);
  foam=fade*sight*(foam*(.16+.66*bubble)+propeller*(.56+.587*bubble));
  float width=smoothstep(.0,17.,back)*(1.-smoothstep(54.,68.,back));
  float mask=width*(1.-smoothstep(5.1,9.5,v));
  water*=1.-mask*.634;
  water+=vec3(.061,.195,.181)*sight*uDay*fade*propeller;
  return foam;
}
void main(){
 #include <logdepthbuf_fragment>
 vec3 v=vWorld-uEye;
 float d=length(v);
 v.y-=dot(v.xz,v.xz)*uEarth;
 vec3 dir=normalize(v);
 vec2 p=vWorld.xz;
 float wind=length(uWind);
 vec2 flow=normalize(uWind+vec2(.001,.001));
 mat2 spin=mat2(flow.x,-flow.y,flow.y,flow.x);
 mat2 rot=mat2(.809,.588,-.588,.809);
 vec2 point=spin*p;
 float deep=bathy(p);
 float depth=max(0.,-deep);
 float pix=clamp(length(fwidth(p)),.015,300.);
 float calm=n2(p*.00091-uWeatherOffset*.0004);
 float rough=sat(.16+wind*.061+.21*(calm-.5));
 vec2 normal=vec2(.061*cos(point.x*.114-uTime*1.058),.027*cos(point.y*.387-uTime*1.948));
 normal+=vec2(.90,.436)*.052*cos(dot(point,vec2(.90,.436))*.213-uTime*1.445);
 normal*=1.-smoothstep(2.,18.,pix);
 normal+=surface(point,1007.,8.4)*.38;
 normal+=surface(rot*point,340.,6.05)*.48*rot;
 normal+=surface(point,105.,2.92)*.54;
 if(pix<28.){
   normal+=surface(rot*point,26.,1.86)*.44*rot;
   normal+=surface(point,6.83,.81)*.32;
   if(pix<1.2)normal+=surface(point,1.79,.44)*.19;
 }
 float r=length(p-uRotor.xz);
 float wash=uRotor.w*(1.-smoothstep(3.,36.,uRotor.y))*(1.-smoothstep(7.,25.,r));
 normal+=normalize(point-spin*uRotor.xz+vec2(.001))*.23*cos(r*2.5-uTime*6.)*wash;
 normal=normal*spin;
 vec3 n=normalize(vec3(normal.x*(.32+rough),1.,normal.y*(.32+rough)));
 vec3 rf=reflect(dir,n);
 rf.y=abs(rf.y);
 float fr=.026+.97*pow(1.-sat(dot(-dir,n)),4.4);
 vec3 reflected=skyBase(rf);
 // Reuse the same moving clouds that are visible through the windscreen.
 vec3 toSky=mat3(viewMatrix)*rf;
 vec2 skyUV=.5+toSky.xy*uFocal*.5/max(.01,-toSky.z);
 float margin=max(abs(skyUV.x-.5),abs(skyUV.y-.5));
 float skyWeight=(1.-smoothstep(.413,.50,margin))*smoothstep(.057,.27,-toSky.z);
 reflected=mix(reflected,texture2D(uSky,skyUV).rgb,.79*skyWeight);
 float crag=0.;
 if(uMirrorWeight>.01 && fr>.037){
   vec2 plane=(gl_FragCoord.xy/uPixels-.5)*.883+.5;
   vec3 slope=mat3(viewMatrix)*vec3(n.x,0.,n.z);
   vec2 offset=vec2(slope.x*.126,-slope.z*.247+normal.x*.069)*(.76+rough*.39);
   vec4 mirror=texture2D(uMirror,plane+offset);
   crag=mirror.a*uMirrorWeight*(1.-rough*.37);
   reflected=mix(reflected,mirror.rgb/max(.12,mirror.a),crag);
 }
 float fleck=sat(dot(rf,uSun));
 float light=sunPatch(vWorld)*siteShadow(vWorld);
 float sunlight=light*(1.-overcast()*.84)*smoothstep(-.055,.09,uSun.y);
 float sunSpread=1.-smoothstep(.0,.36,rough);
 float sunGlint=pow(fleck,540.+sunSpread*630.)*1.28+pow(fleck,72.)*.29;
 sunGlint+=pow(fleck,3200.)*2.;
 float clear=smoothstep(-.05,.36,uSun.y);
 vec3 base=mix(vec3(.009,.039,.073),vec3(.004,.113,.221),uDay);
 base+=vec3(.021,.138,.192)*clear*(.33+.73*calm);
 base*=.42+.65*light;
 base*=.982-.26*crag;
 float shallow=exp(-depth*.108)*(1.-smoothstep(35.,44.,depth));
 vec3 shoals=vec3(.047,.527,.525)*(.31+.69*light)*(.184+.816*uDay);
 base=mix(base,shoals,shallow);
 float swell=fbm((p-uWeatherOffset*.44)*.028);
 base*=.86+.24*swell+.12*sat(vHeight);
 vec3 water=mix(base,reflected,fr*.78+.044);
 water+=sunRGB()*sunGlint*sunlight*(1.-crag);
 water+=vec3(.76,.863,1.)*pow(sat(dot(rf,-uSun)),780.)*.72*(1.-uDay)*(1.-overcast());
 // White crests off volcanic rock. The surf advances with the swell.
 float foam=0.;
 if(depth<15.||wash>.0||wind>5.) {
   vec2 current=p-uWeatherOffset*.11;
   float ripple=fbm(current*.37);
   float detail=0.;
   // Wind alone needs only the ripple. The fine lace is for surf and rotor wash.
   if(depth<15.||wash>.0){
     float lace=n2(current*2.67+normal*1.25);
     detail=mix(ripple,.29*ripple+.49*lace+.22*n2(p*10.+uTime*.32),1.-smoothstep(.25,1.5,pix));
   }
   if(depth<15.){
     float turbulence=fbm(p*.056+normal*.221);
     float phase=depth*1.08+uTime*1.58+turbulence*7.2;
     float crest=.5+.5*sin(phase+1.14*swell);
     float release=1.-smoothstep(.2,6.2+wind*.166,depth);
     float white=release*(.36+.51*crest+.28*turbulence);
     float filaments=smoothstep(.34,.77,detail*.78+ripple*.22+.24*white);
     float sheet=1.-smoothstep(-.13,1.54+wind*.101,depth-.69*crest+.47*normal.y);
     foam=(.19+.82*filaments)*white+sheet*(.17+.59*detail);
     water+=vec3(.067,.237,.214)*release*release*sat(light+.17)*uDay;
     water*=mix(.73,1.,smoothstep(.03,2.4,depth));
   }
   float whitecap=smoothstep(.631,.825,ripple)*smoothstep(4.1,14.,wind);
   foam+=whitecap*smoothstep(.29,.78,swell)*smoothstep(-.2,.55,vHeight+.27)*.83;
   if(wash>.0)foam+=wash*smoothstep(.24,.73,detail+.17*(ripple-.5))*(.43+.31*sin(r*.84-uTime*2.7));
 }
 if(distance(uEye.xz,uFerry.xy)<9850. && distance(p,uFerry.xy)<674.)
   foam+=trail(uFerry,p,1.,pix,normal,water);
 if(distance(uEye.xz,uFishing.xy)<4380. && distance(p,uFishing.xy)<164.)
   foam+=trail(uFishing,p,.208,pix,normal,water);
 vec3 aerated=mix(vec3(.549,.682,.741),vec3(.935,.976,1.),light);
 water=mix(water,aerated*(.14+.843*uDay),sat(foam));
 float shadow=length(p-uRotor.xz+uSun.xz*uRotor.y/max(.22,uSun.y));
 water*=1.-(.32*(1.-smoothstep(.9,5.,shadow))+.12*(1.-smoothstep(5.,7.,shadow)))*sunlight*(1.-smoothstep(10.,170.,uRotor.y));
 water+=aircraftLight(vWorld)*(.12+uNight*.31)*(.36+foam+sat(vHeight*.66+.44));
 float horizon=mistAmount(d,.0);
 water=mix(water,skyBase(vec3(dir.x,.0,dir.z)),horizon*.87);
 gl_FragColor=vec4(applyClouds(water,dir,d),1.);
}
