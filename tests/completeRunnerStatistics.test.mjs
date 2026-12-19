import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {readCompleteRunnerStatistics,decodeCompleteStatisticsSnapshot,readCompleteStatisticsSnapshot} from '../src/db/readCompleteRunnerStatistics.ts';
import {calculateActivityTotals,currentLocalWeekStart} from '../src/lib/runnerHistory.ts';
import {calculateStatsOverview} from '../src/lib/statsDashboard.ts';
import {runnerMedals} from '../src/lib/runnerMedals.ts';
const owner='00000000-0000-4000-8000-000000000051', rival='00000000-0000-4000-8000-000000000053';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=new Date(2026,10,18,12);
const at=new Date(2026,10,18,10).toISOString();
const rows=Array.from({length:151},(_,i)=>({duel_id:id(151-i),user_id:owner,created_at:at,time_ms:i===150?5000:8000,steps_count:20,distance_m:50,max_speed_mps:i===150?10:5,max_accel_mps2:2,step_length_m_avg:1}));
const ghosts=Array.from({length:151},(_,i)=>({id:id(451-i),user_id:owner,created_at:at,target_distance_m:50,run_state:'finished',elapsed_ms:9000,observed_distance_m:50,steps_count:25,motion_permission:'granted',motion_samples:100,motion_gaps:0,interrupted:false,max_speed_mps:5,max_accel_mps2:3}));
const archive=[{id:id(900),user_id:owner,occurred_at:at,target_distance_m:50,time_ms:1000,steps_count:100,distance_m:50}];
const page=data=>({data,error:null,status:200});
const missing={data:null,error:{code:'42703',message:'column ghost_run_sessions.max_accel_mps2 does not exist'},status:400};
function mock(options={}){
 const calls=[], pageCount={};let authCount=0,payloadBytes=0,probes=0;
 const ownRows=options.ownRows??rows, ghostRows=options.ghostRows??ghosts;
 const byId=new Map(ownRows.map(row=>[row.duel_id,row]));
 const metadataById=new Map((options.metadataRows??[]).map(row=>[row.id,row]));
 const pairsById=new Map((options.pairRows??[]).map(row=>[row.duel_id,row]));
 const reply=data=>{payloadBytes+=Buffer.byteLength(JSON.stringify(data));return page(data);};
 const db={calls,get payloadBytes(){return payloadBytes;},auth:{getUser:async()=>{calls.push({kind:'auth'});authCount++;
  return {data:{user:{id:options.switchOwner&&authCount===2?rival:owner}},error:null};}},
  from(table){
   const c={kind:table,filters:[]}; calls.push(c);
   const q={select(v){c.columns=v;return q;},eq(k,v){c.filters.push([k,v]);return q;},or(v){c.or=v;return q;},order(){return q;},limit(n){c.limit=n;return q;},in(k,ids){c.ids=ids;return q;},
    abortSignal(signal){
      c.signal=signal;
      if(table==='duels')return Promise.resolve(reply(c.ids.slice(0,options.truncated?1:c.ids.length).map(x=>options.metadataRows?metadataById.get(x):({id:x,status:options.pending?'matched':'completed',target_distance_m:50,host_user_id:owner,challenger_user_id:rival,created_at:at}))));
      if(table==='ghost_run_sessions'&&c.columns.includes('max_accel_mps2')){
       if(options.legacy)return Promise.resolve(missing);
       if(options.denied)return Promise.resolve({status:403,error:{code:'42501',message:'denied'},data:null});
      }
      const all=table==='duel_results'?ownRows:table==='ghost_run_sessions'?ghostRows:(options.archiveRows??archive);
      const n=pageCount[table]??0;pageCount[table]=n+1;
      const result=all.slice(n*c.limit,(n+1)*c.limit);
      return Promise.resolve(reply(table==='ghost_run_sessions'&&options.legacy?result.map(({max_accel_mps2,...g})=>g):result));
    }};
   return q;
  },rpc(name,args){calls.push({kind:'rpc',name,ids:args.p_duel_ids});return {abortSignal:()=>{
    if(options.missingBatch)return Promise.resolve({status:404,error:{code:'PGRST202',message:'Could not find the function public.get_duel_history_pairs(p_duel_ids) in the schema cache'},data:null});
    if(args.p_duel_ids.length===0){
     probes++;
     if(options.deniedProbe===probes)return Promise.resolve({status:403,error:new Error('Login required'),data:null});
     return Promise.resolve(reply([]));
    }
    return Promise.resolve(reply(args.p_duel_ids.map(duel_id=>{
     if(options.pairRows)return pairsById.get(duel_id);
     const pair=[{user_id:owner,time_ms:byId.get(duel_id).time_ms},{user_id:rival,time_ms:7000}];
     return {duel_id,results:options.badPair&&duel_id===ownRows[0].duel_id?options.badPair(pair):pair};
    })));
   }};}};
 return db;
}
const read=(db,patch={})=>readCompleteRunnerStatistics(db,owner,{now,signal:new AbortController().signal,includeArchive:true,...patch});
test('complete source crosses 150 rows, reuses batch RPC and canonical statistics including older bests',async()=>{
 const db=mock();const s=await read(db);
 assert.equal(s.ownerId,owner);assert.equal(s.races.length,152);assert.equal(s.ghostSessions.length,151);
 const totals=calculateActivityTotals(s.races,s.ghostSessions,currentLocalWeekStart(now),now.getTime());
 const overview=calculateStatsOverview(s.races,s.ghostSessions,now,totals);
 const medals=runnerMedals(s.races,s.ghostSessions,now.getTime());
 // The data source must not precompute the same aggregates as its consumers.
 assert.ok(!('totals' in s)&&!('overview' in s)&&!('medals' in s));
 assert.equal(totals.completedDuels,151);assert.equal(totals.wins,1);assert.equal(totals.losses,150);
 assert.equal(totals.weeklySessions,302);assert.equal(totals.weeklySteps,6795);
 assert.equal(totals.best50Ms,5000);assert.equal(totals.weeklyDistanceM,15100);
 assert.equal(overview.ghostTrainings,151);assert.equal(s.performance.speed,10);assert.equal(s.performance.acceleration,3);
 assert.equal(medals.find(m=>m.id==='first-win').earned,true);
 assert.deepEqual(db.calls.filter(c=>c.kind==='rpc').map(c=>c.ids.length),[0,150,1,0]);
 assert.ok(db.calls.filter(c=>c.kind==='rpc').every(c=>c.name==='get_duel_history_pairs'));
 assert.equal(s.requests,db.calls.length);
 assert.equal(s.asOf,now.getTime());
});
test('optional Ghost fallback uses shared budget and retains legacy null acceleration',async()=>{
 const db=mock({legacy:true});const s=await read(db,{includeArchive:false});
 assert.equal(s.ghostSessions.length,151);assert.equal(s.performance.acceleration,2);
 assert.equal(db.calls.filter(c=>c.kind==='ghost_run_sessions'&&c.columns.includes('max_accel_mps2')).length,1);
 assert.ok(!db.calls.some(c=>c.kind==='archived_personal_duel_times'));
 assert.equal(s.requests,db.calls.length);
 const denied=mock({denied:true});await assert.rejects(read(denied),/denied/);
 assert.equal(denied.calls.filter(c=>c.kind==='ghost_run_sessions').length,1);
});
test('truncated metadata, missing batch, changed account and exhausted budget cannot return complete totals',async()=>{
 const db=mock({truncated:true});await assert.rejects(read(db),/Incomplete duel metadata/);
 assert.deepEqual(db.calls.filter(c=>c.kind==='rpc').map(c=>c.ids.length),[0]);
 const batch=mock({missingBatch:true});await assert.rejects(read(batch),/require the paired/);
 assert.equal(batch.calls.filter(c=>c.kind==='rpc').length,1);
 await assert.rejects(read(mock({switchOwner:true})),/account not confirmed/);
 const budget=mock();await assert.rejects(read(budget,{maxRequests:3}),/budget exhausted/);
 assert.equal(budget.calls.length,3);
 const controller=new AbortController();controller.abort();const retired=mock();
 await assert.rejects(read(retired,{signal:controller.signal}),/aborted/);
 assert.equal(retired.calls.length,0);
});

