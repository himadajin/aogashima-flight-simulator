uniform sampler2D uNoise;
uniform vec3 uEye,uSun;
uniform vec4 uRotor;
uniform vec2 uWind,uWeatherOffset;
uniform float uTime,uDay,uLow,uCover,uRain,uRange,uBase,uDepth,uEarth,uQuality;
const float PI=3.14159265359;
float sat(float x){return clamp(x,0.,1.);}
float n2(vec2 p){
 vec2 f=fract(p);
 f=f*f*(3.-2.*f);
 return texture2D(uNoise,(floor(p)+f+.5)/256.).r;
}
float n3(vec3 p) {
 vec3 f=fract(p); f=f*f*(3.-2.*f);
 vec3 i=floor(p);
 vec2 s=(i.xy+i.z*vec2(37.,17.)+f.xy+.5)/256.;
 vec2 h=texture2D(uNoise,s).rg;
 return mix(h.x,h.y,f.z);
}
float fbm(vec2 p){
 mat2 r=mat2(.8,.6,-.6,.8);
 return n2(p)*.54+n2(r*p*2.11)*.26+n2(p*4.54)*.135+n2(r*p*9.2)*.065;
}
float overcast(){return smoothstep(.58,.98,uCover)*(1.-smoothstep(uBase,uBase+uDepth,uEye.y));}
vec3 sunRGB(){
 return mix(vec3(1.,.95,.84),vec3(1.,.48,.18),uLow);
}
vec3 skyBase(vec3 dir){
 float up=max(0.,dir.y);
 float mu=max(0.,dot(dir,uSun));
 float away=dot(dir,uSun)*.5+.5;
 float high=sat(uEye.y*.00019);
 float day=uDay;
 vec3 zenith=mix(vec3(.017,.035,.097),vec3(.115,.393,.668)-vec3(.07,.13,.16)*high,day);
 vec3 edge=mix(vec3(.105,.156,.241),vec3(.77,.865,.915),day);
 edge=mix(edge,mix(vec3(.705,.51,.58),vec3(1.12,.735,.435),away*away),uLow);
 zenith=mix(zenith,vec3(.075,.22,.418),uLow*.9);
 float air=pow(1.-up,.95+high*.35)*exp(-up*2.65);
 vec3 sky=mix(zenith,edge,air);
 sky+=vec3(.086,.078,.052)*day*(1.-air)*(1.-up);
 sky+=sunRGB()*(pow(mu,6.)*.19+pow(mu,48.)*.26+pow(mu,480.)*.24)*smoothstep(-.11,.04,uSun.y);
 float gray=overcast();
 sky=mix(sky,mix(vec3(.068,.101,.16),mix(vec3(.66,.71,.748),vec3(.25,.33,.422),smoothstep(0.,.62,up)),day),gray*.82);
 return sky;
}
float sunPatch(vec3 pos){
 vec2 p=(pos.xz-uWeatherOffset-uSun.xz*max(0.,uBase-pos.y)/max(.24,uSun.y))*.00053;
 float cover=n2(p)+.4*n2(p*2.36+5.)+.16*n2(p*5.1);
 return mix(1.-.74*smoothstep(1.23-uCover*.97,1.64-uCover*.97,cover),1.,smoothstep(uBase,uDepth+uBase,pos.y));
}
float mistAmount(float d,float h){
 float altitude=smoothstep(uBase,uBase+uDepth*.65,h);
 float veil=1.-exp(-d/max(600.,uRange)*1.31);
 float clouds=smoothstep(uBase-100.,uBase+120.,uEye.y)*(1.-smoothstep(uBase+uDepth*.7,uBase+uDepth,uEye.y));
 float dim=clouds*smoothstep(.56,.92,uCover)*.52*(1.-exp(-d*.004));
 return sat(mix(veil*(1.-.44*altitude),1.,dim));
}
vec3 haze(vec3 color,vec3 dir,float d,float height){
 vec3 veil=skyBase(normalize(vec3(dir.x,max(.02,dir.y*.45),dir.z)));
 return mix(color,veil,mistAmount(d,height));
}
