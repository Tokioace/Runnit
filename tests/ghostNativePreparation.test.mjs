import test from 'node:test';
import assert from 'node:assert/strict';
import {createGhostNativePreparation} from '../src/lib/ghostNativePreparation.ts';
test('retired native start is stopped and never published',async()=>{
 let resolve;
 const stopped=[];
 const owner=createGhostNativePreparation({start:()=>new Promise(r=>{resolve=r}),stop:async id=>{stopped.push(id);}});
 const first=owner.prepare();
 await Promise.resolve();
 owner.close();
 assert.equal(await owner.prepare(),null);
 resolve({runId:'old'});
 assert.equal(await first,null);
 assert.equal(owner.current(),null);
 assert.deepEqual(stopped,['old']);
});
test('active native preparation is reused and closed once',async()=>{
 let starts=0; const stopped=[];
 const owner=createGhostNativePreparation({start:async()=>{starts++;return {runId:'new'};},stop:async id=>{stopped.push(id);}});
 assert.equal((await owner.prepare()).runId,'new');
 assert.equal((await owner.prepare()).runId,'new');
 owner.close();owner.close();
 await Promise.resolve();
 assert.equal(starts,1);
 assert.deepEqual(stopped,['new']);
 assert.equal(owner.current(),null);
});
test('permission and bridge failure do not create active ownership',async()=>{
 const owner=createGhostNativePreparation({start:async()=> 'permission-requested',stop:async()=>{throw Error('unexpected');}});
 assert.equal(await owner.prepare(),null);
 assert.equal(owner.current(),null);
 const failed=createGhostNativePreparation({start:async()=>{throw Error('bridge');},stop:async()=>{}});
 assert.equal(await failed.prepare(),null);
});

test('GO arms prepared run once and rejects retired response',async()=>{
 let resolve;let calls=0;const stopped=[];
 const owner=createGhostNativePreparation({start:async()=>({runId:'a'}),arm:(id,target)=>{calls++;assert.equal(id,'a');assert.equal(target,60);return new Promise(r=>{resolve=r});},stop:async id=>{stopped.push(id);}});
 await owner.prepare();
 const armed=owner.arm(60);
 assert.equal(await owner.arm(60),null);
 owner.close();
 resolve({runId:'a',status:'running',sprint:{targetM:60,invalid:false,finishMs:null}});
 assert.equal(await armed,null);
 assert.equal(owner.current(),null);
 assert.equal(calls,1);
 assert.deepEqual(stopped,['a']);
});
test('GO never waits for a pending native start',async()=>{
 let resolve;let calls=0;const stopped=[];
 const owner=createGhostNativePreparation({start:()=>new Promise(r=>{resolve=r}),arm:async()=>{calls++;},stop:async id=>{stopped.push(id);}});
 const pending=owner.prepare();await Promise.resolve();
 assert.equal(await owner.arm(50),null);
 resolve({runId:'late'});
 assert.equal(await pending,null);
 assert.equal(calls,0);
 assert.deepEqual(stopped,['late']);
});

test('native reads are single flight and retired responses cannot revive a run',async()=>{
 const armed={runId:'a',status:'running',elapsedMs:100,sprint:{targetM:50,invalid:false,finishMs:null}};
 let resolve;let calls=0;
 const owner=createGhostNativePreparation({start:async()=>({runId:'a'}),arm:async()=>armed,read:()=>{calls++;return new Promise(r=>{resolve=r});},stop:async()=>{}});
 await owner.prepare();await owner.arm(50);
 const pending=owner.read();
 assert.equal(await owner.read(),null);
 owner.close();resolve({...armed,elapsedMs:200});
 assert.equal(await pending,null);assert.equal(owner.current(),null);assert.equal(calls,1);
});
test('native snapshot updates only matching armed run and rejects backwards elapsed time',async()=>{
 const armed={runId:'a',status:'running',elapsedMs:100,sprint:{targetM:60,invalid:false,finishMs:null}};
 let next={...armed,elapsedMs:200,experimentalFusion:{distanceM:5,speedMps:3}};
 const owner=createGhostNativePreparation({start:async()=>({runId:'a'}),arm:async()=>armed,read:async()=>next,stop:async()=>{}});
 await owner.prepare();assert.equal(await owner.read(),null);await owner.arm(60);
 assert.equal((await owner.read()).experimentalFusion.distanceM,5);
 next={...armed,elapsedMs:150};assert.equal(await owner.read(),null);assert.equal(owner.current(),null);
});