function loadFixture(n){
 return {
  ownRows:Array.from({length:n},(_,i)=>({...rows[0],duel_id:id(n-i),time_ms:i===n-1?5000:8000,max_speed_mps:i===n-1?10:5})),
  ghostRows:Array.from({length:n},(_,i)=>({...ghosts[0],id:id(100000+n-i)})),
 };
}
test('synthetic complete statistics scale to 3000+3000 rows within the shared 100-request budget',async()=>{
 const db=mock(loadFixture(3000));const s=await read(db);
 const totals=calculateActivityTotals(s.races,s.ghostSessions,currentLocalWeekStart(now),now.getTime());
 assert.equal(s.races.length,3001);assert.equal(s.ghostSessions.length,3000);
 assert.equal(totals.completedDuels,3000);assert.equal(totals.recordedSessions,6000);
 assert.equal(totals.wins,1);assert.equal(totals.best50Ms,5000);assert.equal(s.performance.speed,10);
 assert.equal(db.calls.filter(c=>c.kind==='duel_results').length,21);
 assert.equal(db.calls.filter(c=>c.kind==='ghost_run_sessions').length,21);
 assert.equal(db.calls.filter(c=>c.kind==='duels').length,20);
 assert.equal(db.calls.filter(c=>c.kind==='rpc'&&c.ids.length>0).length,20);
 assert.equal(db.calls.filter(c=>c.kind==='rpc'&&c.ids.length===0).length,2);
 assert.equal(db.calls.filter(c=>c.kind==='archived_personal_duel_times').length,2);
 assert.equal(db.calls.filter(c=>c.kind==='auth').length,2);
 assert.equal(s.requests,88);assert.equal(s.requests,db.calls.length);
 assert.ok(db.calls.filter(c=>c.kind==='rpc').every(c=>(c.ids.length===150||c.ids.length===0)&&c.name==='get_duel_history_pairs'));
 assert.ok(db.payloadBytes>0);
 console.log('[complete-statistics-load] 3000 duels + 3000 Ghost, 88 requests (2 live-session checks), '+db.payloadBytes+' synthetic JSON response bytes (data only; no HTTP/auth/compression)');
});
test('over-budget histories never return a misleading complete snapshot',async()=>{
 const db=mock(loadFixture(3750));
 await assert.rejects(read(db),/budget exhausted/);
 assert.equal(db.calls.length,100);
 assert.ok(db.calls.filter(c=>c.kind==='rpc').every(c=>c.ids.length<=150&&c.name==='get_duel_history_pairs'));
 assert.equal(db.calls.filter(c=>c.kind==='auth').length,1);
 console.log('[complete-statistics-load] 3750 duels + 3750 Ghost exceeds budget; 100 requests then explicit failure');
});


