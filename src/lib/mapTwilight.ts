import type {Map as GLMap} from 'maplibre-gl';
import {mapNight} from './mapSolar.ts';

// Interpolate the outputs of the existing zoom ramps, keeping zoom at the
// top level of the MapLibre expression. Never blend filters or data fields.
function tint(day:string,night:string,t:number){
  if(!t)return day;
  if(t===1)return night;
  const channel=(i:number)=>{
    const a=parseInt(day.slice(i,i+2),16),b=parseInt(night.slice(i,i+2),16);
    return Math.round(a+(b-a)*t).toString(16).padStart(2,'0');
  };
  return '#'+channel(1)+channel(3)+channel(5);
}

// These optional sources can arrive well after the first twilight pass.
// Read the current light once, then use the same transitions as the base map.
export function lightMapDetails(map:GLMap,level:number){
  if(!map.getLayer('runnit-osm-garden'))return
  map.setPaintProperty('runnit-osm-garden','fill-color',['case',['==',['get','natural'],'scrub'],
    tint('#078565','#063e48',level),tint('#55bd66','#086353',level)])
  map.setPaintProperty('runnit-osm-garden','fill-outline-color',tint('#82eed2','#53b0a7',level))
  if(map.getLayer('runnit-osm-trees')){
    map.setPaintProperty('runnit-osm-trees','circle-color',['case',['==',['get','natural'],'shrub'],
      tint('#83de36','#50c56e',level),tint('#009768','#008680',level)])
    map.setPaintProperty('runnit-osm-trees','circle-stroke-color',tint('#caff88','#72f7df',level))
  }
  map.setPaintProperty('runnit-osm-plan','fill-color',tint('#92dced','#294c91',level))
  map.setPaintProperty('runnit-osm-lane-edge','line-color',tint('#117797','#008dc4',level))
}

export function streetSky(map:GLMap,t:number){
  map.setSky({
    'sky-color':tint('#0584ef','#030b33',t),
    'horizon-color':tint('#ceffff','#2867bd',t),
    'fog-color':tint('#b3f4ff','#132e6a',t),
    'horizon-fog-blend':.18,'sky-horizon-blend':.32,'fog-ground-blend':.58,
  });
}

type Paint='line-color'|'background-color'|'fill-color'|'fill-outline-color'|'text-color'|'text-halo-color';
const hex=(value:unknown):value is string=>typeof value==='string' && /^#[\da-f]{6}$/i.test(value);

// A static repeat along each road. MapLibre rotates and projects the light
// pools with the pavement. Opposite kerbs are staggered by half a repeat.
function kerbLights(main:boolean){
  const width=160,height=64,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const side=Math.abs(y-31.5);
    const along=(x+(y<32?0:80))%width-80;
    const r2=along*along+(side-18)**2;
    const bulb=Math.exp(-r2/8),pool=Math.exp(-r2/88);
    const strip=Math.exp(-((side-14)**2)/2)*Math.exp(-((along-30)**2)/390);
    const wash=Math.exp(-((side-10)**2)/120);
    const i=(y*width+x)*4;
    const gold=main&&y<32;
    data[i]=5+(gold?365:115)*pool+200*bulb+143*strip;
    data[i+1]=(main?142:99)+(gold?56:148)*pool+60*bulb+100*strip;
    data[i+2]=255-(gold?177*pool-115*bulb:0);
    data[i+3]=255*Math.min(1,(main ? .53 : .42)*wash+.59*pool+.55*bulb+.68*strip);
  }
  return {width,height,data};
}

