import { filmPose } from './introPose';
import { choices, type Look } from './settings';

// A backlit travelling shot. Real depth, foreshortening, occlusion and a
// mirrored track. The same gait drives the cutaway on non-WebGL devices.
const vertex = `#version 300 es
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 tint;
layout(location=3) in float bone;
uniform vec4 joints[42];
uniform float distanceM;
uniform vec3 eye;
uniform mat3 camera;
uniform vec2 focal;
uniform float pass;
out vec3 local;
out vec4 surface;
void main(){
  vec4 j = joints[int(bone)];
  float c=cos(j.w), s=sin(j.w);
  mat3 turn=mat3(c,s,0., -s,c,0., 0.,0.,1.);
  vec3 p=j.xyz+turn*point;
  vec3 N=turn*normal;
  vec3 V=normalize(eye-p);
  float edge=pow(1.-abs(dot(N,V)),5.);
  vec3 sun=normalize(vec3(.32,.68,-.68));
  float diff=max(0.,dot(N,sun));
  float gloss=pow(max(0.,dot(N,normalize(V+sun))),16.);
  float bright=max(max(tint.r,tint.g),tint.b);
  float luminous=smoothstep(.94,1.04,bright)*step(.45,bright-min(min(tint.r,tint.g),tint.b));
  vec3 rgb=vec3(.003,.02,.08)+vec3(.012,.049,.091)*diff;
  rgb+=tint*(.047+.73*luminous)+vec3(.38,.95,1.)*edge+.07*gloss;
  local=p;
  surface=vec4(rgb,1.);
  if(pass==1.){
    p.y=-p.y;
    surface=vec4(rgb,.53*(1.-smoothstep(0.,177.,local.y)));
  }
  if(pass==3.){
    // Curved luminous wakes in lane space, passing the camera on both sides.
    float u=point.x;
    float wave=normal.x+u*3.4-distanceM*.0012;
    p=j.xyz+vec3(-u*490.,(sin(wave)*76.-19.)*u+point.y*normal.y,
                 point.z*(37.+u*93.)+32.*sin(wave*1.3)*u);
    surface=vec4(mix(tint,vec3(1.),1.-abs(point.y)),(1.-u)*(1.-abs(point.y)));
  }
  vec3 view=camera*(p-eye);
  gl_Position=vec4(view.xy*focal,view.z-14.,view.z);
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 local;
in vec4 surface;
uniform float pass;
uniform float distanceM;
uniform vec4 joints[42];
out vec4 pixel;
float shadow(vec2 v){return 1.-smoothstep(.0,1.,length(v*vec2(.006,.021)));}
void main(){
  if(pass==0.){
    // Asphalt, lane separators and reflecting strips in world space.
    vec2 t=local.xz;
    float lane=abs(fract(t.y/172.)-.5);
    float m=t.x+distanceM;
    float grit=fract(sin(dot(floor(vec2(m*.11,t.y*.8)),vec2(37.47,33.2)))*389.1);
    float light=sin(t.y*.07+sin(t.y*.033)*2.1)*.5+.5;
    float marker=step(.99,fract(m/645.))*step(lane,.019);
    vec3 rgb=mix(vec3(.016,.14,.35),vec3(.0,.59,.9),light*.61+grit*.16);
    rgb+=vec3(.2,.53,.74)*smoothstep(.7,1.,light)*.4;
    rgb+=vec3(.8,1.,1.)*(1.-smoothstep(.009,.014,lane))+marker;
    float shade=shadow(t-joints[0].xz)+shadow(t-joints[14].xz)+shadow(t-joints[28].xz);
    rgb*=1.-.86*shade;
    pixel=vec4(mix(rgb,vec3(.86,.99,1.),smoothstep(210.,1100.,length(t))),
               1.-smoothstep(590.,1060.,length(t)));
  }else{
    pixel=surface;
  }
}`;

const rad = Math.PI/180;
type Vector = [number,number,number];
type Ring = [y:number, length:number, width:number, forward?:number, across?:number];
const unit = (v:Vector) => {const n = Math.hypot(...v)||1;return v.map(x=>x/n) as Vector};
const cross = (a:Vector,b:Vector):Vector => [
  a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0],
];
const add = (a:Vector,b:Vector,k:number)=>a.map((x,i)=>x+k*b[i]) as Vector;
const pigment=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);

