import {isSprintDistance,SPRINT_DISTANCES} from '../src/lib/sprintDistance.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {retainRaceSnapshot} from '../src/lib/reconcileOpenRaces.ts';
const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
test('regional map closes its queue and aborts retired reads', () => {
 const block = source.split('const regionalReadController = new AbortController();')[1].split('}, [authUser?.id, wideMapView, plan]);')[0];
 assert.match(block, /await withRequestDeadline\(signal => \{[\s\S]*?\.limit\(500\)\.abortSignal\(signal\);\s*\}, undefined, regionalReadController.signal\);/);
 assert.match(block, /if \(!active \|\| error \|\| !Array\.isArray\(data\)\) return/);
 assert.match(block, /active = false;\s*regionalQueue.close\(\);\s*regionalReadController.abort\(\);/);
 assert.match(block, /window.clearInterval\(id\)/);
});

test('regional recovery survives a hung read and cleanup aborts the new read without publishing retired markers',{timeout:3000},async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {createDuelRecoveryQueue}=await import('../src/lib/duelRecovery.ts');
 const {parseGeographyPoint}=await import('../src/lib/duelLocation.ts');
 const {isOpenEventAvailable}=await import('../src/lib/duelExpiry.ts');
 const start=source.indexOf('const regionalReadController = new AbortController();');
 const end=source.indexOf('const whenRegionalVisible =',start);
 assert.ok(start>=0&&end>start);
 const block=source.slice(start,end).replaceAll(' as string','');
 const make=new Function('isSprintDistance','street','SPRINT_DISTANCES','createDuelRecoveryQueue','withRequestDeadline','supabase','finishAccountRef','authUser','knownNonOpenRunIdsRef','isOpenEventAvailable','parseGeographyPoint','setRegionalRuns','AbortController','retainRaceSnapshot','let active=true;const offerRevision={current:0};'+block+'return {queue:regionalQueue,close:()=>{active=false;regionalQueue.close();regionalReadController.abort();}};');
 const signals=[],releases=[],published=[];
 let started,markStarted;
 const nextRead=()=>{started=new Promise(r=>{markStarted=r;});return started;};
 const row={id:'race',target_distance_m:60,location:'SRID=4326;POINT(9 48)',expires_at:'2099-01-01T00:00:00Z'};
 const supabase={from:table=>{
  assert.equal(table,'duels');
  const q={select:()=>q,eq:()=>q,gt:()=>q,in:(column,distances)=>{assert.equal(column,'target_distance_m');assert.deepEqual(distances,[50,60,100]);return q;},limit:()=>q,abortSignal:signal=>{
   signals.push(signal);
   const p=new Promise(r=>releases.push(r));
   markStarted();return p;
  }};return q;
 }};
 const owner=make(isSprintDistance,false,SPRINT_DISTANCES,createDuelRecoveryQueue,(fn,_ms,parent)=>withRequestDeadline(fn,25,parent),supabase,{current:'runner'},{id:'runner'},{current:new Set()},isOpenEventAvailable,parseGeographyPoint,fn=>published.push(fn(published.at(-1)??[])),AbortController,retainRaceSnapshot);
 const first=nextRead();owner.queue.request();await first;
 const second=nextRead();owner.queue.request();owner.queue.request();owner.queue.poll();await second;
 assert.equal(signals.length,2);assert.equal(signals[0].aborted,true);assert.equal(signals[1].aborted,false);
 assert.deepEqual(published,[]);
 releases[0]({data:[row],error:null});await Promise.resolve();await Promise.resolve();
 assert.deepEqual(published,[]);
 releases[1]({data:[row],error:null});await new Promise(r=>setImmediate(r));
 assert.deepEqual(published,[[{id:'race',location:{lat:48,lng:9},expiresAt:row.expires_at}]]);
 const third=nextRead();owner.queue.request();await third;
 owner.queue.request();owner.close();
 assert.equal(signals[2].aborted,true);
 releases[2]({data:[],error:null});await new Promise(r=>setImmediate(r));
 assert.equal(published.length,1);assert.equal(signals.length,3);
 owner.queue.request();assert.equal(signals.length,3);
});

test('regional discovery publishes only confirmed lists, preserving the previous snapshot on malformed responses',async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {createDuelRecoveryQueue}=await import('../src/lib/duelRecovery.ts');
 const {parseGeographyPoint}=await import('../src/lib/duelLocation.ts');
 const {isOpenEventAvailable}=await import('../src/lib/duelExpiry.ts');
 const start=source.indexOf('const regionalReadController = new AbortController();');
 const end=source.indexOf('const whenRegionalVisible =',start);
 assert.ok(start>=0&&end>start);
 const block=source.slice(start,end).replaceAll(' as string','');
 const make=new Function('isSprintDistance','street','SPRINT_DISTANCES','createDuelRecoveryQueue','withRequestDeadline','supabase','finishAccountRef','authUser','knownNonOpenRunIdsRef','isOpenEventAvailable','parseGeographyPoint','setRegionalRuns','AbortController','retainRaceSnapshot','let active=true;const offerRevision={current:0};'+block+'return {queue:regionalQueue,close:()=>{active=false;regionalQueue.close();regionalReadController.abort();}};');
 let data;
 const published=[];
 const q={select:()=>q,eq:()=>q,gt:()=>q,in:(column,distances)=>{assert.equal(column,'target_distance_m');assert.deepEqual(distances,[50,60,100]);return q;},limit:()=>q,abortSignal:()=>Promise.resolve({data,error:null})};
 const owner=make(isSprintDistance,false,SPRINT_DISTANCES,createDuelRecoveryQueue,withRequestDeadline,{from:()=>q},{current:'runner'},{id:'runner'},{current:new Set()},isOpenEventAvailable,parseGeographyPoint,fn=>published.push(fn(published.at(-1)??[])),AbortController,retainRaceSnapshot);
 const read=async()=>{owner.queue.request();await new Promise(r=>setImmediate(r));};
 data=[{id:'race',target_distance_m:60,location:'SRID=4326;POINT(9 48)',expires_at:'2099-01-01T00:00:00Z'}];
 data.push(...[undefined,null,0,75,'60'].map((target_distance_m,i)=>({...data[0],id:'bad'+i,target_distance_m})));await read();
 assert.equal(published.length,1);assert.deepEqual(published[0].map(r=>r.id),['race']);
 await read();assert.equal(published.length,2);assert.strictEqual(published[1],published[0]);
 for(const invalid of [null,undefined,{},false,0,'']){data=invalid;await read();assert.equal(published.length,2);}
 data=[];await read();assert.deepEqual(published[2],[]);owner.close();
});
