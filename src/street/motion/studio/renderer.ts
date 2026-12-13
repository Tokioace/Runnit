import type { Frame } from '../Runner';
import {choices, type Look} from '../settings';
import { paint } from './garments';
import { stride, tailor } from './mesh';

// Single draw call. Shared pose indices keep the hood, face, gloves and
// equipment aligned. Only the wardrobe owns a WebGL context, never a race.
const vertex=`#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec3 color;
layout(location=3) in vec3 seam;
uniform vec3 camera; // yaw, lens distance, height
uniform vec3 crop;
uniform vec3 idle;
out vec3 normal;
out vec3 eye;
out vec3 cloth;
out vec2 uv;
out vec3 place;
flat out int finish;
mat2 turn(float a){float s=sin(a), c=cos(a);return mat2(c,-s,s,c);}
void main(){
  int joint=int(seam.z)/16;
  finish=int(seam.z)%16;
  vec3 q=p;
  vec3 norm=n;
  if(joint==1){
    q.y+=idle.x*smoothstep(100.,140.,q.y);
    q.z*=1.+idle.x*.023;
  } else if(joint==2){
    q.y+=idle.x;
    q.xz=turn(idle.y)*q.xz;
    norm.xz=turn(idle.y)*norm.xz;
  } else if(joint==3){
    float w=clamp((142.-q.y)/60.,0.,1.);
    q.y+=idle.x;
    q.z+=idle.z*w*sign(q.x);
    q.x+=idle.x*sign(q.x)*w;
    q.x+=idle.z*w*sign(q.x)*.71;
  }
  float w=smoothstep(60.,147.,q.y);
  q.x+=.51*w*idle.z;
  q.xz=turn(camera.x)*q.xz;
  norm.xz=turn(camera.x)*norm.xz;
  q.xy-=crop.xy;
  eye=vec3(-q.x,-q.y,camera.y-q.z);
  normal=norm;
  cloth=color; uv=seam.xy;
  place=p;
  gl_Position=vec4(q.xy*(2.*camera.y)/vec2(camera.z,crop.z),-q.z,eye.z);
}`;
const fragment=`#version 300 es
precision highp float;
precision highp int;
in vec3 normal;
in vec3 eye;
in vec3 cloth;
in vec2 uv;
in vec3 place;
flat in int finish;
uniform sampler2D atlas;
out vec4 pixel;
void main(){
  if(finish==9){
    float d=length((uv-.5)*2.);
    float a=.82*(1.-smoothstep(.42,1.,d));
    pixel=vec4(vec3(.002,.047,.115)*a,a);
    return;
  }
  vec3 N=normalize(normal), V=normalize(eye);
  // Two-sided cloth, hair and lightweight jewellery have visible interiors.
  if(dot(N,V)<0.) N=-N;
  float facing=clamp(dot(N,V),0.,1.);
  vec3 base=cloth;
  if(finish>0&&finish<=4){
    vec2 cell=vec2((finish-1)%2,(finish-1)/2);
    base=texture(atlas,(cell+clamp(uv,.004,.996))*.5,-.65).rgb;
  }
  bool skin=finish==1||finish==8;
  bool gloss=finish==5||finish==6;
  bool hair=finish==7;
  vec3 key=normalize(vec3(-.73,.86,.92));
  vec3 fill=normalize(vec3(.86,.43,-.43));
  vec3 back=normalize(vec3(-.84,.13,-.54));
  float k=dot(N,key);
  float diffuse=.57*max(k,0.)+.19*smoothstep(-.2,.25,k)+.22*max(0.,N.y);
  vec3 shade=mix(vec3(.18,.27,.39),vec3(.46,.29,.27),float(skin));
  float occlusion=1.;
  if(finish==8&&place.y>140.)occlusion=.58+.21*smoothstep(0.,6.,abs(place.y-155.));
  if(finish==8&&place.y<140.)occlusion=.70+.30*smoothstep(0.,9.,abs(place.y-127.));
  if(finish==2)occlusion*=.69+.31*smoothstep(0.,7.,abs(place.y-145.));
  if(finish==4)occlusion*=.53+.47*smoothstep(0.,11.,abs(place.x));
  if(finish==1)occlusion*=.64+.36*smoothstep(0.,5.4,175.-place.y);
  if(finish==2){
    // Soft contact from the collar, especially under the jaw.
    float collar=1.-smoothstep(4.,14.,abs(place.x));
    occlusion*=1.-.41*collar*smoothstep(137.,150.,place.y);
    occlusion*=1.-.39*smoothstep(14.,21.,abs(place.x))*smoothstep(110.,129.,place.y);
    occlusion*=.76+.24*smoothstep(96.,101.,place.y);
  }
  if(finish==3)occlusion*=.63+.37*smoothstep(16.,24.,abs(place.x));
  if(finish==4)occlusion*=.56+.44*smoothstep(0.,5.,abs(place.y-94.));
  // Warp/weft on close-ups, fading before the texels become subpixel.
  if(finish>=2 && finish<=4){
    vec2 weave=uv*vec2(212.,248.);
    vec2 pixelSize=fwidth(weave);
    float detail=1.-smoothstep(.15,.55,max(pixelSize.x,pixelSize.y));
    base*=1.+detail*.076*cos(weave.x*6.28)*sin(weave.y*6.28);
  }
  vec3 c=base*(shade+diffuse*vec3(.97,.98,.98))*occlusion;
  if(finish==2||finish==3||finish==4){
    // Woven nylon catches a broad strip light on forward creases.
    float fold=pow(max(0.,dot(N,normalize(vec3(-.27,.87,.42)))),5.);
    c+=vec3(.132,.176,.24)*fold*occlusion;
    // Broad skylight broken by a thin strip of window reflection. Preserve
    // colour blocking on lighter sleeves, dark compression fabric stays matte.
    float facingUp=dot(N,normalize(vec3(.32,.68,.77)));
    float strip=smoothstep(.87,.97,facingUp)*smoothstep(.17,.43,N.y);
    c+=vec3(.094,.14,.21)*strip;
    c+=base*.145*smoothstep(.08,.16,k);
    c+=.07*vec3(.26,.65,.90)*smoothstep(.2,.6,N.x);
    c*=.81+.19*smoothstep(-.23,.12,k);
  }
  float spec=pow(max(0.,dot(N,normalize(key+V))),gloss?70.:hair?28.:20.);
  c+=spec*vec3(1.,.93,.89)*(skin?.08:gloss?.54:hair?.13:.11);
  vec3 R=reflect(-V,N);
  if(finish==5){
    // Approximate the slanted glass atrium reflected in a convex lens.
    float lens=uv.x+.14*uv.y;
    float horizon=.47+.12*R.x+.22*R.y;
    float pane=lens*23.;
    float skyline=horizon-.21*fract(sin(floor(pane)*4.81)*173.345);
    float led=1.-smoothstep(.03,.07,abs(fract(pane)-.5));
    float specular=1.-smoothstep(.01,.055,abs(R.x+.24*R.y+.06));
    float horizonBand=1.-smoothstep(.015,.26,abs(uv.y-horizon));
    vec3 sky=mix(vec3(.022,.035,.28),vec3(.05,.46,1.),smoothstep(-.4,.74,R.x));
    c=mix(sky,vec3(.14,.9,1.),horizonBand);
    c=mix(c,c*vec3(.21,.29,.72),smoothstep(skyline-.014,skyline+.007,uv.y));
    c+=vec3(.16,.53,1.)*led*.23*smoothstep(skyline,skyline+.03,uv.y);
    c+=vec3(.16,.76,.98)*(1.-smoothstep(.003,.019,abs(uv.y-horizon)));
    c+=vec3(.2,.48,1.)*smoothstep(.62,1.,uv.y);
    c+=vec3(.08,.32,.61)*(smoothstep(.45,.46,lens)-smoothstep(.51,.52,lens));
    c+=vec3(.25,.55,1.)*(1.-smoothstep(.002,.012,abs(lens-.54)));
    if(cloth.r>.7&&cloth.b>.44&&cloth.g<.4)c=c.bgr*vec3(1.,.36,1.22)+vec3(.17,.03,.35);
    c+=vec3(.88,.97,1.)*specular;
    c+=vec3(.47,.68,.95)*(1.-smoothstep(.00,.012,abs(R.x+.24*R.y+.18)));
    c+=vec3(.75,.95,1.)*pow(max(0.,1.-length((uv-vec2(.66,.22))*vec2(4.,2.))),6.);
  }
  if(hair){
    float strand=uv.x*166.+uv.y*5.+sin(uv.y*8.);
    c*=.89+.10*sin(strand)*(1.-smoothstep(.0021,.021,abs(dFdx(uv.x))));
    c+=vec3(.15,.21,.33)*pow(max(0.,dot(N,normalize(vec3(.08,.38,.82)))),9.);
    c+=vec3(.19,.084,.093)*smoothstep(.47,.59,k)*max(0.,N.y);
    c*=.55+.37*smoothstep(-.18,.18,k);
    float edge=pow(1.-facing,2.);
    c+=edge*vec3(.12,.22,.33)*smoothstep(.2,.61,N.y);
    c+=vec3(.13,.14,.24)*(1.-smoothstep(.012,.13,abs(R.y-.33)))*max(0.,N.y);
    c+=vec3(.15,.16,.22)*(1.-smoothstep(0.,.17,abs(R.y-.55)))*max(0.,N.y);
  }
  if(finish==8||finish==1) {
    // Warm penumbra around skin and a cooler, thinner secondary bounce.
    c=mix(c,base*(.39+max(0.,k)*.58),.22);
    c*=mix(vec3(.87,.86,.9),vec3(1.),smoothstep(-.16,.14,k));
    c+=base*vec3(.095,.064,.045)*(1.-smoothstep(.02,.42,abs(k-.09)));
    c+=vec3(.03,.055,.12)*max(0.,N.x);
    c+=vec3(.06,.018,.02)*smoothstep(.41,.83,k);
  }
  if(finish==1) {
    c*=1.-.11*smoothstep(0.,1.,N.y)*step(165.,place.y)*step(place.y,168.);
    c+=.105*base*smoothstep(.22,.95,N.z)+.031*vec3(.64,.85,1.);
    c*=.86+.14*smoothstep(.08,.42,N.z);
    c+=.025*vec3(1.,.66,.44);
    // Warm bounce at the cheeks, softer transition under the brow.
    c+=base*vec3(.085,.04,.03)*smoothstep(0.,.86,N.z);
    c*=.93+.07*smoothstep(159.,164.,place.y);

  }

  if(finish==6) c+=pow(max(0.,R.y),6.)*.29;
  float rim=pow(1.-facing,3.8);
  c*=mix(1.,.89,float(finish==3));
  c+=vec3(.49,.81,1.)*(pow(max(dot(N,fill),0.),4.)*.88+rim*.46);
  c+=vec3(.12,.72,1.)*pow(max(dot(N,back),0.),4.);
  c+=vec3(.91,.97,1.)*rim*max(0.,N.y);
  c+=vec3(.025,.069,.145)*max(0.,-N.y);
  c+=vec3(.74,.37,.21)*pow(max(0.,dot(N,normalize(vec3(.96,.18,-.21)))),6.)*.59;
  c+=vec3(.11,.64,1.)*pow(max(0.,dot(N,normalize(vec3(-.95,.28,-.38)))),5.)*.74;
  c*=mix(.67,1.,smoothstep(.4,4.,place.y));
  c*=mix(.65,1.,smoothstep(.02,.16,facing));
  c=mix(c,vec3(.014,.047,.12),.46*(1.-smoothstep(.03,.13,facing)));
  if(hair)c*=vec3(.8,.83,.93);
  // Roll off bright spots before display clipping to retain sleeve detail.
  vec3 shoulder=max(c-.77,vec3(0.));
  c=min(c,vec3(.77))+.29*shoulder/(shoulder+.29);
  vec3 graded=mix(vec3(dot(c,vec3(.22,.71,.07))),c,1.09);
  pixel=vec4(graded,1.);
}`;

