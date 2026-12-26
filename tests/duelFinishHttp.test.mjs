import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkDuelFinishes,checkWithdrawnHistory} from '../scripts/qa-duel-finish-http.mjs';
import {checkTrainingProfiles} from '../scripts/qa-training-profile-http.mjs';

const id=crypto.randomUUID(),runner=n=>'runner-'+n;
const archive='30000000-0000-4000-8000-000000000075';
const cases=[
  {id:crypto.randomUUID(),distance:50,times:[7510,7500],meters:[50.4,50.2]},
  {id,distance:60,times:[9001,9002],meters:[61.4,60.3]},
  {id:crypto.randomUUID(),distance:100,times:[14010,14020],meters:[100.4,100.2]}
];
const all=[...cases,{id:archive,distance:75,times:[12581,12582],meters:[75.25,75.5]}];
async function probe(change){
  const log=[];
  async function call(path,token,client,body,signal){
    const {pathname,searchParams:q}=new URL(path,'http://fixture.invalid');
    if(pathname==='/duels'&&q.get('select')==='id'){
      const distance=Number(q.get('target_distance_m').slice(3));
      const response={status:200,data:[{id:cases.find(r=>r.distance===distance).id}]};
      change?.({distance,fields:'id'},response);
      return response;
    }
    const race=body?.p_duel_id??q.get('id')?.slice(3);
    const {distance,times,meters}=all.find(r=>r.id===race);
    const entry={pathname,race,token,client,fields:q.get('select')};
    log.push(entry);
    let response;
    if(pathname==='/duels'){
      assert.equal(body,undefined);
      assert.ok(['a','b'].includes(token));
      response={status:200,data:[{id:race,status:'completed',host_user_id:runner(71),challenger_user_id:runner(72),
        target_distance_m:distance,start_at:'2026-12-23T12:00:00Z'}]};
    }else{
      assert.equal(pathname,'/rpc/get_duel_results');
      assert.deepEqual(body,{p_duel_id:race});
      assert.ok(signal instanceof AbortSignal);
      const data=times.map((time_ms,i)=>({user_id:runner(71+i),time_ms,distance_m:meters[i],
        metrics_json:token===['a','b'][i]?{steps:52}:null})).reverse();
      response=token===undefined?{status:401,data:{code:'42501'}}:{status:200,data:token==='stale'?[]:data};
    }
    change?.(entry,response);
    return response;
  }
  const result=await checkDuelFinishes({call,check:assert.ok,modern:'new',legacy:'951',runner,a:'a',b:'b',stale:'stale'});
  assert.deepEqual(result,cases);
  return log;
}

test('both runners recover all three sprint finishes and the archived 951 result through the app projections and read-only RPC',async()=>{
  const log=await probe();
  const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
  const finish=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
  for(const {id:race,distance} of all){
    const requests=log.filter(r=>r.race===race);
    assert.deepEqual(requests.filter(r=>!r.fields).map(r=>r.token),['a','b','stale',undefined]);
    for(const owner of ['a','b']){
      const reads=requests.filter(r=>r.token===owner&&r.fields);
      const legacy=race===archive||(distance===50&&owner==='a')||(distance===100&&owner==='b');
      assert.deepEqual(reads.map(r=>r.client),[legacy?'951':'new','new','new']);
      assert.ok(map.replaceAll(', ',',').includes(".select('"+reads[1].fields+"')"));
      assert.ok(finish.replaceAll(', ',',').includes(".select('"+reads[2].fields+"')"));
    }
  }
});

test('HTTP finish verification rejects changed starts, rounded times and disclosed peer measurements',async()=>{
  await assert.rejects(probe((req,res)=>{
    if(req.race===archive&&req.client==='951')res.data[0].start_at='2026-12-23T12:00:01Z';
  }),/restored start/);
  for(const patch of [{time_ms:9001},{metrics_json:{steps:12}},{distance_m:60}]){
    await assert.rejects(probe((req,res)=>{
      if(req.race===id&&!req.fields&&req.token==='a')Object.assign(res.data[0],patch);
    }),/measurements and opponent privacy/);
  }
});

test('missing session and guest checks reject leaked results and unrelated transport failures',async()=>{
  await assert.rejects(probe((req,res)=>{if(req.token==='stale')res.data=[{}];}),/inactive session/);
  await assert.rejects(probe((req,res)=>{if(!req.token&&!req.fields)res.status=503;}),/guest result/);
});

test('duplicate race IDs, missing finishes and swapped winners block distance verification',async()=>{
  for(const rows of [[],[{id}],[{id},{id:cases[2].id}]]){
    await assert.rejects(probe((req,res)=>{
      if(req.distance===100)res.data=rows;
    }),/one distinct finished 100 m/);
  }
  for(const race of [cases[0],cases[2]]){
    await assert.rejects(probe((req,res)=>{
      if(req.race===race.id&&!req.fields&&req.token==='b'){
        const [first,second]=res.data;
        [first.time_ms,second.time_ms]=[second.time_ms,first.time_ms];
      }
    }),/measurements and opponent privacy/);
  }
});

