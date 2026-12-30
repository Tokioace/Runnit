import { MercatorCoordinate } from 'maplibre-gl';
import { buildings, buildingIndex, buildCrown, mixParcel, massing } from './mapArchitecture.ts';
import earcut from 'earcut';

type XY = readonly [number,number];
type Lot = {
  seed:number;
  rings: XY[][];
  centre: XY;
  width:number;
  depth:number;
  convex:boolean;
  design:number;
  height:number;
  residence?:1|2|3;
};

// Work in metres around the current camera to avoid large single-precision
// world coordinates on mobile GPUs. MapLibre supplies closed GeoJSON rings.
export function cityLot(polygon:number[][][], origin:MercatorCoordinate): Lot | undefined {
  if(!polygon.length || polygon.length>32)return;
  const unit=origin.meterInMercatorCoordinateUnits();
  const rings:XY[][]=[];
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  let points=0;
  for (const ring of polygon) {
    if(ring.length<4 || (points+=ring.length)>1024)return;
    const end=ring[ring.length-1];
    if(end[0]!==ring[0][0] || end[1]!==ring[0][1])return;
    const local:XY[]=[];
    for (let i=0;i<ring.length-1;i++){
      const [lng,lat]=ring[i];
      if(!Number.isFinite(lng+lat)||Math.abs(lat)>85.052||Math.abs(lng)>180)return;
      const pos=MercatorCoordinate.fromLngLat([lng,lat]);
      const dx=pos.x-origin.x;
      const x=(dx-Math.round(dx))/unit,y=(pos.y-origin.y)/unit;
      if(local.length && local[local.length-1][0]===x && local[local.length-1][1]===y)continue;
      minX=Math.min(minX,x); minY=Math.min(minY,y);
      maxX=Math.max(maxX,x); maxY=Math.max(maxY,y);
      local.push([x,y]);
    }
    if(local.length<3)return;
    rings.push(local);
  }
  const width=maxX-minX,depth=maxY-minY;
  if(Math.min(width,depth)<.4 || Math.max(width,depth)>1600)return;
  const outer=rings[0];
  let orientation=0, area=0, convex=rings.length===1;
  let cx=0, cy=0;
  for(let i=0;i<outer.length;i++){
    const [x,y]=outer[i], [u,v]=outer[(i+1)%outer.length], [a,b]=outer[(i+2)%outer.length];
    const turn=(u-x)*(b-v)-(v-y)*(a-u);
    if(Math.abs(turn)>.00001){
      if(orientation && turn*orientation<0)convex=false;
      orientation=Math.sign(turn);
    }
    area+=x*v-u*y;
    cx+=x; cy+=y;
  }
  if(Math.abs(area)<2 || !orientation)return;
  // Vertex mean lies inside every convex footprint. A courtyard or a notch
  // keeps its original perimeter all the way up, including the inner walls.
  const centre:XY=[cx/outer.length,cy/outer.length];
  const hash=Math.imul(Math.round((origin.x+centre[0]*unit)*1e8),73856093)^
    Math.imul(Math.round((origin.y+centre[1]*unit)*1e8),19349663);
  // Mix the spatial grid so regularly spaced row houses do not repeat a
  // short sequence along a street. Leave enough precision for float GLSL.
  const seed=mixParcel(hash);
  const design=(seed>>>12)/1048576;
  const variation=(seed&4095)/4095;
  const scale=Math.min(1,Math.sqrt(Math.abs(area)/2)/17);
  const [,multiplier]=buildings[buildingIndex(design)];
  const height=Math.min(78,(8+scale*(8+20*variation))*multiplier);
  return {rings,centre,width,depth,convex,design,height,seed};
}