test('finish retains matching terminal native report and retires ownership',async()=>{
 const armed={runId:'a',status:'running',elapsedMs:100,sprint:{targetM:50,invalid:false,finishMs:null}};
 const terminal={...armed,status:'stopped',elapsedMs:200,motionAnalysis:{candidates:12}};
 const owner=createGhostNativePreparation({start:async()=>({runId:'a'}),arm:async()=>armed,stop:async()=>terminal});
 await owner.prepare();await owner.arm(50);
 const result=owner.finish();owner.close();
 assert.equal(owner.current(),null);assert.deepEqual(await result.settled,terminal);
});
test('finish falls back to last snapshot if native stop fails',async()=>{
 const armed={runId:'a',status:'running',elapsedMs:100,sprint:{targetM:100,invalid:false,finishMs:null}};
 const owner=createGhostNativePreparation({start:async()=>({runId:'a'}),arm:async()=>armed,stop:async()=>{throw Error('stop');}});
 await owner.prepare();await owner.arm(100);
 assert.deepEqual(await owner.finish().settled,armed);assert.equal(owner.current(),null);
});

test('closing before deferred preparation dispatch never starts native sensors',async()=>{
 let starts=0;
 const owner=createGhostNativePreparation({start:async()=>{starts++;return {runId:'a'};},stop:async()=>{}});
 const pending=owner.prepare();owner.close();
 assert.equal(await pending,null);assert.equal(starts,0);
});
test('new preparation waits for retired outstanding read',async()=>{
 let starts=0;let resolve;
 const armed={runId:'a',status:'running',elapsedMs:100,sprint:{targetM:50,invalid:false,finishMs:null}};
 const owner=createGhostNativePreparation({start:async()=>{starts++;return {runId:'a'};},arm:async()=>armed,
  read:()=>new Promise(r=>{resolve=r}),stop:async runId=>({runId,status:'stopped'})});
 await owner.prepare();await owner.arm(50);
 const pending=owner.read();owner.close();
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(await owner.prepare(),null);assert.equal(starts,1);
 resolve(armed);assert.equal(await pending,null);
 await owner.prepare();assert.equal(starts,2);
});

test('retired GO request blocks new preparation until settled',async()=>{
 let starts=0;let resolve;
 const owner=createGhostNativePreparation({start:async()=>({runId:String(++starts)}),arm:()=>new Promise(r=>{resolve=r}),
  stop:async runId=>({runId,status:'stopped'})});
 await owner.prepare();
 const pending=owner.arm(60);
 owner.close();
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(await owner.prepare(),null);
 assert.equal(starts,1);
 resolve({runId:'1',status:'running',sprint:{targetM:60,invalid:false,finishMs:null}});
 assert.equal(await pending,null);
 assert.equal((await owner.prepare()).runId,'2');
});

test('a lost arm reply expires without releasing an outstanding stop or disturbing the next GO',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 for(const target of [50,60,100])for(const retire of [false,true]){
  const started={runId:'old',status:'running',elapsedMs:100};
  const armed={...started,elapsedMs:500,sprint:{targetM:target,startOffsetMs:500,invalid:false,finishMs:null}};
  const next={...armed,runId:'next'};
  const calls=[];
  let starts=0,resolveArm,rejectArm,resolveStop;
  const owner=createGhostNativePreparation({
   start:async()=>({...started,runId:++starts===1?'old':'next'}),
   arm:(id,m)=>{
    calls.push(['arm',id,m]);
    return id==='old'?new Promise((resolve,reject)=>{resolveArm=resolve;rejectArm=reject;}):Promise.resolve(next);
   },
   stop:(id,discard)=>{calls.push(['stop',id,discard]);return new Promise(r=>{resolveStop=r;});},
  },()=>1000);
  await owner.prepare();
  const pending=owner.arm(target,950);
  const terminal=retire?owner.finish():null;
  t.mock.timers.tick(14999);
  assert.equal(await owner.prepare(),null);
  t.mock.timers.tick(1);
  assert.equal(await pending,null);
  assert.equal(owner.current(),null);
  assert.equal(owner.armTiming(),null);
  assert.deepEqual(calls,[['arm','old',target],['stop','old',true]]);
  t.mock.timers.tick(30000);
  assert.equal(await owner.prepare(),null);
  assert.equal(starts,1);
  if(terminal)assert.equal(terminal.pending,true);
  resolveStop({...armed,status:'stopped'});
  if(terminal)assert.equal(await terminal.settled,null);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await owner.prepare()).runId,'next');
  assert.equal(await owner.arm(target,980),next);
  if(retire)rejectArm(Error('retired bridge'));else resolveArm(armed);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(owner.current(),next);
  assert.deepEqual(owner.armTiming(),{earliest_offset_ms:20,latest_offset_ms:20});
  if(terminal)assert.equal(terminal.report,null);
  assert.deepEqual(calls,[['arm','old',target],['stop','old',true],['arm','next',target]]);
 }
});