function palette(map:GLMap){
  const changes:Array<(night:number)=>void>=[];
  function color(id:string,key:Paint,shade:string,overview=shade){
    const day=map.getPaintProperty(id,key);
    if(hex(day))changes.push(t=>map.setPaintProperty(id,key,tint(day,shade,t)));
    else if(Array.isArray(day) && day[0]==='interpolate' && Array.isArray(day[2]) && day[2][0]==='zoom'){
      const ramp=day.slice();
      if(!ramp.every((v,i)=>i<4 || i%2===1 || hex(v)))return;
      changes.push(t=>{
        const colors=ramp.map((value,i)=>i>=4 && i%2===0 && hex(value)
          ? tint(value,Number(ramp[i-1])<=9?overview:shade,t) : value);
        map.setPaintProperty(id,key,colors as typeof day);
      });
    }
  }
  const layers=map.getStyle().layers;
  const road=layers.find(layer=>layer.type==='line' && layer['source-layer']==='transportation'
    && /road|highway|street/.test(layer.id) && !/tunnel|bridge|rail/.test(layer.id));
  if(road?.type==='line')for(const main of [true,false]){
    const id=main?'runnit-boulevard-lights':'runnit-street-lights';
    const classes=main?['motorway','trunk','primary']:['secondary','tertiary','minor','residential'];
    // Install only on the first evening. These two passes stay below the
    // native road markings and never sample paths, bridges or tunnels.
    changes.push(t=>{
      if(!map.getLayer(id)){
        if(!t)return;
        if(!map.hasImage(id))map.addImage(id,kerbLights(main));
        map.addLayer({id,type:'line',source:road.source,'source-layer':'transportation',minzoom:15,
          filter:['all',['==',['geometry-type'],'LineString'],
            ['in',['get','class'],['literal',classes]],
            ['!',['in',['get','brunnel'],['literal',['bridge','tunnel']]]],
            ['!=',['get','ramp'],1]],
          layout:{'line-join':'round'},
          paint:{'line-pattern':id,'line-opacity':0,
            'line-width':['interpolate',['linear'],['zoom'],15,main?23:14,
              16,main?40:27,18,main?58:40,20,main?75:52]},
        },road.id);
      }
      map.setPaintProperty(id,'line-opacity',t*(main?1:.8));
    });
  }
  for(const layer of layers){
    const id=layer.id,name=id.toLowerCase();
    if(layer.type==='background')color(id,'background-color','#071e46','#144577');
    else if(layer.type==='fill'){
      if(name.startsWith('runnit-detail-')){
        // Let the original tiled glints and foliage show through the ink.
        const alpha=name.endsWith('water') ? .22 : name.endsWith('park') ? .14 : .034;
        changes.push(t=>map.setPaintProperty(id,'fill-opacity',
          ['interpolate',['linear'],['zoom'],14,0,16,.96*(1-t)+alpha*t]));
      }else if(name==='runnit-tower-sites'){
        color(id,'fill-color','#294c91');
        color(id,'fill-outline-color','#6eddff');
      }else if(name.startsWith('runnit-garden-')||name.startsWith('runnit-forest-')){
        const garden=name.startsWith('runnit-garden-');
        color(id,'fill-color',garden?'#05665d':'#043546');
        color(id,'fill-outline-color',garden?'#5ed8ad':'#087775');
      }else if(name.startsWith('runnit-'))continue;
      else if(name.includes('water'))color(id,'fill-color','#052575','#010b24');
      else if(/park|forest|grass|wood|pitch|recreation|landcover/.test(name)){
        color(id,'fill-color','#008268','#095760');
        if(name==='park')color(id,'fill-outline-color','#29f6aa');
      }else if(name.startsWith('landuse_'))color(id,'fill-color',
        name==='landuse_residential'?'#0c2857':'#243768','#103455');
    }else if(layer.type==='line'){
      if(name==='runnit-lagoon'){
        color(id,'line-color','#00b9ff');
        changes.push(t=>{
          map.setPaintProperty(id,'line-width',['interpolate',['linear'],['zoom'],14,0,17,14+13*t]);
          map.setPaintProperty(id,'line-blur',5+8*t);
        });
      }else if(name==='runnit-lane-edge')color(id,'line-color','#008dc4');
      else if(name==='runnit-shore')color(id,'line-color','#afffff');
      else if(name==='park_outline')color(id,'line-color','#3affc6');
      else if(name.includes('waterway'))color(id,'line-color','#13adff');
      else if(name.startsWith('runnit-edge-')){
        color(id,'line-color','#008bff');
        changes.push(t=>map.setPaintProperty(id,'line-blur',3.2*t));
      }else if(name.startsWith('runnit-trim-'))color(id,'line-color',/motorway|trunk|primary|main/.test(name)?'#baffff':'#46c7ff');
      else if(name.startsWith('runnit-inlay-'))color(id,'line-color',/motorway|trunk|primary|main/.test(name)?'#54e7ff':'#72ccff');
      else if(!name.startsWith('runnit-') && /road|street|highway|transportation/.test(name)){
        const main=/motorway|trunk|primary|main/.test(name);
        const path=/path|pedestrian|footway|cycle/.test(name);
        color(id,'line-color',path?(name.includes('cas')?'#238361':'#bdff83'):
          name.includes('cas')?'#0871be':main?'#066eba':'#224f9a',main?'#52c9ff':'#4692cf');
      }
    }else if(layer.type==='symbol' && layer['source-layer']!=='transportation_name' &&
        /label|place|road|transportation|water/.test(name)){
      color(id,'text-color','#efffff');
      color(id,'text-halo-color','#001435');
    }
  }
  return changes;
}

