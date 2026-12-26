import {hideShield} from './comicModel';
import {visorStyle,type Look} from '../settings';
import {athleteDevice} from './athleteDevice';
import {bindTeam} from './teamReplay';
import {teamStride,teamPaletteSize,type SoleContact} from './teamStride';

type Shot={eye:number[];view:number[];focus:number;aspect:number};
export type TrackAthlete=NonNullable<Awaited<ReturnType<typeof openTrackAthlete>>>;

// A scene owns the camera, clock and lane coordinates. The athlete owns
// only its GPU data and poses, shared by the wet track and body passes.
export async function openTrackAthlete(canvas:HTMLCanvasElement,look:Look,id:0|1,signal:AbortSignal){
  const device=await athleteDevice(canvas,id,signal,bindTeam,undefined,true);
  if(!device)return;
  const {gl,program,vao,track,dispose,indexCount,firstIndex,camera,target,bones}=device;
  if(signal.aborted||!bones){dispose();return;}
  const view=gl.getUniformLocation(program,'trackView');
  const lens=gl.getUniformLocation(program,'trackLens');
  const mirror=gl.getUniformLocation(program,'mirror');
  const style=visorStyle(look.accessory);
  const skip=firstIndex(hideShield(id,look.accessory),look.accessory);
  const body=firstIndex(true,1);
  const ghost=gl.getUniformLocation(program,'ghost');
  const poses=[new Float32Array(teamPaletteSize),new Float32Array(teamPaletteSize)];
  let closed=false,first=true;
  function close(){
    if(!closed)dispose();
    closed=true;
  }
  return {
    get live(){return !first&&!closed&&!signal.aborted;},
    step(meters:number,total:number,rival=false,contact?:SoleContact){
      if(closed||signal.aborted)return;
      const palette=poses[rival?1:0];
      const {grip,rise,phase}=teamStride(id,meters,total,palette,1,'none',contact);
      return {
        phase,
        draw(shot:Shot,reflection:boolean,x=0,lane=0){
          if(closed||signal.aborted)return false;
          try{
            gl.bindVertexArray(vao);
            gl.useProgram(program);
            if(first){
              gl.uniform1f(device.design,Math.max(0,style));
              device.palette(look);
            }
            gl.uniform1i(ghost,rival?1:0);
            gl.uniform1f(device.grip,grip);
            gl.uniform4fv(bones,palette);
            gl.uniform3fv(camera,shot.eye);
            gl.uniform3f(target,rise,x,lane);
            gl.uniformMatrix3fv(view,false,shot.view);
            gl.uniform2f(lens,shot.focus/shot.aspect,shot.focus);
            gl.uniform1i(mirror,reflection?1:0);
            // During the push-off even the visor can reach the wet track.
            const crop=reflection&&meters>=1.5;
            const start=crop?body:skip;
            gl.drawElements(gl.TRIANGLES,(crop?device.reflection:indexCount)-start,gl.UNSIGNED_INT,4*start);
            if(first&&gl.getError()!==gl.NO_ERROR)throw Error('Stadium athlete unavailable');
            first=false;
            return true;
          }catch{close();return false;}
          finally{gl.bindVertexArray(null);gl.useProgram(track);}
        }
      };
    },
    close
  };
}
