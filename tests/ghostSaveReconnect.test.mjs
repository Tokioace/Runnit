import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createFinishRefresh} from '../src/lib/finishRefresh.ts';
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
 assert.match(effect,/\.eq\('user_id', payload.user_id\)\.eq\('id', payload.id\)\.abortSignal\(signal\)\.maybeSingle\(\), 15000, recoveryController\.signal\);/);
 assert.match(effect,/if \(!current\(\) \|\| error \|\| !matchesGhostSave\(payload, data\)\) return;\s*uncertainSaveRef.current = null;\s*setSaveStatus\('saved'\);/);
 assert.doesNotMatch(effect,/\.insert\(|\.upsert\(|\.update\(|setSaveStatus\('error'\)/);
});
test('reconnect listeners are visible-only, cleaned up and invalidated on reset',()=>{
 const a=source.indexOf('// A lost response can also prevent the initial readback.');
 const b=source.indexOf('const exportJson =',a);
 assert.ok(a>=0&&b>a);
 const effect=source.slice(a,b);
 assert.match(effect,/document.visibilityState === 'visible' && current\(\)/);
 for(const event of ['online','focus','visibilitychange']){
  assert.ok(effect.includes("addEventListener('"+event+"', whenVisible)"));
  assert.ok(effect.includes("removeEventListener('"+event+"', whenVisible)"));
 }
 assert.match(effect,/active = false;\s*refresh.close\(\);\s*window.clearInterval\(timer\);\s*recoveryController\.abort\(\);/);
 const start=source.indexOf('const reset ='),end=source.indexOf('const elapsedMs =',start);
 assert.ok(start>=0&&end>start);
 assert.match(source.slice(start,end),/uncertainSaveRef.current = null;\s*stopGps\(\)/);
});

test('retired exact Ghost recovery aborts its read and cannot publish or restart',async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {createMeasurementLifetime,measurementAccountCurrent}=await import('../src/lib/measurementLifetime.ts');
 const start=source.indexOf('  useEffect(() => {',source.indexOf('// A lost response can also prevent the initial readback.'));
 const end=source.indexOf('  const exportJson =',start);
 assert.ok(start>=0&&end>start);
 const block=source.slice(start,end).replace('let assertAccount: () => void;','let assertAccount;');
 const setup=new Function('useEffect','uncertainSaveRef','saveStatus','user','lifetime','beginAccountMutation','measurementAccountCurrent','createFinishRefresh','document','window','withRequestDeadline','supabase','matchesGhostSave','setSaveStatus','setSavedMessage','refreshSaved',block);
 const life=createMeasurementLifetime();life.open();
 const payload={id:'old',user_id:'runner'},ref={current:payload};
 let cleanup,signal,release,calls=0;
 const changes=[],listeners=new Map();
 const events={addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)};
 const doc={...events,visibilityState:'visible'};
 const win={...events,setInterval:()=>1,clearInterval:()=>{}};
 const q={select:()=>q,eq:()=>q,abortSignal:s=>{signal=s;return q;},maybeSingle:()=>{calls++;return new Promise(r=>{release=r;});}};
 setup(fn=>{cleanup=fn();},ref,'unknown',{id:'runner'},{current:life},()=>()=>{},measurementAccountCurrent,createFinishRefresh,doc,win,withRequestDeadline,{from:()=>q},()=>true,v=>changes.push(v),v=>changes.push(v),async()=>{changes.push('history');});
 assert.equal(calls,1);const queued= listeners.get('online');queued();
 cleanup();assert.equal(signal.aborted,true);
 ref.current={id:'new',user_id:'runner'};release({data:payload,error:null});
 await new Promise(r=>setImmediate(r));queued();
 assert.equal(calls,1);assert.deepEqual(changes,[]);assert.equal(ref.current.id,'new');
 assert.equal(listeners.size,0);
});
