import {SPRINT_DISTANCES} from '../src/lib/sprintDistance.ts';
import {hasUniqueOwnedHistoryRows,hasValidGhostHistoryMeasurements} from '../src/lib/runnerHistory.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLatestRead} from '../src/lib/latestRead.ts';
import {createMeasurementLifetime} from '../src/lib/measurementLifetime.ts';

function deferred(){
 let resolve,reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
 return {promise,resolve,reject};
}
test('a late initial history read cannot overwrite a newer post-save snapshot',async()=>{
 const reader=createLatestRead();
 const old=deferred(),fresh=deferred();
 let rows=['previous'];
 const apply=x=>{rows=x;};
 const a=reader.run(()=>true,()=>old.promise,apply);
 const b=reader.run(()=>true,()=>fresh.promise,apply);
 fresh.resolve(['new run']);await b;
 old.resolve(['old run']);await a;
 assert.deepEqual(rows,['new run']);
});
test('rejected or unsuccessful reads keep the last good snapshot; successful empty rows clear it',async()=>{
 const reader=createLatestRead();
 let rows=['existing'];
 const apply=x=>{rows=x;};
 const old=deferred();
 const a=reader.run(()=>true,()=>old.promise,apply);
 await reader.run(()=>true,async()=>{throw Error('offline');},apply);
 old.resolve(['stale']);await a;
 assert.deepEqual(rows,['existing']);
 await reader.run(()=>true,async()=>null,apply);
 assert.deepEqual(rows,['existing']);
 await reader.run(()=>true,async()=>[],apply);
 assert.deepEqual(rows,[]);
});
test('a retired account lifetime cannot apply rows even if reopened',async()=>{
 const reader=createLatestRead(),life=createMeasurementLifetime(),old=deferred();
 life.open();let applied=0;
 const a=reader.run(life.capture(),()=>old.promise,()=>applied++);
 life.close();life.open();old.resolve(['old account']);await a;
 assert.equal(applied,0);
 await reader.run(life.capture(),async()=>['current account'],()=>applied++);
 assert.equal(applied,1);
});
test('Ghost Run history uses scoped reads, rejects database errors and keeps both refresh paths',()=>{
 const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const read=source.slice(source.indexOf('const refreshSaved ='),source.indexOf('const saveSummary ='));
 assert.match(read,/const isScreenLive = lifetime.current.capture\(\);[\s\S]*?const isLive = \(\) => !controller\.signal\.aborted && measurementAccountCurrent\(isScreenLive, assertAccount\);/);
 assert.match(read,/savedRunsRead.current.run\(isLive, async \(\) =>/);
 assert.match(read,/\.eq\('user_id', user.id\)/);
 assert.ok(read.includes(".order('created_at', { ascending: false }).order('id', { ascending: false }).limit(6)"));
 assert.match(read,/if \(error \|\| !Array.isArray\(data\)\) return null;/);
 assert.match(read,/\}, setSavedRuns\);/);
 assert.match(read,/void request.refresh\(\)/);
 assert.match(source,/void refreshSaved\(\).catch/);
});