test('empty histories are complete only when both live-session checks succeed',async()=>{
 const empty={ownRows:[],ghostRows:[],archiveRows:[]};
 const good=mock(empty);const s=await read(good);
 assert.deepEqual(s.races,[]);assert.deepEqual(s.ghostSessions,[]);
 assert.deepEqual(good.calls.filter(c=>c.kind==='rpc').map(c=>c.ids.length),[0,0]);
 assert.equal(s.requests,7);
 for(const deniedProbe of [1,2]){
  const db=mock({...empty,deniedProbe});
  await assert.rejects(read(db),/Login required/);
  assert.equal(db.calls.filter(c=>c.kind==='rpc').length,deniedProbe);
  if(deniedProbe===1)assert.equal(db.calls.length,2);
 }
 const missing=mock({...empty,missingBatch:true});
 await assert.rejects(read(missing),/require the paired/);
 assert.equal(missing.calls.length,2);
});
test('completed duels with empty, truncated, wrong-owner or inconsistent pairs cannot silently become pending',async()=>{
 for(const badPair of [()=>[],p=>p.slice(0,1),p=>[p[0],p[0]],p=>[p[0],{...p[1],user_id:id(999)}],p=>[{...p[0],time_ms:1},p[1]],p=>[p[0],{...p[1],time_ms:0}]]){
  const db=mock({badPair});await assert.rejects(read(db),/Incomplete or contradictory duel results/);
 }
 const pending=mock({pending:true});const s=await read(pending);
 assert.equal(s.races.filter(r=>!r.archivedPersonal&&r.outcome==='pending').length,151);
 assert.equal(calculateActivityTotals(s.races,s.ghostSessions,currentLocalWeekStart(now),now.getTime()).completedDuels,0);
 assert.deepEqual(pending.calls.filter(c=>c.kind==='rpc').map(c=>c.ids.length),[0,0]);
});

