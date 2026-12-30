import {profileBody,visorStyle,type Look} from '../settings';
import {comicLens,teamLens,inspectionLens,hideShield,type ComicFrame} from './comicModel';
import {blinkOnset,blinkSpan,type AthleteCataloguePart} from './studioView.ts';
import {catalogueTarget} from './catalogueTarget.ts';
import {releaseDetachedCanvas} from '../replayClock.ts';
import {athleteDevice} from './athleteDevice';

// The gallery and the Creator each own their canvas. Explicit captures
// are synchronous so the buffer can be read before the browser discards it.
type Outfit={frame:ComicFrame|'welcome';look:Look;faceTool?:boolean;width?:number;height?:number};
function greetingLens(id:0|1,aspect:number){
  // The side rails overlap the canvas. Leave room for the raised arm
  // through a full turn and hold headroom steady on tall phones.
  const height=Math.max(1.12,(id?1.06:1.2)/aspect);
  return {height,y:Math.max(.864,1.87-height/2),depth:.03,distance:2.35};
}
export async function openAthlete(canvas:HTMLCanvasElement,id:0|1,signal:AbortSignal,exportCatalogue=false){
  const device=await athleteDevice(canvas,id,signal);
  if(!device)return;
  const {gl,dispose,indexCount,firstIndex,camera,target,design,closing,palette}=device;
  const welcome=gl.getUniformLocation(device.program,'welcome');
  let shelf:ReturnType<typeof catalogueTarget>|undefined;
  function paint(width:number,height:number,lens:ReturnType<typeof teamLens>,yaw:number,
    withoutVisor:boolean,time:number,style:number,look?:Look,tile=false,greeting=false){
    const skip=firstIndex(withoutVisor||!!look&&hideShield(id,look.accessory),look?.accessory);
    gl.viewport(0,0,width,height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    // Readback rows run bottom to top. Reverse only the vertical projection.
    const sign=tile?-1:1;
    gl.uniform3f(camera,yaw,sign*lens.height,lens.distance);
    gl.uniform3f(target,lens.y,lens.depth,sign*width/height);
    palette(look);
    gl.uniform1f(welcome,greeting?1:0);
    gl.uniform1f(design,look?Math.max(0,visorStyle(look.accessory)):style);
    const t=time-blinkOnset;
    gl.uniform1f(closing,Math.max(0,Math.min(1,t/.078,(blinkSpan-t)/.132)));
    gl.drawElements(gl.TRIANGLES,indexCount-skip,gl.UNSIGNED_INT,4*skip);
    if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Athlete draw unavailable');
  }
  return {
    dispose(){shelf?.dispose();dispose();},
    releaseDetached:()=>releaseDetachedCanvas(canvas,gl),
    lost:()=>gl.isContextLost(),
    sample(field:AthleteCataloguePart,look:Look){
      if(signal.aborted||profileBody(look)!==id)return;
      if(shelf===undefined)shelf=catalogueTarget(gl,exportCatalogue);
      return shelf?.take((width,height)=>{
        const hair=field==='hair';
        const yaw=field==='build'?0:field==='shoes'?-1.33:hair?(id?-.98:-.71):field==='accessory'&&look.accessory===4?-.84:-.32;
        // Keep shoulders and waist frontal at one scale per rig across all builds.
        const lens=field==='build'?{height:id?.78:.92,y:id?1.04:1,depth:.02,distance:2.55}:
          field==='top'?{height:.86,y:1.10,depth:.03,distance:2.55}:
          field==='legs'?{height:1.04,y:.53,depth:0,distance:2.85}:
          field==='shoes'?{height:.55,y:.105,depth:.024,distance:1.5}:
          hair?teamLens(id,'portrait',width/height):
          {height:.355,y:id?1.529:1.558,depth:.045,distance:1.45};
        paint(width,height,lens,yaw,false,0,0,look,true);
      });
    },
    draw(yaw:number,portrait:boolean,withoutVisor:boolean,time=0,style=0,outfit?:Outfit){
      const w=outfit?.width??canvas.clientWidth,h=outfit?.height??canvas.clientHeight;
      if(signal.aborted||!w||!h||(outfit&&profileBody(outfit.look)!==id))return;
      const ratio=outfit?.width?2:Math.min(window.devicePixelRatio||1,3,1380/Math.max(w,h));
      const width=Math.round(w*ratio),height=Math.round(h*ratio);
      if(canvas.width!==width)canvas.width=width;
      if(canvas.height!==height)canvas.height=height;
      const aspect=width/height;
      const frame=outfit?.frame;
      const lens=outfit?.faceTool?inspectionLens(id,aspect):frame==='welcome'?greetingLens(id,aspect):
        frame?teamLens(id,frame,aspect):comicLens(id,portrait,aspect);
      paint(width,height,lens,yaw,withoutVisor,time,style,outfit?.look,false,frame==='welcome');
      return true;
    }
  };
}