export type Lens={x:number;y:number;width:number;height:number;distance:number};
export function frameFor(frame:Frame,aspect:number,sample=false):Lens{
  // Fit each silhouette, independent of notch, orientation or text size.
  const cuts:Record<Frame,[number,number,number,number,number]>={
    body:[0,90,194,88,535], portrait:[0,162.6,49,51,149], head:[0,165,44,41,135],
    shoes:[0,22,44,92,409], legs:[0,59,90,71,275], top:[0,132,90,95,277],
  };
  const [x,y,h,w,distance]=cuts[frame];
  const height=Math.max(h,w/aspect);
  return {x,y:!sample && (frame==='body'||frame==='shoes') ? height*(frame==='shoes'?.449:.462) : y,height,width:height*aspect,distance};
}
export function renderer(canvas:HTMLCanvasElement) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power',preserveDrawingBuffer:false});
  if(!gl) return null;
  const program=gl.createProgram();
  const buffer=gl.createBuffer(), index=gl.createBuffer(), atlas=gl.createTexture();
  const pattern=document.createElement('canvas');
  pattern.width=1024;pattern.height=1024;
  const ctx=pattern.getContext('2d',{alpha:false});
  function dispose() {
    gl.deleteBuffer(buffer);
    gl.deleteBuffer(index);
    gl.deleteTexture(atlas);
    gl.deleteProgram(program);
    pattern.width=pattern.height=1;
  }
  if(!ctx||!program||!buffer||!index||!atlas){ dispose();return null; }
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
    const shader=gl.createShader(type);
    if(!shader){dispose();return null;}
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){dispose();return null;}
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D,atlas);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
  for(let i=0;i<4;i++){
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,3,gl.FLOAT,false,stride*4,i*12);
  }
  gl.enable(gl.DEPTH_TEST);
  const camera=gl.getUniformLocation(program,'camera'), crop=gl.getUniformLocation(program,'crop'), idle=gl.getUniformLocation(program,'idle');
  let count=0;
  function fit(look:Look,portraitOnly=false){
    const model=tailor(look,portraitOnly);
    count=model.indices.length;
    gl.bufferData(gl.ARRAY_BUFFER,model.vertices,gl.DYNAMIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,model.indices,gl.DYNAMIC_DRAW);
    paint(ctx,look,portraitOnly);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,pattern);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  function draw(lens:Lens,angle:number, t:number, width=canvas.width,height=canvas.height){
    gl.viewport(0,0,width,height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(camera,angle,lens.distance,lens.width);
    gl.uniform3f(crop,lens.x,lens.y,lens.height);
    gl.uniform3f(idle,.55*Math.sin(t*1.72),.081*Math.sin(t*.89),1.09*Math.sin(t*1.21));
    gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0);
  }
  function copy(target:HTMLCanvasElement,frame:Frame,angle:number,lens?:Lens) {
    const width=target.width, height=target.height;
    draw(lens??frameFor(frame,width/height,true),angle,0,width,height);
    const out=target.getContext('2d');
    out.clearRect(0,0,width,height);
    out.drawImage(canvas,0,canvas.height-height,width,height,0,0,width,height);
  }
  // Only the face selector needs made-to-order variations. Show the real
  // face shapes without eyewear, cropped at the neck. Use the same context.
  function portraits(look:Look){
    const target=document.createElement('canvas');
    target.width=96;
    target.height=120;
    try {
      return choices.face.map((_,face)=>{
        fit({...look,accessory:1,face},true);
        copy(target,'head',-.21,{x:-1.64,y:165.7,width:23,height:28.75,distance:191});
        return target.toDataURL('image/webp',.94);
      });
    } finally { fit(look); }
  }
  return {fit,draw,copy,dispose,portraits};
}