function sqlSnapshot(options={}){
 const own=options.ownRows??rows, ghost=options.ghostRows??ghosts;
 return {ownerId:owner,duels:own,ghosts:ghost,archive:options.archiveRows??archive,
  metadata:own.map(r=>({id:r.duel_id,status:'completed',target_distance_m:50,host_user_id:owner,challenger_user_id:rival,created_at:at})),
  pairs:own.map(r=>({duel_id:r.duel_id,results:[{user_id:owner,time_ms:r.time_ms},{user_id:rival,time_ms:7000}]}))};
}
const decode=(snapshot,includeArchive=true,cap=3000)=>decodeCompleteStatisticsSnapshot(snapshot,owner,includeArchive,now,cap);
test('full SQL snapshot decoder and paginated source share exact canonical consumer output',async()=>{
 for(const fixture of [{},loadFixture(3000)]){
  const db=mock(fixture);
  const {requests,...paged}=await read(db);
  assert.deepEqual(decode(sqlSnapshot(fixture)),paged);
  assert.equal(requests,db.calls.length);
 }
 const legacy=sqlSnapshot({ghostRows:ghosts.map(({max_accel_mps2,...g})=>g),archiveRows:[]});
 const {requests,...paged}=await read(mock({legacy:true}),{includeArchive:false});
 assert.deepEqual(decode(legacy,false),paged);
 const empty=sqlSnapshot({ownRows:[],ghostRows:[],archiveRows:[]});
 assert.deepEqual(decode(empty).races,[]);
 assert.deepEqual(decode(empty).ghostSessions,[]);
});
test('full SQL snapshot rejects malformed owner, rows, archive, metadata and pair envelopes',()=>{
 const bad=[
  s=>{s.ownerId=rival;},
  s=>{s.duels=[{...s.duels[0],user_id:rival}];},
  s=>{s.duels=[s.duels[0],s.duels[0]];},
  s=>{s.duels=[...s.duels].reverse();},
  s=>{s.duels=[{...s.duels[0],created_at:'invalid'}];},
  s=>{s.ghosts=[{...s.ghosts[0],elapsed_ms:0}];},
  s=>{s.ghosts=[{...s.ghosts[0],user_id:rival}];},
  s=>{s.archive=[{...s.archive[0],time_ms:0}];},
  s=>{s.archive=[{...s.archive[0],user_id:rival}];},
  s=>{s.metadata=s.metadata.slice(1);},
  s=>{s.metadata=[{...s.metadata[0],id:id(999)},...s.metadata.slice(1)];},
  s=>{s.pairs=s.pairs.slice(1);},
  s=>{s.pairs=[s.pairs[0],...s.pairs];},
  s=>{s.pairs=[{...s.pairs[0],results:[]},...s.pairs.slice(1)];},
  s=>{s.pairs=[{...s.pairs[0],results:[{user_id:owner,time_ms:1},{user_id:rival,time_ms:7000}]},...s.pairs.slice(1)];}
 ];
 for(const mutate of bad){
  const snapshot=structuredClone(sqlSnapshot());mutate(snapshot);
  assert.throws(()=>decode(snapshot));
 }
 assert.throws(()=>decode(sqlSnapshot(),false),/owned history/);
 assert.throws(()=>decode(sqlSnapshot(),true,150),/owned history/);
 assert.throws(()=>decode(sqlSnapshot(),true,3001),/Invalid complete/);
 const pending=sqlSnapshot();
 pending.metadata=pending.metadata.map(d=>({...d,status:'matched'}));pending.pairs=[];
 assert.ok(decode(pending).races.filter(r=>!r.archivedPersonal).every(r=>!r.completed));
});

 // Run only with actual files exported by the isolated PostgreSQL CI job.
 // The existing paginated transport mock replays those very same rows;
 // independent field-level SQL projection checks run before export.
