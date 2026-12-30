import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { isSprintDistance } from '../src/lib/sprintDistance.ts';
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

function popupScene(){
 const src=read('src/components/map/ArcadeMapLibreView.tsx');
 const start=src.indexOf('  // Event beacons own'),end=src.indexOf('  useEffect(() => {\n    if (view ===',start);
 assert.ok(start>=0&&end>start);
 const helpers=src.slice(src.indexOf('function runMarkerIdentity('),src.indexOf('function detailElement('));
 const body=stripTypeScriptTypes(helpers+src.slice(start,end));
 const syncRunMarkers={},updateEventDistance={};
 const base={id:'a',isOwn:false,isDemo:false,location:{lat:48,lng:9},hostUsername:'runner',distanceMeters:50,expiresAt:'2026-12-09T12:00:00Z'};
 let now=Date.parse('2026-12-09T11:59:50Z');
 const liveRunsRef={current:[base]},latestViewRef={current:'map'},activeRunPopupRef={current:null},hostPopupRef={current:null},visibleRunsRef={current:[]};
 const markers=[],popups=[],events=new Map(),timers=new Map(),listeners=new Map(),actions=[],expired=[],selected=[];
 let seq=0,visible=false;
 const map={on:(k,f)=>events.set(k,f),off:(k,f)=>{if(events.get(k)===f)events.delete(k);},getZoom:()=>18,getContainer:()=>({getBoundingClientRect:()=>({top:0}),clientWidth:375,clientHeight:800}),project:()=>({x:180,y:500}),easeTo(){}};
 const mapRef={current:map};
 const window={setInterval:f=>{timers.set(++seq,f);return seq;},clearInterval:id=>timers.delete(id)};
 const document={hidden:false,querySelector:()=>null,addEventListener:(k,f)=>listeners.set(k,f),removeEventListener:(k,f)=>{if(listeners.get(k)===f)listeners.delete(k);}};
 class Marker{constructor({element}){this.element=element;markers.push(this);}setLngLat(){return this;}addTo(){return this;}remove(){this.removed=true;}}
 let duringFlight=false,afterFlight,returned=0;
 const camera={
   visit(_point,_button,arrive){
     afterFlight=()=>arrive(()=>returned++)
     if(!duringFlight)afterFlight()
   },
   cancel(){afterFlight=undefined},
 };
 class Popup{constructor(){popups.push(this);}getElement(){return {querySelector:()=>({setAttribute(){},addEventListener:(_,handler)=>{this.pressX=handler}})}}setLngLat(){return this;}setDOMContent(detail){this.detail=detail;return this;}setPadding(){}on(k,f){this.close=f;}addTo(){return this;}remove(){if(!this.removed){this.removed=true;this.close?.();}}}
 const markerElement=()=>({dataset:{},classList:{names:new Set(),add(c){this.names.add(c)},remove(c){this.names.delete(c)},contains(c){return this.names.has(c)}},addEventListener(k,f){this.click=f;}});
 const detailElement=(run,join,cancel)=>{const clock={dateTime:run.expiresAt,textContent:''},action={disabled:false},box={classList:{toggle(){}}};const distance={};return {clock,action,join,cancel,distance,querySelector:s=>s.endsWith('time')?clock:s.endsWith('cta')?action:s.includes('event-runner')?distance:box};};
 const callbacks={current:{onJoinRun:id=>actions.push('join:'+id),onCancelRun:id=>actions.push('cancel:'+id),onRunExpired:id=>expired.push(id),onSelectRun:id=>selected.push(id),onOpenRunGroup(){actions.push('group')}}};
 const create=new Function('useEffect','mapRef','ready','latestViewRef','runs','liveRunsRef','activeRunPopupRef','hostPopupRef','visibleRunsRef','ignoreMapClickUntilRef','callbacks','setPopupVisible','finiteCoords','markerElement','markerShell','Marker','Popup','eventPopupLngLat','detailElement','openEventMsLeft','openEventClockLabel','document','window','Date','refreshVisiblePins','runMarkerKey','createEventCamera','eventCameraRef','releaseCamera','syncRunMarkers','updateEventDistance','isSprintDistance',body);
 const launch=()=>{let cleanup;create(fn=>{cleanup=fn()??cleanup;},mapRef,true,latestViewRef,liveRunsRef.current,liveRunsRef,activeRunPopupRef,hostPopupRef,visibleRunsRef,{current:0},callbacks,v=>{visible=v;},()=>true,markerElement,e=>e,Marker,Popup,r=>[r.location.lng,r.location.lat],detailElement,e=>openEventMsLeft(e,now),e=>openEventClockLabel(e,now),document,window,{now:()=>now},()=>{},'key',()=>camera,{},()=>{},syncRunMarkers,updateEventDistance,isSprintDistance);return cleanup;};
 const click=marker=>marker.element.click({preventDefault(){},stopPropagation(){}});
 const refresh=(runs)=>{
   liveRunsRef.current=runs;
   syncRunMarkers.current();
   updateEventDistance.current?.();
 };
 return {launch,click,refresh,base,markers,popups,events,timers,listeners,actions,expired,
   liveRunsRef,latestViewRef,activeRunPopupRef,updateEventDistance,
   get now(){return now},set now(v){now=v},get visible(){return visible},get returned(){return returned},
   set duringFlight(v){duringFlight=v},get afterFlight(){return afterFlight},
 };
}