// Sweep tailored cross-sections around each segment. Keep the runner's kit
// and player palette separate from the coaches' fixed uniforms. Bone space
// is in the existing introPose units, Y up, X down the lane.
function kit(look: Look) {
  const vertices:number[]=[], indices:number[]=[];
  const sides=12;
  function form(bone:number,color:string,...rings:Ring[]){
    const tint=pigment(color);
    rings.forEach(([y,x,z,dx=0,dz=0],r)=>{
      const [y0,x0,z0]=rings[Math.max(0,r-1)], [y1,x1,z1]=rings[Math.min(r+1,rings.length-1)];
      const slope=(x0+z0-x1-z1)/2/(y1-y0||1);
      const start=vertices.length/10;
      for(let i=0;i<sides;i++){
        const c=Math.cos(i*2*Math.PI/sides),s=Math.sin(i*2*Math.PI/sides);
        vertices.push(c*x+dx,y,s*z+dz,...unit([c,slope,s]),...tint,bone);
        if(!r)continue;
        const a=start+i,b=start+(i+1)%sides;
        indices.push(a,b,a-sides,b,b-sides,a-sides);
      }
    });
  }
  const dark='#10172e',white='#eafaff';
  for(let n=0;n<3;n++){
    const player=n===1,zoe=n===2;
    const skin=player?choices.skin[look.skin]:zoe?'#b86536':'#d68446';
    const trim=player?choices.accent[look.accent]:zoe?'#ff17cb':'#00ecff';
    const cloth=player?choices.fabric[look.fabric]:dark;
    const hair=player?choices.tint[look.tint]:'#23141f';
    const singlet=player&&look.top===1;
    const w=zoe?.88:player?[.93,1,1.08][look.build]:1;
    const b=14*n;
    // Pelvis, waist, rib cage, collar and rolled hood.
    form(b,dark,[-24,0,0],[-13,23,31],[4,25,34],[26,19,29]);
    form(b,cloth,[12,24,34],[21,25,34],[39,20,27*w],[76,27,38*w,1],[93,24,42*w],[104,17,35*w],[113,12,16]);
    form(b,trim,[16,25,35],[21,26,35]);
    form(b,skin,[96,14,14],[127,13,13,6]);
    if(!singlet)form(b,cloth,[84,7,9,-21],[91,16,30,-21],[104,17,29,-15],[109,11,15,-18],[113,0,0,-18]);
    if(!singlet)form(b,trim,[101,15,28,-19],[104,15,28,-19]);
    // Reflective checkerboard transfer on the back of each jersey.
    for(let row=0;row<3;row++)for(let col=0;col<4;col++){
      if((row+col)%2) continue;
      const start=vertices.length/10;
      for(const [dy,dz] of [[0,0],[7,0],[7,7],[0,7]]){
        const y=49+row*7+dy,z=col*7+dz-14-(y-59)*.35;
        vertices.push(-27,y,z,-1,0,0,...pigment(trim),b);
      }
      indices.push(start,start+1,start+2,start,start+2,start+3);
    }
    // Head, visor and hair. The ponytail trails horizontally in the slipstream.
    form(b+1,skin,[-1,0,0,12],[3,12,12,8],[13,19,17,2],[21,20,18],[36,19,18],[49,0,0]);
    form(b+1,skin,[13,1,2,20],[17,4,4,21],[25,2,3,18]);
    form(b+1,hair,[10,7,10,-12],[26,19,20,-5],[39,24,22,-3],[50,19,18,-5],[56,0,0,-8]);
    if(!player||look.accessory===0)form(b+1,trim,[19,18,17,6],[24,22,20,4],[33,22,20,4],[35,19,19,4]);
    if(zoe||player&&look.hair===2){
      for(let i=-2;i<=2;i++){
        const tail=b+2;
        form(tail,hair,[-11+i*5,1,1,-123+Math.abs(i)*10,i*9],[1+i*5,12,4,-99,i*7],[28+i*3,26,5,-58,i*6],[44+i*3,19,5,-34,i*4],[49+i*3,6,3,-20,i*4]);
      }
    }else if(!player||look.hair<3){
      for(let i=-4;i<=4;i++){
        const x=i*3;
        form(b+1,hair,[35,9,10,x,i*3],[45,13,9,x-5,i*4],[67-Math.abs(i)*4,.3,.3,x-21,i*7]);
      }
    }
    for(let i=0;i<2;i++){
      const leg=b+3+5*i,arm=leg+3;
      const bare=zoe||player&&look.legs===1;
      form(leg,bare?skin:dark,[-103,0,0],[-94,12,12],[-82,12,13],[-53,18,16,2],[-29,19,17],[-12,20,17]);
      form(leg,cloth,[-51,18,18],[-47,22,18],[-32,22,18],[-17,24,18],[-4,24,18],[6,21,17],[16,12,13],[22,0,0]);
      form(leg,trim,[-48,22,18.5],[-44,23,19]);
      form(leg+1,bare?skin:dark,[-91,8,8],[-69,7,8],[-46,10,9,-2],[-29,14,12,-4],[-16,12,11,-2],[2,11,11],[11,0,0]);
      form(leg+1,white,[-85,10,9],[-64,9,10]);
      form(leg+1,trim,[-70,10,10],[-67,10,10]);
      form(leg+2,player&&look.shoes===1?cloth:white,[-15,25,11,14],[-10,29,12,15],[-3,27,11,15],[3,18,10,6],[11,10,9],[12,0,0]);
      form(leg+2,trim,[-15.9,0,0,14],[-15.9,25,12,14],[-11,30,13,15]);
      form(leg+2,cloth,[-6,21,12,12],[0,16,12,8]);
      // Flex grooves in the coloured outsole read from the low chase camera.
      for(let groove=0;groove<6;groove++){
        const start=vertices.length/10;
        const x=groove*7-5;
        for(const [dx,dz] of [[0,-7],[4,-7],[4,7],[0,7]]){
          vertices.push(x+dx+dz*.23,-16,dz,0,-1,0,...pigment(dark),leg+2);
        }
        indices.push(start,start+1,start+2,start,start+2,start+3);
      }
      form(arm,skin,[-69,0,0],[-63,9,9],[-55,10,10],[-39,13,12],[-19,14,14],[1,15,14],[11,10,11],[14,0,0]);
      if(!singlet){
        form(arm,cloth,[-30,15,15],[-18,18,17],[0,18,17],[12,14,12],[17,0,0]);
        form(arm,trim,[-26,17,16],[-20,18,17]);
      }
      form(arm+1,zoe?cloth:skin,[-53,7,7],[-31,9,9],[-15,11,10],[-6,11,10],[4,9,9],[8,0,0]);
      form(arm+1,dark,[-75,3,2],[-71,11,10],[-62,12,10,1],[-51,8,8],[-37,9,9]);
      form(arm+1,trim,[-43,9,10],[-39,9,10]);
      form(arm+1,skin,[-72,4,5,4],[-67,6,6,6],[-60,5,5,7]);
    }
  }
  const trailStart=indices.length;
  for(let n=0;n<3;n++)for(const side of [-1,1]){
    const tint=pigment(['#01cfff',choices.accent[look.accent],'#81faff'][n]);
    for(let i=0;i<=36;i++){
      const a=vertices.length/10;
      for(const y of [-1,-.15,0,.15,1])vertices.push(i/36,y,side,side+2*n,8,0,...tint,n*14);
      if(!i)continue;
      for(let j=a;j<a+4;j++)indices.push(j,j+1,j-5,j+1,j-4,j-5);
    }
  }
  const base=vertices.length/10;
  for(const [x,z] of [[-3000,-3000],[3000,-3000],[3000,3000],[-3000,3000]])vertices.push(x,0,z,0,1,0,1,1,1,41);
  const roadStart=indices.length;
  indices.push(base,base+1,base+2,base,base+2,base+3);
  return {vertices:new Float32Array(vertices),indices:new Uint16Array(indices),roadStart,trailStart};
}

