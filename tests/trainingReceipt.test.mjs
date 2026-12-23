import test from 'node:test';
import { watchTrainingReceipts } from '../src/lib/trainingRecovery.ts';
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

function fixture(t,online=true){
  storage(t);
  const win=Object.assign(new EventTarget(),{navigator:{onLine:online}});
  const doc=Object.assign(new EventTarget(),{visibilityState:'visible'});
  const reads=[],reports=[];
  const confirmed=Promise.withResolvers();
  function watch(user,session){
    const observer=watchTrainingReceipts(user,session.signal,(item,signal)=>{
      const {promise,resolve}=Promise.withResolvers();
      reads.push({item,signal,reply:(data,status=200,error=null)=>resolve({status,error,data})});
      return promise;
    },report=>{
      reports.push(report);
      if(report.confirmed.length)confirmed.resolve(report);
    },win,doc);
    t.after(()=>observer?.close());
    return observer;
  }
  return {watch,reads,reports,confirmed:confirmed.promise,
    fire:name=>win.dispatchEvent(new Event(name)),
    connect:value=>{
      win.navigator.onLine=value;
      win.dispatchEvent(new Event(value?'online':'offline'));
    },
    visible:value=>{
      doc.visibilityState=value?'visible':'hidden';
      doc.dispatchEvent(new Event('visibilitychange'));
    }};
}

const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('a late response cannot clear the reminder during a switch or leak it to another account',{timeout:3000},async t=>{
  const {watch,reads,reports,confirmed,fire}=fixture(t);
  const row=run();
  await rememberTrainingReceipt(row,current);
  const first=new AbortController();
  const old=watch(owner,first);
  assert.equal(reads.length,1);
  old.refresh();
  first.abort();
  assert.ok(reads[0].signal.aborted);
  assert.equal(watch(other,new AbortController()),undefined);
  reads[0].reply(row);
  fire('online');
  await tick();
  assert.equal(reads.length,1);
  assert.equal(reports.length,1);
  assert.equal(trainingReceipts(owner)[0].id,row.id);
  watch(owner,new AbortController());
  reads[1].reply(row);
  assert.deepEqual((await confirmed).confirmed,[{distance:60,elapsedMs:7215}]);
  assert.equal(trainingReceipts(owner).length,0);
});

test('returning online rechecks a single time, only in the foreground',{timeout:3000},async t=>{
  const {watch,reads,reports,connect,confirmed,visible,fire}=fixture(t,false);
  const row=run(100);
  await rememberTrainingReceipt(row,current);
  watch(owner,new AbortController());
  assert.equal(reports.at(-1).offline,true);
  visible(false);
  connect(true);
  assert.equal(reads.length,0);
  visible(true);
  assert.equal(reads.length,1);
  connect(false);
  assert.equal(reads[0].signal.aborted,true);
  reads[0].reply(row);
  await tick();
  assert.equal(trainingReceipts(owner).length,1);
  connect(true);
  assert.equal(reads.length,2);
  fire('pagehide');
  fire('focus');
  fire('online');
  reads[1].reply(row);
  await tick();
  assert.equal(reads.length,2);
  assert.equal(trainingReceipts(owner).length,1);
  fire('pageshow');
  assert.equal(reads.length,3);
  reads[2].reply(row);
  assert.equal((await confirmed).remaining,0);
  fire('online');
  assert.equal(reads.length,3);
  assert.equal(trainingReceipts(owner).length,0);
});

test('a reconnect burst queues only one fresh read for the still unresolved run',{timeout:3000},async t=>{
  const {watch,reads,fire,confirmed}=fixture(t);
  const first=run(50),second=run(100);
  for(const row of [first,second])await rememberTrainingReceipt(row,current);
  watch(owner,new AbortController());
  for(let i=0;i<5;i++)fire('online');
  assert.equal(reads.length,2);
  reads.find(r=>r.item.id===first.id).reply(first);
  reads.find(r=>r.item.id===second.id).reply(second,503);
  assert.equal((await confirmed).remaining,1);
  await tick();
  assert.equal(reads.length,3);
  assert.equal(reads[2].item.id,second.id);
  reads[2].reply(second,200,{message:'failure'});
  await tick();
  assert.equal(trainingReceipts(owner)[0].id,second.id);
});
