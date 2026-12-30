import { mapDistanceMeters } from './mapHostPlacement.ts';
import { bearingToStart } from './routeStartGuide.ts';
import { inspectGhostGpsFix } from './ghostGpsReadiness.ts';
import { MAX_LIVE_FIX_AGE_MS } from './sprintGps.ts';
import type { ViewerGpsFix } from './mapOwnGpsProximity.ts';

export type MapStride = { speed:number; course:number|null; expires:number };
type Reading = Pick<GeolocationCoordinates,'speed'|'heading'>;
function fresh(p:ViewerGpsFix, now:number){
  return inspectGhostGpsFix({
    latitude:p.lat,longitude:p.lng,timestampMs:p.sampledAtMs??NaN,accuracyM:p.accuracyMeters??NaN
  },now).issue==='ready';
}

// Display only. Never amend the coordinates, start evidence or race samples.
// If speed is missing, require movement beyond both accuracy circles. A
// measured standstill wins over jitter. GPS course is not device orientation.
export function mapStride(fixes:ViewerGpsFix[], sensor:Reading | undefined, now:number):MapStride|undefined {
  const fix=fixes[0];
  if(!fix||!sensor||!fresh(fix,now))return;
  const timestamp=fix.sampledAtMs!;
  const expires=timestamp+MAX_LIVE_FIX_AGE_MS;
  const {speed,heading}=sensor;
  if(speed!=null&&(!Number.isFinite(speed)||speed<.8||speed>13))return;
  if(speed!=null&&heading!=null&&Number.isFinite(heading)&&heading>=0&&heading<360)
    return {speed,course:heading,expires};
  // MapScreen supplies newest first. Extend the interval only when the
  // latest leg is inconclusive, so a turn takes precedence over an old leg.
  for(let i=1;i<fixes.length;i++){
    const previous=fixes[i];
    const seconds=(timestamp-(previous.sampledAtMs??NaN))/1000;
    if(seconds<=0||!fresh(previous,now))continue;
    const distance=mapDistanceMeters(previous,fix);
    // A repeated fix stops inference even if the interval is too short
    // for estimating pace. Only distinct steps can accumulate.
    if(distance===0)break;
    if(seconds<.5)continue;
    const pace=distance/seconds;
    if(distance<=Math.max(3,previous.accuracyMeters!+fix.accuracyMeters!)||pace<.8||pace>13)continue;
    return {speed:speed??pace,course:bearingToStart([previous.lng,previous.lat],[fix.lng,fix.lat]),expires};
  }
  if(speed!=null)return {speed,course:null,expires};
}

// The Creator faces the camera at yaw zero. East is screen right on a
// north-up map. The same transform applies to compass and GPS courses.
export function runnerYaw(heading:number|null,bearing:number){
  return heading===null ? -.34 : (180-heading+bearing)*Math.PI/180;
}
