import {hasVisor,visorStyle,type Look} from '../settings';
import {comicLens,teamLens,type ComicFrame} from './comicModel';
import {blinkOnset,blinkSpan,type CataloguePart} from './renderer';
import {catalogueTarget} from './catalogueTarget.ts';
import {teamModel} from './teamLook';
import {athleteDevice} from './athleteDevice';

// The gallery and the Team outfit each own their canvas. Explicit captures
// are synchronous so the buffer can be read before the browser discards it.
type Outfit={frame:ComicFrame;look:Look;width?:number;height?:number};
export async function openAthlete(canvas:HTMLCanvasElement,id:0|1,signal:AbortSignal){
  const device=await athleteDevice(canvas,id,signal);
  if(!device)return;
  const {gl,dispose,indices,firstIndex,camera,target,design,closing,palette}=device;
  let shelf:ReturnType<typeof catalogueTarget>|undefined;
  function paint(width:number,height:number,lens:ReturnType<typeof teamLens>,yaw:number,
    withoutVisor:boolean,time:number,style:number,look?:Look,tile=false){
    const skip=firstIndex(withoutVisor,look?.accessory);
    gl.viewport(0,0,width,height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    // Readback rows run bottom to top. Reverse only the vertical projection.
    const sign=tile?-1:1;
    gl.uniform3f(camera,yaw,sign*lens.height,lens.distance);
    gl.uniform3f(target,lens.y,lens.depth,sign*width/height);
    palette(look);
    gl.uniform1f(design,look?Math.max(0,visorStyle(look.accessory)):style);
    const t=time-blinkOnset;
    gl.uniform1f(closing,Math.max(0,Math.min(1,t/.078,(blinkSpan-t)/.132)));
    gl.drawElements(gl.TRIANGLES,indices.length-skip,gl.UNSIGNED_INT,4*skip);
    if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Athlete draw unavailable');
  }
  return {
    dispose(){shelf?.dispose();dispose();},
    sample(field:CataloguePart,look:Look){
      if(signal.aborted||teamModel(look)!==id)return;
      if(field!=='accessory'&&field!=='hair'&&field!=='face')return;
      if(shelf===undefined)shelf=catalogueTarget(gl);
      return shelf?.take((width,height)=>{
        const hair=field==='hair';
        const yaw=hair?(id?-.98:-.71):look.accessory===4?-.84:-.32;
        // Keep the face large enough to compare at the rail's 44px width.
        const lens=hair?teamLens(id,'portrait',width/height):
          {height:.355,y:id?1.529:1.558,depth:.045,distance:1.45};
        paint(width,height,lens,yaw,!hasVisor(look.accessory),0,0,look,true);
      });
    },
    draw(yaw:number,portrait:boolean,withoutVisor:boolean,time=0,style=0,outfit?:Outfit){
      const w=outfit?.width??canvas.clientWidth,h=outfit?.height??canvas.clientHeight;
      if(signal.aborted||!w||!h)return;
      const ratio=outfit?.width?2:Math.min(window.devicePixelRatio||1,3,1380/Math.max(w,h));
      const width=Math.round(w*ratio),height=Math.round(h*ratio);
      if(canvas.width!==width)canvas.width=width;
      if(canvas.height!==height)canvas.height=height;
      const aspect=width/height;
      const lens=outfit?teamLens(id,outfit.frame,aspect):comicLens(id,portrait,aspect);
      paint(width,height,lens,yaw,withoutVisor,time,style,outfit?.look);
      return true;
    }
  };
}
