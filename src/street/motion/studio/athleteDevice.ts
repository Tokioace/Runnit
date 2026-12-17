import type {Look} from '../settings';
import {teamColors} from './teamLook';
import {comicModel} from './comicModel';
import vertex from './comic.vert?raw';
import fragment from './comic.frag?raw';

export async function athleteDevice(canvas:HTMLCanvasElement,id:0|1,signal:AbortSignal,
  weights?:(vertices:Uint8Array,id:0|1)=>Uint8Array){
  const response=await fetch('/street/athletes/'+(id?'zoe':'zak')+'-comic.bin',{signal});
  if(!response.ok||signal.aborted)return;
  const bytes=await response.arrayBuffer();
  if(signal.aborted)return;
  const {vertices,indices,firstIndex}=comicModel(bytes,id);
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
  if(!gl)return;
  const program=gl.createProgram(),points=gl.createBuffer(),triangles=gl.createBuffer();
  const joints=weights?gl.createBuffer():null;
  const dispose=()=>{
    gl.useProgram(null);
    for(let i=0;i<(weights?10:5);i++)gl.disableVertexAttribArray(i);
    gl.deleteBuffer(joints);
    gl.deleteBuffer(points);
    gl.deleteBuffer(triangles);
    gl.deleteProgram(program);
  };
  if(!program||!points||!triangles||(weights&&!joints)){dispose();return;}
  try{
    const sourceCode=weights?vertex.replace('#version 300 es','#version 300 es\n#define TEAM_REPLAY'):vertex;
    for(const [type,source] of [[gl.VERTEX_SHADER,sourceCode],[gl.FRAGMENT_SHADER,fragment]] as const){
      const shader=gl.createShader(type);
      if(!shader)throw Error('Missing shader');
      gl.shaderSource(shader,source);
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
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
    gl.vertexAttribPointer(0,3,gl.SHORT,false,14,0);
    gl.vertexAttribPointer(1,3,gl.BYTE,true,14,6);
    gl.vertexAttribPointer(2,3,gl.UNSIGNED_BYTE,true,14,9);
    gl.vertexAttribPointer(3,1,gl.UNSIGNED_BYTE,false,14,12);
    gl.vertexAttribPointer(4,1,gl.UNSIGNED_BYTE,false,14,13);
    for(let i=0;i<5;i++)gl.enableVertexAttribArray(i);
    if(weights){
      gl.bindBuffer(gl.ARRAY_BUFFER,joints);
      gl.bufferData(gl.ARRAY_BUFFER,weights(vertices,id),gl.STATIC_DRAW);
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
    function palette(look?:Look){
      const colors=look&&teamColors(look);
      color(accent,colors?.accent);
      color(fabric,colors?.fabric);
      color(skin,colors?.skin);
      color(hair,colors?.hair);
    }
    const closing=gl.getUniformLocation(program,'closing');
    gl.uniform1f(gl.getUniformLocation(program,'model'),id);
    return {gl,dispose,indices,firstIndex,camera,target,design,closing,palette,
      grip:weights?gl.getUniformLocation(program,'grip'):null,
      bones:weights?gl.getUniformLocation(program,'bones[0]'):null};
  }catch(error){dispose();throw error;}
}
