import {comicLens,teamLens,type ComicFrame} from './comicModel';
import {blinkOnset,blinkSpan} from './renderer';
import {athleteDevice} from './athleteDevice';

// The gallery and the Team outfit each own their canvas. Explicit captures
// are synchronous so the buffer can be read before the browser discards it.
type Outfit={frame:ComicFrame;accent:string;fabric:string;width?:number;height?:number};
export async function openAthlete(canvas:HTMLCanvasElement,id:0|1,signal:AbortSignal){
  const device=await athleteDevice(canvas,id,signal);
  if(!device)return;
  const {gl,dispose,indices,visor,camera,target,accent,fabric,design,closing,color}=device;
  return {
    dispose,
    draw(yaw:number,portrait:boolean,withoutVisor:boolean,time=0,style=0,outfit?:Outfit){
      const w=outfit?.width??canvas.clientWidth,h=outfit?.height??canvas.clientHeight;
      if(signal.aborted||!w||!h)return;
      const ratio=outfit?.width?2:Math.min(window.devicePixelRatio||1,3,1380/Math.max(w,h));
      const width=Math.round(w*ratio),height=Math.round(h*ratio);
      if(canvas.width!==width)canvas.width=width;
      if(canvas.height!==height)canvas.height=height;
      const aspect=width/height,skip=withoutVisor?visor:0;
      const lens=outfit?teamLens(id,outfit.frame,aspect):comicLens(id,portrait,aspect);
      gl.viewport(0,0,width,height);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform3f(camera,yaw,lens.height,lens.distance);
      gl.uniform3f(target,lens.y,lens.depth,aspect);
      color(accent,outfit?.accent);
      color(fabric,outfit?.fabric);
      gl.uniform1f(design,style);
      const t=time-blinkOnset;
      gl.uniform1f(closing,Math.max(0,Math.min(1,t/.078,(blinkSpan-t)/.132)));
      gl.drawElements(gl.TRIANGLES,indices.length-skip,gl.UNSIGNED_INT,4*skip);
      if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Athlete draw unavailable');
      return true;
    }
  };
}
