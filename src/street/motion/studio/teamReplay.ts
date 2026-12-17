import {visorStyle,type Look} from '../settings';
import {athleteDevice} from './athleteDevice';
import {teamStride,teamWeights} from './teamStride';

export async function openTeamReplay(canvas:HTMLCanvasElement,look:Look,id:0|1,signal:AbortSignal,marks:SVGPathElement){
  const device=await athleteDevice(canvas,id,signal,teamWeights);
  if(!device)return;
  const {gl,dispose,indices,firstIndex,camera,target,bones}=device;
  if(signal.aborted||!bones){dispose();return;}
  const style=visorStyle(look.accessory);
  const skip=firstIndex(style<0,look.accessory);
  gl.uniform1f(device.design,Math.max(0,style));
  const palette=new Float32Array(13*8);
  device.palette(look);
  gl.viewport(0,0,canvas.width,canvas.height);
  let first=true;
  return {
    paint(meters:number,total:number,ready=1){
      const frame=teamStride(id,meters,total,palette,ready);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(device.grip,.73*Math.min(1,meters/.63));
      gl.uniform4fv(bones,palette);
      gl.uniform3f(camera,frame.yaw,frame.height,frame.distance);
      gl.uniform3f(target,frame.center,frame.lead,1);
      gl.drawElements(gl.TRIANGLES,indices.length-skip,gl.UNSIGNED_INT,4*skip);
      if(first&&gl.getError()!==gl.NO_ERROR)throw Error('Replay unavailable');
      first=false;
      marks.setAttribute('transform','matrix('+frame.marks.join(' ')+')');
      return frame.shadows;
    },
    close(){
      dispose();
      canvas.width=canvas.height=1;
    }
  };
}
