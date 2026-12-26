import { MercatorCoordinate } from 'maplibre-gl';
import { cumulative, validPoint, type Point } from '../geometry.ts';
import { withRequestDeadline } from '../../lib/requestDeadline.ts';

type Pixel = { index: number; offset: number };
export type Profile = {
  heights: number[]; length: number; ascent: number; descent: number; min: number; max: number;
};

const side = 256;
const maxTileBytes = 1024*1024;

// Sample uniformly along the drawn line. Only coarse integer tile indices
// are used in requests. Pixel offsets and route positions stay on device.
export function planTerrain(points: Point[]) {
  if (points.length < 2 || points.length > 2048 || !points.every(validPoint)) throw Error('Strecke unvollständig');
  const offsets = cumulative(points);
  const length = offsets[offsets.length-1];
  if (!Number.isFinite(length) || length < 50 || length > 50000 ||
    offsets.some((m,i) => i && m <= offsets[i-1])) throw Error('Streckenlänge ungültig');
  const intervals = Math.min(256,Math.ceil(length/25));
  let segment = 1;
  const samples = Array.from({ length:intervals+1 },(_,index) => {
    const m = length * (index/intervals);
    while (m > offsets[segment]) segment++;
    const [lon,lat] = points[segment-1];
    const end = points[segment];
    const delta = end[0]-lon;
    const dx = Math.abs(delta) > 180 ? delta-Math.sign(delta)*360 : delta;
    const t = (m-offsets[segment-1])/(offsets[segment]-offsets[segment-1]);
    return MercatorCoordinate.fromLngLat([lon+t*dx, lat+t*(end[1]-lat)]);
  });
  // Keep the disclosed area coarse even near the poles. Reduce zoom for
  // longer routes, with at most eight unique tiles and no speculative loads.
  for (let z=13; z>=0; z--) {
    const units = 2**z;
    if (samples.some(p => p.meterInMercatorCoordinateUnits()*units*1000>1)) continue;
    const tiles = new Map<string,Pixel[]>();
    samples.forEach((p,index) => {
      const width = units*side;
      const x = ((Math.floor(p.x*width)%width)+width)%width;
      const y = Math.floor(p.y*width);
      const key = z+'/'+Math.floor(x/side)+'/'+Math.floor(y/side);
      const pixels = tiles.get(key) ?? [];
      pixels.push({ index,offset:4*((y%side)*side+x%side) });
      tiles.set(key,pixels);
    });
    if (tiles.size <= 8) return { tiles,length };
  }
  throw Error('Strecke außerhalb des Kartenbereichs');
}

export function decodeHeight(bytes: Uint8ClampedArray, offset: number) {
  // Mapzen Terrarium PNG specification, RGB with an offset of 32768 m.
  const value = bytes[offset]*256+bytes[offset+1]+bytes[offset+2]/256-32768;
  if (bytes[offset+3] !== 255 || !Number.isFinite(value) || value < -500 || value > 9000)
    throw Error('Fehlende Geländedaten');
  return value;
}

export function terrainProfile(values: number[], length: number): Profile {
  if (values.length < 3 || !values.every(Number.isFinite)) throw Error('Geländedaten unvollständig');
  // A local three-point weighted mean damps isolated pixel noise. Preserve
  // exact endpoints and avoid summing rounded elevation changes.
  const heights = values.map((value,i) => i && i<values.length-1
    ? (values[i-1]+value*2+values[i+1])/4 : value);
  let ascent=0, descent=0;
  for (let i=1;i<heights.length;i++) {
    const change = heights[i]-heights[i-1];
    if (change>0) ascent+=change;
    else descent-=change;
  }
  return { heights,length,ascent,descent,min:Math.min(...heights),max:Math.max(...heights) };
}

async function readTile(response: Response, signal: AbortSignal, buffer: ArrayBuffer) {
  if (!response.body) throw Error('Geländedaten nicht verfügbar');
  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort',cancel);
  try {
    if (signal.aborted || !response.ok || Number(response.headers.get('content-length')) > maxTileBytes)
      throw Error('Geländedaten nicht verfügbar');
    // A missing or compressed Content-Length must not bypass the byte limit.
    const bytes = new Uint8Array(buffer);
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (signal.aborted) throw Error('Abgebrochen');
      if (done) break;
      if (size + value.byteLength > maxTileBytes) throw Error('Kachel zu groß');
      bytes.set(value,size);
      size += value.byteLength;
    }
    if (size < 24) throw Error('Ungültige Kachel');
    const blob = new Blob([bytes.subarray(0,size)],{type:'image/png'});
    const header = new DataView(await blob.slice(0,24).arrayBuffer());
    if (signal.aborted || header.getUint32(0)!==0x89504e47 || header.getUint32(4)!==0x0d0a1a0a ||
        header.getUint32(8)!==13 || header.getUint32(12)!==0x49484452 ||
        header.getUint32(16)!==side || header.getUint32(20)!==side) throw Error('Ungültige Bildgröße');
    return blob;
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal.removeEventListener('abort',cancel);
    reader.releaseLock();
  }
}

export async function loadTerrain(points: Point[], parent: AbortSignal, sessionSignal?: AbortSignal) {
  if (parent.aborted || sessionSignal?.aborted) throw Error('Abgebrochen');
  const {tiles,length} = planTerrain(points);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext('2d',{willReadFrequently:true});
  if (!ctx || typeof createImageBitmap !== 'function') throw Error('Bilddekodierung nicht verfügbar');
  // Combine explicit cancellation with session retirement on older iOS too.
  const request = new AbortController();
  const stop = () => request.abort();
  parent.addEventListener('abort',stop);
  sessionSignal?.addEventListener('abort',stop);
  try {
    return await withRequestDeadline(async signal => {
      const buffer = new ArrayBuffer(maxTileBytes);
      const values: number[] = [];
      for (const [tile,pixels] of tiles) {
        if (signal.aborted) throw Error('Abgebrochen');
        const response = await fetch('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'+tile+'.png',{
          signal, credentials:'omit', referrerPolicy:'no-referrer', redirect:'error', cache:'no-store',
        });
        const blob = await readTile(response,signal,buffer);
        if (signal.aborted) throw Error('Abgebrochen');
        const image = await createImageBitmap(blob,{ colorSpaceConversion:'none' });
        try {
          if (signal.aborted || image.width!==side || image.height!==side) throw Error('Kachel unvollständig');
          ctx.clearRect(0,0,side,side);
          ctx.drawImage(image,0,0);
          const { data } = ctx.getImageData(0,0,side,side);
          for (const {index,offset} of pixels) values[index] = decodeHeight(data,offset);
        } finally { image.close(); }
      }
      return terrainProfile(values,length);
    },15000,request.signal);
  } finally {
    parent.removeEventListener('abort',stop);
    sessionSignal?.removeEventListener('abort',stop);
  }
}
