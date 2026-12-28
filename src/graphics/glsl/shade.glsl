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
