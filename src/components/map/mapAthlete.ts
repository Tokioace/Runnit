import { athleteDevice } from '../../street/motion/studio/athleteDevice';
import { bindTeam } from '../../street/motion/studio/teamReplay';
import { mapRunnerPose } from './mapRunnerPose';
import { mapSun } from './mapSun';
import { teamPaletteSize } from '../../street/motion/studio/teamStride';
import { hideShield } from '../../street/motion/studio/comicModel';
import { profileBody, visorStyle, type Look } from '../../street/motion/settings';
import { releaseDetachedCanvas } from '../../street/motion/replayClock';

// One small, transparent canvas at the GPS anchor. Share the Creator's mesh,
// clothing, face and palette, plus the same joint weights as the replay.
// No renderer clocks or distances are ever passed to the live race.
export async function openMapAthlete(canvas:HTMLCanvasElement,look:Look,signal:AbortSignal){
  const id=profileBody(look);
  const device=await athleteDevice(canvas,id,signal,bindTeam,undefined,false,true);
  if(!device)return;
  const {gl,dispose,design,indexCount,firstIndex,grip,bones,camera,target}=device;
  function close(){
    dispose();
    releaseDetachedCanvas(canvas,gl);
  }
  if(!bones||signal.aborted){close();return;}
  const pose=new Float32Array(teamPaletteSize);
  const start=firstIndex(hideShield(id,look.accessory),look.accessory);
  const sun=gl.getUniformLocation(device.program,'mapSun');
  const dusk=gl.getUniformLocation(device.program,'mapNight');
  const cast=gl.getUniformLocation(device.program,'mapCast');
  const shadow=gl.getUniformLocation(device.program,'mapShadow');
  gl.uniform1f(design,Math.max(0,visorStyle(look.accessory)));
  device.palette(look);
  gl.viewport(0,0,canvas.width,canvas.height);
  let first=true;
  return {
    close,
    draw(yaw:number,cycle:number,speed:number,breath:number,bearing:number,pitch:number,night=0){
      const {rise,grip:hand}=mapRunnerPose(id,pose,cycle,speed,breath);
      const light=mapSun(bearing,pitch);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform4fv(bones,pose);
      gl.uniform1f(grip,hand);
      gl.uniform3f(camera,yaw,light.span,light.ground);
      gl.uniform3f(target,rise,light.up,light.depth);
      gl.uniform3f(sun,...light.sunlight);
      gl.uniform1f(dusk,night);
      gl.uniform2f(cast,...light.shadow);
      // One pose and one depth buffer. The projected mesh writes premultiplied
      // colour once per sample, so overlapping triangles never darken a patch.
      gl.uniform1i(shadow,1);
      gl.drawElements(gl.TRIANGLES,indexCount-start,gl.UNSIGNED_INT,start*4);
      gl.uniform1i(shadow,0);
      gl.drawElements(gl.TRIANGLES,indexCount-start,gl.UNSIGNED_INT,start*4);
      if(first&&(gl.isContextLost()||gl.getError()!==gl.NO_ERROR))throw Error('Map athlete unavailable');
      first=false;
    },
  };
}
