import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {watchTrainingReadback} from '../src/lib/trainingRecovery.ts';
import {createFinishRefresh} from '../src/lib/finishRefresh.ts';
import {forgetTrainingReceipt,trainingColumns} from '../src/lib/trainingReceipt.ts';
const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');

test('reconnect readback is single-flight and retired reads cannot publish',async()=>{
 let resolve, reads=0, confirmations=0, current=true;
 const refresh=createFinishRefresh(async()=>{
  reads++;
  await new Promise(r=>{resolve=r;});
  if(current)confirmations++;
 },()=>{});
 const pending=refresh.refresh();
 await refresh.refresh();
 assert.equal(reads,1);
 current=false;refresh.close();resolve();await pending;
 await refresh.refresh();
 assert.equal(reads,1);
 assert.equal(confirmations,0);
});
test('unresolved ghost run is rechecked only by exact account and payload identity',()=>{
 const a=source.indexOf('// A lost response can also prevent the initial readback.');
 const b=source.indexOf('const exportJson =',a);
 assert.ok(a>=0&&b>a);
 const effect=source.slice(a,b);
 assert.match(source,/if \(uncertain\) \{\s*uncertainSaveRef.current = payload;\s*setSaveStatus\('unknown'\);/);
 assert.match(effect,/saveStatus !== 'unknown' \|\| !payload \|\| payload.user_id !== user\?\.id/);
 assert.match(effect,/const current = \(\) => active && uncertainSaveRef.current === payload &&\s*measurementAccountCurrent\(isLive, assertAccount\);/);
 assert.match(effect,/\.eq\('user_id', payload.user_id\)\.eq\('id', payload.id\)\.abortSignal\(signal\)\.maybeSingle\(\), 15000, request\);\s*if \(request\.aborted \|\| !readback\.available\(\)\) return;/);
 assert.match(effect,/if \(!current\(\) \|\| status !== 200 \|\| error !== null \|\| !matchesGhostSave\(payload, data\)\) return;\s*uncertainSaveRef.current = null;\s*setSaveStatus\('saved'\);/);
 assert.doesNotMatch(effect,/\.insert\(|\.upsert\(|\.update\(|setSaveStatus\('error'\)/);
});
test('reconnect listeners are visible-only, cleaned up and invalidated on reset',()=>{
 const a=source.indexOf('// A lost response can also prevent the initial readback.');
 const b=source.indexOf('const exportJson =',a);
 assert.ok(a>=0&&b>a);
 const effect=source.slice(a,b);
 assert.match(source,/const readback = readbackRef\.current = watchTrainingReadback\(window, document\);/);
 assert.match(source,/readback\.close\(\);\s*readbackRef\.current = undefined;/);
 assert.match(effect,/const request = readback\.begin\(\);\s*if \(!request\) return;/);
 assert.match(effect,/active = false;\s*refresh.close\(\);\s*window.clearInterval\(timer\);\s*stopListening\(\);/);
 const start=source.indexOf('const reset ='),end=source.indexOf('const elapsedMs =',start);
 assert.ok(start>=0&&end>start);
 assert.match(source.slice(start,end),/uncertainSaveRef.current = null;\s*stopGps\(\)/);
});

function recoveryEffect(setSaveOffline=()=>{}){
 const start=source.indexOf('  useEffect(() => {',source.indexOf('// A lost response can also prevent the initial readback.'));
 const end=source.indexOf('  const exportJson =',start);
 assert.ok(start>=0&&end>start);
 const block=source.slice(start,end).replace('let assertAccount: () => void;','let assertAccount;');
 const run=new Function('useEffect','uncertainSaveRef','saveStatus','user','lifetime','beginAccountMutation','measurementAccountCurrent','createFinishRefresh','document','window','withRequestDeadline','supabase','matchesGhostSave','setSaveStatus','setSavedMessage','refreshSaved','verifySaveRef','setSaveCheck','preview','forgetTrainingReceipt','trainingColumns','readbackRef','setSaveOffline',block);
 return (mount,...args)=>{
  const doc=args[7],win=args[8];
  const readback=watchTrainingReadback(win,doc);
  run(effect=>mount(()=>{
   const cleanup=effect();
   return ()=>{readback.close();cleanup();};
  }),...args,false,forgetTrainingReceipt,trainingColumns,{current:readback},setSaveOffline);
 };
}

test('retired exact Ghost recovery aborts its read and cannot publish or restart',async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {createMeasurementLifetime,measurementAccountCurrent}=await import('../src/lib/measurementLifetime.ts');
 const setup=recoveryEffect();
 const life=createMeasurementLifetime();life.open();
 const payload={id:'old',user_id:'runner'},ref={current:payload};
 let cleanup,signal,release,calls=0;
 const changes=[],listeners=new Map(),manual={current:null},busy=[];
 const events={addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)};
 const doc={...events,visibilityState:'visible'};
 const win={...events,navigator:{onLine:true},setInterval:()=>1,clearInterval:()=>{}};
 const q={select:()=>q,eq:()=>q,abortSignal:s=>{signal=s;return q;},maybeSingle:()=>{calls++;return new Promise(r=>{release=r;});}};
 setup(fn=>{cleanup=fn();},ref,'unknown',{id:'runner'},{current:life},()=>()=>{},measurementAccountCurrent,createFinishRefresh,doc,win,withRequestDeadline,{from:()=>q},()=>true,v=>changes.push(v),v=>changes.push(v),async()=>{changes.push('history');},manual,b=>busy.push(b));
 assert.equal(calls,1);const queued= listeners.get('online');queued();
 const verify=manual.current;
 const pending=verify();await verify();
 assert.deepEqual(busy,['checking']);assert.equal(calls,1);
 cleanup();assert.equal(signal.aborted,true);
 assert.equal(manual.current,null);
 await pending;await verify();assert.deepEqual(busy,['checking']);
 ref.current={id:'new',user_id:'runner'};release({data:payload,error:null,status:200});
 await new Promise(r=>setImmediate(r));queued();
 assert.equal(calls,1);assert.deepEqual(changes,[]);assert.equal(ref.current.id,'new');
 assert.equal(listeners.size,0);
});

test('manual Ghost verification coalesces taps, ignores near matches and never submits a new run',async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {createMeasurementLifetime,measurementAccountCurrent}=await import('../src/lib/measurementLifetime.ts');
 const {matchesGhostSave}=await import('../src/lib/ghostSaveResponse.ts');
 const life=createMeasurementLifetime();life.open();
 const row={id:'run',user_id:'runner',elapsed_ms:8123};
 const owner={current:row},manual={current:null};
 const reads=[],statuses=[],messages=[],busy=[];
 let close,refreshes=0;
 const events={addEventListener(){},removeEventListener(){}};
 const doc={...events,visibilityState:'visible'};
 const win={...events,navigator:{onLine:true},setInterval:()=>1,clearInterval(){}};
 const table={select:()=>table,eq:()=>table,abortSignal:()=>table,
  maybeSingle:()=>new Promise(resolve=>reads.push((data,status=200)=>resolve({data,error:null,status})))};
 recoveryEffect()(fn=>{close=fn();},owner,'unknown',{id:'runner'},{current:life},()=>()=>{},
  measurementAccountCurrent,createFinishRefresh,doc,win,withRequestDeadline,{from:()=>table},
  matchesGhostSave,v=>statuses.push(v),v=>messages.push(v),async()=>{refreshes++;},manual,v=>busy.push(v));
 try{
  assert.equal(reads.length,1);
  const a=manual.current();await manual.current();
  assert.equal(reads.length,1);
  reads[0](null);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(reads.length,2);
  reads[1]({...row,elapsed_ms:8124});
  await a;
  assert.equal(owner.current,row);
  assert.deepEqual(statuses,[]);assert.equal(refreshes,0);
  assert.match(messages.at(-1),/Speicherstatus unklar/);
  assert.deepEqual(busy,['checking','idle']);
  doc.visibilityState='hidden';
  await manual.current();assert.equal(reads.length,2);
  doc.visibilityState='visible';
  const b=manual.current();
  assert.equal(reads.length,3);
  reads[2]({...row},206);
  await b;
  assert.equal(owner.current,row);assert.deepEqual(statuses,[]);
  const c=manual.current();
  reads[3]({...row});
  await c;await manual.current();
  assert.equal(reads.length,4);
  assert.deepEqual(statuses,['saved']);assert.equal(refreshes,1);
  assert.deepEqual(busy,['checking','idle','checking','idle','checking','confirmed']);
  assert.equal(owner.current,null);
 }finally{close();}
});