test('retired race popups cannot dispatch actions or expiry; live server deadline wins',()=>{
 const scene=popupScene();
 const {launch,click,base,markers,popups,events,timers,listeners,actions,expired,
   liveRunsRef,latestViewRef,activeRunPopupRef}=scene;
 let cleanup=launch();click(markers.at(-1));let first=popups.at(-1),oldTick=[...timers.values()][0];
 assert.equal(scene.visible,true);assert.equal(first.detail.clock.textContent,'00:10');
 liveRunsRef.current=[{...base,expiresAt:'2026-12-09T12:01:00Z'}];scene.now+=11000;oldTick();
 assert.equal(first.removed,undefined);assert.equal(first.detail.clock.textContent,'00:59');assert.equal(first.detail.clock.dateTime,'2026-12-09T12:01:00Z');assert.deepEqual(expired,[]);
 first.detail.join();assert.deepEqual(actions,['join:a']);
 first.remove();click(markers.at(-1));const second=popups.at(-1);assert.equal(first.removed,true);assert.equal(timers.size,1);assert.equal(listeners.size,1);
 first.detail.join();oldTick();first.close();assert.equal(activeRunPopupRef.current,second);assert.equal(scene.visible,true);assert.deepEqual(actions,['join:a']);
 scene.now=Date.parse('2026-12-09T12:01:00Z');const lastTick=[...timers.values()][0];second.detail.join();assert.equal(second.detail.action.disabled,true);assert.equal(second.removed,true);assert.deepEqual(expired,['a']);assert.equal(timers.size,0);assert.equal(listeners.size,0);
 lastTick();second.detail.join();assert.deepEqual(expired,['a']);assert.deepEqual(actions,['join:a']);
 scene.now=Date.parse('2026-12-09T11:59:50Z');liveRunsRef.current=[base];click(markers.at(-1));let third=popups.at(-1);
 latestViewRef.current='list';third.detail.join();click(markers.at(-1));assert.equal(popups.at(-1),third);assert.deepEqual(actions,['join:a']);
 cleanup();assert.equal(third.removed,true);latestViewRef.current='map';click(markers.at(-1));assert.equal(popups.at(-1),third);
 liveRunsRef.current=[{...base,isOwn:true}];cleanup=launch();click(markers.at(-1));let own=popups.at(-1);own.detail.cancel();assert.deepEqual(actions,['join:a','cancel:a']);
 liveRunsRef.current=[{...base,isOwn:false}];own.detail.cancel();assert.equal(own.removed,true);assert.deepEqual(actions,['join:a','cancel:a']);
 cleanup();liveRunsRef.current=[base];cleanup=launch();click(markers.at(-1));let removed=popups.at(-1);liveRunsRef.current=[];removed.detail.join();assert.equal(removed.removed,true);assert.deepEqual(actions,['join:a','cancel:a']);
 assert.equal(scene.returned,0)
 scene.duringFlight=true
 liveRunsRef.current=[base]
 click(markers.at(-1))
 assert.equal(popups.at(-1),removed)
 assert.equal(timers.size,0)
 scene.now+=11000
 scene.afterFlight()
 assert.equal(popups.at(-1),removed)
 assert.deepEqual(expired,['a','a'])
 scene.now-=11000
 click(markers.at(-1))
 liveRunsRef.current=[]
 scene.afterFlight()
 assert.equal(popups.at(-1),removed)
 liveRunsRef.current=[base]
 click(markers.at(-1))
 scene.afterFlight()
 const arrived=popups.at(-1)
 arrived.pressX()
 arrived.remove()
 assert.equal(scene.returned,1)
 click(markers.at(-1))
 const stale=scene.afterFlight
 cleanup()
 stale()
 assert.equal(popups.at(-1),arrived)
 assert.equal(timers.size,0);assert.equal(listeners.size,0);assert.equal(events.size,0);
});

