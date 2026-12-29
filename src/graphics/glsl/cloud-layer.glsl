uniform sampler2D uSky;
uniform vec2 uPixels;
vec3 applyClouds(vec3 color,vec3 direction,float d){
 // Intersect the actual sightline with the cloud layer. A horizontal ray
 // while inside cloud can travel kilometres without changing altitude.
 float enter=0.,exitAt=d;
 float v=direction.y,base=uBase-uEye.y,top=base+uDepth;
 if(abs(v)<.00001){
   if(base>0.||top<0.)return color;
 }else{
   float a=base/v,b=top/v;
   enter=max(.0,min(a,b));
   exitAt=min(d,max(a,b));
 }
 float traversal=max(0.,exitAt-enter);
 if(traversal<.2)return color;
 float air=1.-exp(-traversal*mix(.0015,.0056,smoothstep(.53,.94,uCover)));
 vec4 cloud=texture2D(uSky,gl_FragCoord.xy/uPixels);
 return mix(color,cloud.rgb,air*smoothstep(.014,.918,cloud.a));
}
