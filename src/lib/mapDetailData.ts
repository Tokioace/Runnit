import type {Feature} from 'geojson';
import {validPoint,type Point} from '../street/geometry.ts';
import {withRequestDeadline} from './requestDeadline.ts';

const radius=.0065,maxBytes=2*1024*1024,maxElements=4000,maxPoints=24000;
const highways='service|path|footway|pedestrian|steps|living_street|cycleway';
const barriers='hedge|wall|fence|retaining_wall';
const buildings='garage|garages|carport|church|cathedral|chapel|mosque|synagogue|temple|religious|townhall|school|university|hospital|museum|castle|monument|sports_hall|stadium|train_station';
const amenities='place_of_worship|townhall|school|university|hospital';
const access='yes|public|permissive|designated|official|no|private|permit|customers|delivery|destination|agricultural|forestry|emergency|residents|discouraged|use_sidepath|limited';

// The caller supplies the visible map centre only after consent. Canonical
// zero means the key does not reveal the sign of a value rounded to zero.
export function detailCell(lat:number,lng:number):string|undefined {
  if(!validPoint([lng,lat]))return;
  return [lat,lng].map(n=>Number(n.toFixed(2)).toFixed(2)).join(',');
}

function bounds(cell:string){
  if(typeof cell!=='string'||cell.length>14)throw Error('Kartenausschnitt ungültig');
  const [lat,lng]=cell.split(',').map(Number);
  if(detailCell(lat,lng)!==cell)throw Error('Kartenausschnitt ungültig');
  return [Math.max(-85,lat-radius),Math.max(-180,lng-radius),
    Math.min(85,lat+radius),Math.min(180,lng+radius)].map(n=>Number(n.toFixed(4)));
}

export function detailCovers(cell:string,lat:number,lng:number){
  const [south,west,north,east]=bounds(cell);
  return lat>=south && lat<=north && lng>=west && lng<=east;
}

function query(box:number[]){
  return `[out:json][timeout:10][bbox:${box.join(',')}];
(
  node[natural=tree];
  node[natural=shrub];
  way[highway~"^(${highways})$"];
  way[barrier~"^(${barriers})$"];
  way[leisure=garden];
  way[landuse=allotments];
  way[natural=scrub];
  way[building~"^(${buildings})$"];
  way[building=yes][amenity~"^(${amenities})$"];
  way[building=yes][tourism=museum];
  way[building=yes][historic~"^(castle|monument)$"];
);
out geom qt ${maxElements+1};`;
}

// Copy only recognised values. Even a tag with an allowed key can contain
// arbitrary text in OSM. No names, addresses, user metadata or identifiers.
const allowed=new Map(Object.entries({
  highway:highways,barrier:barriers,leisure:'garden',landuse:'allotments',natural:'tree|shrub|scrub',
  building:buildings+'|yes',amenity:amenities,tourism:'museum',historic:'castle|monument',
  religion:'christian|muslim|jewish|buddhist|hindu|sikh',service:'alley|driveway|parking_aisle',
  bridge:'yes|no|viaduct|movable|boardwalk|cantilever',tunnel:'yes|no|building_passage|culvert',
  access,foot:access,leaf_type:'broadleaved|needleleaved|mixed|leafless'
}).map(([key,values])=>[key,new Set(values.split('|'))]));

function properties(tags:Record<string,unknown>){
  const p:Record<string,string>={};
  for(const [key,values] of allowed){
    const value=tags[key];
    if(typeof value==='string' && values.has(value))p[key]=value;
  }
  const diameter=tags.diameter_crown;
  const metres=(value:unknown):value is string=>typeof value==='string'&&/^\d{1,2}(?:\.\d{1,2})?(?: ?m)?$/.test(value);
  if((p.natural==='tree'||p.natural==='shrub')&&metres(diameter))p.diameter_crown=diameter;
  if(p.barrier&&metres(tags.height))p.height=tags.height;
  return p;
}

const same=(a:Point,b:Point)=>a[0]===b[0] && a[1]===b[1];
const cross=(a:Point,b:Point,c:Point)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);

// Keep only simple closed outer rings. Cap the quadratic crossing check.
function ring(points:Point[]){
  const n=points.length-1;
  if(n<3||n>160||!same(points[0],points[n]))return false;
  let twiceArea=0;
  for(let i=0;i<n;i++){
    const a=points[i],b=points[i+1];
    twiceArea+=cross(points[0],a,b);
    for(let j=i+2;j<n;j++){
      if(i===0&&j===n-1)continue;
      const c=points[j],d=points[j+1];
      if(Math.max(a[0],b[0])<Math.min(c[0],d[0])||Math.min(a[0],b[0])>Math.max(c[0],d[0])||
        Math.max(a[1],b[1])<Math.min(c[1],d[1])||Math.min(a[1],b[1])>Math.max(c[1],d[1]))continue;
      if(cross(a,b,c)*cross(a,b,d)<=0 && cross(c,d,a)*cross(c,d,b)<=0)return false;
    }
  }
  if(Math.abs(twiceArea)<1e-14)return false;
  if(twiceArea<0)points.reverse();
  return true;
}