test('unrelated races come and go without cancelling a visit, GPS refreshes only the distance',()=>{
 const scene=popupScene();
 const {launch,click,refresh,base,markers,popups,timers,activeRunPopupRef,updateEventDistance}=scene;
 const cleanup=launch();
 const other={...base,id:'b',location:{lat:48.2,lng:9.2}};
 const pin=markers[0];
 scene.duringFlight=true;
 click(pin);
 const landing=scene.afterFlight;
 refresh([other,base]);
 assert.equal(scene.afterFlight,landing);
 assert.equal(markers.length,2);
 landing();
 const popup=popups[0];
 refresh([base]);
 assert.equal(markers[1].removed,true);
 assert.equal(pin.removed,undefined);
 assert.equal(activeRunPopupRef.current,popup);
 assert.equal(popup.detail.distance.textContent,'@runner · 1/2 · Entfernung nicht verfügbar');
 for(const [distanceAwayMeters,expected] of [[37.4,'37 m entfernt'],[1640,'1,6 km entfernt'],[null,'Entfernung nicht verfügbar']]){
   scene.liveRunsRef.current=[{...base,distanceAwayMeters}];
   updateEventDistance.current();
   assert.equal(popup.detail.distance.textContent,'@runner · 1/2 · '+expected);
 }
 assert.equal(timers.size,1);
 assert.equal(popups.length,1);
 refresh([{...base,joinBlocked:'Erst dein Duell absagen'}]);
 assert.equal(popup.removed,true);
 assert.equal(pin.removed,true);
 assert.equal(timers.size,0);
 assert.equal(updateEventDistance.current,undefined);
 cleanup();
});

test('a newly grouped beacon can open the list even while its own detail is selected',()=>{
 const {launch,click,markers,popups,actions}=popupScene();
 const cleanup=launch();
 const pin=markers[0];
 click(pin);
 assert.equal(pin.element.classList.contains('is-viewing'),true);
 click(pin);
 assert.equal(popups.length,1);
 pin.element.dataset.groupCount='2';
 click(pin);
 assert.deepEqual(actions,['group']);
 assert.equal(popups[0].removed,true);
 assert.equal(pin.element.classList.contains('is-viewing'),false);
 cleanup();
});

test('a retired beacon cannot reopen a reappearing race from a stale flight',()=>{
 const scene=popupScene();
 const {launch,click,refresh,markers,popups,base}=scene;
 const cleanup=launch();
 scene.duringFlight=true;
 const pin=markers[0];
 click(pin);
 const stale=scene.afterFlight;
 refresh([]);
 refresh([base]);
 assert.equal(scene.afterFlight,undefined);
 stale();
 click(pin);
 assert.equal(scene.afterFlight,undefined);
 assert.equal(popups.length,0);
 click(markers.at(-1));
 scene.afterFlight();
 assert.equal(popups.length,1);
 cleanup();
});
