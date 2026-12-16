import type { Frame } from '../Runner';
import type {Look} from '../settings';
import { changedTiles, paint, tiles } from './garments';
import { palette, sameCut, stride, tailor, type Model, type Sample } from './mesh';

// Single draw call. Shared pose indices keep the hood, face, gloves and
// equipment aligned. Only the wardrobe owns a WebGL context, never a race.
const vertex=`#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec3 color;
layout(location=3) in vec3 seam;
uniform vec3 dyes[5];
uniform vec3 camera; // yaw, lens distance, height
uniform vec3 crop;
uniform vec3 idle;
uniform vec3 pivot; // x, pitch, z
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
  q.xz-=pivot.xz;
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
  // Use a modest downward angle for inspection so the laces
  // and outside of the shoes can both be inspected while rotating.
  float tilt=pivot.y;
  q.yz=turn(-tilt)*q.yz;
  norm.yz=turn(-tilt)*norm.yz;
  eye=vec3(-q.x,-q.y,camera.y-q.z);
  normal=norm;
  cloth=color;
  if(color.r<0.)cloth=dyes[int(-color.r)-1];
  if(finish==11){
    float fade=smoothstep(.57,1.,seam.y)*(.15+.39*(1.-smoothstep(167.,174.,p.y)));
    cloth=mix(cloth,dyes[2],fade);
  }
  uv=seam.xy;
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
uniform float hem;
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
    vec2 st=clamp(uv,.004,.996);
    if(finish==4)st.y*=.75;
    base=texture(atlas,(cell+st)*.5,-.65).rgb;
  }else if(finish==10){
    base=texture(atlas,vec2(.5,.875)+clamp(uv,.014,.986)*vec2(.5,.125),-.55).rgb;
    float weave=uv.x*193.+uv.y*34.;
    float thread=1.-smoothstep(.08,.47,fwidth(weave));
    base*=1.+thread*.085*sin(weave*6.28)*cos(uv.y*220.);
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
  if(finish==8){
    // Keep the contact under the jaw local to the neck. A horizontal
    // cut at shoulder height leaves a hard stripe on sleeveless outfits.
    float neck=.58+.21*smoothstep(0.,6.,abs(place.y-155.));
    float inner=1.-smoothstep(8.,16.,abs(place.x));
    float arm=.70+.30*smoothstep(0.,9.,abs(place.y-127.));
    occlusion=mix(arm,neck,inner*smoothstep(137.,145.,place.y));
  }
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
  if(finish==2||finish==3||finish==4||finish==10){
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
  if(finish==11){
    // Soft stubble, without the broad highlight ribbons of long hair.
    vec2 cell=floor(uv*vec2(330.,105.));
    float speck=fract(52.982*fract(dot(cell,vec2(.06711,.005837))));
    c*=.88+(speck-.5)*.32*(1.-smoothstep(.002,.011,fwidth(uv.x)));
  }
  if(hair){
    // A fibre follows the length (v) of its own lock, not the screen.
    // Reconstruct its tangent from the existing geometry; the sign is
    // irrelevant to the cylindrical lobe. Guard the poles of tight curls.
    vec3 T=dFdy(eye)*dFdx(uv.x)-dFdx(eye)*dFdy(uv.x);
    T-=N*dot(T,N);
    float t2=dot(T,T);
    T*=inversesqrt(max(t2,1.e-14));
    float across=uv.x*6.2831853;
    float wave=sin(across*3.+uv.y*4.)+.24*sin(across*8.-uv.y*6.);
    // Use whole revolutions at the UV seam. Fade out sub-pixel grain
    // in the catalogue and during the pull back to a full body shot.
    float grain=uv.x*8.+.16*wave;
    float detail=1.-smoothstep(.15,.55,fwidth(grain));
    float fibre=sin(grain*6.2831853)*detail;
    vec3 H=normalize(V+key);
    float along=dot(T,H);
    float band=1.-smoothstep(.015,.36,abs(along));
    float edgeLight=1.-smoothstep(.02,.15,abs(abs(along)-.36));
    float light=smoothstep(-.18,.54,k);
    float sheen=smoothstep(0.,1.e-12,t2)*light*smoothstep(.04,.44,facing);
    c*=(.55+.33*light)*(.91+.074*wave+.15*fibre);
    c+=sheen*(band*vec3(.145,.16,.205)+edgeLight*vec3(.084,.05,.042))*(.92+.18*wave+.47*fibre);
    c+=vec3(.08,.14,.26)*pow(max(0.,dot(N,normalize(vec3(.08,.38,.82)))),9.);
    c+=vec3(.21,.092,.057)*smoothstep(.58,.8,k)*max(0.,N.y);
  }
  if(skin) {
    // Warm penumbra around skin and a cooler, thinner secondary bounce.
    c=mix(c,base*(.39+max(0.,k)*.58),.22);
    c*=mix(vec3(.87,.86,.9),vec3(1.),smoothstep(-.16,.14,k));
    c+=base*vec3(.095,.064,.045)*(1.-smoothstep(.02,.42,abs(k-.09)));
    c+=vec3(.024,.039,.078)*max(0.,N.x);
    c+=vec3(.021,.017,.022)*smoothstep(.41,.83,k);
  }
  if(finish==1) {
    c*=1.-.11*smoothstep(0.,1.,N.y)*step(165.,place.y)*step(place.y,168.);
    c+=.105*base*smoothstep(.22,.95,N.z)+.031*vec3(.64,.85,1.);
    c*=.86+.14*smoothstep(.08,.42,N.z);
    c+=.025*vec3(1.,.66,.44);
    // Warm bounce at the cheeks, softer transition under the brow.
    c+=base*vec3(.085,.04,.03)*smoothstep(0.,.86,N.z);
    c*=.93+.07*smoothstep(159.,164.,place.y);
    // Warm bounce under the tip and across the near wing. Restrict its
    // extent in face UVs so the nose still reads in profile on rotation.
    vec2 nose=(uv-vec2(.5,.65))*vec2(22.,20.);
    float bounce=(1.-smoothstep(.05,1.,dot(nose,nose)))*(1.-smoothstep(-.4,.28,k));
    c=mix(c,base*vec3(1.09,.92,.89)+vec3(.039,.035,.044),.67*bounce);
  }

  if(finish==6) c+=pow(max(0.,R.y),6.)*.29;
  float rim=pow(1.-facing,3.8);
  c*=mix(1.,.89,float(finish==3));
  vec3 edge=vec3(.49,.81,1.)*(pow(max(dot(N,fill),0.),4.)*.88+rim*.46);
  edge+=vec3(.12,.72,1.)*pow(max(dot(N,back),0.),4.);
  edge+=vec3(.91,.97,1.)*rim*max(0.,N.y);
  edge+=vec3(.025,.069,.145)*max(0.,-N.y);
  edge+=vec3(.74,.37,.21)*pow(max(0.,dot(N,normalize(vec3(.96,.18,-.21)))),6.)*.59;
  edge+=vec3(.11,.64,1.)*pow(max(0.,dot(N,normalize(vec3(-.95,.28,-.38)))),5.)*.74;
  // Narrow the blue reflected light on skin. Preserve the atrium and
  // textile highlights without turning the jaw and calves metallic.
  c+=edge*(skin?.21+.48*rim:hair?.68+.32*rim:1.);
  if(finish==8 && place.y<76.){
    float light=smoothstep(-.5,6.5,hem-place.y);
    c*=mix(vec3(.54,.49,.59),vec3(1.),light);
    c*=.77+.23*smoothstep(23.,26.,place.y);
  }
  c*=mix(.67,1.,smoothstep(.4,4.,place.y));
  c*=mix(.65,1.,smoothstep(.02,.16,facing));
  c=mix(c,vec3(.014,.047,.12),.46*(1.-smoothstep(.03,.13,facing)));
  if(hair)c*=vec3(.8,.83,.93);
  // Roll off bright spots before display clipping to retain sleeve detail.
  vec3 shoulder=max(c-.77,vec3(0.));
  c=min(c,vec3(.77))+.29*shoulder/(shoulder+.29);
  vec3 graded=mix(vec3(dot(c,vec3(.22,.71,.07))),c,skin?.98:1.09);
  pixel=vec4(graded,1.);
}`;

