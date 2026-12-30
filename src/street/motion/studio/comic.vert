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
uniform highp vec4 outfit;
uniform vec3 skinColor;
uniform vec3 hairColor;
uniform float model;
uniform vec3 camera;
uniform float closing;
uniform vec3 target;
#ifdef MAP_VIEW
uniform bool mapShadow;
uniform vec2 mapCast;
out float mapHeight;
#endif
#ifdef STADIUM
uniform mat3 trackView;
uniform vec2 trackLens;
uniform bool mirror;
out float opacity;
out float soleDown;
#endif
out vec3 n;
out vec3 eye;
out vec3 base;
out vec3 local;
flat out int tag;
flat out int shoePart;
// IDENTITY_VERTEX
#ifdef TEAM_REPLAY
layout(location=5) in vec3 joints;
layout(location=6) in vec3 supportOffset;
layout(location=7) in vec3 supportNormal;
layout(location=8) in vec3 runOffset;
layout(location=9) in vec3 runNormal;
uniform float grip;
uniform vec4 bones[50];
void pose(inout vec3 p,inout vec3 normal){
  int i=2*int(joints.x),j=2*int(joints.y);
  float t=joints.z/255.;
  // IDENTITY_POSE
  vec4 a=bones[i],b=bones[j];
  float alignment=dot(a,b);
  float lift=0.;
  // Dual-quaternion skinning can balloon the back of the shorts during
  // a high knee drive. Ease the panel in only as the hip actually folds.
  if(i==0 && supportOffset.x>0.){
    // Both legs retain the original fit while the torso pitches down
    // in the starting crouch. The root rotates about X in model space.
    float angle=1.-abs(alignment);
    float fold=smoothstep(.04,.4,angle)*(1.-smoothstep(.41,.70,abs(a.x)))*supportOffset.x/127.;
    // Take up the deeper fold in Zoe's hem vertically after rotation.
    lift=.026*model*fold;
    t*=1.-.4*fold*smoothstep(.716,.825,p.y);
    vec2 scale=vec2(1.)-vec2(.11,.23)*fold;
    p.xz*=scale;
    normal.xz/=scale;
    normal=normalize(normal);
  }
  float u=alignment<0.?-t:t;
  vec4 q=a*(1.-t)+b*u;
  vec4 d=bones[i+1]*(1.-t)+bones[j+1]*u;
  float k=inversesqrt(dot(q,q));
  q*=k;
  d*=k;
  p+=2.*(cross(q.xyz,cross(q.xyz,p)+q.w*p)+q.w*d.xyz-d.w*q.xyz+cross(q.xyz,d.xyz));
  p.y+=lift;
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
  // The shoe panels are separate painted triangles. Retain their material
  // before applying the team palette, including the matching heel and lace.
  shoePart=tag==3 ? int(rgb.r*255.+.5) : -1;
#ifdef STADIUM
  // The underside stays the underside even when the heel swings up.
  soleDown=-norm.y;
#endif
  if(tag==10){
    float lid=clamp(1.-pow(abs(abs(local.x)-.034)*61.,2.),0.,1.);
    local.y-=.0108*lid*closing;
    local.z+=.0009*lid*closing;
  }
  vec3 p=local;
  n=norm;
  // APPLY_IDENTITY
#ifdef TEAM_REPLAY
  // Release the pads into a relaxed, open hand. These independent
  // corrections share the forearm frame and never move the arm itself.
  if(dot(supportNormal,supportNormal)>.5){
    float support=1.-smoothstep(.12,.55,grip);
    float running=smoothstep(.04,.65,grip);
    p+=support*.0002*supportOffset+running*.00025*runOffset;
    n=normalize(mix(mix(n,supportNormal,support),runNormal,running));
  }
  pose(p,n);
#endif
#ifdef STADIUM
  // RCB2 travels down +Z in metres. Track lanes travel down +X.
  p=vec3(p.z,p.y+target.x,-p.x)*190.+vec3(target.y,0.,target.z);
  vec3 view=trackView*(p-camera);
  eye=-view;
  n=trackView*vec3(n.z,n.y,-n.x);
  n.z=-n.z;
  eye.z=-eye.z;
  opacity=mirror?.53*(1.-smoothstep(0.,177.,p.y)):1.;
  if(mirror)view=trackView*(vec3(p.x,-p.y,p.z)-camera);
  gl_Position=vec4(view.xy*trackLens,view.z-14.,view.z);
#else
  float c=cos(camera.x),s=sin(camera.x);
  mat2 spin=mat2(c,-s,s,c);
#ifdef MAP_VIEW
  // Rotate the rig into the map before projecting its posed geometry.
  // The cast vector is already in map space, independent of heading.
  p.y+=target.x;
  mapHeight=max(0.,p.y);
  p.xz=spin*p.xz;
  if(mapShadow){
    p.xz+=mapCast*mapHeight;
    p.y=0.;
  }
  mat2 tilt=mat2(target.y,target.z,-target.z,target.y);
  p.yz=tilt*p.yz;
  n.xz=spin*n.xz;
  n.yz=tilt*n.yz;
  eye=vec3(0.,0.,1.);
  // Keep the ground pass behind every limb. Lower surfaces win the
  // depth test where several parts of the shadow meet under a shoe.
  float z=mapShadow?.82+.07*mapHeight:-.32*p.z;
  gl_Position=vec4(2.*p.xy/camera.y+vec2(0.,camera.z),z,1.);
#else
  p-=vec3(0.,target.x,target.y);
  p.xz=spin*p.xz;
  n.xz=spin*n.xz;
#endif
#endif
  base=rgb;
  if(tag==1&&skinColor.r>0.)base=skinColor;
  // Preserve the baked strand contrast. The gold cuffs woven through
  // Zoe's braids share tag 5 but sit above the strand colour range.
  if(tag==5&&hairColor.r>0.&&rgb.r<.5){
    float strand=smoothstep(.08+.08*model,.35+.10*model,rgb.r);
    vec3 silver=mix(vec3(1.),vec3(.79,1.,1.13),smoothstep(.72,.90,hairColor.b));
    base=hairColor*silver*mix(.45,1.12,strand)+vec3(.085,.055,.045)*strand;
  }
  // IDENTITY_COLOR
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
#if !defined(STADIUM) && !defined(MAP_VIEW)
  eye=vec3(-p.xy,camera.z-p.z);
  gl_Position=vec4(p.xy*2./vec2(camera.y*target.z,camera.y),-p.z,1.-p.z/camera.z);
#endif
}
