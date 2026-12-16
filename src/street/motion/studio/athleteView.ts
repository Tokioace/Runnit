import {coachLooks} from '../settings';
import {preparePortraits} from './garments';
import {poseStudy} from './mesh';
import {renderer} from './renderer';
import {athleteLens, athleteModel} from './athleteModel';

// Read-only study. No writes to saved looks or the account thumbnail.
export async function openAthlete(canvas:HTMLCanvasElement,id:0|1,signal:AbortSignal){
  const name=id?'Zoe':'Zak';
  const [response,ready]=await Promise.all([
    fetch('/street/athletes/'+name.toLowerCase()+'.bin',{signal}),preparePortraits()
  ]);
  if(!ready||!response.ok||signal.aborted)return;
  const bytes=await response.arrayBuffer();
  if(signal.aborted)return;
  const model=athleteModel(bytes,id);
  poseStudy(model,coachLooks[name]);
  const device=renderer(canvas,ready,false,model);
  if(!device)return;
  const gl=canvas.getContext('webgl2')!;
  try{device.fit(coachLooks[name]);}
  catch(error){device.dispose();throw error;}
  return {
    dispose:device.dispose,
    draw(yaw:number,portrait:boolean,withoutVisor:boolean,time=0){
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(signal.aborted||!w||!h)return;
      const ratio=Math.min(window.devicePixelRatio||1,3,1380/Math.max(w,h));
      const width=Math.round(w*ratio),height=Math.round(h*ratio);
      if(canvas.width!==width)canvas.width=width;
      if(canvas.height!==height)canvas.height=height;
      device.preview(athleteLens(id,portrait,yaw,width/height),yaw,time,false,withoutVisor);
      if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Athlete draw unavailable');
    },
  };
}
