import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkDuelFinishes} from '../scripts/qa-duel-finish-http.mjs';

const id=crypto.randomUUID(),runner=n=>'runner-'+n;
const archive='30000000-0000-4000-8000-000000000075';
async function probe(change){
  const log=[];
  async function call(path,token,client,body,signal){
    const {pathname,searchParams:q}=new URL(path,'http://fixture.invalid');
    if(pathname==='/duels'&&q.get('select')==='id')return {status:200,data:[{id}]};
    const race=body?.p_duel_id??q.get('id')?.slice(3);
    assert.ok([id,archive].includes(race));
    const modern=race===id;
    const entry={pathname,race,token,client,fields:q.get('select')};
    log.push(entry);
    let response;
    if(pathname==='/duels'){
      assert.equal(body,undefined);
      assert.ok(['a','b'].includes(token));
      response={status:200,data:[{id:race,status:'completed',host_user_id:runner(71),challenger_user_id:runner(72),
        target_distance_m:modern?60:75,start_at:'2026-12-23T12:00:00Z'}]};
    }else{
      assert.equal(pathname,'/rpc/get_duel_results');
      assert.deepEqual(body,{p_duel_id:race});
      assert.ok(signal instanceof AbortSignal);
      const times=modern?[9001,9002]:[12581,12582],meters=modern?[61.4,60.3]:[75.25,75.5];
      const data=times.map((time_ms,i)=>({user_id:runner(71+i),time_ms,distance_m:meters[i],
        metrics_json:token===['a','b'][i]?{steps:52}:null})).reverse();
      response=token===undefined?{status:401,data:{code:'42501'}}:{status:200,data:token==='stale'?[]:data};
    }
    change?.(entry,response);
    return response;
  }
  const result=await checkDuelFinishes({call,check:assert.ok,modern:'new',legacy:'951',runner,a:'a',b:'b',stale:'stale'});
  assert.equal(result,id);
  return log;
}

test('both runners recover the 951 and 60 m finishes through the app projections and read-only RPC',async()=>{
  const log=await probe();
  const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
  const finish=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
  for(const race of [id,archive]){
    const requests=log.filter(r=>r.race===race);
    assert.deepEqual(requests.filter(r=>!r.fields).map(r=>r.token),['a','b','stale',undefined]);
    for(const owner of ['a','b']){
      const reads=requests.filter(r=>r.token===owner&&r.fields);
      assert.deepEqual(reads.map(r=>r.client),[race===archive?'951':'new','new','new']);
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
  await assert.rejects(probe((req,res)=>{if(!req.token)res.status=503;}),/guest result/);
});