function pose(joints:Float32Array,n:number,t:number) {
  const accel=.12+Math.max(0,1-t*.76);
  const phase=(t+.08)/[.495,.489,.503][n]+[.14,.66,.29][n];
  const p=filmPose(phase,0,accel);
  const base=14*n;
  const x=n===1?0:(n===0?60:92)-t*(n===0?37:30);
  const y=376-p.y;
  const z=(n-1)*172;
  function joint(index:number,angle:number,dx=0,dy=0,dz=0){
    joints.set([x+dx,y+dy,z+dz,-angle*rad],(base+index)*4);
  }
  joint(0,p.tilt);
  const neckX=121*Math.sin(p.tilt*rad),neckY=121*Math.cos(p.tilt*rad);
  joint(1,p.nod,neckX,neckY);
  joint(2,Math.sin(phase*Math.PI*4)*4,neckX,neckY);
  [p.near,p.far].forEach((limb,i)=>{
    const l=3+5*i;
    const side=i?-1:1;
    const kneeX=-91*Math.sin(limb.hip*rad),kneeY=-91*Math.cos(limb.hip*rad);
    joint(l,limb.hip,0,0,16*side);
    joint(l+1,limb.knee,kneeX,kneeY,16*side);
    joint(l+2,limb.foot,kneeX-86*Math.sin(limb.knee*rad),kneeY-86*Math.cos(limb.knee*rad),16*side);
    const shoulder=p.shoulderX-11*Math.sin(limb.shoulder*rad);
    joint(l+3,limb.shoulder,shoulder,-p.shoulderY,37*side);
    joint(l+4,limb.elbow,shoulder-61*Math.sin(limb.shoulder*rad),-p.shoulderY-61*Math.cos(limb.shoulder*rad),37*side);
  });
}

