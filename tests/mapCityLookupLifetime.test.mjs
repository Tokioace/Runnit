import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withRequestDeadline} from '../src/lib/requestDeadline.ts';
import {validMapPoint} from '../src/lib/mapHostPlacement.ts';

test('map IP and shared reverse lookup bound fetch and body, retire old sources and preserve GPS throttle',async()=>{
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const start=source.indexOf('  // Approximate IP fallback is display-only');
 const end=source.indexOf('  // GPS can update every second.',start);
 assert.ok(start>=0&&end>start);
 const body=source.slice(start,end).replace("useRef<{ lat: number; lng: number; source: 'gps' | 'ip'; at: number } | null>",'useRef');
 assert.equal((body.match(/nominatim\.openstreetmap\.org\/reverse/g)||[]).length,1);
 assert.equal((body.match(/withRequestDeadline\(/g)||[]).length,2);
 assert.equal((body.match(/cancelled = true; controller.abort\(\)/g)||[]).length,2);
 const create=new Function('useEffect','useRef','userCoords','ipCoords','window','fetch','withRequestDeadline','validMapPoint','setIpCoords','setCityName','AbortController','streetRace',body);
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 const wait=()=>new Promise(resolve=>setTimeout(resolve,35));
 const point={lat:48,lng:9},other={lat:50,lng:10};
 function setup(street=false){
  const state={ip:null,city:null};
  const calls=[],ref={current:null};
  let effects=[];
  const fetch=(url,{signal,credentials,referrerPolicy,cache,redirect})=>{
   assert.equal(credentials,'omit');assert.equal(referrerPolicy,'no-referrer');
   assert.equal(cache,'no-store');assert.equal(redirect,'error');
   let resolve,reject,bodyResolve,bodyReject;
   const response=new Promise((yes,no)=>{resolve=yes;reject=no;});
   const json=new Promise((yes,no)=>{bodyResolve=yes;bodyReject=no;});
   const request={url,signal,resolve, reject,bodyResolve,bodyReject};
   request.headers=(ok=true)=>resolve({ok,json:()=>json});
   calls.push(request);return response;
  };
  const bounded=(fn,ms,parent)=>{assert.equal(ms,15000);return withRequestDeadline(fn,10,parent);};
  const render=(gps,ip)=>{
   let i=0;
   create((fn,deps)=>{
    const old=effects[i];
    if(!old||deps.some((v,j)=>v!==old.deps[j])){old?.cleanup?.();effects[i]={deps,cleanup:fn()};}
    i++;
   },()=>ref,gps,ip,{},fetch,bounded,validMapPoint,v=>{state.ip=v;},v=>{state.city=v;},AbortController,street);
  };
  const cleanup=()=>{effects.forEach(x=>x.cleanup?.());effects=[];};
  return {state,calls,render,cleanup,ref};
 }
 const isolated=setup(true);
 isolated.render(null,null);
 isolated.render(point,null);
 assert.equal(isolated.calls.length,0);
 isolated.cleanup();
 for(const data of [{latitude:'48',longitude:9},{latitude:null,longitude:9},{latitude:false,longitude:9},{latitude:' ',longitude:9},{latitude:91,longitude:9},{latitude:48,longitude:181},{latitude:0,longitude:0}]){
  const s=setup();s.render(null,null);assert.equal(s.calls.length,1);const q=s.calls[0];q.headers();q.bodyResolve(data);await flush();
  const valid=data.latitude==='48'||data.latitude===0;
  assert.deepEqual(s.state.ip,valid?{lat:Number(data.latitude),lng:Number(data.longitude)}:null);s.cleanup();
 }
 // Both GPS and approximate-IP coordinates are minimized only at the provider boundary.
 for(const useGps of [true,false]){
  const s=setup(),precise={lat:48.123456,lng:-9.654321};
  s.render(useGps?precise:null,useGps?null:precise);
  assert.equal(s.calls.length,1);
  const q=s.calls[0],url=new URL(q.url);
  assert.equal(url.origin,'https://nominatim.openstreetmap.org');
  assert.equal(url.searchParams.get('lat'),'48.123');
  assert.equal(url.searchParams.get('lon'),'-9.654');
  assert.equal(url.searchParams.get('zoom'),'10');
  q.headers();q.bodyResolve({address:{city:'Fixture'}});await flush();
  assert.equal(s.state.city,'Fixture');
  assert.deepEqual(s.ref.current,{...precise,source:useGps?'gps':'ip',at:s.ref.current.at});
  s.cleanup();
 }
 for(const stage of ['fetch','body']){
  const s=setup();s.render(null,null);const old=s.calls[0];
  if(stage==='body'){old.headers();await flush();}
  await wait();assert.equal(old.signal.aborted,true);
  old.headers();old.bodyResolve({latitude:48,longitude:9});await flush();assert.equal(s.state.ip,null);s.cleanup();
 }
 const s=setup();s.render(null,null);const old=s.calls[0];
 s.render(point,null);assert.equal(old.signal.aborted,true);old.headers();old.bodyResolve({latitude:48,longitude:9});
 const gps=s.calls[1];gps.headers();gps.bodyResolve({address:{city:'GPS'}});await flush();
 assert.equal(s.state.ip,null);assert.equal(s.state.city,'GPS');
 s.render({...point,lat:48.0001},null);assert.equal(s.calls.length,2);assert.equal(s.state.city,'GPS');
 s.render(null,other);assert.equal(s.state.city,null);const ip=s.calls[2];ip.headers();ip.bodyResolve({address:{city:{},town:'IP'}});await flush();assert.equal(s.state.city,'IP');
 s.render(point,other);assert.equal(s.state.city,null);const regained=s.calls[3];regained.headers();await flush();await wait();assert.equal(regained.signal.aborted,true);assert.equal(s.state.city,null);
 regained.bodyResolve({address:{city:'late'}});await flush();assert.equal(s.state.city,null);
 s.render(null,null);assert.equal(s.ref.current,null);assert.equal(s.state.city,null);s.cleanup();
 for(const stage of ['fetch','body']){
  const s=setup();s.render(point,null);const q=s.calls[0];
  if(stage==='body'){q.headers();await flush();}
  s.render(other,null);assert.equal(q.signal.aborted,true);const next=s.calls[1];next.headers();next.bodyResolve({address:{city:'new'}});await flush();
  q.headers();q.bodyResolve({address:{city:'old'}});await flush();assert.equal(s.state.city,'new');s.cleanup();
 }
});
