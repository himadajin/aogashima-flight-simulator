uniform mat3 uRotation,uBack;
uniform sampler2D uHistory;
uniform float uPhase,uMemory;
uniform vec2 uScale;
varying vec2 vUv;

float weather(vec3 p){
 vec2 basis=(p.xz-uWeatherOffset*1.24)*.00053;
 return n2(basis)+.40*n2(basis*2.36+5.)+.16*n2(basis*5.1);
}
float field(vec3 p,float h,float density,bool coarse){
 float profile=smoothstep(.0,.16,h)*(1.-smoothstep(.26,1.,h));
 vec3 w=(p-vec3(uWeatherOffset.x,0.,uWeatherOffset.y))*vec3(.0032,.0043,.0032);
 float shape=n3(w)+.48*n3(w*2.06);
 if(!coarse) shape+=.23*n3(w*4.26)+.11*n3(w*9.5);
 else shape+=.17;
 return sat((density + .55*shape -1.865+uCover*.985 - .64*(1.-profile))*3.6)*profile;
}
float stars(vec3 d) {
 vec3 v=d*540.;
 vec3 g=floor(v);
 float rnd=fract(sin(dot(mod(g,113.),vec3(38.27,11.3,65.19)))*15731.743);
 return smoothstep(.982,1.,rnd)*(1.-smoothstep(.12,.52,length(fract(v)-.5)));
}
void main(){
 vec3 rd=normalize(uRotation*vec3((vUv*2.-1.)*uScale,-1.));
 vec3 sky=skyBase(rd);
 float mu=max(0.,dot(rd,uSun));
 float moon=max(0.,dot(rd,-uSun));
 float dusk=smoothstep(-.09,.018,uSun.y);
 float speck=fract(texture2D(uNoise,gl_FragCoord.xy/256.).b+uPhase);
 float sunCircle=smoothstep(.999931,.999960,mu);
 sky+=sunRGB()*(.22*pow(mu,1300.)+1.5*sunCircle)*dusk;
 if(uDay<.92){
   float band=dot(rd,normalize(vec3(.3,.69,-.6)));
   float nebula=pow(max(0.,1.-abs(band)),11.)*fbm(rd.xy*6.);
   sky+=(1.-uDay)*smoothstep(.01,.25,rd.y)*(vec3(.12,.109,.166)*nebula+
     stars(rd)*(1.+nebula*3.)+vec3(.86,.91,1.)*(smoothstep(.99988,.99994,moon)+pow(moon,42.)*.16));
 }
 // High, wind-stretched cirrus.
 if(rd.y>.012){
   vec2 farP=(uEye.xz-uWeatherOffset*1.7+rd.xz*max(500.,7400.-uEye.y)/rd.y)*vec2(.00031,.00125);
   float thin=smoothstep(.55,.82,fbm(farP+vec2(fbm(farP*.4)*1.3,0.)));
   sky=mix(sky,mix(vec3(.14,.18,.27),mix(vec3(1.),sunRGB(),uLow*.5),uDay),.53*thin*smoothstep(.015,.31,rd.y));
 }
 float start=0.,finish=0.;
 float farDist=mix(15000.,33500.,uQuality);
 if(abs(rd.y)>.0001){
  float t0=(uBase-uEye.y)/rd.y,t1=(uBase+uDepth-uEye.y)/rd.y;
  start=max(0.,min(t0,t1));
  finish=min(farDist,max(t0,t1));
 }else if(uEye.y>uBase&&uEye.y<uBase+uDepth)finish=farDist;
 float trans=1.;
 vec3 light=vec3(0.);
 if(finish>start && uCover>.08) {
  float count=12.+floor(uQuality*20.);
  float focus=(1.-smoothstep(.0,1900.,start))*.924;
  float prev=start;
  vec3 sun=normalize(vec3(uSun.x,max(.18,uSun.y),uSun.z));
  vec3 shade=mix(vec3(.036,.065,.106),mix(vec3(.37,.48,.615),vec3(.39,.423,.475),overcast()),uDay);
  shade=mix(shade,vec3(.36,.30,.385),uLow*.85);
  vec3 direct=mix(vec3(.108,.15,.225),mix(sunRGB(),vec3(1.),.16)*1.17,dusk);
  for(int i=0;i<32;i++){
   if(float(i)>=count || trans<.015)break;
   float u=(float(i)+1.)/count;
   float end=mix(start,finish,mix(u,u*u,focus));
   float stepLen=end-prev;
   float t=prev+stepLen*(speck*.81+.095);
   prev=end;
   vec3 p=uEye+rd*t;
   float h=(p.y-uBase)/uDepth+.16*(n2(p.xz*.0016-uWeatherOffset*.0016)-.55);
   // field() is exactly zero outside 0..1, so skip only this sample's noise.
   if(h<=0.||h>=1.)continue;
   float density=weather(p);
   if(density>.86-uCover*.9){
    float a=field(p,h,density,false);
    if(a>.005){
     // The light direction always points up, so shadow samples can only leave through the top.
     float nearH=h+122.*sun.y/uDepth,shadow=0.;
     if(nearH<1.)shadow=field(p+sun*122.,nearH,density,true);
     if(uQuality>.29){
      float farH=h+255.*sun.y/uDepth,distant=0.;
      if(farH<1.)distant=field(p+sun*255.,farH,weather(p+sun*255.),true);
      shadow=shadow*.68+.5*distant;
     }
     float silver=pow(mu,12.)*.31+pow(mu,70.)*.67;
     float lit=sat(.55+h*.52-.72*shadow-.15*a+.45*(1.-overcast())*h);
     vec3 tint=mix(shade,direct,lit*(1.-.45*overcast()));
     tint+=silver*direct*exp(-3.*a);
     float atmos=1.-exp(-t*(.000042+uRain*.00014));
     tint=mix(tint,skyBase(rd),atmos);
     float alpha=1.-exp(-a*stepLen*.011);
     light+=trans*alpha*tint;
     trans*=1.-alpha;
    }
   }
  }
 }
 sky=sky*trans+light;
 float inside=smoothstep(uBase-13.,uBase+164.,uEye.y)*
   (1.-smoothstep(uBase+.695*uDepth,uBase+uDepth,uEye.y))*smoothstep(.71,.946,uCover);
 vec3 vapour=mix(vec3(.06,.085,.119),vec3(.592,.645,.703),uDay)*(.943+.085*rd.y);
 sky=mix(sky,vapour,inside*.56);
 trans*=1.-inside;
 vec4 outColor=vec4(sky+(speck-.5)/255.,1.-trans);
 vec3 prev=uBack*rd;
 vec2 coords=prev.xy/(-prev.z*uScale)*.5+.5;
 if (prev.z<0. && all(greaterThan(coords,vec2(.001))) && all(lessThan(coords,vec2(.999)))) {
   vec4 history=texture2D(uHistory,coords);
   float persistence=uMemory*smoothstep(.0,.08,max(history.a,outColor.a));
   outColor=mix(outColor,history,persistence);
 }
 gl_FragColor=outColor;
}
