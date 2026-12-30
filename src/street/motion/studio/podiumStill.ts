import {profileBody,visorStyle,type Look} from '../settings';
import {releaseDetachedCanvas} from '../replayClock';
import {hideShield} from './comicModel';
import {athleteDevice} from './athleteDevice';
import {openAthlete} from './athleteView';
import {bindTeam} from './teamReplay';
import {podiumJoints} from './podiumJoints';

// Render a single frame on demand. No playback clock, location, opponent
// data or saved profile image is involved. Release the GL buffers immediately.
export async function podiumStill(look:Look,rank:number,signal:AbortSignal){
  const id=profileBody(look);
  const canvas=document.createElement('canvas');
  if(rank===1){
    const view=await openAthlete(canvas,id,signal);
    if (!view)return;
    try{
      if(!signal.aborted && view.draw(.35,false,false,0,0,{frame:'welcome',look,width:162,height:288}))
        return canvas.toDataURL('image/webp',.96);
    }finally{
      view.dispose();
      view.releaseDetached();
    }
    return;
  }
  if(rank!==2 && rank!==3)return;
  canvas.width=384;
  canvas.height=544;
  const device=await athleteDevice(canvas,id,signal,bindTeam);
  if(!device)return;
  const {gl,dispose,indexCount,firstIndex,bones}=device;
  try{
    if(!bones||signal.aborted)return;
    const start=firstIndex(hideShield(id,look.accessory),look.accessory);
    device.palette(look);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(device.design,Math.max(0,visorStyle(look.accessory)));
    gl.uniform1f(device.grip,rank===2?.35:1);
    gl.uniform4fv(bones,podiumJoints(id,rank));
    gl.uniform3f(device.camera,rank===2?.28:-.3,1.96,3.8);
    gl.uniform3f(device.target,.856,.025,canvas.width/canvas.height);
    gl.drawElements(gl.TRIANGLES,indexCount-start,gl.UNSIGNED_INT,start*4);
    if(!gl.isContextLost()&&gl.getError()===gl.NO_ERROR)return canvas.toDataURL('image/webp',.96);
  }finally{
    dispose();
    releaseDetachedCanvas(canvas,gl);
  }
}