test('visible reconnect and foreground refresh the private history without permanent polling',()=>{
 const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const read=source.slice(source.indexOf('const refreshSaved ='),source.indexOf('const saveSummary ='));
 assert.match(read,/try \{ assertAccount = beginAccountMutation\(\); \} catch \{ return; \}/);
 assert.match(read,/const request = createFinishRefresh\(refreshSaved, \(\) => \{\}\);/);
 assert.match(read,/if \(document.visibilityState === 'visible'\) void request.refresh\(true\);/);
 for(const event of ['online','visibilitychange']){
  assert.ok(read.includes("addEventListener('"+event+"', whenHistoryVisible)"));
  assert.ok(read.includes("removeEventListener('"+event+"', whenHistoryVisible)"));
 }
 assert.match(read,/return \(\) => \{\s*request.close\(\);/);
 assert.doesNotMatch(read,/setInterval|\.insert\(/);
});

test('malformed, duplicate or other-account Ghost Run history rows cannot replace a valid snapshot',()=>{
 const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const read=source.slice(source.indexOf('const refreshSaved ='),source.indexOf('const saveSummary ='));
 assert.match(read,/\.select\('id,user_id,created_at,target_distance_m,run_state,elapsed_ms,steps_count,observed_distance_m'\)/);
 const start=read.indexOf('if (error || !Array.isArray(data)) return null;');
 const end=read.indexOf('return data as SavedRun[];',start);
 assert.ok(start>=0&&end>start);
 const buildCheck=new Function('error','data','user','hasUniqueOwnedHistoryRows','hasValidGhostHistoryMeasurements',read.slice(start,end)+'return data;');
 const check=(error,data,user)=>buildCheck(error,data,user,hasUniqueOwnedHistoryRows,hasValidGhostHistoryMeasurements);
 const valid={id:'run-a',user_id:'a',created_at:'2026-11-27T18:00:00Z',target_distance_m:50,run_state:'finished',elapsed_ms:9000,steps_count:30,observed_distance_m:51};
 const user={id:'a'};
 for(const rows of [null,{},[null],[valid,valid],[{...valid,user_id:'b'}],[{...valid,id:''}],[{...valid,created_at:'invalid'}],[{...valid,target_distance_m:65}],[{...valid,run_state:'unknown'}],[{...valid,elapsed_ms:NaN}],[{...valid,elapsed_ms:0}],[{...valid,run_state:'stopped'}],[{...valid,steps_count:-1}],[{...valid,observed_distance_m:Infinity}]]){
  assert.equal(check(null,rows,user),null);
 }
 assert.equal(check({message:'offline'},[valid],user),null);
 assert.deepEqual(check(null,[],user),[]);
 assert.deepEqual(check(null,[valid],user),[valid]);
 const stopped={...valid,id:'run-b',run_state:'stopped',elapsed_ms:null};
 assert.deepEqual(check(null,[valid,stopped],user),[valid,stopped]);
});

test('Ghost history retirement aborts initial and direct post-save reads, without retiring a replacement', async () => {
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {measurementAccountCurrent}=await import('../src/lib/measurementLifetime.ts');
 const {createFinishRefresh}=await import('../src/lib/finishRefresh.ts');
 const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const block=source.slice(source.indexOf('const refreshSaved ='),source.indexOf('const changeSavePreference ='))
  .replace('let assertAccount: () => void;', 'let assertAccount;').replace('return data as SavedRun[];', 'return data;');
 assert.match(block,/controller\.abort\(\)/);
 const setup=new Function('SPRINT_DISTANCES','useCallback','useEffect','user','lifetime','beginAccountMutation','measurementAccountCurrent','savedRunsRead','savedRunsControllerRef','withRequestDeadline','supabase','hasUniqueOwnedHistoryRows','hasValidGhostHistoryMeasurements','setSavedRuns','createFinishRefresh','window','document',block+'return refreshSaved;');
 const life=createMeasurementLifetime();life.open();
 const reader={current:createLatestRead()},scope={current:null},signals=[],releases=[],applied=[],cleanups=[];
 const events={addEventListener(){},removeEventListener(){},visibilityState:'visible'};
 const q={select:()=>q,eq:()=>q,in:(field,values)=>{assert.equal(field,"target_distance_m");assert.deepEqual(values,[50,60,100]);return q;},order:()=>q,limit:()=>q,abortSignal:s=>{signals.push(s);return new Promise(r=>releases.push(r));}};
 const mount=()=>setup(SPRINT_DISTANCES,fn=>fn,fn=>cleanups.push(fn()),{id:'runner'},{current:life},()=>()=>{},measurementAccountCurrent,reader,scope,withRequestDeadline,{from:()=>q},hasUniqueOwnedHistoryRows,hasValidGhostHistoryMeasurements,v=>applied.push(v),createFinishRefresh,events,events);
 const direct=mount();
 const oldDirect=direct();
 assert.equal(signals.length,2);
 cleanups[0]();
 assert.equal(signals[0].aborted,true);assert.equal(signals[1].aborted,true);
 await oldDirect;
 await direct();assert.equal(signals.length,2);
 const current=mount();assert.equal(signals.length,3);
 assert.equal(signals[2].aborted,false);
 releases[0]({data:[],error:null});releases[1]({data:[],error:null});
 await new Promise(r=>setImmediate(r));assert.deepEqual(applied,[]);
 const newRead=current();assert.equal(signals.length,4);
 releases[3]({data:[],error:null});await newRead;
 releases[2]({data:[],error:null});await new Promise(r=>setImmediate(r));
 assert.deepEqual(applied,[[]]);
 cleanups[1]();assert.equal(scope.current,null);
});
