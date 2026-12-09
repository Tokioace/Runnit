import test from 'node:test';
import assert from 'node:assert/strict';
import {readCompleteRunnerStatistics} from '../src/db/readCompleteRunnerStatistics.ts';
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
 const calls=[], pageCount={};let authCount=0,payloadBytes=0;
 const ownRows=options.ownRows??rows, ghostRows=options.ghostRows??ghosts;
 const byId=new Map(ownRows.map(row=>[row.duel_id,row]));
 const reply=data=>{payloadBytes+=Buffer.byteLength(JSON.stringify(data));return page(data);};
 const db={calls,get payloadBytes(){return payloadBytes;},auth:{getUser:async()=>{calls.push({kind:'auth'});authCount++;
  return {data:{user:{id:options.switchOwner&&authCount===2?rival:owner}},error:null};}},
  from(table){
   const c={kind:table,filters:[]}; calls.push(c);
   const q={select(v){c.columns=v;return q;},eq(k,v){c.filters.push([k,v]);return q;},or(v){c.or=v;return q;},order(){return q;},limit(n){c.limit=n;return q;},in(k,ids){c.ids=ids;return q;},
    abortSignal(signal){
      c.signal=signal;
      if(table==='duels')return Promise.resolve(reply(c.ids.slice(0,options.truncated?1:c.ids.length).map(x=>({id:x,status:'completed',target_distance_m:50,host_user_id:owner,challenger_user_id:rival,created_at:at}))));
      if(table==='ghost_run_sessions'&&c.columns.includes('max_accel_mps2')){
       if(options.legacy)return Promise.resolve(missing);
       if(options.denied)return Promise.resolve({status:403,error:{code:'42501',message:'denied'},data:null});
      }
      const all=table==='duel_results'?ownRows:table==='ghost_run_sessions'?ghostRows:archive;
      const n=pageCount[table]??0;pageCount[table]=n+1;
      const result=all.slice(n*c.limit,(n+1)*c.limit);
      return Promise.resolve(reply(table==='ghost_run_sessions'&&options.legacy?result.map(({max_accel_mps2,...g})=>g):result));
    }};
   return q;
  },rpc(name,args){calls.push({kind:'rpc',name,ids:args.p_duel_ids});return {abortSignal:()=>{
    if(options.missingBatch)return Promise.resolve({status:404,error:{code:'PGRST202',message:'Could not find the function public.get_duel_history_pairs(p_duel_ids) in the schema cache'},data:null});
    return Promise.resolve(reply(args.p_duel_ids.map(duel_id=>({duel_id,results:[{user_id:owner,time_ms:byId.get(duel_id).time_ms},{user_id:rival,time_ms:7000}]}))));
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
 assert.deepEqual(db.calls.filter(c=>c.kind==='rpc').map(c=>c.ids.length),[150,1]);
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
 assert.ok(!db.calls.some(c=>c.kind==='rpc'));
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
 assert.equal(db.calls.filter(c=>c.kind==='rpc').length,20);
 assert.equal(db.calls.filter(c=>c.kind==='archived_personal_duel_times').length,2);
 assert.equal(db.calls.filter(c=>c.kind==='auth').length,2);
 assert.equal(s.requests,86);assert.equal(s.requests,db.calls.length);
 assert.ok(db.calls.filter(c=>c.kind==='rpc').every(c=>c.ids.length===150&&c.name==='get_duel_history_pairs'));
 assert.ok(db.payloadBytes>0);
 console.log('[complete-statistics-load] 3000 duels + 3000 Ghost, 86 requests, '+db.payloadBytes+' synthetic JSON response bytes (data only; no HTTP/auth/compression)');
});
test('over-budget histories never return a misleading complete snapshot',async()=>{
 const db=mock(loadFixture(3750));
 await assert.rejects(read(db),/budget exhausted/);
 assert.equal(db.calls.length,100);
 assert.ok(db.calls.filter(c=>c.kind==='rpc').every(c=>c.ids.length<=150&&c.name==='get_duel_history_pairs'));
 assert.equal(db.calls.filter(c=>c.kind==='auth').length,1);
 console.log('[complete-statistics-load] 3750 duels + 3750 Ghost exceeds budget; 100 requests then explicit failure');
});
