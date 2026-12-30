import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import { markerInViewport, projectedMarkersOverlap } from '../src/lib/mapMarkerVisibility.ts';
import {markerPinOpacityAtZoom, markerScaleAtZoom, PIN_FADE_END_ZOOM} from '../src/lib/mapMarkerZoom.ts';
import {runMarkerSpacing} from '../src/lib/mapRunGrouping.ts';
import {validMapPoint} from '../src/lib/mapHostPlacement.ts';

const point = { x: 120, y: 160 };
const viewport = { width: 320, height: 640, top: 40, bottom: 600 };

test('valid visible event stays visible and offscreen event is hidden', () => {
  assert.equal(markerInViewport(true, point, viewport), true);
  assert.equal(markerInViewport(false, point, viewport), false);
  assert.equal(markerInViewport(true, { x: -1, y: 160 }, viewport), false);
});

test('invalid iOS viewport insets cannot accidentally expose offscreen markers', () => {
  for (const invalid of [
    { top: NaN }, { bottom: Infinity }, { left: NaN }, { right: -Infinity },
    { top: -1 }, { bottom: 641 }, { left: -1 }, { right: -1 },
    { height: 0 }, { width: 0 }, { top: 500, bottom: 400 },
  ]) {
    assert.equal(markerInViewport(true, point, { ...viewport, ...invalid }), false,
      JSON.stringify(invalid));
  }
});

test('finite inset boundaries and GPS overlap remain deterministic', () => {
  assert.equal(markerInViewport(true, { x: 22, y: 40 }, viewport), true);
  assert.equal(markerInViewport(true, { x: 298, y: 600 }, viewport), true);
  assert.equal(projectedMarkersOverlap(point, { x: 121, y: 160 }), true);
  assert.equal(projectedMarkersOverlap(point, { x: 200, y: 160 }), false);
});

function visiblePins(map,{popup,marker,gps}){
  const src=readFileSync(new URL('../src/components/map/ArcadeMapLibreView.tsx',import.meta.url),'utf8');
  const start=src.indexOf('  const refreshVisiblePins =');
  const end=src.indexOf('\n  useEffect(',start);
  assert.ok(start>=0&&end>start);
  const create=new Function('mapRef','ready','document','visiblePlayersRef','visibleRunsRef',
    'latestGpsRef','gpsMarkerRef','activeRunPopupRef','hostPopupRef','markerPinOpacityAtZoom',
    'markerScaleAtZoom','PIN_FADE_END_ZOOM','markerInViewport','groupOverlappingRuns','runMarkerSpacing','validMapPoint',
    stripTypeScriptTypes(src.slice(start,end))+'\nreturn refreshVisiblePins;');
  return create({current:map},true,{querySelector:()=>null},{current:[]},{current:[]},
    {current:gps},{current:marker},{current:popup},{},markerPinOpacityAtZoom,markerScaleAtZoom,PIN_FADE_END_ZOOM,
    markerInViewport,()=>[],runMarkerSpacing,validMapPoint);
}

test('a provisional pin fades at world zoom and clips at street edges just like a live fix',()=>{
  const pin={lat:48,lng:9};
  const container={clientWidth:320,clientHeight:568,getBoundingClientRect:()=>({top:0})};
  for(const gps of [null,pin]){
    const shell={style:{}};
    const marker={getLngLat:()=>pin,getElement:()=>shell};
    let zoom=2,x=160;
    const map={getCanvas:()=>container,getContainer:()=>container,getZoom:()=>zoom,
      getBounds:()=>({contains:()=>true}),project:()=>({x,y:260})};
    const refresh=visiblePins(map,{marker,gps});
    refresh();
    assert.equal(shell.style.display,'none');
    zoom=17;
    refresh();
    assert.equal(shell.style.display,'');
    x=12;
    refresh();
    assert.equal(shell.style.display,'none');
    x=160;
    refresh();
    assert.equal(shell.style.display,'');
  }
});

test('a viewport resize before MapLibre reprojects does not dismiss a visible event',()=>{
  const canvas={clientWidth:390,clientHeight:844};
  const container={...canvas,getBoundingClientRect:()=>({top:0})};
  let projected={x:195,y:388},dismissed=0;
  const map={getCanvas:()=>canvas,getContainer:()=>container,getZoom:()=>17.6,
    getBounds:()=>({contains:()=>true}),project:()=>projected};
  const popup={getLngLat:()=>({lng:9,lat:48}),remove(){dismissed++}};
  const refresh=visiblePins(map,{popup});
  refresh();
  Object.assign(container,{clientWidth:844,clientHeight:390});
  refresh(); // Browser resize or live GPS tick, projection still in portrait.
  assert.equal(dismissed,0);
  Object.assign(canvas,{clientWidth:844,clientHeight:390});
  projected={x:422,y:165};
  refresh();
  assert.equal(dismissed,0);
  projected={x:422,y:388};
  refresh(); // A real pan out of view must still close the popup.
  assert.equal(dismissed,1);
});
