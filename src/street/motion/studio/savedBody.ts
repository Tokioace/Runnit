import { isRunnerImage } from '../settings.ts';

// The Creator already draws two pixels per CSS pixel. Snapshot that buffer
// before it is reused for the portrait and head. Keep the smaller encoder
// available synchronously until storage has accepted the complete set.
export function savedBody(stage:HTMLCanvasElement) {
  function copy(source:HTMLCanvasElement,width:number,height:number) {
    const target=document.createElement('canvas');
    target.width=width;
    target.height=height;
    const context=target.getContext('2d');
    if(!context)throw Error('Profile capture unavailable');
    context.drawImage(source,0,0,width,height);
    return target;
  }
  function compact(source:HTMLCanvasElement) {
    return copy(source,176,376).toDataURL('image/webp',.94);
  }
  if(stage.width===352&&stage.height===752){
    try{
      const snapshot=copy(stage,352,752);
      const body=snapshot.toDataURL('image/webp',.94);
      if(isRunnerImage(body))return {body,compactBody:()=>compact(snapshot)};
    }catch{ /* Smaller exports may still work on constrained devices. */ }
  }
  return {body:compact(stage)};
}
