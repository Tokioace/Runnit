import { meters, validPoint, type Point } from '../geometry.ts';
import { withRequestDeadline } from '../../lib/requestDeadline.ts';
import { isSprintDistance, MIN_RUNOUT_M, type SprintDistance as Distance } from '../../lib/sprintDistance.ts';
export { MIN_RUNOUT_M };

export type Track = {
  id: number; name: string; surface: string; start: Point; end: Point;
  length: number; away: number; flat: boolean;
};

const surfaces = new Map([
  ['tartan','Tartan'], ['rubber','Gummi'], ['synthetic','Kunststoff'],
  ['polyurethane','Polyurethan'], ['asphalt','Asphalt'], ['acrylic','Acryl'],
]);
const radius = 3500;

// This is a map filter, not a guarantee of a safe braking distance.
export function hasSprintRunout(length: number, distance: Distance) {
  return isSprintDistance(distance) && Number.isFinite(length) && length <= 500 &&
    length >= distance + MIN_RUNOUT_M;
}

export function locationQuery(center: Point) {
  if (!validPoint(center)) throw Error('Standort ungültig');
  const [lng,lat] = center.map(value => value.toFixed(2));
  // Query hazards around the full way, including at the edges of the search area.
  return `[out:json][timeout:10];
way(around:${radius},${lat},${lng})[leisure=track][sport~"^(running|athletics)$"][access~"^(yes|public)$"][surface]->.tracks;
(.tracks;way(around.tracks:6)[highway];way(around.tracks:6)[railway];way(around.tracks:6)[barrier];node(around.tracks:6)[barrier];node(around.tracks:6)[highway=crossing];);
out geom;`;
}

type Feature = { type: string; id: number; tags: Record<string,string>; points: Point[] };

function parseFeature(row: any): Feature {
  const invalid = Error('Kartengeometrie fehlt');
  if (!row?.tags || !Number.isSafeInteger(row.id) || row.id <= 0 ||
    !['node','way'].includes(row.type)) throw invalid;
  const geometry = row.type === 'node' ? [row] : row.geometry;
  if (!Array.isArray(geometry) || geometry.length < (row.type === 'node' ? 1 : 2)) throw invalid;
  const points = geometry.map(p => [p?.lon,p?.lat]);
  if (!points.every(validPoint)) throw invalid;
  return { type:row.type, id:row.id, tags:row.tags, points };
}

// Conservative bounding boxes include junctions, point obstacles and ways
// crossing a straight even when no OSM node is shared with the track.
function near(start: Point, end: Point, obstacles: Point[][]) {
  const dy = 4/110000;
  const dx = dy/Math.cos(start[1]*Math.PI/180);
  return obstacles.some(points => points.some((a,i) => {
    const b = points[i-1] ?? a;
    return Math.max(a[0],b[0]) >= Math.min(start[0],end[0])-dx &&
      Math.min(a[0],b[0]) <= Math.max(start[0],end[0])+dx &&
      Math.max(a[1],b[1]) >= Math.min(start[1],end[1])-dy &&
      Math.min(a[1],b[1]) <= Math.max(start[1],end[1])+dy;
  }));
}

export function readTracks(payload: any, center: Point): Track[] {
  if (!validPoint(center) || !Array.isArray(payload?.elements) || payload.remark || payload.elements.length > 2000)
    throw Error('Kartendaten unvollständig');
  const features: Feature[] = payload.elements.map(parseFeature);
  if (features.reduce((n,f) => n+f.points.length,0)>12000) throw Error('Zu viele Kartendaten');
  const obstacles = features.filter(({tags:t,type}) => type === 'node' || t.highway || t.railway || t.barrier).map(f => f.points);
  const tracks: Track[] = [];
  for (const { id, tags:t, points, type } of features) {
    const surface = surfaces.get(t.surface);
    if (type !== 'way' || t.leisure !== 'track' || !['running','athletics'].includes(t.sport) ||
      !['yes','public'].includes(t.access) || !surface || t.area === 'yes' || t.indoor === 'yes' ||
      (t.foot && !['yes','designated','public'].includes(t.foot)) ||
      (t.incline && !['0','0%'].includes(t.incline)) || t.construction || t['access:conditional'] ||
      t['foot:conditional'] || t.oneway === '-1' || t.disused === 'yes' || t.abandoned === 'yes' ||
      (t.motor_vehicle && t.motor_vehicle !== 'no') || (t.vehicle && t.vehicle !== 'no')) continue;
    // Never join adjacent segments across a bend. Pick one long straight per facility.
    let best: Track | undefined;
    for (let i=1;i<points.length;i++) {
      const start = points[i-1], end = points[i];
      const length = meters(start,end), away = meters(center,start);
      if (!hasSprintRunout(length,50) || away > radius || Math.abs(start[0]-end[0])>1 ||
          length <= (best?.length ?? 0) || near(start,end,obstacles)) continue;
      const name = typeof t.name === 'string' && t.name.trim() ? t.name.trim().slice(0,64) : 'Laufbahn #'+id;
      best = { id,name,surface,start,end,length,away,flat:!!t.incline };
    }
    if (best) tracks.push(best);
  }
  return tracks.sort((a,b) => a.away-b.away);
}

export function sprintFinish(track: Track, distance: Distance): Point {
  const {start,end,length} = track;
  if (!hasSprintRunout(length,distance) || !validPoint(start) || !validPoint(end) ||
      length !== meters(start,end)) throw Error('Sprintdistanz, Bahn und Auslauf prüfen.');
  // Use the same geodesic distance as Street Routes. Round outward by at
  // most one millimetre so the 50 m minimum survives decimal serialization.
  const at = (ratio: number): Point => [start[0]+(end[0]-start[0])*ratio,start[1]+(end[1]-start[1])*ratio];
  let low = 0, high = 1;
  while ((high-low)*length > .001) {
    const mid = (low+high)/2;
    if (meters(start,at(mid)) < distance) low = mid;
    else high = mid;
  }
  return at(high);
}

export async function nearbyTracks(signal: AbortSignal, resumeAt = 0) {
  const {coords,timestamp} = await withRequestDeadline(() => new Promise<GeolocationPosition>((resolve,reject) =>
    navigator.geolocation.getCurrentPosition(resolve,reject,{ enableHighAccuracy:false, timeout:10000, maximumAge:resumeAt ? 0 : 60000 })
  ),15000,signal);
  // A device may replay a cached fix even when asked for a fresh one.
  if (document.visibilityState !== 'visible' ||
      (resumeAt && (!Number.isFinite(timestamp) || timestamp < resumeAt || timestamp > Date.now()))) {
    throw Object.assign(Error('Kein aktueller Standort'), {code:2});
  }
  const center: Point = [coords.longitude,coords.latitude];
  const query = locationQuery(center);
  return withRequestDeadline(async requestSignal => {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method:'POST', body:new URLSearchParams({data:query}), signal:requestSignal,
      credentials:'omit', referrerPolicy:'no-referrer', redirect:'error',
    });
    if (!res.ok) throw Error('Kartenabfrage fehlgeschlagen');
    return readTracks(await res.json(),center);
  },15000,signal);
}
