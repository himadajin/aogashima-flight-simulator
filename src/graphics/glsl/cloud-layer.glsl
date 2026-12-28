uniform sampler2D uSky;
uniform vec2 uPixels;
vec3 applyClouds(vec3 color,vec3 direction,float d){
 if(uEye.y<uBase && direction.y<=0.)return color;
 float y2=uEye.y+d*direction.y;
 float a=min(y2,uEye.y),b=max(uEye.y,y2);
 float traversal=max(0.,min(b,uBase+uDepth)-max(a,uBase));
 float amount=smoothstep(0.,min(350.,uDepth*.5),traversal);
 if(amount>.001){
   vec4 s=texture2D(uSky,gl_FragCoord.xy/uPixels);
   color=mix(color,s.rgb,amount*smoothstep(.02,.96,s.a));
 }
 return color;
}
