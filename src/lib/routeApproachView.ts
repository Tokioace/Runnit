import type {Point} from '../street/geometry';

// Keep the feet and the start on the same, nearest copy of the world.
// The local sketch never sends a position or a viewport to a tile provider.
function delta(lng:number,base:number){return ((lng-base+540)%360)-180}
export function approachView(start:Point,runner:Point|undefined,width:number,height:number){
  const [lng,lat]=runner??start;
  const center:Point=[start[0]+delta(lng,start[0])/2,(start[1]+lat)/2];
  const cosine=Math.max(.08,Math.cos(center[1]*Math.PI/180));
  const spanX=Math.abs(delta(lng,start[0])*111195*cosine);
  const spanY=Math.abs((lat-start[1])*111195);
  const scale=Math.min(5.5,Math.max(30,width-124)/Math.max(spanX,1),Math.max(32,height-208)/Math.max(spanY,1));
  const zoom=Math.min(20,Math.log2(scale*40030228*cosine/512));
  function project([x,y]:Point){
    return {x:width/2+delta(x,center[0])*111195*cosine*scale,y:height/2+(center[1]-y)*111195*scale};
  }
  return {center,zoom,project};
}

type XY={x:number;y:number};
export function placeStart(start:XY,runner:XY|undefined,width:number,height:number){
  let x=start.x;
  const y=Math.min(height-38,Math.max(40,start.y-66));
  // Offset only the touch target. The end of the tether remains exactly at A.
  if(runner && Math.abs(start.x-runner.x)<66 && y>runner.y-152 && y<runner.y+36){
    const side=start.x<runner.x-1?-1:1;
    const candidate=runner.x+side*76;
    x=candidate<38||candidate>width-38?runner.x-side*76:candidate;
  }
  return {x:Math.min(width-38,Math.max(38,x)),y};
}
