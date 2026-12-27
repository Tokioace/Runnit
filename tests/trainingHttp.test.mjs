import test from 'node:test';
import assert from 'node:assert/strict';
import {checkTrainingReceipts} from '../scripts/qa-training-http.mjs';

const owner=crypto.randomUUID();
const rows=[50,60,100].map(distance=>({
  id:crypto.randomUUID(),user_id:owner,target_distance_m:distance,run_state:'finished',
  elapsed_ms:distance*160+100,observed_distance_m:distance+0.12,steps_count:distance*0.6,
  gps_accepted:12,gps_rejected:0,motion_samples:100,motion_gaps:0,max_speed_mps:8.123456789012345,
  motion_permission:'granted',interrupted:false,source:'ios-web-beta',
}));

async function probe(change){
  const before=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const log=[];
  const call=(path,token,client,body,signal)=>{
    const {pathname,searchParams:q}=new URL(path,'http://fixture.invalid');
    const row=rows.find(row=>q.get('id')==='eq.'+row.id);
    log.push({pathname,owner:q.get('user_id'),fields:q.get('select'),id:row?.id,token,client,body,signal});
    if(token==='a'&&client==='new')return {status:200,data:[{...row}]};
    if(token===undefined)return {status:401,data:{code:'42501'}};
    return {status:200,data:[]};
  };
  try{
    await checkTrainingReceipts({check:assert.ok,rows,modern:'new',legacy:'old',a:'a',b:'b',stale:'stale',
      call:async(...args)=>{
        const reply=call(...args);
        return change?.(reply,log.at(-1))??reply;
      }});
    return log;
  }finally{
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis,'localStorage'),before);
  }
}

test('recovery checks each exact ID and all attempted fields without further writes',async()=>{
  const log=await probe();
  assert.equal(log.length,13);
  for(const entry of log){
    assert.equal(entry.pathname,'/ghost_run_sessions');
    assert.equal(entry.owner,'eq.'+owner);
    assert.deepEqual(entry.fields.split(',').sort(),Object.keys(rows[0]).sort());
    assert.equal(entry.body,undefined);
    assert.ok(rows.some(row=>row.id===entry.id));
  }
  assert.equal(log.filter(entry=>entry.signal instanceof AbortSignal).length,3);
  assert.equal(log.filter(entry=>entry.client==='old')[0].id,rows[1].id);
});

test('server fixture fails if timings match but an individual measurement changed',async()=>{
  await assert.rejects(probe((reply,entry)=>{
    if(entry.id===rows[1].id&&entry.signal)reply.data[0].gps_rejected++;
  }),/full summaries recovered/);
});

test('server fixture rejects ambiguous access errors, a foreign row or a legacy 60 m leak',async()=>{
  await assert.rejects(probe((_,entry)=>entry.token==='stale'?{status:403,data:{code:'other'}}:undefined),/private receipt/);
  await assert.rejects(probe((_,entry)=>entry.token==='b'?{status:200,data:[rows[0]]}:undefined),/private receipt/);
  await assert.rejects(probe((_,entry)=>entry.client==='old'?{status:200,data:[rows[1]]}:undefined),/60 m receipt/);
});
