#version 300 es
precision highp float;
layout(location=0) in vec3 point;
layout(location=1) in vec3 norm;
layout(location=2) in vec3 rgb;
layout(location=3) in float kind;
layout(location=4) in float design;
uniform float style;
uniform vec3 accentColor;
uniform vec3 fabricColor;
uniform vec3 skinColor;
uniform vec3 hairColor;
uniform float model;
uniform vec3 camera;
uniform float closing;
uniform vec3 target;
out vec3 n;
out vec3 eye;
out vec3 base;
out vec3 local;
flat out int tag;
#ifdef TEAM_REPLAY
layout(location=5) in vec3 joints;
layout(location=6) in vec3 supportOffset;
layout(location=7) in vec3 supportNormal;
uniform float grip;
uniform vec4 bones[50];
void pose(inout vec3 p,inout vec3 normal){
  int i=2*int(joints.x),j=2*int(joints.y);
  vec4 a=bones[i],b=bones[j];
  float t=joints.z/255.;
  float u=dot(a,b)<0.?-t:t;
  vec4 q=a*(1.-t)+b*u;
  vec4 d=bones[i+1]*(1.-t)+bones[j+1]*u;
  float k=inversesqrt(dot(q,q));
  q*=k;
  d*=k;
  p+=2.*(cross(q.xyz,cross(q.xyz,p)+q.w*p)+q.w*d.xyz-d.w*q.xyz+cross(q.xyz,d.xyz));
  normal+=2.*cross(q.xyz,cross(q.xyz,normal)+q.w*normal);
}
#endif
void main(){
  tag=int(kind+.5);
  if((tag==6||tag==7)&&abs(design-style)>.5){
    gl_Position=vec4(0.,0.,2.,1.);
    return;
  }
  local=point/14500.;
  if(tag==10){
    float lid=clamp(1.-pow(abs(abs(local.x)-.034)*61.,2.),0.,1.);
    local.y-=.0108*lid*closing;
    local.z+=.0009*lid*closing;
  }
  float c=cos(camera.x),s=sin(camera.x);
  mat2 spin=mat2(c,-s,s,c);
  vec3 p=local;
  n=norm;
#ifdef TEAM_REPLAY
  // Keep the pads flat until the hand leaves the ground. The correction
  // uses 0.2 mm units in bind space and fades before the running cycle.
  if(grip<.55&&dot(supportNormal,supportNormal)>.5){
    float support=1.-smoothstep(.12,.55,grip);
    p+=support*.0002*supportOffset;
    n=normalize(mix(n,supportNormal,support));
  }
  // Fold the relaxed fingers toward the palm once the track releases.
  if(tag==1&&abs(p.x)>mix(.238,.212,model)&&p.y<.79){
    float y=mix(.765,.754,model);
    float bend=grip*sign(p.x)*smoothstep(-.018,.062,y-p.y);
    float c=cos(bend),s=sin(bend);
    mat2 curl=mat2(c,-s,s,c);
    vec2 knuckle=vec2(sign(p.x)*mix(.296,.251,model),y);
    p.xy=knuckle+curl*(p.xy-knuckle);
    n.xy=curl*n.xy;
  }
  pose(p,n);
#endif
  p-=vec3(0.,target.x,target.y);
  p.xz=spin*p.xz;
  n.xz=spin*n.xz;
  base=rgb;
  if(tag==1&&skinColor.r>0.)base=skinColor;
  // Preserve the baked strand contrast. The gold cuffs woven through
  // Zoe's braids share tag 5 but sit above the strand colour range.
  if(tag==5&&hairColor.r>0.&&rgb.r<.5){
    float strand=smoothstep(.08+.08*model,.35+.10*model,rgb.r);
    vec3 silver=mix(vec3(1.),vec3(.79,1.,1.13),smoothstep(.72,.90,hairColor.b));
    base=hairColor*silver*mix(.45,1.12,strand)+vec3(.085,.055,.045)*strand;
  }
  // An unset uniform leaves inspection mode in its original colours.
  // Change jersey, shorts and shoe trim without recolouring the lenses.
  if((tag==2||tag==3)&&max(accentColor.r,accentColor.g)>0.){
    vec3 srgb=rgb*255.;
    float light=dot(fabricColor,vec3(.22,.71,.07));
    vec3 fabric=mix(fabricColor,fabricColor*vec3(.72,.76,.81),smoothstep(.58,.88,light));
    if((srgb.r<1.&&srgb.g>236.)||(srgb.r>254.&&srgb.g<42.))base=accentColor;
    else if(abs(srgb.r-22.)<.5)base=fabric;
    else if(tag==2&&abs(srgb.r-12.)<.5)base=fabric*.73;
    else if(tag==2&&light>.65&&srgb.r>233.)base=vec3(.05,.085,.19);
  }
  eye=vec3(-p.xy,camera.z-p.z);
  gl_Position=vec4(p.xy*2./vec2(camera.y*target.z,camera.y),-p.z,1.-p.z/camera.z);
}
