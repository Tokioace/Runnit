import { athleteDevice } from '../../street/motion/studio/athleteDevice';
import { bindTeam } from '../../street/motion/studio/teamReplay';
import { mapRunnerPose } from './mapRunnerPose';
import { teamPaletteSize } from '../../street/motion/studio/teamStride';
import { hideShield } from '../../street/motion/studio/comicModel';
import { profileBody, visorStyle, type Look } from '../../street/motion/settings';
import { releaseDetachedCanvas } from '../../street/motion/replayClock';

// One small, transparent canvas at the GPS anchor. Share the Creator's mesh,
// clothing, face and palette, plus the same joint weights as the replay.
// No renderer clocks or distances are ever passed to the live race.
export async function openMapAthlete(canvas:HTMLCanvasElement,look:Look,signal:AbortSignal){
  const id=profileBody(look);
  const device=await athleteDevice(canvas,id,signal,bindTeam);
  if(!device)return;
  const {gl,dispose,design,indexCount,firstIndex,grip,bones,camera,target}=device;
  function close(){
    dispose();
    releaseDetachedCanvas(canvas,gl);
  }
  if(!bones||signal.aborted){close();return;}
  const pose=new Float32Array(teamPaletteSize);
  const start=firstIndex(hideShield(id,look.accessory),look.accessory);
  gl.uniform1f(design,Math.max(0,visorStyle(look.accessory)));
  device.palette(look);
  gl.viewport(0,0,canvas.width,canvas.height);
  let first=true;
  return {
    close,
    draw(yaw:number,cycle:number,speed:number,breath:number){
      const {rise,grip:hand}=mapRunnerPose(id,pose,cycle,speed,breath);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform4fv(bones,pose);
      gl.uniform1f(grip,hand);
      gl.uniform3f(camera,yaw,2.04,8);
      gl.uniform3f(target,.89-rise,0,1);
      gl.drawElements(gl.TRIANGLES,indexCount-start,gl.UNSIGNED_INT,start*4);
      if(first&&(gl.isContextLost()||gl.getError()!==gl.NO_ERROR))throw Error('Map athlete unavailable');
      first=false;
    },
  };
}
