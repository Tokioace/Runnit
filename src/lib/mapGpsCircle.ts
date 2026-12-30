import type {Map as GLMap} from 'maplibre-gl';
import {MAX_ACCURACY_M} from './sprintGps.ts';

// Project a small circle on the ground, not a fixed-size halo around the
// portrait. The location owner already expires old fixes and flags weak ones.
export function gpsCircle(lng:number,lat:number,meters:number):[number,number][] {
  if(!(meters>0 && meters<=MAX_ACCURACY_M && Math.abs(lat)<85.051 && Math.abs(lng)<=180))return [];
  const dy=meters/111195;
  const dx=dy/Math.cos(lat*Math.PI/180);
  return Array.from({length:32},(_,i)=>{
    const theta=i*Math.PI/16;
    return [lng+dx*Math.cos(theta),lat+dy*Math.sin(theta)];
  });
}

export function attachGpsCircle(map:GLMap,lng:number,lat:number,meters:number){
  const points=gpsCircle(lng,lat,meters);
  if(!points.length)return;
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('class','map-gps-circle');
  svg.setAttribute('aria-hidden','true');
  const area=document.createElementNS(ns,'path');
  const rim=document.createElementNS(ns,'path');
  svg.append(area,rim);
  map.getCanvas().after(svg);
  function draw(){
    const offset=map.getRenderWorldCopies()?360*Math.round((map.getCenter().lng-lng)/360):0;
    const projected=points.map(([x,y])=>map.project([x+offset,y]));
    const xs=projected.map(p=>p.x);
    const width=Math.max(...xs)-Math.min(...xs);
    // At city scale the outline alone could be wider than the GPS fix.
    const d=width>=8 && projected.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))
      ? 'M'+projected.map(p=>p.x.toFixed(2)+','+p.y.toFixed(2)).join('L')+'Z':'';
    area.setAttribute('d',d);
    rim.setAttribute('d',d);
  }
  draw();
  map.on('move',draw);
  map.on('resize',draw);
  // DEM tiles can change the ground projection under a stationary runner
  // after the last camera movement. Reproject when the new surface settles.
  map.on('idle',draw);
  return ()=>{
    map.off('move',draw);
    map.off('resize',draw);
    map.off('idle',draw);
    svg.remove();
  };
}