export type Lens={x:number;y:number;width:number;height:number;distance:number};
export function frameFor(frame:Frame,aspect:number,sample=false):Lens{
  // Fit each silhouette, independent of notch, orientation or text size.
  const cuts:Record<Frame,[number,number,number,number,number]>={
    body:[0,90,194,88,535], portrait:[0,162.6,49,51,149], head:[0,165,44,41,135],
    shoes:[0,9,29,46,106], legs:[0,56,112,71,275], top:[0,132,115,95,277],
  };
  const [x,y,h,w,distance]=cuts[frame];
  const height=Math.max(h,w/aspect);
  if(frame==='shoes')return {x,y:height*.212+3,height,width:height*aspect,distance};
  return {x,y:!sample&&frame==='body'?height*.462:y,height,width:height*aspect,distance};
}
// All catalogue photographs use the same material shaders and pattern as
// the athlete. Only the camera and garment visibility change. The offscreen
// framebuffer is read bottom up, so flip the projection rather than pixels.
const hems=[12,63,12,73,12,12,51,33];
export type CataloguePart=Sample|'hair'|'accessory';
function productLens(field:CataloguePart,look:Look):[Lens,number]{
  const fit=(x:number,y:number,width:number,angle:number,distance=300):[Lens,number]=>
    [{x,y,width,height:-width*1.25,distance},angle];
  if(field==='hair'){
    // A three-quarter view exposes the knot and the rear arc of the braids.
    const tied=look.hair===2||look.hair===5;
    return fit(tied?1.5:-1.6,look.hair===6?171:168,tied?36:look.hair===6?32:29,tied?-1.07:-.64,220);
  }
  if(field==='accessory'){
    // Show one ear in profile for headphones and jewellery. Sunglasses
    // and headbands need a frontal view to compare their silhouettes.
    const side=look.accessory===3||look.accessory===4;
    return fit(side?-.9:-1.6,look.accessory===4?163:165,side?27:24,side?-.81:-.3,207);
  }
  if(field==='face')return fit(-1.64,165.7,23,-.21,191);
  if(field==='shoes')return fit(-5.4,look.shoes===0?6.6:8,34,-1.15,101);
  if(field==='legs'){
    const hem=hems[look.legs];
    return fit(1.7,(hem+99)*.5,Math.max(52,(105-hem)*.84),-.35);
  }
  const span=[.94,1,1.08][look.build]*(look.model?.94:1);
  return fit(0,123,Math.max(70,80*span),-.36);
}

