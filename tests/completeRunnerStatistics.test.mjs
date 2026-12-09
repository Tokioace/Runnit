import test from 'node:test';
import assert from 'node:assert/strict';
import {readCompleteRunnerStatistics} from '../src/db/readCompleteRunnerStatistics.ts';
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
 const calls=[], pageCount={};let authCount=0;
 const db={calls,auth:{getUser:async()=>{calls.push({kind:'auth'});authCount++;
  return {data:{user:{id:options.switchOwner&&authCount===2?rival:owner}},error:null};}},
  from(table){
   const c={kind:table,filters:[]}; calls.push(c);
   const q={select(v){c.columns=v;return q;},eq(k,v){c.filters.push([k,v]);return q;},or(v){c.or=v;return q;},order(){return q;},limit(n){c.limit=n;return q;},in(k,ids){c.ids=ids;return q;},
    abortSignal(signal){
      c.signal=signal;
      if(table==='duels')return Promise.resolve(page(c.ids.slice(0,options.truncated?1:c.ids.length).map(x=>({id:x,status:'completed',target_distance_m:50,host_user_id:owner,challenger_user_id:rival,created_at:at}))));
      if(table==='ghost_run_sessions'&&c.columns.includes('max_accel_mps2')){
       if(options.legacy)return Promise.resolve(missing);
       if(options.denied)return Promise.resolve({status:403,error:{code:'42501',message:'denied'},data:null});
      }
      const all=table==='duel_results'?rows:table==='ghost_run_sessions'?ghosts:archive;
      const n=pageCount[table]??0;pageCount[table]=n+1;
      const result=all.slice(n*c.limit,(n+1)*c.limit);
      return Promise.resolve(page(table==='ghost_run_sessions'&&options.legacy?result.map(({max_accel_mps2,...g})=>g):result));
    }};
   return q;
  },rpc(name,args){calls.push({kind:'rpc',name,ids:args.p_duel_ids});return {abortSignal:()=>{
    if(options.missingBatch)return Promise.resolve({status:404,error:{code:'PGRST202',message:'Could not find the function public.get_duel_history_pairs(p_duel_ids) in the schema cache'},data:null});
    return Promise.resolve(page(args.p_duel_ids.map(duel_id=>({duel_id,results:[{user_id:owner,time_ms:rows.find(r=>r.duel_id===duel_id).time_ms},{user_id:rival,time_ms:7000}]}))));
   }};}};
 return db;
}
const read=(db,patch={})=>readCompleteRunnerStatistics(db,owner,{now,signal:new AbortController().signal,includeArchive:true,...patch});
test('complete source crosses 150 rows, reuses batch RPC and canonical statistics including older bests',async()=>{
 const db=mock();const s=await read(db);
 assert.equal(s.ownerId,owner);assert.equal(s.races.length,152);assert.equal(s.ghostSessions.length,151);
 assert.equal(s.totals.completedDuels,151);assert.equal(s.totals.wins,1);assert.equal(s.totals.losses,150);
 assert.equal(s.totals.weeklySessions,302);assert.equal(s.totals.weeklySteps,6795);
 assert.equal(s.totals.best50Ms,5000);assert.equal(s.totals.weeklyDistanceM,15100);
 assert.equal(s.overview.ghostTrainings,151);assert.equal(s.performance.speed,10);assert.equal(s.performance.acceleration,3);
 assert.equal(s.medals.find(m=>m.id==='first-win').earned,true);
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
