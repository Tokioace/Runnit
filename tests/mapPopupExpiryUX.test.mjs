import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openEventClockLabel, openEventMsLeft, isOpenEventAvailable } from '../src/lib/duelExpiry.ts';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('60-minute race popup starts from the server deadline, not from popup open time', () => {
  const expiresAt = '2026-11-15T20:00:00.000Z';
  assert.equal(openEventClockLabel(expiresAt, Date.parse('2026-11-15T19:14:00Z')), '46:00');
  assert.equal(openEventClockLabel(expiresAt, Date.parse('2026-11-15T19:59:51Z')), '00:09');
  assert.equal(openEventMsLeft(expiresAt, Date.parse('2026-11-15T20:00:00Z')), 0);
  assert.equal(isOpenEventAvailable(expiresAt, Date.parse('2026-11-15T20:00:00Z')), false);
});

test('own and foreign REAL event flags share one visible popup countdown, demos do not', () => {
  const renderer = read('src/components/map/ArcadeMapLibreView.tsx');
  assert.match(renderer, /function detailElement\(run: ArcadeVectorRun,/);
  assert.match(renderer, /if \(!run.isDemo && run.expiresAt\) \{/);
  assert.match(renderer, /countdown.className = 'runnit-gl-run-expiry'/);
  assert.match(renderer, /label.textContent = 'EVENT ENDET IN'/);
  assert.match(renderer, /clock.dateTime = run.expiresAt/);
  assert.match(renderer, /clock.textContent = openEventClockLabel\(run.expiresAt\)/);
  assert.match(renderer, /button.textContent = run.isOwn \? 'ABSAGEN' : 'BEITRETEN »'/);
  const css = read('src/styles/maplibreArcade.css');
  assert.match(css, /\.runnit-gl-run-expiry>time\{/);
  assert.match(css, /\.runnit-gl-run-expiry.is-urgent>time\{/);
});

test('popup timer is strictly scoped to popup lifetime and disables expired joining', () => {
  const renderer = read('src/components/map/ArcadeMapLibreView.tsx');
  assert.match(renderer, /if \(action\) action.disabled = true/);
  assert.match(renderer, /popup.remove\(\);\s*\/\/ The server cron expires the database row/);
  assert.match(renderer, /callbacks.current.onRunExpired\(selectedRun.id\)/);
  assert.match(renderer, /expiryInterval = window.setInterval\(updatePopupClock, 1000\)/);
  assert.match(renderer, /if \(expiryInterval !== null\) window.clearInterval\(expiryInterval\)/);
  assert.match(renderer, /document.removeEventListener\('visibilitychange', onPageVisible\)/);
  assert.match(renderer, /document.addEventListener\('visibilitychange', onPageVisible\)/);
  assert.match(renderer, /setDOMContent\(detail\)/);
});

test('expiry clears both local and country sources, even with no popup open', () => {
  const screen = read('src/screens/MapScreen.tsx');
  assert.match(screen, /onRunExpired=\{\(id\) => \{/);
  assert.match(screen, /setOpenRuns\(previous => removeRaceById\(previous, id\)\)/);
  assert.match(screen, /setHostedOpenDuels\(previous => removeRaceById\(previous, id\)\)/);
  assert.match(screen, /setRegionalRuns\(previous => removeRaceById\(previous, id\)\)/);
  assert.match(screen, /setRegionalRuns\(previous => \{/);
  assert.match(screen, /window.setInterval\(pruneExpired, 1000\)/);
  assert.match(screen, /expiresAt: row.expires_at as string/);
  assert.doesNotMatch(screen, /<OpenEventCountdown/);
  // Server cron expires only unjoined "open" challenges.
  const cron = read('db/one_active_event_60min_cron.sql');
  assert.match(cron, /SET status = 'expired'\s+WHERE status = 'open' AND expires_at <= now\(\)/);
  assert.doesNotMatch(cron, /DELETE FROM public.duels/);
});

test('small blue GPS satellite is only on zoomed-out orbs; no street-level flag satellite', () => {
  const css = read('src/styles/maplibreArcade.css');
  const lib = read('src/lib/mapCommunityLayers.ts');
  const renderer = read('src/components/map/ArcadeMapLibreView.tsx');
  assert.doesNotMatch(css, /\.runnit-gl-marker\.runnit-gl-run\.is-own\[data-gps-in-radius=/);
  assert.doesNotMatch(css, /\.runnit-gl-marker\.runnit-gl-run\.is-own\[data-gps-nearby=/);
  assert.match(lib, /COMMUNITY_OWN_GPS_SATELLITE_DOT/);
  assert.match(lib, /'circle-opacity': \['interpolate', \['linear'\], \['zoom'\], 0, 1, 12\.2, 1, 12\.8, 0\]/);
  assert.doesNotMatch(renderer, /mergedIntoVisiblePin/);
  assert.match(renderer, /updateMarker\(gpsMarkerRef.current, gps\)/);
});

test('retired race popups cannot dispatch actions or expiry; live server deadline wins',()=>{
 const src=read('src/components/map/ArcadeMapLibreView.tsx');
 const start=src.indexOf('  // Event beacons own'),end=src.indexOf('  useEffect(() => {\n    if (view ===',start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(start,end)
  .replace('const markers: Marker[]','const markers')
  .replace('const visibleMarkers: Array<{ id: string; marker: Marker; point: MapCoordinate; isDemo: boolean; isOwn: boolean }>','const visibleMarkers')
  .replaceAll(/querySelector<[^>]+>/g,'querySelector')
  .replace('back?: () => void','back')
  .replace('let expiryInterval: number | null','let expiryInterval');
 const base={id:'a',isOwn:false,isDemo:false,location:{lat:48,lng:9},hostUsername:'runner',distanceMeters:50,expiresAt:'2026-12-09T12:00:00Z'};
 let now=Date.parse('2026-12-09T11:59:50Z');
 const liveRunsRef={current:[base]},latestViewRef={current:'map'},activeRunPopupRef={current:null},hostPopupRef={current:null},visibleRunsRef={current:[]};
 const markers=[],popups=[],events=new Map(),timers=new Map(),listeners=new Map(),actions=[],expired=[],selected=[];
 let seq=0,visible=false;
 const map={on:(k,f)=>events.set(k,f),off:(k,f)=>{if(events.get(k)===f)events.delete(k);},getZoom:()=>18,getContainer:()=>({getBoundingClientRect:()=>({top:0}),clientWidth:375,clientHeight:800}),project:()=>({x:180,y:500}),easeTo(){}};
 const mapRef={current:map};
 const window={setInterval:f=>{timers.set(++seq,f);return seq;},clearInterval:id=>timers.delete(id)};
 const document={hidden:false,querySelector:()=>null,addEventListener:(k,f)=>listeners.set(k,f),removeEventListener:(k,f)=>{if(listeners.get(k)===f)listeners.delete(k);}};
 class Marker{constructor({element}){this.element=element;markers.push(this);}setLngLat(){return this;}addTo(){return this;}remove(){}}
 let duringFlight=false,afterFlight,returned=0
 const camera={
   visit(_point,_button,arrive){
     afterFlight=()=>arrive(()=>returned++)
     if(!duringFlight)afterFlight()
   },
   cancel(){afterFlight=undefined},
 }
 class Popup{constructor(){popups.push(this);}getElement(){return {querySelector:()=>({setAttribute(){},addEventListener:(_,handler)=>{this.pressX=handler}})}}setLngLat(){return this;}setDOMContent(detail){this.detail=detail;return this;}setPadding(){}on(k,f){this.close=f;}addTo(){return this;}remove(){if(!this.removed){this.removed=true;this.close?.();}}}
 const markerElement=()=>({dataset:{},classList:{add(){},remove(){},contains(){return false}},addEventListener(k,f){this.click=f;}});
 const detailElement=(run,join,cancel)=>{const clock={dateTime:run.expiresAt,textContent:''},action={disabled:false},box={classList:{toggle(){}}};return {clock,action,join,cancel,querySelector:s=>s.endsWith('time')?clock:s.endsWith('cta')?action:box};};
 const callbacks={current:{onJoinRun:id=>actions.push('join:'+id),onCancelRun:id=>actions.push('cancel:'+id),onRunExpired:id=>expired.push(id),onSelectRun:id=>selected.push(id),onOpenRunGroup(){}}};
 const create=new Function('useEffect','mapRef','ready','latestViewRef','runs','liveRunsRef','activeRunPopupRef','hostPopupRef','visibleRunsRef','ignoreMapClickUntilRef','callbacks','setPopupVisible','finiteCoords','markerElement','markerShell','Marker','Popup','eventPopupLngLat','detailElement','openEventMsLeft','openEventClockLabel','document','window','Date','refreshVisiblePins','runMarkerKey','createEventCamera','eventCameraRef','recenterDeadline',body);
 const launch=()=>{let cleanup;create(fn=>{cleanup=fn();},mapRef,true,latestViewRef,liveRunsRef.current,liveRunsRef,activeRunPopupRef,hostPopupRef,visibleRunsRef,{current:0},callbacks,v=>{visible=v;},()=>true,markerElement,e=>e,Marker,Popup,r=>[r.location.lng,r.location.lat],detailElement,e=>openEventMsLeft(e,now),e=>openEventClockLabel(e,now),document,window,{now:()=>now},()=>{},'key',()=>camera,{},{});return cleanup;};
 const click=marker=>marker.element.click({preventDefault(){},stopPropagation(){}});
 let cleanup=launch();click(markers.at(-1));let first=popups.at(-1),oldTick=[...timers.values()][0];
 assert.equal(visible,true);assert.equal(first.detail.clock.textContent,'00:10');
 liveRunsRef.current=[{...base,expiresAt:'2026-12-09T12:01:00Z'}];now+=11000;oldTick();
 assert.equal(first.removed,undefined);assert.equal(first.detail.clock.textContent,'00:59');assert.equal(first.detail.clock.dateTime,'2026-12-09T12:01:00Z');assert.deepEqual(expired,[]);
 first.detail.join();assert.deepEqual(actions,['join:a']);
 click(markers.at(-1));const second=popups.at(-1);assert.equal(first.removed,true);assert.equal(timers.size,1);assert.equal(listeners.size,1);
 first.detail.join();oldTick();first.close();assert.equal(activeRunPopupRef.current,second);assert.equal(visible,true);assert.deepEqual(actions,['join:a']);
 now=Date.parse('2026-12-09T12:01:00Z');const lastTick=[...timers.values()][0];second.detail.join();assert.equal(second.detail.action.disabled,true);assert.equal(second.removed,true);assert.deepEqual(expired,['a']);assert.equal(timers.size,0);assert.equal(listeners.size,0);
 lastTick();second.detail.join();assert.deepEqual(expired,['a']);assert.deepEqual(actions,['join:a']);
 now=Date.parse('2026-12-09T11:59:50Z');liveRunsRef.current=[base];click(markers.at(-1));let third=popups.at(-1);
 latestViewRef.current='list';third.detail.join();click(markers.at(-1));assert.equal(popups.at(-1),third);assert.deepEqual(actions,['join:a']);
 cleanup();assert.equal(third.removed,true);latestViewRef.current='map';click(markers.at(-1));assert.equal(popups.at(-1),third);
 liveRunsRef.current=[{...base,isOwn:true}];cleanup=launch();click(markers.at(-1));let own=popups.at(-1);own.detail.cancel();assert.deepEqual(actions,['join:a','cancel:a']);
 liveRunsRef.current=[{...base,isOwn:false}];own.detail.cancel();assert.equal(own.removed,true);assert.deepEqual(actions,['join:a','cancel:a']);
 cleanup();liveRunsRef.current=[base];cleanup=launch();click(markers.at(-1));let removed=popups.at(-1);liveRunsRef.current=[];removed.detail.join();assert.equal(removed.removed,true);assert.deepEqual(actions,['join:a','cancel:a']);
 assert.equal(returned,0)
 duringFlight=true
 liveRunsRef.current=[base]
 click(markers.at(-1))
 assert.equal(popups.at(-1),removed)
 assert.equal(timers.size,0)
 now+=11000
 afterFlight()
 assert.equal(popups.at(-1),removed)
 assert.deepEqual(expired,['a','a'])
 now-=11000
 click(markers.at(-1))
 liveRunsRef.current=[]
 afterFlight()
 assert.equal(popups.at(-1),removed)
 liveRunsRef.current=[base]
 click(markers.at(-1))
 afterFlight()
 const arrived=popups.at(-1)
 arrived.pressX()
 arrived.remove()
 assert.equal(returned,1)
 click(markers.at(-1))
 const stale=afterFlight
 cleanup()
 stale()
 assert.equal(popups.at(-1),arrived)
 assert.equal(timers.size,0);assert.equal(listeners.size,0);assert.equal(events.size,0);
});