// No scene graph or persistent renderer. Each pass is one draw call and the
// only streamed geometry is a palette of joint transforms.
export function openTrack(canvas:HTMLCanvasElement,look:Look){
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true,powerPreference:'low-power'});
  if(!gl)return null;
  const program=gl.createProgram();
  if(!program)return null;
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const){
    const shader=gl.createShader(type);
    if(!shader){gl.deleteProgram(program);return null;}
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  const {vertices,indices,roadStart,trailStart}=kit(look);
  const data=gl.createBuffer(),elements=gl.createBuffer();
  if(!data || !elements){
    gl.deleteBuffer(data);
    gl.deleteBuffer(elements);
    gl.deleteProgram(program);
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,data);
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,elements);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  for(let i=0;i<4;i++){
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,i===3?1:3,gl.FLOAT,false,40,i*12);
  }
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const uniform=(name:string)=>gl.getUniformLocation(program,name);
  const pass=uniform('pass'),distance=uniform('distanceM'),eye=uniform('eye');
  const camera=uniform('camera'),focal=uniform('focal'),bones=uniform('joints');
  const joints=new Float32Array(4*42);
  const paint=(t:number)=>{
    for(let i=0;i<3;i++)pose(joints,i,t);
    const sweep=Math.min(1,t/2);
    const theta=-1.78+.83*sweep;
    const dist=572+286*(1-(1-sweep)**2);
    const here:Vector=[4+dist*Math.sin(theta),73+60*sweep,dist*Math.cos(theta)];
    const f=unit([55-here[0],167-here[1],-here[2]]);
    const r=unit(cross(f,[0,1,0]));
    const u=cross(r,f);
    const bank=-.09*Math.sin(sweep*Math.PI);
    const right=add(r,u,bank),up=add(u,r,-bank);
    gl.uniform3fv(eye,here);
    gl.uniformMatrix3fv(camera,false,[right[0],up[0],f[0],right[1],up[1],f[1],right[2],up[2],f[2]]);
    gl.uniform2f(focal,1.58*canvas.height/canvas.width,1.58);
    gl.uniform4fv(bones,joints);
    gl.uniform1f(distance,t*1480);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(pass,0);
    gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,roadStart*2);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(pass,1);
    gl.drawElements(gl.TRIANGLES,trailStart,gl.UNSIGNED_SHORT,0);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(pass,2);
    gl.drawElements(gl.TRIANGLES,trailStart,gl.UNSIGNED_SHORT,0);
    gl.depthMask(false);
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE,gl.ONE,gl.ONE);
    gl.uniform1f(pass,3);
    gl.drawElements(gl.TRIANGLES,roadStart-trailStart,gl.UNSIGNED_SHORT,trailStart*2);
    gl.depthMask(true);
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  };
  return {paint,close(){
    gl.deleteBuffer(data);
    gl.deleteBuffer(elements);
    gl.useProgram(null);
    gl.deleteProgram(program);
    canvas.width=canvas.height=1;
  }};
}
