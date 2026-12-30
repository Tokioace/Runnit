import type {Map as GLMap} from 'maplibre-gl';
import {MAX_ACCURACY_M} from './sprintGps.ts';

type Fix={lat:number;lng:number;accuracyMeters?:number};

// Ignore subpixel movements and GPS wander. Use the actual camera center,
// so a sequence of short steps accumulates even while the runner is slow.
export function followMovement(center:Fix,fix:Fix,zoom:number){
  const cosine=Math.max(.08,Math.cos(fix.lat*Math.PI/180));
  const dLon=(fix.lng-center.lng)%360;
  const x=Math.min(Math.abs(dLon),360-Math.abs(dLon))*cosine;
  const meters=Math.hypot(x,fix.lat-center.lat)*111195;
  const pixels=meters*512*2**zoom/(40030228*cosine);
  const accuracy=fix.accuracyMeters??3;
  return accuracy>0 && accuracy<=MAX_ACCURACY_M && meters>=Math.max(1.2,accuracy*.4) && pixels>=3;
}

// Programmatic eases and style reloads fire the same events as gestures.
// Only deliberate user input should relinquish tracking.
export function onCameraOverride(map:GLMap,pause:()=>void){
  const manual=(event:{originalEvent?:unknown})=>{if(event.originalEvent)pause()};
  map.on('dragstart',pause);
  map.on('movestart',manual);
  map.on('zoomstart',manual);
  map.on('rotatestart',manual);
  map.on('pitchstart',manual);
  return ()=>{
    map.off('dragstart',pause);
    map.off('movestart',manual);
    map.off('zoomstart',manual);
    map.off('rotatestart',manual);
    map.off('pitchstart',manual);
  };
}
