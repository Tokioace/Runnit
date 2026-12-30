import {MercatorCoordinate,type Map as GLMap} from 'maplibre-gl';
import {stride,type blockInstances} from './mapBlocks.ts';

// Keep the flat instance stream intact. Append a single attribute block
// (podium, left foot, right foot) only when MapLibre is drawing a DEM.
export function groundInstances(blocks:ReturnType<typeof blockInstances>,origin:MercatorCoordinate,map:GLMap){
  const {data,walls,roofs,trees}=blocks;
  const result=new Float32Array(data.length+3*data.length/stride);
  result.set(data);
  const unit=origin.meterInMercatorCoordinateUnits();
  function sample(x:number,y:number){
    const point=new MercatorCoordinate(origin.x+x*unit,origin.y+y*unit).toLngLat();
    // queryTerrainElevation already includes the map's exaggeration. Zero
    // (including unloaded flat tiles) and negative elevations are valid.
    const z=map.queryTerrainElevation(point);
    return z!==null && Number.isFinite(z)?z:0;
  }
  const podiums=new Map<string,number>();
  const slot=(i:number)=>data.length+3*i;
  // blockInstances groups consecutive walls by plot and orders their
  // endpoints around each ring. Reuse shared samples, including closure.
  for(let i=0;i<walls;){
    const start=i,x=data[i*stride],y=data[i*stride+1];
    let top=sample(x,y),lastX=NaN,lastY=NaN,last=0,firstX=0,firstY=0,first=0;
    for(;i<walls&&data[i*stride]===x&&data[i*stride+1]===y;i++){
      const p=i*stride+8;
      const ax=data[p],ay=data[p+1],bx=data[p+2],by=data[p+3];
      if(ax!==lastX||ay!==lastY){
        firstX=ax;firstY=ay;
        last=first=sample(ax,ay);
      }
      result[slot(i)+1]=last;
      last=bx===firstX&&by===firstY?first:sample(bx,by);
      lastX=bx;lastY=by;
      result[slot(i)+2]=last;
      top=Math.max(top,last);
    }
    // Only the foundation varies with the slope. All upper floors,
    // triangulated roofs and separate crowns use one level datum.
    for(let j=start;j<i;j++)result[slot(j)]=top;
    podiums.set(x+','+y,top);
  }
  for(let i=walls;i<data.length/stride;i++){
    const x=data[i*stride],y=data[i*stride+1];
    const tree=i>=walls+roofs&&i<walls+roofs+trees;
    result[slot(i)]=tree?sample(x,y):podiums.get(x+','+y)??sample(x,y);
  }
  return {...blocks,data:result,groundOffset:data.length};
}
