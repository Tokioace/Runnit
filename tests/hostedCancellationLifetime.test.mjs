import { bindDuelAccess } from '../src/lib/duelWriteAccess.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {removeRaceById,retainRaceSnapshot} from '../src/lib/reconcileOpenRaces.ts';
const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
const confirm=map.slice(map.indexOf('const confirmCancelHostedRun ='),map.indexOf('\n  };',map.indexOf('const confirmCancelHostedRun =')) + 5);
test('hosted cancellation claims synchronously before the first request and prevents duplicate submissions',()=>{
  assert.match(map,/const cancelHostedPendingRef = useRef\(false\)/);
  assert.match(confirm,/if \(cancelHostedPendingRef.current \|\| !authUser \|\| finishAccountRef.current !== authUser.id\) return;/);
  const claim=confirm.indexOf('cancelHostedPendingRef.current = true;');
  const authorization=confirm.indexOf('await requestDuelAccess(authUser)');
  const request=confirm.indexOf('await cancelHostedOpenDuel');
  assert.ok(claim>=0 && authorization>claim && request>authorization);
  assert.match(confirm.slice(authorization,request),/if \(finishAccountRef.current !== authUser.id\) return;\s*if \(knownNonOpenRunIdsRef.current.has\(run.id\) \|\| \(run.expiresAt && !isOpenEventAvailable\(run.expiresAt\)\)\) \{[^}]+return;/);
  assert.match(map,/const handleCancelHostedRun = \(run: HostedOpenDuel\) => \{\s*if \(cancelHostedPendingRef.current/);
  assert.match(map,/const keepHostedRun = \(\) => \{\s*if \(cancelHostedPendingRef.current\) return;\s*setCancelConfirmation\(null\);/);
});
test('rejected status recovery reports an error only to the current account and releases the request lock',()=>{
  assert.match(confirm,/catch \{[\s\S]*?if \(finishAccountRef.current !== authUser.id \|\| knownNonOpenRunIdsRef.current.has\(run.id\)\) return;\s*const message = 'Rennstatus konnte nicht geprüft werden/);
  assert.match(confirm,/finally \{\s*cancelHostedPendingRef.current = false;\s*if \(finishAccountRef.current === authUser.id\) setCancellingRunId\(null\);/);
  const initial=map.slice(map.indexOf('// Fetch only this authenticated host'),map.indexOf('// Mobile Safari may suspend Realtime'));
  assert.match(initial,/\.catch\(\(\) => \{\s*if \(!hostedReadCurrent\(\)\) return;\s*setHostedDuelsLoadError\(true\);/);
});

test('expired or confirmed non-open events cannot open or submit a stale cancellation dialog',()=>{
  const open=map.slice(map.indexOf('const handleCancelHostedRun ='),map.indexOf('const confirmCancelHostedRun ='));
  assert.match(open,/if \(knownNonOpenRunIdsRef.current.has\(run.id\) \|\|\s*\(run.expiresAt && !isOpenEventAvailable\(run.expiresAt\)\)\) return;/);
  assert.match(confirm,/if \(knownNonOpenRunIdsRef.current.has\(run.id\) \|\|\s*\(run.expiresAt && !isOpenEventAvailable\(run.expiresAt\)\)\) \{\s*setCancelConfirmation\(previous => previous\?\.id === run.id \? null : previous\);\s*return;\s*\}\s*setCancellingRunId\(run.id\);/);
});
test('realtime and local expiry retire only stale dialogs without interrupting a pending local cancellation',()=>{
  assert.match(map,/if \(payload.eventType === 'DELETE' \|\| row.status !== 'open' \|\|\s*\(typeof row.expires_at === 'string' && !isOpenEventAvailable\(row.expires_at\)\)\) \{\s*setCancelConfirmation\(previous => previous\?\.id === row.id \? null : previous\);/);
  assert.match(map,/if \(!cancelHostedPendingRef.current\) \{\s*setCancelConfirmation\(previous => previous\?\.expiresAt &&\s*!isOpenEventAvailable\(previous.expiresAt, now\) \? null : previous\);/);
});

test('cancel readback requires a successful response for the exact owned event',()=>{
  assert.match(confirm,/const \{ data: latest, error: readbackError \} = await withRequestDeadline\(signal => supabase.from\('duels'\)[\s\S]*?\.eq\('id', run.id\).eq\('host_user_id', authUser.id\).abortSignal\(signal\).maybeSingle\(\)\);/);
  assert.match(confirm,/if \(finishAccountRef.current !== authUser.id\) return;\s*if \(readbackError\) throw readbackError;\s*if \(latest && \(latest.id !== run.id \|\| latest.host_user_id !== authUser.id\)\) \{\s*throw new Error\([^\n]+\);\s*\}\s*if \(latest\?\.status === 'matched'\)/);
  assert.match(confirm,/else if \(latest && latest.status !== 'open'\) \{[\s\S]*?setRaceNotice\(latest.status === 'cancelled'\s*\? 'Dein Rennen ist laut Server abgesagt.'\s*: 'Dieses Rennen ist nicht mehr offen und wurde von der Karte entfernt.'\);/);
});

test('older hosted snapshots cannot overwrite confirmed local creations',()=>{
  const initial=map.slice(map.indexOf('// Fetch only this authenticated host'),map.indexOf('// Mobile Safari may suspend Realtime'));
  const host=map.slice(map.indexOf('const handleHostRun ='),map.indexOf('const handleCancelHostedRun ='));
  assert.match(map,/const hostedCreationRevisionRef = useRef\(0\)/);
  assert.match(host,/hostedCreationRevisionRef.current \+= 1;\s*setOpenRuns\(previous => \[created/);
  assert.ok(host.indexOf('hostedCreationRevisionRef.current += 1;')>host.indexOf('if (!isOpenEventAvailable(data.expires_at))'));
  assert.match(initial,/const hostedRevision = hostedCreationRevisionRef.current;\s*const hostedReadCurrent = \(\) => active && finishAccountRef.current === authUser.id &&\s*hostedCreationRevisionRef.current === hostedRevision;/);
  assert.match(initial,/\.then\(runs => \{\s*if \(!hostedReadCurrent\(\)\) return;/);
  assert.match(initial,/\.catch\(\(\) => \{\s*if \(!hostedReadCurrent\(\)\) return;/);
  assert.match(confirm,/requestHostedDiscoveryRef.current\?\.\(\);/);
  assert.doesNotMatch(confirm,/listHostedOpenDuels\(/);
});

test('owned event discovery retries after visible reconnect without overlapping queued reads',()=>{
  const initial=map.slice(map.indexOf('// Fetch only this authenticated host'),map.indexOf('// Mobile Safari may suspend Realtime'));
  assert.match(initial,/const hostedDiscoveryQueue = createDuelRecoveryQueue\(async \(\) => \{\s*const hostedRevision = hostedCreationRevisionRef.current;/);
  assert.match(initial,/await listHostedOpenDuels\(supabase, authUser.id, hostedDiscoveryController\.signal\)/);
  assert.match(initial,/const whenHostedVisible = \(\) => \{\s*if \(document.visibilityState === 'visible'\) hostedDiscoveryQueue.request\(\);\s*\};\s*hostedDiscoveryQueue.request\(\);/);
  assert.match(initial,/document.addEventListener\('visibilitychange', whenHostedVisible\);/);
  assert.match(initial,/window.addEventListener\('online', whenHostedVisible\);/);
  assert.match(initial,/active = false;\s*hostedDiscoveryQueue.close\(\);\s*hostedDiscoveryController\.abort\(\);\s*document.removeEventListener\('visibilitychange', whenHostedVisible\);\s*window.removeEventListener\('online', whenHostedVisible\);/);
});

test('cancellation and reconnect use the same hosted discovery queue with lifetime cleanup',()=>{
  const initial=map.slice(map.indexOf('// Fetch only this authenticated host'),map.indexOf('// Mobile Safari may suspend Realtime'));
  assert.match(map,/const requestHostedDiscoveryRef = useRef<\(\(\) => void\) \| null>\(null\)/);
  assert.match(initial,/requestHostedDiscoveryRef.current = hostedDiscoveryQueue.request;/);
  assert.match(initial,/if \(requestHostedDiscoveryRef.current === hostedDiscoveryQueue.request\) \{\s*requestHostedDiscoveryRef.current = null;/);
  assert.match(confirm,/else \{\s*\/\/ Share the lifecycle queue[^\n]*\n\s*\/\/[^\n]*\n\s*requestHostedDiscoveryRef.current\?\.\(\);/);
});

test('hosted cancellation and its readback release the lock on timeout without optimistic removal',{timeout:3000},async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const db=readFileSync(new URL('../src/db/cancelHostedDuel.ts',import.meta.url),'utf8');
 const js=db.slice(db.indexOf('function isUuid')).replace('value: string): boolean','value)')
  .replace('export async function listHostedOpenDuels(client: DuelClient, hostUserId: string, parentSignal?: AbortSignal): Promise<HostedOpenDuel[]>','async function listHostedOpenDuels(client, hostUserId, parentSignal)')
  .replace('export async function cancelHostedOpenDuel(','async function cancelHostedOpenDuel(')
  .replace('client: DuelClient, duelId: string, hostUserId: string,','client, duelId, hostUserId,')
  .replace('access: DuelWriteAccess','access')
  .replace('): Promise<CancelHostedDuelResult> {',') {')
  .replace('export function cancelHostedDuelMessage(result: CancelHostedDuelResult): string','function cancelHostedDuelMessage(result)');
 const bounded=(fn,_timeout,parent)=>withRequestDeadline(fn,25,parent);
 const {cancelHostedOpenDuel,cancelHostedDuelMessage}=new Function('withRequestDeadline','bindDuelAccess',js+'return {cancelHostedOpenDuel,cancelHostedDuelMessage};')(bounded,bindDuelAccess);
 const requestDuelAccess=async authUser=>{
  assert.equal(authUser.id,host);
  return {signal:new AbortController().signal,preview:true};
 };
 const setup=new Function('requestDuelAccess','cancelHostedPendingRef','authUser','finishAccountRef','cancelConfirmation','cancellingRunId','knownNonOpenRunIdsRef','isOpenEventAvailable','setCancelConfirmation','setCancellingRunId','setCancelError','setRaceNotice','cancelHostedOpenDuel','cancelHostedDuelMessage','supabase','setRegionalRuns','setHostedOpenDuels','setOpenRuns','withRequestDeadline','applyMatchedDuel','requestHostedDiscoveryRef','removeRaceById',confirm+'return confirmCancelHostedRun;').bind(null,requestDuelAccess);
 const host='d7c19625-40ac-4c53-a52f-b0657a412b8e',id='1c4ee7a1-3af8-498c-969a-fbb79d9b0a51';
 for(const stalled of ['update','readback'])for(const retired of [false,true]){
  const account={current:host},lock={current:false},known={current:new Set()},calls=[],signals=[],notices=[],errors=[],markers=[],reads=[],busy=[];
  const row={id,host_user_id:host,status:'open'};
  let release,markStarted,stalledOnce=false;
  const started=new Promise(resolve=>{markStarted=resolve;});
  let retry=false;
  const read=(kind,signal)=>{
   calls.push(kind);signals.push(signal);
   assert.ok(signal instanceof AbortSignal);
   if(kind===stalled&&!stalledOnce){stalledOnce=true;return new Promise(r=>{release=r;markStarted();});}
   return Promise.resolve({data:kind==='readback'?row:retry?[{id,status:'cancelled'}]:[],error:null});
  };
  const supabase={from:table=>{
   assert.equal(table,'duels');
   let kind='readback',signal;
   const q={update:value=>{assert.deepEqual(value,{status:'cancelled'});kind='update';return q;},eq:()=>q,is:()=>q,select:()=>q,abortSignal:s=>{signal=s;return q;},maybeSingle:()=>read(kind,signal),then:(resolve,reject)=>read(kind,signal).then(resolve,reject)};
   return q;
  }};
  const mutate=fn=>markers.push(fn([{id}]));
  const cancel=setup(lock,{id:host},account,{id,hostUserId:host},null,known,()=>true,()=>{},v=>busy.push(v),v=>errors.push(v),v=>notices.push(v),cancelHostedOpenDuel,cancelHostedDuelMessage,supabase,mutate,mutate,mutate,bounded,()=>assert.fail('unexpected match'),{current:()=>reads.push('owned')},removeRaceById);
  const first=cancel();await started;
  assert.equal(lock.current,true);const before=calls.length;
  await cancel();assert.equal(calls.length,before);
  if(retired)account.current=null;
  await first;
  assert.equal(lock.current,false);
  assert.equal(signals[stalled==='update'?0:1].aborted,true);
  assert.deepEqual(calls,retired&&stalled==='update'?['update']:['update','readback']);
  assert.deepEqual(markers,[]);assert.equal(known.current.size,0);
  assert.deepEqual(reads,retired?[]:['owned']);
  if(!retired){
   assert.equal(busy.at(-1),null);
   assert.match(errors.at(-1),stalled==='update'?/Absage nicht bestätigt/:/Rennstatus konnte nicht geprüft werden/);
  }
  release({data:stalled==='update'?[{id,status:'cancelled'}]:{...row,status:'cancelled'},error:null});
  await Promise.resolve();await Promise.resolve();
  assert.deepEqual(markers,[]);assert.equal(known.current.size,0);
  const oldCalls=calls.length;retry=true;await cancel();
  if(retired)assert.equal(calls.length,oldCalls);
  else{
   assert.equal(calls.length,oldCalls+1);assert.deepEqual(markers,[[],[],[]]);
   assert.equal(known.current.has(id),true);
   assert.match(notices.at(-1),/erfolgreich abgesagt/);
  }
 }
});

test('stalled owned discovery releases the serialized queue and discards its late snapshot',{timeout:3000},async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {createDuelRecoveryQueue}=await import('../src/lib/duelRecovery.ts');
 const {parseGeographyPoint}=await import('../src/lib/duelLocation.ts');
 const {isOpenEventAvailable}=await import('../src/lib/duelExpiry.ts');
 const db=readFileSync(new URL('../src/db/cancelHostedDuel.ts',import.meta.url),'utf8');
 const js=db.slice(db.indexOf('function isUuid'),db.indexOf('/**\n * A confirmed cancellation')).replace('value: string): boolean','value)').replace('export async function listHostedOpenDuels(client: DuelClient, hostUserId: string, parentSignal?: AbortSignal): Promise<HostedOpenDuel[]>','async function listHostedOpenDuels(client, hostUserId, parentSignal)');
 const listHostedOpenDuels=new Function('withRequestDeadline','parseGeographyPoint','isOpenEventAvailable',js+'return listHostedOpenDuels;')((fn,_timeout,parent)=>withRequestDeadline(fn,25,parent),parseGeographyPoint,isOpenEventAvailable);
 const start=map.indexOf('const hostedDiscoveryQueue = createDuelRecoveryQueue');
 const end=map.indexOf('requestHostedDiscoveryRef.current = hostedDiscoveryQueue.request;',start);
 assert.ok(start>=0&&end>start);
 const body=map.slice(start,end).replace('const restored: OpenRun[]','const restored').replace('run.location!','run.location');
 const setup=new Function('createDuelRecoveryQueue','hostedCreationRevisionRef','active','finishAccountRef','authUser','listHostedOpenDuels','supabase','knownNonOpenRunIdsRef','isOpenEventAvailable','setHostedOpenDuels','setOpenRuns','setHostedDuelsLoadError','hostedDiscoveryController','retainRaceSnapshot','streetRace','setPreviewHostChecked','setLoadingHosted',body+'return hostedDiscoveryQueue;');
 const host='d7c19625-40ac-4c53-a52f-b0657a412b8e',id='1c4ee7a1-3af8-498c-969a-fbb79d9b0a51';
 const row={id,host_user_id:host,target_distance_m:75,location:null};
 const signals=[],snapshots=[],errors=[],checked=[],loading=[];
 let release,markStarted,markFinished;
 const started=new Promise(r=>{markStarted=r;}),finished=new Promise(r=>{markFinished=r;});
 const supabase={from:table=>{
  assert.equal(table,'duels');
  const q={select:()=>q,eq:()=>q,is:()=>q,order:()=>q,limit:()=>q,abortSignal:s=>{
   signals.push(s);assert.ok(s instanceof AbortSignal);
   return signals.length===1?new Promise(r=>{release=r;markStarted();}):Promise.resolve({data:[row],error:null});
  }};
  return q;
 }};
 const queue=setup(createDuelRecoveryQueue,{current:0},true,{current:host},{id:host},listHostedOpenDuels,supabase,{current:new Set()},isOpenEventAvailable,fn=>snapshots.push(fn(snapshots.at(-1)??[])),()=>{},v=>{errors.push(v);if(v===false)markFinished();},new AbortController(),retainRaceSnapshot,true,owner=>checked.push(owner),busy=>loading.push(busy));
 queue.request();await started;queue.request();queue.request();queue.poll();await finished;
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(loading,[true,false,true,false]);
 assert.equal(signals.length,2);assert.equal(signals[0].aborted,true);
 assert.deepEqual(checked,[host]);assert.deepEqual(errors,[true,false]);assert.equal(snapshots.length,1);assert.equal(snapshots[0][0].distanceMeters,75);
 release({data:[],error:null});await Promise.resolve();await Promise.resolve();
 assert.equal(snapshots.length,1);assert.equal(signals.length,2);queue.close();
});