const active=new WeakMap<GLMap,()=>void>();

// Use one observer per active style. Cache only the paint closures and the
// light level, never the coordinates or a trail of camera movements.
export function installTwilight(map:GLMap,skyline:string){
  if(!map.on || !map.getCanvasContainer || !map.getPaintProperty)return;
  active.get(map)?.();
  const surface=map.getCanvasContainer();
  const doc=surface.ownerDocument;
  const win=doc.defaultView;
  if(!win)return;
  const paint=palette(map);
  let level=0,paused=false;
  function update(){
    if(paused || doc.hidden || !map.getLayer(skyline))return;
    // The full change takes many minutes. Avoid mutating an entire style
    // on every GPS fix or animation frame in a narrow twilight band.
    const next=Math.round(mapNight(map)*64)/64;
    if(next===level)return;
    level=next;
    streetSky(map,next);
    lightMapDetails(map,next);
    for(const apply of paint)apply(next);
    surface.style?.setProperty('--city-night',String(next));
    surface.style?.setProperty('--city-dusk',String(4*next*(1-next)));
    surface.toggleAttribute('data-city-night',next>=.5);
    // The marker owns a different canvas. A reduced-motion marker has
    // no animation loop, so refresh it only when this map's light changes.
    surface.dispatchEvent(new Event('runnit:twilight'));
    map.triggerRepaint();
  }
  function pause(){paused=true;}
  function resume(){paused=false;update();}
  function check(){if(!map.getLayer(skyline))retire();}
  function retire(){
    if(active.get(map)!==retire)return;
    active.delete(map);
    win.clearInterval(timer);
    map.off('moveend',update);
    map.off('style.load',check);
    map.off('remove',retire);
    doc.removeEventListener('visibilitychange',update);
    doc.removeEventListener('pause',pause);
    doc.removeEventListener('resume',resume);
    win.removeEventListener('pageshow',resume);
    surface.removeAttribute('data-city-night');
    surface.style?.removeProperty('--city-night');
    surface.style?.removeProperty('--city-dusk');
  }
  const timer=win.setInterval(update,30_000);
  active.set(map,retire);
  map.on('moveend',update);
  map.on('style.load',check);
  map.on('remove',retire);
  doc.addEventListener('visibilitychange',update);
  doc.addEventListener('pause',pause);
  doc.addEventListener('resume',resume);
  win.addEventListener('pageshow',resume);
  update();
}