if(process.env.RUNNIT_SQL_SNAPSHOT_DIR){
 test('actual PostgreSQL JSON snapshots match canonical paginated statistics',async()=>{
  for(const [name,duelCount,ghostCount,archiveCount,includeArchive,legacy] of [
   ['installed',150,151,1,true,false],
   ['legacy',150,151,1,true,true],
   ['opt-out',150,151,0,false,false],
   ['scale',3000,3000,1000,true,false],
   ['erased',0,151,151,true,false]
  ]){
   const raw=readFileSync(join(process.env.RUNNIT_SQL_SNAPSHOT_DIR,name+'.json'),'utf8');
   assert.ok(Buffer.byteLength(raw.trim())<=8388608);
   const payload=JSON.parse(raw);
   assert.equal(payload.ownerId,owner);
   assert.equal(payload.duels.length,duelCount);
   assert.equal(payload.ghosts.length,ghostCount);
   assert.equal(payload.archive.length,archiveCount);
   assert.equal(payload.metadata.length,duelCount);
   assert.equal(payload.pairs.length,duelCount);
   assert.ok(payload.ghosts.every(g=>Object.hasOwn(g,'max_accel_mps2')!==legacy));
   // Choose the observation time after the actual fixture timestamps,
   // so historical runs are eligible irrespective of the CI wall clock.
   const observedAt=new Date(Math.max(...payload.ghosts.map(g=>Date.parse(g.created_at)))+1000);
   const db=mock({ownRows:payload.duels,ghostRows:payload.ghosts,archiveRows:payload.archive,
    metadataRows:payload.metadata,pairRows:payload.pairs,legacy});
   const {requests,...paged}=await read(db,{now:observedAt,includeArchive});
   const snapshot=decodeCompleteStatisticsSnapshot(payload,owner,includeArchive,observedAt);
   assert.deepEqual(snapshot,paged);
   assert.equal(requests,db.calls.length);
   const active=row=>[50,60,100].includes(row.target_distance_m);
   const activeDuels=payload.metadata.filter(active).length;
   const activeGhosts=payload.ghosts.filter(active);
   assert.equal(snapshot.races.length,activeDuels+payload.archive.filter(active).length);
   assert.equal(snapshot.ghostSessions.length,activeGhosts.length);
   if(name==='scale')assert.ok(activeDuels<duelCount);
   const totals=calculateActivityTotals(snapshot.races,snapshot.ghostSessions,currentLocalWeekStart(observedAt),observedAt.getTime());
   assert.equal(totals.completedDuels,activeDuels);
   assert.equal(totals.recordedSessions,activeDuels+activeGhosts.filter(g=>g.run_state==='finished').length);
   console.log('[complete-snapshot-sql-decoder]',name,duelCount+' duels',ghostCount+' Ghosts',archiveCount+' archive',requests+' simulated paged requests',Buffer.byteLength(raw.trim())+' SQL JSON bytes');
  }
 });
}