test('failed arm and unconfirmed stop require a matching terminal stop before another native start',async()=>{
 const calls=[];
 let starts=0,stops=0,release;
 const owner=createGhostNativePreparation({
  start:async()=>({runId:++starts===1?'old':'next',status:'running',elapsedMs:0}),
  arm:async()=>{throw Error('arm acknowledgement lost');},
  stop:async(id,discard)=>{
   calls.push([id,discard]);
   switch(++stops){
    case 1:throw Error('stop acknowledgement lost');
    case 2:return {runId:'other',status:'stopped'};
    case 3:return {runId:id,status:'running'};
    case 4:return new Promise(resolve=>{release=resolve;});
    default:return {runId:id,status:'completed'};
   }
  },
 });
 await owner.prepare();
 assert.equal(await owner.arm(60),null);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(await owner.prepare(),null);
 assert.equal(await owner.prepare(),null);
 const deferred=owner.prepare();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(starts,1);
 // A Web GO during cleanup must not start a delayed native probe.
 assert.equal(await owner.arm(60),null);
 release({runId:'old',status:'stopped'});
 assert.equal(await deferred,null);
 assert.equal(starts,1);
 assert.equal((await owner.prepare()).runId,'next');
 assert.deepEqual(calls,Array(4).fill(['old',true]));
});

test('a failed read after GO cannot release a live probe on a failed or foreign stop',async()=>{
 const started={runId:'old',status:'running',elapsedMs:100};
 const armed={...started,elapsedMs:500,sprint:{targetM:60,startOffsetMs:500,invalid:false,finishMs:null}};
 const ids=[];
 let starts=0;
 const owner=createGhostNativePreparation({
  start:async()=>({...started,runId:++starts===1?'old':'next'}),
  arm:async()=>armed,
  read:async()=>{throw Error('read failed');},
  stop:async(id,discard)=>{
   ids.push([id,discard]);
   if(ids.length<=2)throw Error('stop failed');
   return {...armed,runId:ids.length===3?'foreign':'old',status:'stopped'};
  },
 });
 await owner.prepare();
 assert.equal(await owner.arm(60),armed);
 assert.equal(await owner.read(),null);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(owner.current(),null);
 assert.equal(await owner.prepare(),null);
 assert.equal(await owner.prepare(),null);
 assert.equal(starts,1);
 assert.equal((await owner.prepare()).runId,'next');
 assert.deepEqual(ids,Array(4).fill(['old',true]));
});

test('native arm delay is bounded by monotonic dispatch and response, and retired with ownership',async()=>{
 let now=1050;
 let resolve;
 const armed={runId:'a',status:'running',elapsedMs:3000,sprint:{targetM:60,invalid:false,finishMs:null}};
 const owner=createGhostNativePreparation({start:async()=>({runId:'a'}),arm:()=>new Promise(r=>{resolve=r}),stop:async()=>({...armed,status:'stopped'})},()=>now);
 await owner.prepare();
 const pending=owner.arm(60,1000);
 assert.equal(owner.armTiming(),null);
 now=1085;resolve(armed);await pending;
 const timing=owner.armTiming();
 assert.deepEqual(timing,{earliest_offset_ms:50,latest_offset_ms:85});
 await owner.finish().settled;
 assert.equal(owner.armTiming(),null);
 assert.deepEqual(timing,{earliest_offset_ms:50,latest_offset_ms:85});
});
test('retired or backwards clock arm cannot publish timing',async()=>{
 for(const retire of [false,true]){
  let now=1050,resolve;
  const owner=createGhostNativePreparation({start:async()=>({runId:'a'}),arm:()=>new Promise(r=>{resolve=r}),stop:async()=>{}},()=>now);
  await owner.prepare();const pending=owner.arm(50,1000);
  if(retire)owner.close();else now=1049;
  resolve({runId:'a',status:'running',sprint:{targetM:50,invalid:false,finishMs:null}});
  await pending;assert.equal(owner.armTiming(),null);
 }
});

