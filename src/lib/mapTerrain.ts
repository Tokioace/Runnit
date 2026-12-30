import {addProtocol,removeProtocol,type Map as GLMap} from 'maplibre-gl';
import {withRequestDeadline} from './requestDeadline.ts';

export const TERRAIN_SOURCE='runnit-terrain';
const shade='runnit-hillshade';
const attribution='<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noreferrer">Mapzen Terrain · Datenquellen</a>';
const active=new WeakMap<GLMap,()=>void>();
let sequence=0;

export function isTerrainError(event:unknown){
  return (event as {sourceId?:unknown}|null)?.sourceId===TERRAIN_SOURCE;
}

// No position, referrer, profile or route in a request. Validate the public
// tile grid before dispatch and the PNG dimensions before browser decoding.
async function tile(key:string,signal:AbortSignal){
  const valid=/^(\d{1,2})\/(\d{1,4})\/(\d{1,4})\.png$/.exec(key);
  if(!valid)throw Error('Invalid terrain tile');
  const [zoom,x,y]=valid.slice(1).map(Number);
  if(zoom<5||zoom>13||x>=2**zoom||y>=2**zoom)throw Error('Invalid terrain tile');
  const response=await fetch('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'+key,{
    signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',
  });
  const reader=response.body?.getReader();
  if(!reader)throw Error('Missing terrain tile');
  const limit=512*1024;
  try{
    if(!response.ok||response.redirected||Number(response.headers.get('content-length'))>limit)
      throw Error('Terrain unavailable');
    let length=0;
    const chunks:Uint8Array[]=[];
    while(!signal.aborted){
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>limit)throw Error('Oversized tile');
      chunks.push(value);
    }
    if(signal.aborted||length<24)throw Error('Incomplete tile');
    const bytes=new Uint8Array(length);
    let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    const header=new DataView(bytes.buffer);
    if(header.getUint32(0)!==0x89504e47||header.getUint32(4)!==0x0d0a1a0a||
       header.getUint32(8)!==13||header.getUint32(12)!==0x49484452||
       header.getUint32(16)!==256||header.getUint32(20)!==256)throw Error('Invalid terrain image');
    return bytes.buffer;
  }catch(error){
    void reader.cancel().catch(()=>{});
    throw error;
  }finally{reader.releaseLock();}
}

// MapLibre treats HTTP 404 as a request for more ancestor tiles. Give this
// opted-in map a private, bounded loader so missing terrain fails closed.
function loader(scheme:string){
  const requests=new Set<AbortController>();
  const lanes=Array.from({length:4},()=>Promise.resolve());
  let closed=false;
  addProtocol(scheme,async({url},request)=>{
    const prior=lanes.shift()!;
    let release!:()=>void;
    lanes.push(new Promise<void>(resolve=>{release=resolve}));
    await prior;
    try{
      if(closed||request.signal.aborted)throw Error('Aborted');
      requests.add(request);
      const key=url.slice(scheme.length+3);
      const data=await withRequestDeadline(signal=>tile(key,signal),10_000,request.signal);
      if(closed||request.signal.aborted)throw Error('Aborted');
      return {data};
    }catch{
      // Keep the request URL out of errors and do not forward HTTP status.
      if(!request.signal.aborted)closed=true;
      throw Error('Terrain unavailable');
    }finally{
      requests.delete(request);
      release();
    }
  });
  return ()=>{
    closed=true;
    removeProtocol(scheme);
    for(const request of requests)request.abort();
  };
}

/** Call only after consent. Disposing cancels the protocol and all outstanding
 * requests, including a queued tile whose camera has already moved away. */
export function attachTerrain(map:GLMap,onError:()=>void):()=>void{
  active.get(map)?.();
  const doc=map.getCanvasContainer().ownerDocument;
  let paused=false,stopped=false,close:(()=>void)|undefined;
  function detach(removed=false){
    if(!close)return;
    close();
    close=undefined;
    if(removed)return;
    // The style may already be switching or have lost its WebGL context.
    try{if(map.getTerrain()?.source===TERRAIN_SOURCE)map.setTerrain(null)}catch{}
    try{if(map.getLayer(shade))map.removeLayer(shade)}catch{}
    try{if(map.getSource(TERRAIN_SOURCE))map.removeSource(TERRAIN_SOURCE)}catch{}
  }
  function fail(){
    if(stopped)return;
    stop();
    onError();
  }
  function error(event:unknown){
    if(close&&isTerrainError(event))fail();
  }
  function update(){
    if(stopped)return;
    if(paused||doc.hidden||map.getZoom()<8){detach();return}
    if(close)return;
    try{
      if(map.getTerrain()||map.getSource(TERRAIN_SOURCE)||map.getLayer(shade))return fail();
      const scheme='runnitterrain'+(++sequence);
      close=loader(scheme);
      map.addSource(TERRAIN_SOURCE,{
        type:'raster-dem',tiles:[scheme+'://{z}/{x}/{y}.png'],tileSize:256,
        minzoom:5,maxzoom:13,encoding:'terrarium',attribution,
      });
      if(stopped)return;
      map.setSourceTileLodParams(4,1.5,TERRAIN_SOURCE);
      map.setTerrain({source:TERRAIN_SOURCE,exaggeration:1});
      if(stopped)return;
      // Reuse the same DEM rather than requesting a second tile pyramid.
      const before=map.getStyle().layers.find(l=>l.type==='line'||l.type==='symbol')?.id;
      map.addLayer({id:shade,type:'hillshade',source:TERRAIN_SOURCE,minzoom:8,
        paint:{'hillshade-highlight-color':'#bdffff','hillshade-shadow-color':'#052563',
          'hillshade-accent-color':'#155389','hillshade-illumination-anchor':'map',
          'hillshade-exaggeration':['interpolate',['linear'],['zoom'],8,.38,14,.29,18,.14]}},before);
    }catch{fail()}
  }
  function pause(){paused=true;detach()}
  function resume(){paused=false;update()}
  function changedStyle(){if(close&&!map.getSource(TERRAIN_SOURCE))stop()}
  function removed(){detach(true);stop()}
  function stop(){
    if(stopped)return;
    stopped=true;
    active.delete(map);
    map.off('error',error);
    map.off('remove',removed);
    map.off('zoomend',update);
    map.off('style.load',changedStyle);
    doc.removeEventListener('visibilitychange',update);
    doc.removeEventListener('pause',pause);
    doc.removeEventListener('resume',resume);
    detach();
  }
  active.set(map,stop);
  map.on('error',error);
  map.on('remove',removed);
  map.on('zoomend',update);
  map.on('style.load',changedStyle);
  doc.addEventListener('visibilitychange',update);
  doc.addEventListener('pause',pause);
  doc.addEventListener('resume',resume);
  update();
  return stop;
}
