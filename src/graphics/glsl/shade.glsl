uniform sampler2DShadow uTownShadow;
uniform mat4 uFromSun;
uniform float uSunRadius,uShadowTap,uShadowMix;

// A hardware depth comparison at four sub-pixel offsets for industrial structures,
// streets and buildings. A second, tighter map follows the moving airframe.
float siteShadow(vec3 world) {
 if(uShadowMix<=0.)return 1.;
 vec3 s=(uFromSun*vec4(world,1.)).xyz*.5+.5;
 vec2 edge=abs(s.xy-.5);
 float blend=(1.-smoothstep(.404,.495,max(edge.x,edge.y)))*uShadowMix;
 if(blend<=.001||s.z<0.||s.z>=1.)return 1.;
 // Offset along the receiver plane across the PCF footprint. With a low
 // sun a fixed bias makes even a horizontal roof self-shadow in stripes.
 vec3 normal=cross(dFdx(s),dFdy(s));
 float slope=length(normal.xy)/max(1e-13,abs(normal.z));
 s.z-=uSunRadius+min(.00138,slope*uShadowTap*.81);
 vec3 a=vec3(.69,.27,0.)*uShadowTap;
 vec3 b=vec3(-.27,.69,0.)*uShadowTap;
 float visible=texture(uTownShadow,s+a)+texture(uTownShadow,s-a)
              +texture(uTownShadow,s+b)+texture(uTownShadow,s-b);
 return mix(1.,visible*.25,blend);
}


uniform vec4 uLandingLamp,uBeacon;
uniform vec3 uForward,uWheels[3];

// Local spill in display space, shared by rock, water and man-made surfaces.
// Low gear exposes the light. Pitch and bank rotate the beam with the aircraft.
vec3 aircraftLight(vec3 p){
 vec3 ray=p-uLandingLamp.xyz;
 float d2=dot(ray,ray);
 if(d2>51529.)return vec3(.0);
 float aim=max(.0,dot(ray,uForward)*inversesqrt(max(.0001,d2)));
 float focus=smoothstep(.721,.961,aim)*.167+.91*pow(aim,46.);
 float spill=uLandingLamp.w*focus*(1.-smoothstep(18300.,51529.,d2))/(1.+.000495*d2);
 vec3 b=p-uBeacon.xyz;
 return vec3(1.,.909,.711)*spill+vec3(.688,.015,.003)*uBeacon.w/(1.+.742*dot(b,b));
}
float wheelContact(vec3 p){
 vec3 delta=p-uBeacon.xyz;
 if(dot(delta,delta)>68.)return 1.;
 float shadow=0.;
 for(int i=0;i<3;i++){
   vec3 sep=p-uWheels[i];
   sep.y*=3.2;
   float r2=dot(sep,sep);
   shadow+=.55*exp(-29.*r2)+.268*exp(-3.9*r2);
 }
 float under=exp(-dot(delta.xz,delta.xz)*.187-delta.y*delta.y*.624);
 return max(.116,1.-shadow-under*.218);
}

uniform float uNight;
float poolAt(vec2 p,float span){
 return exp(-dot(p,p)/(span*span));
}
// Inverse model transforms from world/airfields.json. Matrix columns
// convert world offsets to the local coordinates used for the lights.
vec3 airfieldLight(vec3 p){
 if(uNight<.01)return vec3(.0);
 if(p.z< -70000.){
   vec2 a=mat2(.93678,.34988,-.34988,.93678)*(p.xz-vec2(2110.,-73075.));
   if(abs(a.x)>1300.||abs(a.y)>240.)return vec3(.0);
   float strip=0.;
   if(abs(a.x-221.)<1011.){
     vec2 edge=vec2(mod(a.x-206.,30.)-15.,abs(a.y-159.)-23.83);
     strip=.34*poolAt(edge,3.4);
   }
   vec3 result=vec3(1.,.836,.651)*strip;
   if(abs(a.x)<190.){
     vec2 box=vec2(min(abs(a.x+83.),abs(a.x+40.)),a.y+35.);
     box.x=min(box.x,min(abs(a.x-57.),abs(a.x-89.)));
     float main=.158*poolAt(a*vec2(.51,1.),71.)+.56*poolAt(box*vec2(1.05,.73),25.);
     float hall=poolAt(vec2(max(0.,abs(a.x)-55.),a.y+75.),21.);
     vec3 flood=vec3(.96,.911,.805)*main+vec3(.88,.953,1.)*hall*.316;
     result+=flood*(1.-smoothstep(103.,129.,p.y));
   }
   return uNight*result;
 }
 if(abs(p.z+1231.2)>81.||abs(p.x+55.)>81.)return vec3(.0);
 vec2 a=abs(mat2(.9703,.24192,-.24192,.9703)*(p.xz-vec2(-55.,-1231.2)));
 float lamps=poolAt(a-vec2(20.,23.),6.14);
 vec2 marker=vec2(a.x-16.23,abs(mod(a.y+3.73,7.46)-3.73));
 float green=poolAt(marker,1.51)*(1.-smoothstep(15.,18.,a.y));
 return uNight*(vec3(1.,.79,.521)*lamps*.481+vec3(.21,1.,.72)*green*.62+
         vec3(.71,.81,.99)*poolAt(a,21.)*.154);
}