export function renderer(canvas:HTMLCanvasElement) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power',preserveDrawingBuffer:false});
  if(!gl) return null;
  const program=gl.createProgram();
  if(!program)return null;
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
    const shader=gl.createShader(type);
    if(!shader){dispose();return null;}
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);return null;}
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const camera=gl.getUniformLocation(program,'camera'), crop=gl.getUniformLocation(program,'crop'), idle=gl.getUniformLocation(program,'idle');

  const pivot=gl.getUniformLocation(program,'pivot');
  const hem=gl.getUniformLocation(program,'hem');
  const dyes=gl.getUniformLocation(program,'dyes[0]');
  // Comparing "Mein Look" swaps two cuts. Keep their original CPU arrays
  // (at most 7 MiB total), never a second live VAO, texture or GPU buffer.
  const cuts:{look:Look;model:Model}[]=[];
  function liveModel(look:Look){
    const index=cuts.findIndex(entry=>sameCut(entry.look,look));
    if(index>=0){
      const [hit]=cuts.splice(index,1);
      cuts.unshift(hit);
      return hit.model;
    }
    // Drop the oldest arrays before tessellating a third cut.
    if(cuts.length===2)cuts.pop();
    const model=tailor(look);
    if(model.vertices.byteLength+model.indices.byteLength<=3584*1024){
      cuts.unshift({look:{...look},model});
    }
    return model;
  }
  function layer(catalogue=false) {
    // Program uniforms are shared by both vertex arrays. Rebind the live
    // palette after a catalogue readback, just like the atlas and hem.
    const colours=new Float32Array(15);
    let edge=0;
    const vao=gl.createVertexArray(), buffer=gl.createBuffer(), index=gl.createBuffer(), atlas=gl.createTexture();
    const pattern=document.createElement('canvas');
    pattern.width=pattern.height=catalogue?256:512;
    const ctx=pattern.getContext('2d',{alpha:false});
    function dispose(){
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(buffer);
      gl.deleteBuffer(index);
      gl.deleteTexture(atlas);
      pattern.width=pattern.height=1;
    }
    if(!ctx||!vao||!buffer||!index||!atlas){dispose();return null;}
    function bind(){
      gl.uniform3fv(dyes,colours);
      gl.uniform1f(hem,edge);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bindTexture(gl.TEXTURE_2D,atlas);
    }
    bind();
    // Allocate all mip levels once. The live paint canvas is one quarter
    // of the texture, so no readback or pixel-store changes are needed.
    if(!catalogue)gl.texStorage2D(gl.TEXTURE_2D,11,gl.RGBA8,1024,1024);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
    for(let i=0;i<4;i++){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,3,gl.FLOAT,false,stride*4,i*12);
    }
    let previous:Look|undefined;
    function dye(look:Look,sample?:Sample){
      colours.set(palette(look));
      gl.uniform3fv(dyes,colours);
      if(sample){
        const side=sample==='face'?512:256;
        if(pattern.width!==side)pattern.width=pattern.height=side;
        paint(ctx,look,sample);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,pattern);
      }else{
        const dirty=changedTiles(look,previous);
        if(!dirty.length)return;
        for(const tile of dirty){
          const [x,y]=tiles[tile];
          paint(ctx,look,undefined,tile);
          gl.texSubImage2D(gl.TEXTURE_2D,0,x,y,gl.RGBA,gl.UNSIGNED_BYTE,pattern);
        }
        previous={...look};
      }
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    function upload(look:Look,sample?:Sample){
      edge=hems[look.legs];
      gl.uniform1f(hem,edge);
      const model=sample?tailor(look,sample):liveModel(look);
      gl.bufferData(gl.ARRAY_BUFFER,model.vertices,gl.DYNAMIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,model.indices,gl.DYNAMIC_DRAW);
      dye(look,sample);
      return {elements:model.indices.length,shoe:model.shoe,opticsCount:model.opticsCount};
    }
    return {bind,upload,dye,dispose};
  }
  const live=layer();
  if(!live){gl.deleteProgram(program);return null;}
  let full:ReturnType<typeof live.upload>={elements:0,shoe:undefined,opticsCount:0};
  let cut:Look;
  function fit(look:Look){
    if(cut&&sameCut(cut,look)){
      live.dye(look);
      return;
    }
    full=live.upload(look);
    cut={...look};
  }
  function draw(lens:Lens,angle:number, t:number, width=canvas.width,height=canvas.height, elements=full.elements,inspect=false,skip=0){
    gl.viewport(0,0,width,height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(camera,angle,lens.distance,lens.width);
    gl.uniform3f(crop,lens.x,lens.y,lens.height);
    gl.uniform3f(idle,.55*Math.sin(t*1.72),.081*Math.sin(t*.89),1.09*Math.sin(t*1.21));
    const shoe=inspect&&full.shoe;
    if(shoe)gl.uniform3f(pivot,shoe.center[0],.21,shoe.center[2]);
    else gl.uniform3f(pivot,0,0,0);
    gl.drawElements(gl.TRIANGLES,shoe?shoe.count:elements-skip,gl.UNSIGNED_SHORT,(shoe?shoe.first:skip)*2);
  }
  function copy(target:HTMLCanvasElement,frame:Frame,angle:number) {
    const width=target.width, height=target.height;
    draw(frameFor(frame,width/height,true),angle,0,width,height);
    const out=target.getContext('2d');
    out.clearRect(0,0,width,height);
    out.drawImage(canvas,0,canvas.height-height,width,height,0,0,width,height);
  }
  // One lazily allocated 112 × 140 target. Never interrupt the live view,
  // re-upload the athlete or create another WebGL context for a thumbnail.
  function catalogue(){
    const target=document.createElement('canvas');
    const width=target.width=112, height=target.height=140;
    const view=target.getContext('2d');
    const frame=gl.createFramebuffer(),color=gl.createRenderbuffer(),depth=gl.createRenderbuffer();
    const product=layer(true), pack=gl.createBuffer();
    let cancel:(()=>void)|undefined;
    function dispose(){
      cancel?.();
      gl.deleteBuffer(pack);
      gl.deleteFramebuffer(frame);
      gl.deleteRenderbuffer(color);
      gl.deleteRenderbuffer(depth);
      product?.dispose();
      target.width=target.height=1;
    }
    if(!frame||!color||!depth||!product||!pack||!view){dispose();return null;}
    gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
    for(const [buffer,format,attachment] of [
      [color,gl.RGBA8,gl.COLOR_ATTACHMENT0],[depth,gl.DEPTH_COMPONENT16,gl.DEPTH_ATTACHMENT]
    ] as const){
      gl.bindRenderbuffer(gl.RENDERBUFFER,buffer);
      gl.renderbufferStorage(gl.RENDERBUFFER,format,width,height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,attachment,gl.RENDERBUFFER,buffer);
    }
    gl.bindRenderbuffer(gl.RENDERBUFFER,null);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){dispose();return null;}
    const picture=view.createImageData(width,height);
    const bytes=new Uint8Array(picture.data.buffer);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pack);
    gl.bufferData(gl.PIXEL_PACK_BUFFER,bytes.byteLength,gl.STREAM_READ);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
    function take(field:CataloguePart,look:Look){
      cancel?.();
      gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
      product.bind();
      const {elements}=product.upload(look,field==='hair'||field==='accessory'?'face':field);
      const [lens,angle]=productLens(field,look);
      draw(lens,angle,0,width,height,elements);
      // Do not wait on this frame or on earlier athlete draws. Transfer only
      // after the GPU signals completion. The next request reuses this PBO.
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pack);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
      const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      if(!fence)return;
      gl.flush();
      return new Promise<string|undefined>(resolve=>{
        // A stalled driver must not keep scheduling frames for a thumbnail.
        // Leave the packaged product image visible until a later visit.
        const deadline=performance.now()+1500;
        let raf=requestAnimationFrame(collect);
        function finish(image?:string){
          cancel=undefined;
          gl.deleteSync(fence);
          resolve(image);
        }
        cancel=()=>{ cancelAnimationFrame(raf); finish(); };
        function collect(){
          if(performance.now()>deadline||gl.isContextLost()){finish();return;}
          const status=gl.clientWaitSync(fence,0,0);
          if(status===gl.TIMEOUT_EXPIRED){raf=requestAnimationFrame(collect);return;}
          if(status===gl.WAIT_FAILED||gl.isContextLost()){finish();return;}
          try{
            gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pack);
            gl.getBufferSubData(gl.PIXEL_PACK_BUFFER,0,bytes);
            view.putImageData(picture,0,0);
            finish(target.toDataURL('image/webp',.94));
          }catch{finish();}
          finally{gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);}
        }
      });
    }
    return {take,dispose};
  }
  let shelf:ReturnType<typeof catalogue>|undefined;
  function sample(field:CataloguePart,look:Look){
    try {
      if(shelf===undefined)shelf=catalogue();
      return shelf?.take(field,look);
    } finally {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.viewport(0,0,canvas.width,canvas.height);
      live.bind();
    }
  }
  function dispose(){
    cuts.length=0;
    shelf?.dispose();
    live.dispose();
    gl.deleteProgram(program);
  }
  function preview(lens:Lens,angle:number,t:number,shoe:boolean,uncovered=false){
    draw(lens,angle,t,canvas.width,canvas.height,full.elements,shoe,uncovered?full.opticsCount:0);
  }
  return {fit,draw,copy,dispose,sample,preview};
}