test('native arm cannot precede the already observed preparation duration',async()=>{
 for(const patch of [{elapsedMs:399},{elapsedMs:500,sprint:{startOffsetMs:399}}]){
  const started={runId:'a',status:'running',elapsedMs:400};
  const armed={runId:'a',status:'running',elapsedMs:500,sprint:{targetM:50,invalid:false,finishMs:null,startOffsetMs:500}};
  const result={...armed,...patch,sprint:{...armed.sprint,...patch.sprint}};
  const stopped=[];
  const owner=createGhostNativePreparation({start:async()=>started,arm:async()=>result,stop:async id=>{stopped.push(id);}});
  await owner.prepare();
  assert.equal(await owner.arm(50),null);
  assert.equal(owner.current(),null);
  assert.deepEqual(stopped,['a']);
 }
});
test('native read and finish preserve the armed time origin for every distance and legacy builds',async()=>{
 for(const target of [50,60,100]){
  for(const offset of [undefined,500]){
   const started={runId:'a',status:'running',elapsedMs:400};
   const armed={runId:'a',status:'running',elapsedMs:500,sprint:{targetM:target,invalid:false,finishMs:null,
    ...(offset===undefined?{}:{startOffsetMs:offset})}};
   const valid={...armed,elapsedMs:800};
   const terminal={...valid,status:'stopped',elapsedMs:900};
   for(const changed of [false,true]){
    const changedOffset=offset===undefined?500:undefined;
    const candidate={...valid,sprint:{...valid.sprint,...(changed?{startOffsetMs:changedOffset}:{})}};
    const owner=createGhostNativePreparation({start:async()=>started,arm:async()=>armed,
     read:async()=>candidate,stop:async()=>terminal});
    await owner.prepare();assert.deepEqual(await owner.arm(target),armed);
    assert.deepEqual(await owner.read(),changed?null:valid);
    assert.deepEqual(owner.current(),changed?null:valid);
   }
   for(const wrongOffset of [offset===undefined?500:undefined,offset===undefined?600:501]){
    const inconsistent={...terminal,sprint:{...terminal.sprint,startOffsetMs:wrongOffset}};
    const owner=createGhostNativePreparation({start:async()=>started,arm:async()=>armed,read:async()=>valid,stop:async()=>inconsistent});
    await owner.prepare();await owner.arm(target);await owner.read();
    assert.deepEqual(await owner.finish().settled,valid);
   }
   const owner=createGhostNativePreparation({start:async()=>started,arm:async()=>armed,read:async()=>valid,stop:async()=>terminal});
   await owner.prepare();await owner.arm(target);await owner.read();
   assert.deepEqual(await owner.finish().settled,terminal);
  }
 }
});

