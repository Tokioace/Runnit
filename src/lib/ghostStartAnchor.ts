import { MAX_ACCURACY_M, haversineMeters, type GpsSample } from './sprintGps.ts';
import { isFreshStartFix } from './gpsField.ts';

/** Conservative stationary start estimate. Correlated GNSS errors do not
 * disappear through averaging; retain at least the newest reported uncertainty.
 * Never substitute a historical fix for an invalid newest observation. */
export function estimateGhostStartAnchor(samples: readonly GpsSample[], newest: GpsSample, now: number): GpsSample {
  if (!isFreshStartFix(newest, now)) return newest;
  const unique = new Map<number, GpsSample>();
  for (const fix of samples) {
    if (isFreshStartFix(fix, now) && fix.timestampMs < newest.timestampMs &&
        haversineMeters(fix, newest) <= Math.min(5, Math.max(1, newest.accuracyM))) unique.set(fix.timestampMs, fix);
  }
  const fixes = [...unique.values()].sort((a,b) => b.timestampMs-a.timestampMs).slice(0,7);
  fixes.push(newest);
  if (fixes.length < 3) return newest;
  let x=0,y=0,z=0;
  for (const fix of fixes) {
    const lat=fix.latitude*Math.PI/180, lon=fix.longitude*Math.PI/180;
    const w=1/Math.max(1,fix.accuracyM)**2;
    x+=w*Math.cos(lat)*Math.cos(lon); y+=w*Math.cos(lat)*Math.sin(lon); z+=w*Math.sin(lat);
  }
  const candidate = {...newest, latitude: Math.atan2(z,Math.hypot(x,y))*180/Math.PI,
    longitude: Math.atan2(y,x)*180/Math.PI};
  const accuracyM=Math.max(...fixes.map(fix=>fix.accuracyM+haversineMeters(fix,candidate)));
  return accuracyM <= MAX_ACCURACY_M ? {...candidate,accuracyM} : newest;
}