type Element={type?:string;id?:number;tags?:Record<string,unknown>;geometry?:{lat:number;lon:number}[];lat?:number;lon?:number};

function features(data:{elements?:Element[];remark?:unknown},[south,west,north,east]:number[]):Feature[]{
  if(!Array.isArray(data?.elements)||data.remark||data.elements.length>maxElements)throw Error('Kartendaten unvollständig');
  const result:Feature[]=[],seen=new Set<string>();
  const inside=([x,y]:Point)=>x>=west && x<=east && y>=south && y<=north;
  let count=0;
  for(const row of data.elements){
    if(!row?.tags||!Number.isSafeInteger(row.id)||row.id<=0||!['node','way'].includes(row.type))continue;
    const key=row.type+row.id;
    if(seen.has(key))continue;
    seen.add(key);
    const p=properties(row.tags);
    if(row.type==='node'){
      const coordinates:Point=[row.lon,row.lat];
      if(++count>maxPoints)throw Error('Zu viele Kartendaten');
      if((p.natural==='tree'||p.natural==='shrub') && validPoint(coordinates) && inside(coordinates))
        result.push({type:'Feature',properties:p,geometry:{type:'Point',coordinates}});
      continue;
    }
    const geometry=row.geometry;
    if(!Array.isArray(geometry)||geometry.length<2||geometry.length>512)continue;
    count+=geometry.length;
    if(count>maxPoints)throw Error('Zu viele Kartendaten');
    const points:Point[]=geometry.map(v=>[v?.lon,v?.lat]);
    if(points.some((point,i)=>!validPoint(point)||(i>0&&same(points[i-1],point))))continue;
    const building=p.building && (p.building!=='yes'||p.amenity||p.tourism||p.historic);
    if(building||p.leisure||p.landuse||p.natural==='scrub'){
      if(row.tags.area!=='no' && points.every(inside) && ring(points))
        result.push({type:'Feature',properties:p,geometry:{type:'Polygon',coordinates:[points]}});
    }else if((p.highway||p.barrier) && row.tags.area!=='yes'){
      // Overpass can return a whole way far beyond the requested box. Keep
      // contiguous runs only, without drawing a shortcut across a gap.
      for(let i=0;i<points.length;i++){
        const start=i;
        while(i<points.length && inside(points[i]))i++;
        if(i-start>=2)result.push({type:'Feature',properties:p,geometry:{type:'LineString',coordinates:points.slice(start,i)}});
      }
    }
  }
  if(result.length>maxElements)throw Error('Zu viele Kartendaten');
  return result;
}

export async function fetchMapDetails(cell:string,signal:AbortSignal):Promise<Feature[]>{
  const box=bounds(cell);
  return withRequestDeadline(async requestSignal=>{
    const response=await fetch('https://overpass-api.de/api/interpreter',{
      method:'POST',body:new URLSearchParams({data:query(box)}),signal:requestSignal,
      credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',
    });
    const reader=response.body?.getReader();
    if(!reader)throw Error('Kartendaten fehlen');
    const decoder=new TextDecoder('utf-8',{fatal:true});
    const cancel=()=>{void reader.cancel().catch(()=>{});};
    requestSignal.addEventListener('abort',cancel,{once:true});
    try{
      if(!response.ok||response.redirected||Number(response.headers.get('content-length'))>maxBytes)
        throw Error('Kartenabfrage fehlgeschlagen');
      let bytes=0,text='';
      while(!requestSignal.aborted){
        const {value,done}=await reader.read();
        if(done)break;
        bytes+=value.byteLength;
        if(bytes>maxBytes)throw Error('Zu viele Kartendaten');
        text+=decoder.decode(value,{stream:true});
      }
      if(requestSignal.aborted)throw Error('Kartenabfrage abgebrochen');
      let payload;
      try{payload=JSON.parse(text+decoder.decode());}
      catch{throw Error('Kartendaten ungültig');}
      return features(payload,box);
    }catch(error){
      cancel();
      throw error;
    }finally{
      requestSignal.removeEventListener('abort',cancel);
      reader.releaseLock();
    }
  },15000,signal);
}