test('shared terminal result freezes GO timing and preserves last valid snapshot until stop settles',async()=>{
 for(const target of [50,60,100]){
  const started={runId:'a',status:'running',elapsedMs:100};
  const armed={runId:'a',status:'running',elapsedMs:500,sprint:{targetM:target,startOffsetMs:500,invalid:false,finishMs:null}};
  const terminal={...armed,status:'stopped',elapsedMs:900};
  let resolveStop,now=1000,stops=0;
  const owner=createGhostNativePreparation({start:async()=>started,arm:async()=>armed,
   stop:()=>{stops++;return new Promise(resolve=>{resolveStop=resolve;});}},()=>now);
  await owner.prepare();await owner.arm(target,950);
  const result=owner.finish();
  assert.equal(result.pending,true);
  assert.deepEqual(result.report,armed);
  assert.deepEqual(result.armTiming,{earliest_offset_ms:50,latest_offset_ms:50});
  assert.equal(owner.current(),null);
  assert.equal(owner.armTiming(),null);
  owner.close();
  await Promise.resolve();
  resolveStop(terminal);
  assert.deepEqual(await result.settled,terminal);
  assert.equal(result.pending,false);
  assert.deepEqual(result.report,terminal);
  assert.equal(stops,1);
 }
});
test('retired terminal consumer never publishes a late result, but settles its pending flag',async()=>{
 const started={runId:'a',status:'running',elapsedMs:100};
 const armed={runId:'a',status:'running',elapsedMs:500,sprint:{targetM:60,startOffsetMs:500,invalid:false,finishMs:null}};
 const terminal={...armed,status:'stopped',elapsedMs:900};
 let live=true,resolveStop;
 const owner=createGhostNativePreparation({start:async()=>started,arm:async()=>armed,
  stop:()=>new Promise(resolve=>{resolveStop=resolve;})});
 await owner.prepare();await owner.arm(60);
 const result=owner.finish(()=>live);
 live=false;
 await Promise.resolve();resolveStop(terminal);
 assert.deepEqual(await result.settled,terminal);
 assert.equal(result.pending,false);
 assert.deepEqual(result.report,armed);
 const empty=owner.finish();
 assert.equal(empty.report,null);
 assert.equal(await empty.settled,null);
 assert.equal(empty.pending,false);
});

test('unarmed terminal result remains pending until its native stop settles',async()=>{
 for(const duringArm of [false,true]){
  let resolveStop,resolveArm,stopCalls=0,notifyStop;
  const stopStarted=new Promise(r=>{notifyStop=r;});
  const started={runId:'a',status:'running',elapsedMs:100};
  const armed={...started,elapsedMs:500,sprint:{targetM:50,startOffsetMs:500,invalid:false,finishMs:null}};
  const owner=createGhostNativePreparation({start:async()=>started,arm:()=>new Promise(r=>{resolveArm=r;}),
   stop:()=>{stopCalls++;notifyStop();return new Promise(r=>{resolveStop=r;});}},()=>1000);
  await owner.prepare();
  const arm=duringArm?owner.arm(50):null;
  const result=owner.finish();
  assert.equal(result.report,null);
  assert.equal(result.armTiming,null);
  assert.equal(result.pending,true);
  await stopStarted;
  await Promise.resolve();await Promise.resolve();await Promise.resolve();
  assert.equal(stopCalls,1);
  assert.equal(result.pending,true);
  assert.equal(await owner.prepare(),null);
  if(arm){resolveArm(armed);assert.equal(await arm,null);}
  resolveStop({...armed,status:'stopped'});
  assert.equal(await result.settled,null);
  assert.equal(result.pending,false);
  assert.equal(result.report,null);
  assert.equal(owner.current(),null);
  assert.equal((await owner.prepare()).runId,'a');
 }
});
test('terminal result waits for retired preparation and its cleanup, without publishing an unarmed report',async()=>{
 let resolveStart,resolveStop,stopCalls=0,notifyStop;
 const stopStarted=new Promise(r=>{notifyStop=r;});
 const started={runId:'late',status:'running',elapsedMs:100};
 const owner=createGhostNativePreparation({start:()=>new Promise(r=>{resolveStart=r;}),
  stop:()=>{stopCalls++;notifyStop();return new Promise(r=>{resolveStop=r;});}});
 const prep=owner.prepare();
 await Promise.resolve();
 const result=owner.finish();
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(result.pending,true);
 assert.equal(result.report,null);
 resolveStart(started);
 await stopStarted;
 assert.equal(stopCalls,1);
 assert.equal(result.pending,true);
 resolveStop({...started,status:'stopped'});
 assert.equal(await prep,null);
 assert.equal(await result.settled,null);
 assert.equal(result.pending,false);
 assert.equal(result.report,null);
 assert.equal(owner.current(),null);
});
test('failed cleanup and missing permission settle without fabricating a terminal sprint',async()=>{
 const started={runId:'a',status:'running',elapsedMs:100};
 const owner=createGhostNativePreparation({start:async()=>started,stop:async()=>{throw Error('stop');}});
 await owner.prepare();
 const result=owner.finish();
 assert.equal(await result.settled,null);
 assert.equal(result.pending,false);
 const denied=createGhostNativePreparation({start:async()=> 'permission-denied',stop:async()=>{throw Error('unexpected');}});
 const prep=denied.prepare();
 await Promise.resolve();
 const empty=denied.finish();
 assert.equal(await prep,null);
 assert.equal(await empty.settled,null);
 assert.equal(empty.pending,false);
});