function stagedRead(db,options={},fetch){
 const transport=fetch??((limits,signal)=>{
  db.calls.push({kind:'snapshot',limits,signal});
  return Promise.resolve(page(sqlSnapshot({archiveRows:limits.includeArchive?archive:[]})));
 });
 return readCompleteStatisticsSnapshot(db,owner,{now,signal:new AbortController().signal,includeArchive:true,...options},transport);
}
test('staged snapshot transport uses shared budget, full projection and live-session checks without paged reads',async()=>{
 for(const includeArchive of [true,false]){
  const db=mock();
  const {requests,...snapshot}=await stagedRead(db,{includeArchive,maxRequests:4});
  assert.equal(requests,4);
  assert.deepEqual(db.calls.map(c=>c.kind),['auth','snapshot','auth','rpc']);
  assert.deepEqual(db.calls[1].limits,{includeArchive,rowCap:3000,byteCap:8388608,compact:false});
  assert.deepEqual(db.calls[3].ids,[]);
  assert.deepEqual(snapshot,decode(sqlSnapshot({archiveRows:includeArchive?archive:[]}),includeArchive));
 }
 const db=mock();
 await assert.rejects(stagedRead(db,{maxRequests:3}),/budget exhausted/);
 assert.equal(db.calls.length,3);
});
test('staged snapshot transport fails closed on server limits, unavailable endpoint, invalid response or revoked identity',async()=>{
 for(const code of ['54000','42501','PGRST202','57014']){
  const db=mock();const error={code,message:'snapshot refused'};
  await assert.rejects(stagedRead(db,{},()=>Promise.resolve({data:null,error})),e=>e===error);
  assert.deepEqual(db.calls.map(c=>c.kind),['auth']);
 }
 const malformed=mock();
 await assert.rejects(stagedRead(malformed,{},()=>Promise.resolve(page({ownerId:rival}))),/account not confirmed/);
 const switched=mock({switchOwner:true});
 await assert.rejects(stagedRead(switched),/account not confirmed/);
 assert.deepEqual(switched.calls.map(c=>c.kind),['auth','snapshot','auth']);
 const revoked=mock({deniedProbe:1});
 await assert.rejects(stagedRead(revoked),/Login required/);
 assert.deepEqual(revoked.calls.map(c=>c.kind),['auth','snapshot','auth','rpc']);
});
test('staged snapshot transport cannot publish after retirement or deadline even when transport ignores abort',async()=>{
 const stopped=new AbortController();const before=mock();stopped.abort();
 await assert.rejects(stagedRead(before,{signal:stopped.signal}),/aborted/);
 assert.equal(before.calls.length,0);
 const controller=new AbortController();const db=mock();
 let lateResolve,childSignal,entered;
 const started=new Promise(resolve=>{entered=resolve;});
 const pending=stagedRead(db,{signal:controller.signal},(_limits,signal)=>{
  childSignal=signal;entered();
  return new Promise(resolve=>{lateResolve=resolve;});
 });
 await started;controller.abort();
 await assert.rejects(pending,/aborted/);
 assert.equal(childSignal.aborted,true);
 lateResolve(page(sqlSnapshot()));
 await Promise.resolve();
 assert.deepEqual(db.calls.map(c=>c.kind),['auth']);
 const stalled=mock();let stalledSignal;
 await assert.rejects(stagedRead(stalled,{timeoutMs:20},(_limits,signal)=>{
  stalledSignal=signal;return new Promise(()=>{});
 }),/deadline/);
 assert.equal(stalledSignal.aborted,true);
 assert.deepEqual(stalled.calls.map(c=>c.kind),['auth']);
});

test('both complete history transports validate retired targets but expose only current sprints',async()=>{
 const raw=structuredClone(sqlSnapshot());
 raw.metadata.at(-1).target_distance_m=75;
 raw.archive[0].target_distance_m=75;
 raw.ghosts[0].target_distance_m=75;
 raw.ghosts[0].max_speed_mps=12;
 const snapshot=decode(raw);
 const db=mock({ownRows:raw.duels,ghostRows:raw.ghosts,archiveRows:raw.archive,metadataRows:raw.metadata,pairRows:raw.pairs});
 const {requests,...paged}=await read(db);
 assert.deepEqual(snapshot,paged);
 assert.equal(snapshot.races.length,150);
 assert.equal(snapshot.ghostSessions.length,150);
 assert.equal(snapshot.performance.speed,5);
 assert.equal(raw.metadata.at(-1).target_distance_m,75);
 raw.pairs.at(-1).results=[];
 assert.throws(()=>decode(raw));
});
