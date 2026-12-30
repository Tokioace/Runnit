import type {LayerSpecification, Map as GLMap, MapSourceDataEvent} from 'maplibre-gl';

type XY = {x:number;y:number};
type Rect = {left:number;top:number;right:number;bottom:number};
type Placement = XY & {name:string; angle:number; score:number; box:Rect; section:string; kept:boolean};
type Anchor = XY & {section:string};
type StreetLayer = Extract<LayerSpecification,{type:'symbol'}>;
type RoadPart={line:number[][];points:XY[];source:string;name:string;length:number;penalty:number};
type End={part:RoadPart;first:boolean};

// Liberty also uses transportation_name for route shields. Their icons,
// route numbers and zoom-dependent placement must not be changed.
export function isStreetName(layer:LayerSpecification):layer is StreetLayer {
  return layer.type==='symbol' && layer['source-layer']==='transportation_name' &&
    layer.layout?.['symbol-placement']==='line' && !!layer.layout['text-field'] &&
    !layer.layout['icon-image'] && !/shield|ref/i.test(layer.id);
}

const overlaps=(a:Rect,b:Rect)=>a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top;
const angleOf=(dx:number,dy:number)=>Math.atan2(dx<0?-dy:dy,Math.abs(dx));

// A street can span tiles or consist of disconnected sections. Select a
// single visible stretch per name, including when a second tile repeats it.
export function selectStreetNames(options:Placement[],reserved:Rect[],limit:number){
  const chosen=new Map<string,Placement>();
  const occupied=reserved.slice();
  for(const item of options.sort((a,b)=>Number(b.kept)-Number(a.kept)||a.score-b.score)){
    const key=item.name.normalize('NFC').toLowerCase();
    if(chosen.has(key) || occupied.some(box=>overlaps(box,item.box)))continue;
    chosen.set(key,item);
    occupied.push(item.box);
    if(chosen.size>=limit)break;
  }
  return [...chosen.values()];
}

// Real street geometry often has a vertex every few metres. Find enough
// room on one continuous line without letting text cut across a corner.
// Check the projection at rest only, with bounded work per vertex.
function labelEnd(points:XY[],start:number,length:number){
  const a=points[start];
  for(let end=start+1;end<points.length && end<=start+24;end++){
    const dx=points[end].x-a.x,dy=points[end].y-a.y,d=Math.hypot(dx,dy);
    if(!Number.isFinite(d))return;
    if(d<length)continue;
    let previous=0;
    for(let i=start+1;i<end;i++){
      const x=points[i].x-a.x,y=points[i].y-a.y;
      const along=x*dx+y*dy;
      if(along<previous || along>d*d || Math.abs(x*dy-y*dx)>Math.min(5,length*.04)*d)return;
      previous=along;
    }
    return end;
  }
}

// Work in screen pixels. A projected line can extend far past the screen
// edges, so test several centres on the visible part instead of its midpoint.
function candidates(out:Placement[],points:XY[],name:string,length:number,area:Rect,penalty:number,
  source:string,line:number[][],anchor?:Anchor,join?:number){
  const cx=area.right/2,cy=(area.top+area.bottom)/2;
  const compact=area.bottom-area.top<240;
  const padX=compact?2:10,padY=compact?2:13;
  for(let i=1;i<points.length;i++){
    if(join!==undefined&&i>join)break;
    const end=labelEnd(points,i-1,length);
    if(end===undefined||(join!==undefined&&end<=join))continue;
    const a=points[i-1],b=points[end];
    const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
    const angle=angleOf(dx,dy);
    const w=(Math.abs(dx)*length+Math.abs(dy)*15)/d/2;
    const h=(Math.abs(dy)*length+Math.abs(dx)*15)/d/2;
    const mid=((cx-a.x)*dx+(cy-a.y)*dy)/d;
    const radius=length/2;
    const section=source+'|'+line[i-1]+'|'+line[end];
    function offer(x:number,y:number,side:number,kept=false){
      if(x-w<area.left||y-h<area.top||x+w>area.right||y+h>area.bottom)return;
      out.push({name,x,y,angle,section,kept,box:{left:x-w-padX,right:x+w+padX,top:y-h-padY,bottom:y+h+padY},
        score:Math.hypot(x-cx,y-cy)+penalty+Math.abs(angle)*10+Math.abs(side)*20});
    }
    // Keep an existing world anchor only on the same tile segment. Pitch
    // can shorten it even when the user has only panned a few pixels.
    if(anchor?.section===section){
      const rx=anchor.x-a.x,ry=anchor.y-a.y;
      const along=(rx*dx+ry*dy)/d,side=(ry*dx-rx*dy)/d;
      if(along>=radius-.01 && along<=d-radius+.01 && Math.abs(side)<=(compact?12:1))
        offer(anchor.x,anchor.y,side,true);
    }
    // On a very short planning canvas the two handles, locate control
    // and chat orb can occupy the entire centre line. Try the kerb last.
    for(const side of compact?[0,11,-11]:[0])for(const delta of compact?[0,-1,1,-2,2,-3,3,-4,4,-5,5]:[0,-1,1,-2,2]){
      const t=Math.max(radius,Math.min(d-radius,mid+delta*(compact?20:length*.65+35)))/d;
      const x=a.x+dx*t-side*dy/d,y=a.y+dy*t+side*dx/d;
      offer(x,y,side);
    }
  }
}

