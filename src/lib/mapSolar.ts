import type {Map as GLMap} from 'maplibre-gl';

const rad=Math.PI/180;

/** Geometric solar altitude, using the low-precision solar ephemeris
 * relative to J2000 noon. UTC and east-positive longitude only. Evaluate
 * the altitude directly so polar days and nights need no sunrise event. */
export function solarPosition(lat:number,lng:number,epochMs:number){
  if(![lat,lng,epochMs].every(Number.isFinite) || Math.abs(lat)>90 || Math.abs(epochMs)>8.64e15)return {altitude:90,rising:false};
  const days=epochMs/86_400_000-10957.5;
  const anomaly=(357.528+.9856003*days)*rad;
  const longitude=(280.46+.9856474*days+1.915*Math.sin(anomaly)+.020*Math.sin(2*anomaly))*rad;
  const tilt=(23.439-.0000004*days)*rad;
  const ascension=Math.atan2(Math.cos(tilt)*Math.sin(longitude),Math.cos(longitude));
  const declination=Math.asin(Math.sin(tilt)*Math.sin(longitude));
  const hour=(280.46061837+360.98564736629*days+lng%360)*rad-ascension;
  const sine=Math.sin(lat*rad)*Math.sin(declination)+Math.cos(lat*rad)*Math.cos(declination)*Math.cos(hour);
  const altitude=Math.asin(Math.max(-1,Math.min(1,sine)))/rad;
  return {altitude,rising:Math.sin(hour)<0};
}

export function solarNight(lat:number,lng:number,epochMs:number){
  const {altitude}=solarPosition(lat,lng,epochMs);
  // Ease through golden hour and civil twilight, including the blue hour
  // just past it. The original daylight colors are exact above 4 degrees.
  const t=Math.max(0,Math.min(1,(4-altitude)/12));
  return t*t*(3-2*t);
}

export function mapNight(map:GLMap):number{
  const center=map.getCenter?.();
  return center ? solarNight(center.lat,center.lng,Date.now()) : 0;
}
