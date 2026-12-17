import {comicModel,comicLens} from './comicModel';
import {blinkOnset,blinkSpan} from './renderer';
import vertex from './comic.vert?raw';
import fragment from './comic.frag?raw';

// The separate inspection view shares neither a pose nor a rendering
// context with saved looks. Allocate once and redraw on input or blink.
export async function openAthlete(canvas:HTMLCanvasElement,id:0|1,signal:AbortSignal){
  const response=await fetch('/street/athletes/'+(id?'zoe':'zak')+'-comic.bin',{signal});
  if(!response.ok||signal.aborted)return;
  const bytes=await response.arrayBuffer();
  if(signal.aborted)return;
  const {vertices,indices,visor}=comicModel(bytes,id);
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
  if(!gl)return;
  const program=gl.createProgram(),points=gl.createBuffer(),triangles=gl.createBuffer();
  const dispose=()=>{
    gl.useProgram(null);
    gl.deleteBuffer(points);
    gl.deleteBuffer(triangles);
    gl.deleteProgram(program);
  };
  if(!program||!points||!triangles){dispose();return;}
  try{
    for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const){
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
    const camera=gl.getUniformLocation(program,'camera'),target=gl.getUniformLocation(program,'target');
    const design=gl.getUniformLocation(program,'style');
    const closing=gl.getUniformLocation(program,'closing');
    gl.uniform1f(gl.getUniformLocation(program,'model'),id);
    return {
      dispose,
      draw(yaw:number,portrait:boolean,withoutVisor:boolean,time=0,style=0){
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(signal.aborted||!w||!h)return;
        const ratio=Math.min(window.devicePixelRatio||1,3,1380/Math.max(w,h));
        const width=Math.round(w*ratio),height=Math.round(h*ratio);
        if(canvas.width!==width)canvas.width=width;
        if(canvas.height!==height)canvas.height=height;
        const aspect=width/height,lens=comicLens(id,portrait,aspect),skip=withoutVisor?visor:0;
        gl.viewport(0,0,width,height);
        gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.uniform3f(camera,yaw,lens.height,lens.distance);
        gl.uniform3f(target,lens.y,lens.depth,aspect);
        gl.uniform1f(design,style);
        const t=time-blinkOnset;
        gl.uniform1f(closing,Math.max(0,Math.min(1,t/.078,(blinkSpan-t)/.132)));
        gl.drawElements(gl.TRIANGLES,indices.length-skip,gl.UNSIGNED_INT,4*skip);
        if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Athlete draw unavailable');
      }
    };
  }catch(error){dispose();throw error;}
}
