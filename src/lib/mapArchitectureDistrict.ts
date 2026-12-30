import {MercatorCoordinate} from 'maplibre-gl';
import {buildings,mixParcel,type Parcel} from './mapArchitecture.ts';
import type {cityLot} from './mapBlocks.ts';

type Lot=NonNullable<ReturnType<typeof cityLot>> & {sourceHeight?:number};
type Edge={x:number;y:number;dx:number;dy:number;length2:number;water:boolean};
const families={
  harbour:['OBSERVATORY','MARINA','OBSERVATORY','LAGOON','SAIL','ORBIT'],
  garden:['BIOSPHERE','TERRACES','BIOSPHERE','ATRIUM','GARDEN','ARCADE'],
  centre:['TWIN','CRYSTAL','SAIL','TWIN','ARCADE','CRYSTAL'],
} as const;

// Use the very same visible polygons as the riverbank trees. Project once
// into the local metre coordinates shared by walls, courtyards and roofs.
export function districtPlan(origin:MercatorCoordinate){
  const edges:Edge[]=[];
  const unit=origin.meterInMercatorCoordinateUnits();
  function boundary(ring:number[][],water:boolean){
    if(!ring || ring.length<4 || ring.length>1200 || edges.length>=2400)return;
    const last=ring[ring.length-1];
    if(last[0]!==ring[0][0]||last[1]!==ring[0][1]||
       !ring.every(([x,y])=>Number.isFinite(x+y)&&Math.abs(x)<=180&&Math.abs(y)<=85.052))return;
    let x=0,y=0;
    for(let i=0;i<ring.length;i++){
      const p=MercatorCoordinate.fromLngLat([ring[i][0],ring[i][1]]);
      const offset=p.x-origin.x;
      const u=(offset-Math.round(offset))/unit,v=(p.y-origin.y)/unit;
      const dx=u-x,dy=v-y,length2=dx*dx+dy*dy;
      if(i && length2>0)edges.push({x,y,dx,dy,length2,water});
      x=u;y=v;
      if(edges.length>=2400)break;
    }
  }
  function apply(lots:Lot[]){
    const classified=lots.map(lot=>{
      const [x,y]=lot.centre;
      const height=lot.residence?lot.height:lot.sourceHeight??lot.height;
      let district:Parcel['district'];
      let closest=Infinity;
      for(const edge of edges){
        const px=x-edge.x,py=y-edge.y;
        const t=Math.max(0,Math.min(1,(px*edge.dx+py*edge.dy)/edge.length2));
        const d=(px-t*edge.dx)**2+(py-t*edge.dy)**2;
        if(d>=(edge.water?76:54)**2 || d>closest || (d===closest&&!edge.water))continue;
        closest=d;
        district=edge.water?'harbour':'garden';
      }
      if(!district){
        // A cluster of tall mapped buildings, never the camera centre or
        // a random design height, supplies the downtown context.
        let towers=0;
        for(const other of lots){
          if((other.sourceHeight??0)<22 || (x-other.centre[0])**2+(y-other.centre[1])**2>90**2)continue;
          if(++towers===4){district='centre';break;}
        }
      }
      return {...lot,height,district};
    });
    // Give each landmark breathing room along a quay or a park. A stable
    // priority per footprint avoids a chain of identical neighbouring roofs.
    const rank=classified.map(lot=>mixParcel(lot.seed^0xb1de));
    return classified.map((lot,i)=>{
      const {district}=lot;
      if(!district||lot.residence)return lot;
      const choices=families[district];
      const landmark=choices[0];
      let family=choices[rank[i]%choices.length];
      if(family===landmark && classified.some((other,j)=>{
        if(other.district!==district || rank[j]>=rank[i] || choices[rank[j]%choices.length]!==landmark)return false;
        const d=(lot.centre[0]-other.centre[0])**2+(lot.centre[1]-other.centre[1])**2;
        return d>0 && d<83**2;
      })){
        const alternatives=choices.filter(kind=>kind!==landmark);
        family=alternatives[mixParcel(lot.seed^0x2197)%alternatives.length];
      }
      const index=buildings.findIndex(([name])=>name===family);
      // Stay away from float32 family boundaries and keep independent
      // variation for setbacks, profile, glazing and ornamentation.
      return {...lot,design:(index+.05+.9*lot.design)/buildings.length};
    });
  }
  return {boundary,apply};
}

export function mappedHeight(value:unknown){
  const height=typeof value==='string'?Number(value):value;
  return typeof height==='number' && Number.isFinite(height) && height>0 ? Math.min(78,height):undefined;
}