test('native read timeout releases retired read ownership but never bypasses stop confirmation',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 for(const target of [50,60,100])for(const retire of [false,true]){
  const started={runId:'old',status:'running',elapsedMs:100};
  const armed={...started,elapsedMs:500,sprint:{targetM:target,invalid:false,finishMs:null,startOffsetMs:500}};
  const stopped={...armed,status:'stopped',elapsedMs:1000};
  const replacement={...started,runId:'next'};
  let starts=0,resolveRead,resolveStop,notifyStop;
  const stoppedIds=[],readIds=[];
  const stopStarted=new Promise(r=>{notifyStop=r;});
  const owner=createGhostNativePreparation({
   start:async()=>++starts===1?started:replacement,
   arm:async()=>armed,
   read:id=>{readIds.push(id);return new Promise(r=>{resolveRead=r;});},
   stop:id=>{stoppedIds.push(id);notifyStop();return new Promise(r=>{resolveStop=r;});},
  },()=>1000);
  assert.deepEqual(await owner.prepare(),started);
  assert.deepEqual(await owner.arm(target,950),armed);
  const pending=owner.read();
  assert.equal(await owner.read(),null);
  const terminal=retire?owner.finish():null;
  assert.equal(await owner.prepare(),null);
  assert.deepEqual(readIds,['old']);
  t.mock.timers.tick(15000);
  assert.equal(await pending,null);
  await stopStarted;
  assert.deepEqual(stoppedIds,['old']);
  assert.equal(owner.current(),null);
  assert.equal(await owner.prepare(),null);assert.equal(starts,1);
  if(terminal){assert.equal(terminal.pending,true);assert.deepEqual(terminal.report,armed);}
  resolveStop(stopped);
  if(terminal){assert.deepEqual(await terminal.settled,stopped);assert.equal(terminal.pending,false);}
  await new Promise(r=>setImmediate(r));
  assert.deepEqual(await owner.prepare(),replacement);
  resolveRead({...armed,elapsedMs:800});
  await new Promise(r=>setImmediate(r));
  assert.deepEqual(owner.current(),replacement);
  assert.equal(starts,2);
  assert.deepEqual(stoppedIds,['old']);
  assert.deepEqual(readIds,['old']);
 }
});

test('native terminal detail is retained for export, then retired once by exact run ID',async()=>{
 for(const target of [50,60,100]){
  const started={runId:'old',status:'running',elapsedMs:100};
  const armed={...started,elapsedMs:500,sprint:{targetM:target,invalid:false,finishMs:null}};
  const terminal={...armed,status:'stopped',elapsedMs:900};
  let resolveStop;
  const calls=[];
  const owner=createGhostNativePreparation({start:async()=>started,arm:async()=>armed,
   stop:(id,discard)=>{calls.push([id,discard]);return discard?Promise.resolve(terminal):new Promise(r=>{resolveStop=r;});}});
  await owner.prepare();await owner.arm(target);
  const result=owner.finish();
  await Promise.resolve();
  assert.deepEqual(calls,[['old',undefined]]);
  result.retireOrientation();result.retireOrientation();
  await Promise.resolve();
  assert.deepEqual(calls,[['old',undefined],['old',true]]);
  resolveStop(terminal);await result.settled;
  assert.equal(result.pending,false);
  assert.deepEqual(result.report,armed);
 }
});
test('retiring a nonterminal native owner discards detail on its existing stop',async()=>{
 const started={runId:'old',status:'running',elapsedMs:100};
 const calls=[];
 const owner=createGhostNativePreparation({start:async()=>started,stop:async(id,discard)=>{calls.push([id,discard]);}});
 await owner.prepare();owner.close();owner.close();
 await Promise.resolve();
 assert.deepEqual(calls,[['old',true]]);
});
