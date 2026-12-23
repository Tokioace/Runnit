import test from 'node:test';
import assert from 'node:assert/strict';
import {
  forgetTrainingReceipt, matchTrainingReceipt, rememberTrainingReceipt, trainingColumns, trainingReceipts,
} from '../src/lib/trainingReceipt.ts';

const owner=crypto.randomUUID(), other=crypto.randomUUID();
const current=()=>true;
const run=(distance=60)=>({
  id:crypto.randomUUID(),user_id:owner,target_distance_m:distance,run_state:'finished',elapsed_ms:7215,
  observed_distance_m:distance,steps_count:38,gps_accepted:10,gps_rejected:2,motion_samples:410,motion_gaps:0,
  max_speed_mps:9.123456,motion_permission:'granted',interrupted:false,source:'ios-web-beta',max_accel_mps2:4.25,
});

function storage(t){
  const before=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const data=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k),
  }});
  t.after(()=>{
    if(before)Object.defineProperty(globalThis,'localStorage',before);
    else delete globalThis.localStorage;
  });
  return data;
}

for(const distance of [50,60,100]){
  test('exact receipt only, '+distance+' m, with or without optional acceleration',async t=>{
    const data=storage(t);
    for(const acceleration of [true,false]){
      const row=run(distance);
      if(!acceleration)delete row.max_accel_mps2;
      assert.deepEqual(trainingColumns(acceleration).split(',').sort(),Object.keys(row).sort());
      await rememberTrainingReceipt(row,current);
      const [item]=trainingReceipts(owner);
      assert.equal(item.acceleration,acceleration);
      assert.deepEqual(Object.keys(item).sort(),['acceleration','at','digest','id']);
      const raw=[...data.values()][0];
      assert.doesNotMatch(raw,/elapsed_ms|max_speed|9\.123456|granted|finished|ios-web-beta/);
      assert.equal(await matchTrainingReceipt(owner,item,Object.fromEntries(Object.entries(row).reverse())),true);
      assert.equal(await matchTrainingReceipt(other,item,row),false);
      assert.equal(await matchTrainingReceipt(other,item,{...row,user_id:other}),false);
      for(const field of Object.keys(row)){
        const partial={...row};
        delete partial[field];
        assert.equal(await matchTrainingReceipt(owner,item,partial),false,field);
        const value=row[field];
        const changed=typeof value==='number'?value+1:typeof value==='boolean'?!value:value+'x';
        assert.equal(await matchTrainingReceipt(owner,item,{...row,[field]:changed}),false,field);
      }
      forgetTrainingReceipt(owner,row.id);
      assert.equal(data.size,0);
    }
  });
}

test('storage is capped per account and expires on access after 24 hours',async t=>{
  const data=storage(t);
  const rows=Array.from({length:4},()=>run());
  for(const row of rows)await rememberTrainingReceipt(row,current);
  await rememberTrainingReceipt({...rows[0],user_id:other},current);
  const items=trainingReceipts(owner);
  assert.deepEqual(items.map(item=>item.id),rows.slice(1).reverse().map(row=>row.id));
  forgetTrainingReceipt(other,items[0].id);
  assert.deepEqual(trainingReceipts(owner,items[0].at+86400000),[]);
  assert.equal(data.size,1);
  assert.equal(trainingReceipts(other)[0].id,rows[0].id);
});

test('no retired account, abandoned, historic or incomplete run gets a receipt',async t=>{
  const data=storage(t);
  for(const override of [{user_id:''},{id:'invalid'},{run_state:'stopped'},{target_distance_m:75},
    {interrupted:true},{elapsed_ms:null},{steps_count:undefined},{max_speed_mps:NaN}]){
    await rememberTrainingReceipt({...run(),...override},current);
  }
  let live=true;
  const pending=rememberTrainingReceipt(run(),()=>live);
  live=false;
  await pending;
  assert.equal(data.size,0);
});

test('unreadable storage and failed writes leave earlier receipts alone',async t=>{
  const data=storage(t);
  await rememberTrainingReceipt(run(),current);
  const original=[...data];
  const get=localStorage.getItem;
  localStorage.getItem=()=>{throw Error('disabled')};
  assert.deepEqual(trainingReceipts(owner),[]);
  await rememberTrainingReceipt(run(),current);
  localStorage.getItem=get;
  localStorage.setItem=()=>{throw Error('quota')};
  await rememberTrainingReceipt(run(),current);
  assert.deepEqual([...data],original);
  data.set(original[0][0],'[{"id":"invalid"}]');
  assert.deepEqual(trainingReceipts(owner),[]);
});
