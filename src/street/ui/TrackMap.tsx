import { useEffect, useRef, useState } from 'react';
import { Map as GLMap, Marker, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { sprintFinish, type Track } from './sprintLocations';
import type { SprintDistance as Distance } from '../../lib/sprintDistance';

setWorkerUrl(workerUrl);

export default function TrackMap({ track, distance, onReady }: { track: Track; distance: Distance; onReady: (ready: boolean) => void }) {
  const node = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const { start, end } = track;
    const finish = sprintFinish(track,distance);
    let map: GLMap | undefined;
    let active = true;
    const fail = () => {
      if (!active) return;
      setFailed(true);
      onReady(false);
      active = false;
    };
    try {
      map = new GLMap({
        container:node.current!, interactive:false, attributionControl:false,
        bounds:[
          [Math.min(start[0],end[0]),Math.min(start[1],end[1])],
          [Math.max(start[0],end[0]),Math.max(start[1],end[1])],
        ],
        fitBoundsOptions:{ padding:32, maxZoom:18 },
        style:{
          version:8,
          sources:{
            osm:{ type:'raster', tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize:256, maxzoom:19 },
            straight:{ type:'geojson', data:{ type:'LineString', coordinates:[start,end] } },
            sprint:{ type:'geojson', data:{ type:'LineString', coordinates:[start,finish] } },
          },
          layers:[
            { id:'base', type:'raster', source:'osm' },
            { id:'edge', type:'line', source:'straight', paint:{ 'line-color':'#002450','line-width':9 } },
            { id:'brake', type:'line', source:'straight', paint:{ 'line-color':'#ffffff','line-width':4,'line-dasharray':[2,2] } },
            { id:'sprint', type:'line', source:'sprint', paint:{ 'line-color':'#009bff','line-width':5 } },
          ],
        },
      });
      map.on('error',fail);
      map.once('load', () => { if (active) onReady(true); });
      for (const [i,point] of [start,finish].entries()) {
        const marker = document.createElement('span');
        marker.className = 'sr-loc-marker';
        marker.textContent = i ? 'B' : 'A';
        new Marker({element:marker}).setLngLat(point).addTo(map);
      }
    } catch { fail(); }
    return () => { active = false; map?.remove(); };
  },[track,distance,onReady]);
  return <div>
    <div hidden={failed} ref={node} className="sr-loc-map" aria-label="Sprint von A nach B, Auslauf gestrichelt" />
    {failed && <p role="status">Kartenvorschau nicht verfügbar.</p>}
    <a className="sr-loc-source" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap-Mitwirkende</a>
  </div>;
}
