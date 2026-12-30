import type { Point } from '../street/geometry.ts';

const radians = Math.PI / 180;
const wrap = (degrees:number) => (degrees % 360 + 360) % 360;
const directions = ['Norden','Nordosten','Osten','Südosten','Süden','Südwesten','Westen','Nordwesten'];

// Both points have passed the training engine's GPS/route checks. No trace
// or absolute position is needed by the view, even between GPS deliveries.
export function bearingToStart([lon,lat]:Point,[startLon,startLat]:Point) {
  const phi = lat*radians, target = startLat*radians, delta = (startLon-lon)*radians;
  const east = Math.sin(delta)*Math.cos(target);
  const north = Math.cos(phi)*Math.sin(target)-Math.sin(phi)*Math.cos(target)*Math.cos(delta);
  return wrap(Math.atan2(east,north)/radians);
}

type CompassReading = Pick<DeviceOrientationEvent,'alpha'|'absolute'|'beta'|'gamma'|'type'> & {
  webkitCompassHeading?:number;
  webkitCompassAccuracy?:number;
};

// Heading of the top of the screen, clockwise from north. A relative alpha
// has an arbitrary zero. Never present it as a compass, even on iOS.
export function screenHeading(event:CompassReading, rotation:number):number|null {
  if (!Number.isFinite(rotation) || Math.abs(event.beta ?? 0)>55 || Math.abs(event.gamma ?? 0)>55) return null;
  const {webkitCompassHeading:heading, webkitCompassAccuracy:accuracy, alpha} = event;
  if (heading !== undefined) {
    if (!Number.isFinite(heading) || heading<0 || heading>=360 ||
        (accuracy!==undefined && (!Number.isFinite(accuracy) || accuracy<0 || accuracy>25))) return null;
    return wrap(heading+rotation);
  }
  if (!(event.absolute || event.type==='deviceorientationabsolute') ||
      !Number.isFinite(alpha) || alpha<0 || alpha>=360) return null;
  return wrap(rotation-alpha);
}

export function startDirection(bearing:number, heading:number|null) {
  const angle = wrap(bearing-(heading ?? 0));
  const cardinal = directions[Math.round(wrap(bearing)/45)%8];
  const cue = heading===null ? 'A liegt im '+cardinal :
    angle<=15 || angle>=345 ? 'A liegt vor dir' :
    Math.abs(angle-180)<=15 ? 'A liegt hinter dir' :
    angle<180 ? 'Nach rechts drehen' : 'Nach links drehen';
  return {angle,cue};
}
