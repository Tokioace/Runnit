import {hideShield} from './comicModel';
import type {PairAssets} from './athleteSource';
import zak from './zak-support.bin?url&inline';
import zoe from './zoe-support.bin?url&inline';
import zakRun from './zak-run.bin?url&inline';
import zoeRun from './zoe-run.bin?url&inline';
import {visorStyle,type Look} from '../settings';
import {releaseDetachedCanvas} from '../replayClock';
import {athleteDevice} from './athleteDevice';
import {teamStride,teamBindings,teamPaletteSize} from './teamStride';

export function bindTeam(vertices:Uint8Array,id:0|1){
  const decode=(encoded:string)=>Uint8Array.from(atob(encoded.slice(encoded.indexOf(',')+1)),c=>c.charCodeAt(0));
  return teamBindings(vertices,id,decode(id?zoe:zak),decode(id?zoeRun:zakRun));
}

export async function openTeamReplay(canvas:HTMLCanvasElement,look:Look,id:0|1,signal:AbortSignal,marks:SVGPathElement|null,pair?:PairAssets,ground=true){
  const device=await athleteDevice(canvas,id,signal,bindTeam,pair);
  if(!device)return;
  const {gl,dispose,indexCount,firstIndex,camera,target,bones}=device;
  // The lane may already have unmounted before it could retain this GL
  // context. A model change on a connected canvas keeps the context alive.
  function release(){
    dispose();
    releaseDetachedCanvas(canvas,gl);
  }
  if(signal.aborted||!bones){release();return;}
  const style=visorStyle(look.accessory);
  const skip=firstIndex(hideShield(id,look.accessory),look.accessory);
  gl.uniform1f(device.design,Math.max(0,style));
  const palette=new Float32Array(teamPaletteSize);
  device.palette(look);
  gl.viewport(0,0,canvas.width,canvas.height);
  const overlays=marks?'all':ground?'shadows':'none';
  let first=true;
  return {
    paint(meters:number,total:number,ready=1){
      const frame=teamStride(id,meters,total,palette,ready,overlays);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(device.grip,frame.grip);
      gl.uniform4fv(bones,palette);
      gl.uniform3f(camera,frame.yaw,frame.height,frame.distance);
      gl.uniform3f(target,frame.center,frame.lead,1);
      gl.drawElements(gl.TRIANGLES,indexCount-skip,gl.UNSIGNED_INT,4*skip);
      if(first&&gl.getError()!==gl.NO_ERROR)throw Error('Replay unavailable');
      first=false;
      marks?.setAttribute('transform','matrix('+frame.marks.join(' ')+')');
      return frame.shadows;
    },
    close(){
      release();
      canvas.width=canvas.height=1;
    }
  };
}
