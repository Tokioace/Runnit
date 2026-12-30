import type {Map as GLMap} from 'maplibre-gl';
import {meters, type Point} from '../street/geometry.ts';

export type AirRoute={points:Point[];distances:number[];length:number;seed:number;main:boolean};

const roads=/^(motorway|trunk|primary|secondary|tertiary|main|minor|residential|unclassified|living_street)$/;
const major=/^(motorway|trunk|primary|secondary|main)$/;
const blocked=/tunnel|underground|rail|tram|subway|pedestrian|foot|path|cycle|steps|service|construction|track|bridle|ferry|_link/;
const compare=(a:Point,b:Point)=>a[0]-b[0] || a[1]-b[1];
const clamp=(t:number)=>Math.min(1,Math.max(0,t));
const lerp=(a:Point,b:Point,t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];

function segment(line:Point[],point:Point,scale:number){
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i];
    const dx=(b[0]-a[0])*scale,dy=b[1]-a[1],x=(point[0]-a[0])*scale,y=point[1]-a[1];
    const t=clamp((x*dx+y*dy)/(dx*dx+dy*dy));
    if((x-t*dx)**2+(y-t*dy)**2 < (.65/111195)**2)return i;
  }
}

// Buffered tiles repeat a short stretch beyond their boundary. Match both
// sides of the overlap, keeping the longer line if it contains the other.
function extend(a:Point[],b:Point[],scale:number):Point[]|undefined {
  const end=a[a.length-1],prev=a[a.length-2];
  const i=segment(b,end,scale);
  if(i===undefined)return;
  const ax=(end[0]-prev[0])*scale,ay=end[1]-prev[1];
  const dx=(b[i][0]-b[i-1][0])*scale,dy=b[i][1]-b[i-1][1];
  const dot=ax*dx+ay*dy,cross=Math.abs(ax*dy-ay*dx);
  if(meters(end,b[0])>.15){
    if(dot<=0 || cross>.12*dot)return;
    if(segment(b,a[0],scale))return b;
    if(!segment(a,b[0],scale))return;
  }
  // An artificial straight cut should not alter the route seed.
  const prefix=dot>0 && cross<1e-8*dot?a.slice(0,-1):a;
  return prefix.concat(b.slice(meters(end,b[i])<.15 && prefix===a?i+1:i));
}

function routeKey(line:Point[]){
  // Independent of the render order, MapLibre world copy and source ID.
  let seed=2166136261;
  for(const [x,y] of line){
    seed=Math.imul(seed^Math.round((x-360*Math.floor((x+180)/360))*1e6),16777619);
    seed=Math.imul(seed^Math.round(y*1e6),16777619);
  }
  return (seed>>>0)||1;
}