export const stride=20;
// One instance per straight edge or roof triangle. The same loft function in
// the shader closes the shell on the triangulated roof without a second model.
export function blockInstances(lots:Lot[],trees:number[]=[]){
  const walls:number[]=[], roofs:number[]=[], crowns:number[]=[];
  for(const lot of lots) {
    if(walls.length>stride*15000)break;
    const {rings,centre,width,depth,design,height,convex}=lot;
    const coords:number[]=[], holes:number[]=[];
    const plan=massing(lot.seed,design);
    if(lot.residence){
      // Lower 16 bits retain the original procedural material.
      plan.traits[1]+=lot.residence*65536;
      if(plan.deck<1)plan.deck=.46+.24*plan.deck;
    }
    const {deck,traits}=plan;
    const head=[...centre,height,design,width,depth,Number(convex),deck];
    for(const ring of rings) {
      if(coords.length)holes.push(coords.length/2);
      let distance=0;
      for(let j=0;j<ring.length;j++){
        const a=ring[j], b=ring[(j+1)%ring.length];
        const size=Math.hypot(a[0]-b[0],a[1]-b[1]);
        if(size<1e-6)continue;
        // Additional edge samples permit rounded upper floors. At street
        // level these samples are exactly collinear with the source wall.
        const steps=convex?Math.min(8,Math.ceil(size/3)):1;
        const at=(k:number)=>[a[0]+(b[0]-a[0])*k/steps,a[1]+(b[1]-a[1])*k/steps];
        for(let k=0;k<steps;k++){
          const start=at(k),end=k+1===steps?b:at(k+1);
          coords.push(...start);
          walls.push(...head,...start,...end,distance,size/steps,k/steps,(k+1)/steps,...traits);
          distance+=size/steps;
        }
      }
    }
    const indices=earcut(coords,holes);
    buildCrown(lot,coords,indices,crowns,plan);
    for(let i=0;i<indices.length;i+=3){
      const xy=(k:number)=>[coords[2*k],coords[2*k+1]];
      roofs.push(...head,...xy(indices[i]),...xy(indices[i+1]),...xy(indices[i+2]),0,0,...traits);
    }
  }
  const data=new Float32Array(walls.length+roofs.length+trees.length+crowns.length);
  data.set(walls); data.set(roofs,walls.length);
  data.set(trees,walls.length+roofs.length);
  data.set(crowns,walls.length+roofs.length+trees.length);
  return {data,crowns:crowns.length/stride,trees:trees.length/stride,walls:walls.length/stride,roofs:roofs.length/stride};
}

// Small ornamental trees along the edge of actual parks and riverbanks.
// These are scenery only. They never enter the map's GPS or route sources.
export function gardenEdge(ring:number[][], origin:MercatorCoordinate, water:boolean, out:number[]) {
  if(!ring || ring.length<4 || ring.length>1200 || out.length>=stride*360)return;
  const unit=origin.meterInMercatorCoordinateUnits();
  const boundary:XY[]=[];
  let area=0;
  for(const [lng,lat] of ring){
    if(!Number.isFinite(lng+lat)||Math.abs(lat)>85.052||Math.abs(lng)>180)return;
    const pos=MercatorCoordinate.fromLngLat([lng,lat]);
    const p:XY=[(pos.x-origin.x)/unit,(pos.y-origin.y)/unit];
    const prev=boundary[boundary.length-1];
    if(prev)area+=prev[0]*p[1]-p[0]*prev[1];
    boundary.push(p);
  }
  if(Math.abs(area)<24)return;
  const side=Math.sign(area)*(water?-1.65:3.8);
  let next=6;
  for(let i=1;i<boundary.length && out.length<stride*360;i++){
    const [x,y]=boundary[i-1], dx=boundary[i][0]-x, dy=boundary[i][1]-y;
    const length=Math.hypot(dx,dy);
    if(!length || length>480)continue;
    for(;next<length && out.length<stride*360;next+=water?12:9){
      const u=x+(dx*next-dy*side)/length;
      const v=y+(dy*next+dx*side)/length;
      if(u*u+v*v>320*320)continue;
      const tone=((i*19+Math.round(next)*43)%97)/97;
      const radius=(water?1.8:2.4)+tone*1.25;
      out.push(u,v,radius,tone,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0);
    }
    next-=length;
  }
}
