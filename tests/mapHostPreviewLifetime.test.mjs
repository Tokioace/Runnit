import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canHostAt, validMapPoint, mapDistanceMeters } from '../src/lib/mapHostPlacement.ts';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('host selection marker is ephemeral and cannot survive confirmation into a real race', () => {
  const src = read('src/components/map/ArcadeMapLibreView.tsx');

  // A single marker is created at the long-pressed geographic point.
  assert.match(src, /hostSelectionMarkerRef\.current = new Marker\(\{ element: anchor, anchor: 'center' \}\)/);
  assert.match(src, /anchor\.className = 'runnit-gl-host-pulse'/);

  // All exits, including pressing WEITER and tapping outside, must clear it.
  assert.match(src, /const clearHostSelection = \(\) => \{\s*hostSelectionMarkerRef\.current\?\.remove\(\);\s*hostSelectionMarkerRef\.current = null;/);
  assert.match(src, /const closeHostPopup = \(\) => \{\s*hostPopupRef\.current\?\.remove\(\);\s*hostPopupRef\.current = null;\s*clearHostSelection\(\);/);
  assert.match(src, /create\.addEventListener\('click', \(event\) => \{\s*event\.stopPropagation\(\);[\s\S]*?closeHostPopup\(\);\s*callbacks\.current\.onHostAt\(position\);/);
  assert.match(src, /popup\.on\('close', \(\) => \{[\s\S]*?setPopupVisible\(Boolean\(activeRunPopupRef\.current\)\);\s*clearHostSelection\(\);/);
  assert.doesNotMatch(src, /hostCreatingRef/);
  assert.doesNotMatch(src, /if \(hostDialogOpen \|\| hostLocation \|\|/);
});

test('host chooser leaves the 2D/3D switch present; full race detail keeps overlap safety', () => {
  const src = read('src/components/map/ArcadeMapLibreView.tsx');
  const css = read('src/styles/maplibreArcade.css');

  assert.match(src, /hostPopupRef\.current = popup;[\s\S]*?setPopupVisible\(false\)/);
  assert.match(src, /activeRunPopupRef\.current = popup;\s*setPopupVisible\(true\)/);
  assert.match(src, /disabled=\{popupVisible\}/);
  assert.match(src, /className=\{'runnit-gl-tilt-button' \+ \(popupVisible \? ' is-obscured-by-popup' : ''\)\}/);
  assert.match(css, /:has\(\.maplibregl-popup\.runnit-gl-race-popup\) \.runnit-gl-tilt-button/);
  assert.doesNotMatch(css, /:has\(\.maplibregl-popup\.runnit-gl-host-popup\) \.runnit-gl-tilt-button/);
  assert.match(css, /\.runnit-gl-tilt-button\.is-obscured-by-popup/);
  // Recenter is an independent control; this change must not hide it.
  assert.match(read('src/screens/MapScreen.tsx'), /runnit-map-locate-slot pointer-events-auto absolute/);
});

test('real event flags remain the sole marker after host dialog confirmed', () => {
  const screen = read('src/screens/MapScreen.tsx');
  const map = read('src/components/map/ArcadeMapLibreView.tsx');
  assert.match(screen, /await onHost\(distance\);\s*onClose\(\);/);
  assert.match(screen, /setOpenRuns\(previous => \[created, \...previous\.filter\(run => run\.id !== created\.id\)\]\)/);
  assert.match(map, /const marker = new Marker\(\{ element: markerShell\(el\), anchor: 'bottom' \}\)/);
  assert.match(map, /\.setLngLat\(eventPopupLngLat\(originalRun\)\)/);
});

test('host gesture and preview are retired on list navigation, GPS loss and replacement',()=>{
 const src=read('src/components/map/ArcadeMapLibreView.tsx');
 const start=src.indexOf('  // Long-press is reserved'),end=src.indexOf('  // Purely local, explicitly opted-in',start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(start,end)
  .replace('let pressTimer: ReturnType<typeof setTimeout> | null','let pressTimer')
  .replace('let origin: { id: number; x: number; y: number } | null','let origin')
  .replace('position: MapCoordinate','position')
  .replaceAll('ev: PointerEvent','ev')
  .replace("ev: import('maplibre-gl').MapMouseEvent",'ev');
 assert.match(body,/\[ready, view\]/);
 const gpsStart=src.indexOf('    const hostPoint = hostSelectionMarkerRef.current?.getLngLat();');
 const gpsEnd=src.indexOf('    syncDistantDots(',gpsStart);
 assert.ok(gpsStart>=0&&gpsEnd>gpsStart);
 const gpsUpdate=new Function('hostSelectionMarkerRef','hostPopupRef','userCoords','canHostAt',src.slice(gpsStart,gpsEnd));
 const point={lat:48,lng:9},gps={current:point},viewRef={current:'map'},mapRef={current:null};
 const hostPopupRef={current:null},hostSelectionMarkerRef={current:null},activeRunPopupRef={current:null};
 const handlers=new Map(),timers=new Map(),popups=[],markers=[],actions=[],notices=[];
 let now=10000,timerId=0;
 const target=prefix=>({addEventListener:(k,fn)=>handlers.set(prefix+k,fn),removeEventListener:(k,fn)=>{if(handlers.get(prefix+k)===fn)handlers.delete(prefix+k);}});
 const canvas={...target('canvas:'),getBoundingClientRect:()=>({left:0,top:0})};
 const window=target('window:');
 const map={getCanvas:()=>canvas,unproject:()=>point,on:(k,fn)=>handlers.set('map:'+k,fn),off:(k,fn)=>{if(handlers.get('map:'+k)===fn)handlers.delete('map:'+k);}};
 mapRef.current=map;
 class Marker {
  constructor(){markers.push(this);this.removed=false;}
  setLngLat([lng,lat]){this.point={lat,lng};return this;}
  addTo(){return this;}
  getLngLat(){return this.point;}
  remove(){this.removed=true;}
 }
 class Popup {
  constructor(){popups.push(this);this.removed=false;}
  setLngLat(){return this;}
  setDOMContent(root){this.root=root;return this;}
  setPadding(){}
  on(k,fn){this.close=fn;}
  addTo(){return this;}
  remove(){if(!this.removed){this.removed=true;this.close?.();}}
 }
 const document={createElement:()=>({children:[],setAttribute(){},appendChild(el){this.children.push(el);},addEventListener(k,fn){this.click=fn;}})};
 const callbacks={current:{onHostAt:p=>actions.push(p),onInvalidHostAt:v=>notices.push(v)}};
 const setTimeout=fn=>{timers.set(++timerId,fn);return timerId;};
 const clearTimeout=id=>timers.delete(id);
 const aiming={current:false};
 let preview=false,covered=true;
 const create=new Function('confirmPoint','aiming','setHostPreview','useEffect','mapRef','ready','view','latestViewRef','latestGpsRef','hostPopupRef','hostSelectionMarkerRef','activeRunPopupRef','ignoreMapClickUntilRef','callbacks','setPopupVisible','validMapPoint','canHostAt','mapDistanceMeters','Marker','Popup','document','window','Date','setTimeout','clearTimeout',body);
 const launch=view=>{let cleanup;viewRef.current=view;create(()=>covered,aiming,open=>preview=open,fn=>{cleanup=fn();},mapRef,true,view,viewRef,gps,hostPopupRef,hostSelectionMarkerRef,activeRunPopupRef,{current:0},callbacks,()=>{},validMapPoint,canHostAt,mapDistanceMeters,Marker,Popup,document,window,{now:()=>now},setTimeout,clearTimeout);return cleanup;};
 const down=()=>handlers.get('canvas:pointerdown')({isPrimary:true,button:0,pointerType:'touch',pointerId:1,clientX:0,clientY:0});
 const click=popup=>popup.root.children.at(-1).click({stopPropagation(){}});
 const hold=()=>{now+=1000;down();const fn=[...timers.values()].at(-1);timers.clear();fn();return popups.at(-1);};
 let cleanup=launch('map');
 down();const pending=[...timers.values()][0];timers.clear();
 aiming.current=true;pending();down();
 assert.equal(preview,false);assert.equal(timers.size,0);assert.equal(popups.length,0);
 aiming.current=false;
 down();const stale=[...timers.values()][0];viewRef.current='list';cleanup();
 assert.equal(handlers.size,0);assert.equal(timers.size,0);stale();assert.equal(popups.length,0);
 assert.equal(launch('list'),undefined);assert.equal(handlers.size,0);
 cleanup=launch('map');let p=hold();assert.equal(preview,true);assert.equal(hostPopupRef.current,p);const marker=hostSelectionMarkerRef.current;
 gps.current=null;gpsUpdate(hostSelectionMarkerRef,hostPopupRef,gps.current,canHostAt);
 assert.equal(preview,false);assert.equal(p.removed,true);assert.equal(marker.removed,true);assert.equal(hostPopupRef.current,null);click(p);assert.equal(actions.length,0);
 gps.current=point;p=hold();const original=p;const newer=hold();assert.equal(original.removed,true);
 original.close();assert.equal(hostPopupRef.current,newer);assert.equal(hostSelectionMarkerRef.current.removed,false);
 click(original);assert.equal(actions.length,0);assert.equal(hostPopupRef.current,newer);
 gps.current={lat:49,lng:9};gpsUpdate(hostSelectionMarkerRef,hostPopupRef,gps.current,canHostAt);assert.equal(newer.removed,true);
 gps.current=point;p=hold();gps.current={lat:48.0001,lng:9};gpsUpdate(hostSelectionMarkerRef,hostPopupRef,gps.current,canHostAt);assert.equal(p.removed,false);
 click(p);assert.equal(actions.length,1);assert.deepEqual(actions[0],point);assert.equal(hostPopupRef.current,null);
 covered=false;hold();assert.equal(hostPopupRef.current,null);
 covered=true;p=hold();covered=false;click(p);assert.equal(actions.length,1);assert.equal(hostPopupRef.current,null);
 covered=true;p=hold();viewRef.current='list';click(p);assert.equal(actions.length,1);cleanup();assert.equal(p.removed,true);assert.equal(handlers.size,0);assert.equal(hostSelectionMarkerRef.current,null);
 assert.equal(notices.length,0);
});