test('reopened histories join by duel ID even when individual results and batches arrive in different orders',async()=>{
  async function reopen(swap){
    const stamp='2025-01-02T08:30:00Z';
    async function call(path,token,client,body){
      const lane=token==='a'?0:1,owner=runner(71+lane);
      const results=r=>r.times.map((time_ms,i)=>({user_id:runner(71+i),time_ms})).reverse();
      let data;
      if(path.startsWith('/duel_results?')){
        assert.match(path,/duels.target_distance_m=in\.\(50,60,100\)/);
        data=token!=='stale'&&path.includes('user_id=eq.'+owner)?cases.map(r=>({
          duel_id:r.id,user_id:owner,time_ms:r.times[lane],created_at:stamp,duels:{target_distance_m:r.distance}
        })).reverse():[];
      }else if(path.startsWith('/duels?')){
        data=cases.map(r=>({id:r.id,status:'completed',created_at:stamp,target_distance_m:r.distance,
          host_user_id:runner(71),challenger_user_id:runner(72)}));
      }else if(path==='/rpc/get_duel_results'){
        data=results(cases.find(r=>r.id===body.p_duel_id));
      }else{
        assert.equal(path,'/rpc/get_duel_history_pairs');
        assert.deepEqual(body.p_duel_ids,cases.map(r=>r.id));
        data=cases.map(r=>({duel_id:r.id,results:results(r)})).reverse();
        if(swap)[data[0].results,data[2].results]=[data[2].results,data[0].results];
      }
      return {status:200,data};
    }
    return checkWithdrawnHistory({call,check:assert.ok,modern:'new',runner,a:'a',b:'b',stale:'stale',sprints:cases});
  }
  const personalRaces=await reopen(false);
  for(const [lane,races] of [...personalRaces.values()].entries()){
    assert.equal(races.length,3);
    for(const r of cases)assert.equal(races.find(it=>it.id===r.id).timeMs,r.times[lane]);
  }
  await assert.rejects(reopen(true),/private sprint totals/);
});

test('951 training fallback joins the owner history only for an exact missing acceleration column',async()=>{
  const stamp=new Date(Date.now()-60000).toISOString();
  const stored=[50,60,60,75,100].map((distance,i)=>({
    id:crypto.randomUUID(),distance,elapsed:[8100,9001,9700,12340,16100][i]
  }));
  const personalRaces=new Map([0,1].map(lane=>[runner(71+lane),cases.map(r=>({
    id:r.id,distanceM:r.distance,timeMs:r.times[lane],opponentUserId:runner(72-lane),
    opponentTimeMs:r.times[1-lane],completed:true,occurredAt:stamp,
    outcome:r.times[lane]<r.times[1-lane]?'won':'lost'
  }))]));
  const rows=stored.filter(r=>r.distance!==75).map(r=>({
    id:r.id,user_id:runner(71),created_at:stamp,target_distance_m:r.distance,run_state:'finished',
    elapsed_ms:r.elapsed,observed_distance_m:r.distance,steps_count:30,motion_permission:'granted',
    motion_samples:100,motion_gaps:0,max_speed_mps:8,interrupted:false
  }));
  async function run(change){
    const calls=[];
    async function call(path,token,client,body){
      assert.equal(body,undefined);
      assert.equal(client,'new');
      const {pathname,searchParams:q}=new URL(path,'http://fixture.invalid');
      assert.equal(pathname,'/ghost_run_sessions');
      assert.equal(q.get('target_distance_m'),'in.(50,60,100)');
      assert.equal(q.get('order'),'created_at.desc,id.desc');
      assert.equal(q.get('limit'),'150');
      calls.push(token);
      const response=q.get('select').includes('max_accel_mps2')?
        {status:400,data:{code:'42703',message:'column ghost_run_sessions.max_accel_mps2 does not exist'}}:
        {status:200,data:token==='a'&&q.get('user_id')==='eq.'+runner(71)?structuredClone(rows):[]};
      change?.(token,response);
      return response;
    }
    await checkTrainingProfiles({call,check:assert.ok,modern:'new',runner,a:'a',b:'b',stale:'stale',stored,personalRaces});
    assert.deepEqual(calls,['a','a','b','b','b',undefined,'stale']);
  }
  await run();
  await assert.rejects(run((_,r)=>{if(r.status===400)r.data.message='column ghost_run_sessions.user_id missing';}),/optional training column/);
  await assert.rejects(run((_,r)=>{if(r.data.length)r.data[1].user_id=runner(72);}),/filtered training history/);
  await assert.rejects(run((t,r)=>{if(t==='stale')r.data=rows;}),/private training history denied/);
});