for(const pause of ['pagehide','hidden','offline']){
 test('a late exact result during '+pause+' keeps the private reminder until a fresh read',async()=>{
  const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
  const {createMeasurementLifetime,measurementAccountCurrent}=await import('../src/lib/measurementLifetime.ts');
  const {matchesGhostSave}=await import('../src/lib/ghostSaveResponse.ts');
  const life=createMeasurementLifetime();life.open();
  const row={id:'run',user_id:'runner',elapsed_ms:8123};
  const owner={current:row},manual={current:null},reads=[],events=[];
  let close,poll,offline;
  const doc=Object.assign(new EventTarget(),{visibilityState:'visible'});
  const win=Object.assign(new EventTarget(),{navigator:{onLine:true},setInterval:fn=>{poll=fn;return 1;},clearInterval(){}});
  const table={select:()=>table,eq:()=>table,abortSignal:signal=>({
    maybeSingle:()=>new Promise(resolve=>reads.push({signal,finish:()=>resolve({data:row,error:null,status:200})}))
  })};
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  recoveryEffect(value=>{offline=value;})(fn=>{close=fn();},owner,'unknown',{id:'runner'},{current:life},()=>()=>{},
   measurementAccountCurrent,createFinishRefresh,doc,win,withRequestDeadline,{from:()=>table},
   matchesGhostSave,v=>events.push(v),()=>{},async()=>{events.push('history');},manual,()=>{});
  try{
   assert.equal(reads.length,1);
   const verify=manual.current();
   if(pause==='hidden'){
    doc.visibilityState='hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
   }else{
    if(pause==='offline')win.navigator.onLine=false;
    win.dispatchEvent(new Event(pause));
   }
   reads[0].finish();
   await tick();
   assert.deepEqual(events,[],'stale read confirmed the pending run');
   assert.equal(reads[0].signal.aborted,true);
   assert.equal(offline,pause==='offline');
   await verify;
   assert.equal(owner.current,row);
   win.dispatchEvent(new Event('focus'));
   if(pause==='pagehide')win.dispatchEvent(new Event('online'));
   poll();await manual.current();await tick();
   assert.equal(reads.length,1);
   if(pause==='hidden'){
    doc.visibilityState='visible';
    doc.dispatchEvent(new Event('visibilitychange'));
   }else{
    win.navigator.onLine=true;
    win.dispatchEvent(new Event(pause==='pagehide'?'pageshow':'online'));
   }
   await tick();
   assert.equal(reads.length,2);
   assert.equal(offline,false);
   assert.equal(reads[1].signal.aborted,false);
   reads[1].finish();await tick();
   assert.deepEqual(events,['saved','history']);
   assert.equal(owner.current,null);
   poll();await manual.current();
   assert.equal(reads.length,2);
  }finally{close();}
 });
}

test('first readback respects a suspension during the insert and an account change during the read',()=>{
 const win=Object.assign(new EventTarget(),{navigator:{onLine:true}});
 const doc=Object.assign(new EventTarget(),{visibilityState:'visible'});
 const previous=watchTrainingReadback(win,doc);
 win.dispatchEvent(new Event('pagehide'));
 win.dispatchEvent(new Event('online'));
 assert.equal(previous.begin(),undefined);
 win.dispatchEvent(new Event('pageshow'));
 const first=previous.begin();
 assert.equal(first.aborted,false);
 win.dispatchEvent(new Event('pagehide'));
 win.dispatchEvent(new Event('pageshow'));
 assert.equal(first.aborted,true);
 const next=previous.begin();
 assert.equal(next.aborted,false);
 previous.close();
 const other=watchTrainingReadback(win,doc);
 try{
  win.dispatchEvent(new Event('online'));
  assert.equal(next.aborted,true);
  assert.equal(previous.begin(),undefined);
  assert.equal(other.begin().aborted,false);
 }finally{other.close();}
});