/** Rebuild after a camera or tile change, never on a vehicle frame. */
export function airways(map:GLMap):AirRoute[]{
  if(!(map.getZoom()>=15))return [];
  const layers=map.getLayersOrder().filter(id=>id.startsWith('runnit-inlay-') && !blocked.test(id));
  if(!layers.length)return [];
  const {clientWidth:w,clientHeight:h}=map.getCanvas();
  if(!w || !h)return [];
  const {lng,lat}=map.getCenter(),copies=map.getRenderWorldCopies();
  const scale=Math.cos(lat*Math.PI/180);
  const parts=new Map<number,{line:Point[];main:boolean;source:string}>();
  // Above the horizon the corners unproject behind the camera. Query the
  // visible ground, as for the skyline, so nearby lanes stay in the polygon.
  const bounds:[[number,number],[number,number]]=[[0,map.getPitch()>60?h*.28:0],[w,h]];
  const visible=map.queryRenderedFeatures(bounds,{layers});
  for(const feature of visible){
    const props=feature.properties;
    const kind=props.class;
    if(!roads.test(kind) || blocked.test([props.subclass,props.highway,props.brunnel,props.location].join(' ')) ||
      props.railway || Number(props.layer)<0 || (props.tunnel && props.tunnel!=='no'))continue;
    const main=major.test(kind);
    const geometry=feature.geometry;
    const lines=geometry.type==='LineString'?[geometry.coordinates]:geometry.type==='MultiLineString'?geometry.coordinates:[];
    const source=feature.id==null?'':[feature.source,feature.sourceLayer,kind,feature.id].join('/');
    for(const coords of lines){
      const line:Point[]=[];
      let valid=true;
      for(const [x,y] of coords){
        const lon=copies?x+360*Math.round((lng-x)/360):x;
        const last=line[line.length-1];
        if(!Number.isFinite(lon+y)||Math.abs(y)>85.052 || (last&&Math.abs(lon-last[0])>180)){
          valid=false;
          break;
        }
        if(!last || lon!==last[0] || y!==last[1])line.push([lon,y]);
      }
      if(!valid || line.length<2)continue;
      if(compare(line[0],line[line.length-1])>0)line.reverse();
      const key=routeKey(line),old=parts.get(key);
      if(!old || (main && !old.main))parts.set(key,{line,main,source});
    }
  }

  const groups=new Map<string,{main:boolean;lines:Point[][]}>();
  const ranked:{score:number;route:AirRoute}[]=[];
  function offer(points:Point[],main:boolean){
    // Test the nearest point of each whole polyline. Projecting just this
    // point also handles long lines with both ends outside a tilted camera.
    const distances=[0];
    let best=Infinity,nearest=points[0],length=0;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      length+=meters(a,b);
      distances.push(length);
      const dx=(b[0]-a[0])*scale,dy=b[1]-a[1],x=(lng-a[0])*scale,y=lat-a[1];
      const t=clamp((x*dx+y*dy)/(dx*dx+dy*dy));
      const d=(x-t*dx)**2+(y-t*dy)**2;
      if(d<best){best=d;nearest=lerp(a,b,t);}
    }
    if(length<40)return;
    const {x,y}=map.project(nearest);
    if(!(x>=0 && x<=w && y>=0 && y<=h))return;
    const score=Math.hypot((x-w/2)/w,(y-h/2)/h)-(main ? .18 : 0)-Math.min(length,450)/4500;
    ranked.push({score,route:{points,distances,length,seed:routeKey(points),main}});
  }
  for(const {line,source,main} of [...parts.values()].sort((a,b)=>compare(a.line[0],b.line[0]))){
    if(!source){offer(line,main);continue;}
    let group=groups.get(source);
    if(!group)groups.set(source,group={main,lines:[]});
    const {lines}=group;
    // A disconnected MultiLineString can contain hundreds of parts. Bound
    // the search to nearby pieces, keeping every unmatched part independent.
    let joined=line;
    const from=Math.max(0,lines.length-8);
    for(let i=lines.length-1;i>=from;i--){
      const next=extend(lines[i],joined,scale)??extend(joined,lines[i],scale);
      if(next){joined=next;lines.splice(i,1);}
    }
    lines.push(joined);
  }
  for(const {lines,main} of groups.values())for(const line of lines)offer(line,main);
  return ranked.sort((a,b)=>a.score-b.score||a.route.seed-b.route.seed).slice(0,18).map(item=>item.route);
}

// Metres are supplied by the animation clock. Keep endpoints exact and
// round only the last few metres of a bend with a quadratic Bézier.
export function flightAt(route:AirRoute,metres:number):Point {
  const {points,distances,length}=route;
  if(!(metres>0))return points[0];
  if(metres>=length)return points[points.length-1];
  let lo=0,hi=points.length-1;
  while(hi-lo>1){
    const mid=(hi+lo)>>>1;
    if(distances[mid]<=metres)lo=mid;
    else hi=mid;
  }
  const at=metres-distances[lo],span=distances[hi]-distances[lo];
  const corner=at<span/2?lo:hi;
  if(corner>0 && corner<points.length-1){
    const before=distances[corner]-distances[corner-1],after=distances[corner+1]-distances[corner];
    const radius=Math.min(4,before/2,after/2),delta=metres-distances[corner];
    if(Math.abs(delta)<radius){
      const b=points[corner],t=.5+delta/(2*radius);
      return lerp(lerp(b,points[corner-1],radius/before*(1-t)),lerp(b,points[corner+1],radius/after*t),t);
    }
  }
  return lerp(points[lo],points[hi],at/span);
}
