#version 300 es
precision highp float;
layout(location=0) in vec3 point;
layout(location=1) in vec3 norm;
layout(location=2) in vec3 rgb;
layout(location=3) in float kind;
layout(location=4) in float design;
uniform float style;
uniform vec3 camera;
uniform float closing;
uniform vec3 target;
out vec3 n;
out vec3 eye;
out vec3 base;
out vec3 local;
flat out int tag;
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
  vec3 p=local-vec3(0.,target.x,target.y);
  p.xz=spin*p.xz;
  n=norm;
  n.xz=spin*n.xz;
  base=rgb;
  eye=vec3(-p.xy,camera.z-p.z);
  gl_Position=vec4(p.xy*2./vec2(camera.y*target.z,camera.y),-p.z,1.-p.z/camera.z);
}
