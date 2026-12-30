import {profileBody,type Look} from '../settings';
import {identityVertex} from './identity.ts';
import {teamModel,teamColors} from './teamLook';
import {athleteSource,type PairAssets} from './athleteSource';
import vertex from './comic.vert?raw';
import fragment from './comic.frag?raw';

// A wet-track reflection fades completely above 177/190 m. Keep the
// lower triangles in one contiguous range with room for the moving hands.
// The opaque pass uses all triangles and the original visor/hoop prefix.
// Only partition a private mesh, never the two-lane replay's shared data.
function reflectionEnd(indices:Uint32Array,vertices:Uint8Array,start:number){
  const positions=new DataView(vertices.buffer,vertices.byteOffset,vertices.byteLength);
  const low=(index:number)=>positions.getInt16(14*index+2,true)<1.18*14500;
  let next=start;
  for(let i=start;i<indices.length;i+=3){
    if(!low(indices[i])&&!low(indices[i+1])&&!low(indices[i+2]))continue;
    if(next!==i)for(let j=0;j<3;j++){
      const value=indices[next+j];
      indices[next+j]=indices[i+j];
      indices[i+j]=value;
    }
    next+=3;
  }
  return next;
}

export async function athleteDevice(canvas:HTMLCanvasElement,id:0|1,signal:AbortSignal,
  weights?:(vertices:Uint8Array,id:0|1)=>Uint8Array,pair?:PairAssets,stadium=false,mapView=false){
  const source=await athleteSource(id,signal,weights,pair);
  if(!source||signal.aborted)return;
  const {vertices,indices,firstIndex,bindings}=source;
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
  if(!gl)return;
  const program=gl.createProgram(),points=gl.createBuffer(),triangles=gl.createBuffer();
  const joints=weights?gl.createBuffer():null;
  // Only the stadium shares its context with the track and rival.
  // Isolate the ten replay attributes and keep the track's index buffer bound.
  const vao=stadium?gl.createVertexArray():null;
  const track=stadium?gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram:null;
  const dispose=()=>{
    if(stadium)gl.deleteVertexArray(vao);
    else {
      gl.useProgram(null);
      for(let i=0;i<(weights?10:5);i++)gl.disableVertexAttribArray(i);
    }
    gl.deleteBuffer(joints);
    gl.deleteBuffer(points);
    gl.deleteBuffer(triangles);
    gl.deleteProgram(program);
  };
  if(!program||!points||!triangles||(weights&&!joints)||(stadium&&(!vao||!track))){dispose();return;}
  try{
    if(vao)gl.bindVertexArray(vao);
    const body=identityVertex(vertex);
    const sourceCode=weights?body.replace('#version 300 es','#version 300 es\n#define TEAM_REPLAY'):body;
    for(const [type,source] of [[gl.VERTEX_SHADER,sourceCode],[gl.FRAGMENT_SHADER,fragment]] as const){
      const shader=gl.createShader(type);
      if(!shader)throw Error('Missing shader');
      const mode=stadium?'STADIUM':mapView?'MAP_VIEW':'';
      gl.shaderSource(shader,mode?source.replace('#version 300 es','#version 300 es\n#define '+mode):source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Invalid shader');
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.bindBuffer(gl.ARRAY_BUFFER,points);
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,triangles);
    const reflection=stadium&&!pair?reflectionEnd(indices,vertices,firstIndex(true,1)):indices.length;
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
    gl.vertexAttribPointer(0,3,gl.SHORT,false,14,0);
    gl.vertexAttribPointer(1,3,gl.BYTE,true,14,6);
    gl.vertexAttribPointer(2,3,gl.UNSIGNED_BYTE,true,14,9);
    gl.vertexAttribPointer(3,1,gl.UNSIGNED_BYTE,false,14,12);
    gl.vertexAttribPointer(4,1,gl.UNSIGNED_BYTE,false,14,13);
    for(let i=0;i<5;i++)gl.enableVertexAttribArray(i);
    if(bindings){
      gl.bindBuffer(gl.ARRAY_BUFFER,joints);
      gl.bufferData(gl.ARRAY_BUFFER,bindings,gl.STATIC_DRAW);
      gl.vertexAttribPointer(5,3,gl.UNSIGNED_BYTE,false,15,0);
      gl.vertexAttribPointer(6,3,gl.BYTE,false,15,3);
      gl.vertexAttribPointer(7,3,gl.BYTE,true,15,6);
      gl.vertexAttribPointer(8,3,gl.BYTE,false,15,9);
      gl.vertexAttribPointer(9,3,gl.BYTE,true,15,12);
      gl.enableVertexAttribArray(8);
      gl.enableVertexAttribArray(9);
      gl.enableVertexAttribArray(6);
      gl.enableVertexAttribArray(7);
      gl.enableVertexAttribArray(5);
    }
    const camera=gl.getUniformLocation(program,'camera'),target=gl.getUniformLocation(program,'target');
    const design=gl.getUniformLocation(program,'style');
    const accent=gl.getUniformLocation(program,'accentColor'),fabric=gl.getUniformLocation(program,'fabricColor');
    const skin=gl.getUniformLocation(program,'skinColor'),hair=gl.getUniformLocation(program,'hairColor');
    function color(location:WebGLUniformLocation|null,hex?:string){
      const value=hex?Number.parseInt(hex.slice(1),16):0;
      gl.uniform3f(location,(value>>16)/255,((value>>8)&255)/255,(value&255)/255);
    }
    const outfit=gl.getUniformLocation(program,'outfit');
    const features=gl.getUniformLocation(program,'features');
    function palette(look?:Look){
      if(look){
        if(profileBody(look)!==id)throw Error('Wrong athlete for the active profile');
        gl.uniform4f(outfit,look.top,look.legs,look.shoes,teamModel(look)===undefined?1:0);
        gl.uniform4f(features,look.hair,look.face,look.build,look.accessory);
      }else{
        gl.uniform4f(outfit,2,3,0,0);
        gl.uniform4f(features,id?5:0,id,1,0);
      }
      const colors=look&&teamColors(look);
      color(accent,colors?.accent);
      color(fabric,colors?.fabric);
      color(skin,colors?.skin);
      color(hair,colors?.hair);
    }
    const closing=gl.getUniformLocation(program,'closing');
    gl.uniform1f(gl.getUniformLocation(program,'model'),id);
    return {gl,dispose,program,vao,track,reflection,indexCount:indices.length,firstIndex,camera,target,design,closing,palette,
      grip:weights?gl.getUniformLocation(program,'grip'):null,
      bones:weights?gl.getUniformLocation(program,'bones[0]'):null};
  }catch(error){dispose();throw error;}
  finally{if(stadium){gl.bindVertexArray(null);gl.useProgram(track);}}
}