// Two named pieces can share an exact end node while retaining distinct
// feature IDs. Only consider that seam for text, never for route geometry.
function acrossJoin(out:Placement[],a:End,b:End,area:Rect,anchor?:Anchor){
  if(a.part===b.part)return;
  const tail=<T,>(v:T[])=>a.first?v.slice(0,25).reverse():v.slice(-25);
  const head=<T,>(v:T[])=>b.first?v.slice(1,25):v.slice(-25,-1).reverse();
  const {name,length,penalty,source}=a.part;
  const left=tail(a.part.points);
  candidates(out,left.concat(head(b.part.points)),name,length,area,penalty,
    source+'+'+b.part.source,tail(a.part.line).concat(head(b.part.line)),anchor,left.length-1);
}

const mounted=new WeakMap<GLMap,()=>void>();
const landmarks=new WeakMap<GLMap,Rect[]>();
const refreshNames=new WeakMap<GLMap,()=>void>();
export function reserveLandmarkSpace(map:GLMap,rects:Rect[]){
  if(!rects.length&&!landmarks.has(map))return;
  if(rects.length)landmarks.set(map,rects);
  else landmarks.delete(map);
  refreshNames.get(map)?.();
}

export function installStreetNames(map:GLMap,layers:StreetLayer[]) {
  if(!layers.length)return;
  mounted.get(map)?.();
  const surface=map.getCanvasContainer();
  const context=document.createElement('canvas').getContext('2d');
  if(!context)return;
  context.font='bold 11.5px Arial, sans-serif';
  const widthOf=(name:string)=>context.measureText(name).width+8;
  // Query only the visible named roads, reusing Liberty's vector tiles,
  // class filters and zoom limits. A spacing change alone repeats per tile.
  const ids=layers.map(layer=>{
    const id='runnit-names-'+layer.id;
    if(!map.getLayer(id))map.addLayer({id,type:'line',source:layer.source,
      'source-layer':layer['source-layer'],filter:layer.filter,minzoom:layer.minzoom,maxzoom:layer.maxzoom,
      paint:{'line-opacity':0}},layer.id);
    map.setLayoutProperty(layer.id,'visibility','none');
    return id;
  });
  const host=document.createElement('div');
  host.className='runnit-street-names';
  host.setAttribute('aria-hidden','true');
  map.getCanvas().after(host);
  let dirty=true;
  const labels=new Map<string,Anchor & {node:HTMLSpanElement;point:ReturnType<GLMap['unproject']>;along:ReturnType<GLMap['unproject']>}>();
  let camera='';
  function projectLabels(){
    for(const {node,point,along} of labels.values()){
      const p=map.project(point),q=map.project(along);
      const angle=angleOf(q.x-p.x,q.y-p.y);
      node.style.transform='translate('+p.x+'px,'+p.y+'px) translate(-50%,-50%) rotate('+angle+'rad)';
    }
  }
  function move(){dirty=true;projectLabels();}
  function refresh(){
    if(!dirty||map.isMoving()||!map.getLayer(ids[0]))return;
    const {width,height,left,top}=map.getCanvas().getBoundingClientRect();
    const editor=!!surface.closest('.rt-map');
    // At 58° the editor's 46° field of view still shows ground at the
    // top edge. Keep its narrow strip between the GPS and tilt controls.
    // The full city camera has a wider field with a decorative sky.
    const horizon=map.getPitch()>(editor?60:56)?height*.32:0;
    const area={left:10,right:width-10,top:Math.max(editor?10:height<400?68:157,horizon),
      bottom:height-(editor?15:height<400?25:94)};
    const bounds:[[number,number],[number,number]]=[[area.left,area.top],[area.right,area.bottom]];
    const roads=area.bottom>area.top && width>40 && map.getZoom()>=12?
      map.queryRenderedFeatures(bounds,{layers:ids}):[];
    const options:Placement[]=[];
    const lng=map.getCenter().lng;
    const copies=map.getRenderWorldCopies();
    const lengths=new Map<string,number>();
    const ends=new Map<string,End[]>();
    const view=[width,height,map.getZoom(),map.getBearing(),map.getPitch()].join('/');
    const anchors=new Map<string,Anchor>();
    if(camera===view)for(const [name,label] of labels){
      const {x,y}=map.project(label.point);
      // Measure from the original placement, not the last moveend.
      if(Math.hypot(x-label.x,y-label.y)<=48)anchors.set(name,{x,y,section:label.section});
    }
    camera=view;
    for(const {properties,geometry,layer,id} of roads){
      const raw=properties['name:nonlatin'] && properties['name:latin']
        ? properties['name:latin']+' '+properties['name:nonlatin'] : properties.name_en??properties.name;
      if(typeof raw!=='string')continue;
      const name=raw.trim().replace(/\s+/gu,' ');
      if(!name)continue;
      const length=lengths.get(name)??widthOf(name);
      lengths.set(name,length);
      if(length>width*.66)continue;
      const lines=geometry.type==='LineString'?[geometry.coordinates]:geometry.type==='MultiLineString'?geometry.coordinates:[];
      for(const line of lines){
        if(line.length<2)continue;
        const points=line.map(([x,y])=>map.project([copies?x+360*Math.round((lng-x)/360):x,y]));
        const penalty=layer.id.endsWith('-path')?75:layer.id.endsWith('-major')?0:30;
        const source=layer.id+'|'+id;
        candidates(options,points,name,length,area,penalty,source,line,anchors.get(name));
        const part={points,line,name,length,penalty,source};
        for(const first of [true,false]){
          const index=first?0:line.length-1;
          const {x,y}=points[index];
          if(x<area.left||x>area.right||y<area.top||y>area.bottom)continue;
          const key=layer.id+'|'+name+'|'+line[index];
          const pair=ends.get(key);
          if(pair)pair.push({part,first});
          else ends.set(key,[{part,first}]);
        }
      }
    }
    for(const pair of ends.values())if(pair.length===2)
      acrossJoin(options,pair[0],pair[1],area,anchors.get(pair[0].part.name));
    const root=surface.closest('.rt-map,.runnit-map-arcade')??surface;
    const tools=[...root.querySelectorAll('.rt-pin,.rt-start-pin,.rt-start-distance,.map-weather-switch,.rt-weather-source,.rt-locate,.rt-map-tools,.map-athlete,.runnit-gl-run,.map-compass,.runnit-gl-tilt-button,.maplibregl-ctrl-scale')];
    const orb=document.querySelector('.chat-orb');
    if(orb)tools.push(orb);
    const reserved=tools
      .map(el=>{
        const r=el.getBoundingClientRect();
        const inset=el.classList.contains('map-athlete')?r.width*.26:0;
        return {left:r.left-left+inset,top:r.top-top,right:r.right-left-inset,bottom:r.bottom-top+(inset?31:0)};
      });
    if(map.getPitch()>0 && map.getZoom()>=15)reserved.push(...landmarks.get(map)??[]);
    const limit=Math.min(10,Math.max(3,Math.round(width*height/56000)));
    const selected=selectStreetNames(options,reserved,limit);
    for(const [name,{node}] of labels)if(!selected.some(label=>label.name===name)){
      node.remove();labels.delete(name);
    }
    for(const item of selected){
      if(item.kept)continue;
      const {x,y,name,angle}=item;
      const node=labels.get(name)?.node??document.createElement('span');
      if(!node.parentNode){node.textContent=name;host.append(node);}
      labels.set(name,{node,x,y,section:item.section,point:map.unproject([x,y]),along:map.unproject([x+16*Math.cos(angle),y+16*Math.sin(angle)])});
    }
    projectLabels();
    dirty=false;
  }
  const invalidate=(e:MapSourceDataEvent)=>{if(e.sourceId===layers[0].source)dirty=true;};
  const overlay=()=>{dirty=true;refresh();};
  const reset=()=>{if(!map.getLayer(ids[0]))retire();};
  function retire(){
    document.removeEventListener('runnit:map-overlay',overlay);
    host.remove();
    labels.clear();
    map.off('move',move);map.off('idle',refresh);map.off('moveend',refresh);
    map.off('sourcedata',invalidate);map.off('style.load',reset);map.off('remove',retire);
    mounted.delete(map);
    refreshNames.delete(map);
  }
  mounted.set(map,retire);
  refreshNames.set(map,overlay);
  document.addEventListener('runnit:map-overlay',overlay);
  map.on('move',move);map.on('idle',refresh);map.on('moveend',refresh);
  map.on('sourcedata',invalidate);map.on('style.load',reset);map.on('remove',retire);
}
