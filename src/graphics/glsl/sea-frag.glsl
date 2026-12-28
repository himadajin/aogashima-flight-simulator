#include <logdepthbuf_pars_fragment>
uniform sampler2D uCoast,uWaves;
uniform vec4 uArea;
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
 float fleck=sat(dot(rf,uSun));
 float light=sunPatch(vWorld)*siteShadow(vWorld);
 float sunlight=light*(1.-overcast()*.84)*smoothstep(-.055,.09,uSun.y);
 float sunSpread=1.-smoothstep(.0,.36,rough);
 float sunGlint=pow(fleck,540.+sunSpread*630.)*1.28+pow(fleck,72.)*.29;
 sunGlint+=pow(fleck,3200.)*2.;
 float clear=smoothstep(-.05,.36,uSun.y);
 vec3 base=mix(vec3(.01,.044,.088),vec3(.006,.125,.232),uDay);
 base+=vec3(.016,.128,.184)*clear*(.4+.6*calm);
 base*=.55+.51*light;
 float shallow=exp(-depth*.125)*(1.-smoothstep(35.,44.,depth));
 vec3 shoals=vec3(.038,.56,.562)*(.52+.6*light)*(.29+.71*uDay);
 base=mix(base,shoals,shallow);
 float swell=fbm((p-uWeatherOffset*.44)*.028);
 base*=.86+.24*swell+.12*sat(vHeight);
 vec3 water=mix(base,reflected,fr*.78+.044);
 water+=sunRGB()*sunGlint*sunlight;
 water+=vec3(.76,.863,1.)*pow(sat(dot(rf,-uSun)),780.)*.72*(1.-uDay)*(1.-overcast());
 // White crests off volcanic rock. The surf advances with the swell.
 float foam=0.;
 if(depth<15.||wash>.0||wind>5.) {
   float ripple=fbm(p*.36-uWeatherOffset*.093);
   float line=depth+sin(uTime*1.5+swell*4.)*.73-swell*4.4;
   float surf=1.-smoothstep(-.2,3.+wind*.19,line);
   foam=surf*smoothstep(.29,.64,ripple+.3*surf);
   foam+=smoothstep(.65,.81,ripple)*smoothstep(5.,14.,wind)*smoothstep(.31,.75,swell)*.81;
   foam+=wash*smoothstep(.26,.72,ripple)*(.56+.39*sin(r*.68-uTime*1.6));
 }
 water=mix(water,vec3(.88,.953,1.)*(.14+.84*uDay),sat(foam));
 float shadow=length(p-uRotor.xz+uSun.xz*uRotor.y/max(.22,uSun.y));
 water*=1.-(.32*(1.-smoothstep(.9,5.,shadow))+.12*(1.-smoothstep(5.,7.,shadow)))*sunlight*(1.-smoothstep(10.,170.,uRotor.y));
 float horizon=1.-exp(-d/max(1500.,uRange)*1.3);
 water=mix(water,skyBase(vec3(dir.x,.0,dir.z)),horizon*.87);
 float camInCloud=smoothstep(uBase-130.,uBase+100.,uEye.y)*(1.-smoothstep(uBase+uDepth*.75,uBase+uDepth,uEye.y));
 water=mix(water,skyBase(dir),camInCloud*overcast()*(1.-exp(-d*.002)));
 gl_FragColor=vec4(applyClouds(water,dir,d),1.);
}
