import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mapWithConcurrency} from '../src/lib/mapWithConcurrency.ts';
import {createFinishRefresh} from '../src/lib/finishRefresh.ts';
import {hasUniqueOwnedHistoryRows,hasRequestedDuelMetadata} from '../src/lib/runnerHistory.ts';

test('a rejected worker prevents other in-flight workers from launching more queued reads',async()=>{
 const started=[];let release,rejectFirst;
 const result=mapWithConcurrency([0,1,2,3,4],2,async item=>{
  started.push(item);
  if(item===0)await new Promise((_,reject)=>{rejectFirst=reject;});
  if(item===1)await new Promise(resolve=>{release=resolve;});
  return item;
 });
 assert.deepEqual(started,[0,1]);
 rejectFirst(new Error('failed'));
 await assert.rejects(result,/failed/);
 release();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(started,[0,1]);
});
test('successful bounded workers preserve order',async()=>{
 assert.deepEqual(await mapWithConcurrency([4,2,1],2,async n=>n*2),[8,4,2]);
});
test('retired history workers cannot start new reads',async()=>{
 let active=true,release;
 const started=[];
 const result=mapWithConcurrency([0,1,2,3],1,async item=>{
  if(!active)throw Error('retired');
  started.push(item);
  await new Promise(resolve=>{release=resolve;});
  return item;
 });
 active=false;release();
 await assert.rejects(result,/retired/);
 assert.deepEqual(started,[0]);
});
test('history initializes signed-in accounts as loading and guards staged reads',()=>{
 const s=readFileSync(new URL('../src/hooks/useRunnerHistory.ts',import.meta.url),'utf8');
 assert.ok(s.includes('useState<HistoryState>(() => userId ? { ...LOADING, ownerId: userId, completeMode, sessionScope, trainingFields } : EMPTY)'));
 assert.ok(s.includes("if (!active) throw new Error('Retired history request')"));
 assert.ok(s.includes("if (response.error) throw response.error;"));
 assert.ok(s.includes('if (!active) return;\n        if (ownResultResponse.error)'));
 assert.ok(s.includes('if (!active) return;\n          for (let i'));
 assert.ok(s.includes('active = false;'));
});

test('history distinguishes valid empty server lists from absent or malformed responses',()=>{
 const s=readFileSync(new URL('../src/hooks/useRunnerHistory.ts',import.meta.url),'utf8');
 const first=s.match(/if \(!Array.isArray\(ownResultResponse.data\) \|\| !Array.isArray\(ghostResponse.data\)\) \{\s*throw new Error\('Invalid history response'\);\s*\}/);
 assert.ok(first);
 const initial=new Function('ownResultResponse','ghostResponse',first[0]+'return true;');
 assert.equal(initial({data:[]},{data:[]}),true);
 for(const invalid of [null,undefined,{},'bad',42]){
  assert.throws(()=>initial({data:invalid},{data:[]}),/Invalid history response/);
  assert.throws(()=>initial({data:[]},{data:invalid}),/Invalid history response/);
 }
 for(const stage of ['duel','paired','archived']){
  const guard=s.match(new RegExp("if \\(!Array\\.isArray\\(response\\.data\\)\\) throw new Error\\('Invalid "+stage+" history response'\\);"));
  assert.ok(guard,stage);
  const check=new Function('response',guard[0]+'return true;');
  assert.equal(check({data:[]}),true);
  for(const invalid of [null,undefined,{},'bad',42]) assert.throws(()=>check({data:invalid}),/Invalid .* history response/);
 }
 assert.doesNotMatch(s,/Response\.data \?\? \[\]|response\.data \?\? \[\]/);
 assert.match(s,/catch \{\s*\/\/[^\n]*\n\s*batch.abort\(\);\s*if \(active\) setState\(\{[\s\S]*?error: completeMode \? 'Vollständige Statistik konnte nicht geladen werden\. Bitte erneut versuchen\.'\s*:\s*'Deine gespeicherten Ergebnisse konnten nicht geladen werden/);
});

test('personal history rejects duplicate, foreign and invalid row identities',()=>{
 for(const key of ['id','duel_id']){
  const a={[key]:'a',user_id:'owner'},b={[key]:'b',user_id:'owner'};
  assert.equal(hasUniqueOwnedHistoryRows([],key,'owner'),true);
  assert.equal(hasUniqueOwnedHistoryRows([a,b],key,'owner'),true);
  for(const rows of [[a,a],[a,{...a,time_ms:9000}],[{...a,user_id:'other'}],[{...a,user_id:undefined}],[{...a,[key]:''}],[{...a,[key]:42}],[null],[[]]]){
   assert.equal(hasUniqueOwnedHistoryRows(rows,key,'owner'),false);
  }
 }
 const s=readFileSync(new URL('../src/hooks/useRunnerHistory.ts',import.meta.url),'utf8');
 const columns='id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted';
 for(const suffix of [',max_accel_mps2',''])assert.ok(s.includes(".select('"+columns+suffix+"')"));
 assert.match(s,/if \(!hasUniqueOwnedHistoryRows\(ownResultResponse.data, 'duel_id', userId!\) \|\|\s*!hasUniqueOwnedHistoryRows\(ghostResponse.data, 'id', userId!\)\) \{\s*throw new Error\('Contradictory personal history response'\);/);
 assert.ok(s.indexOf('if (!hasUniqueOwnedHistoryRows')<s.indexOf('const ids ='));
});

test('history subscribes once per account to shared visible recovery and removes it on retirement',()=>{
 const s=readFileSync(new URL('../src/hooks/useRunnerHistory.ts',import.meta.url),'utf8');
 const block=s.slice(s.indexOf('const stopVisibleRefresh ='),s.indexOf('// Calendar boundaries'));
 assert.match(s,/import \{ subscribeVisibleRefresh \} from '\.\.\/lib\/visibleRefresh'/);
 assert.match(block,/subscribeVisibleRefresh\(request, window, document, \{ pageRestore: true \}\)/);
 assert.match(block,/active = false;[\s\S]*?queue.close\(\);[\s\S]*?controller.abort\(\);[\s\S]*?stopVisibleRefresh\(\);/);
 assert.doesNotMatch(block,/setInterval|addEventListener/);
});

test('overlapping history refreshes coalesce into a single follow-up',async()=>{
 let reads=0,inFlight=0,peak=0;
 const pending=[];
 const queue=createFinishRefresh(async()=>{
  reads++;inFlight++;peak=Math.max(peak,inFlight);
  await new Promise(resolve=>pending.push(resolve));
  inFlight--;
 },()=>assert.fail('unexpected read failure'));
 const first=queue.refresh();
 await Promise.all([queue.refresh(true),queue.refresh(true),queue.refresh(true)]);
 assert.equal(reads,1);
 pending.shift()();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(reads,2);
 assert.equal(peak,1);
 pending.shift()();
 await first;
 assert.equal(reads,2);
});
test('retired history queue drops pending follow-up and further requests',async()=>{
 let reads=0,release;
 const queue=createFinishRefresh(async()=>{
  reads++;
  await new Promise(resolve=>{release=resolve;});
 },()=>assert.fail('unexpected read failure'));
 const first=queue.refresh();
 await queue.refresh(true);
 queue.close();
 release();await first;
 await queue.refresh(true);
 assert.equal(reads,1);
});
test('history uses one queue per account and retires its public refresh callback',()=>{
 const s=readFileSync(new URL('../src/hooks/useRunnerHistory.ts',import.meta.url),'utf8');
 assert.match(s,/const requestRefresh = useRef<\(\(\) => void\) \| null>\(null\);/);
 assert.match(s,/const refresh = useCallback\(\(\) => requestRefresh.current\?\.\(\), \[\]\);/);
 assert.match(s,/async function read\(\) \{\s*if \(!active\) return;\s*setState\(prev => \(\{ \.\.\.\(prev.ownerId === userId && prev.sessionScope === sessionScope && prev.trainingFields === trainingFields && !completeMode && !prev.completeMode \? prev : EMPTY\), ownerId: userId!, completeMode, sessionScope, trainingFields, loading: true, error: null \}\)\);/);
 assert.match(s,/const queue = createFinishRefresh\(read, \(\) => \{\}\);\s*const request = \(\) => \{ void queue.refresh\(true\); \};\s*requestRefresh.current = request;[\s\S]*?sessionScope\?\.addEventListener\('abort', retireSession, \{ once: true \}\);\s*void queue.refresh\(\);/);
 assert.match(s,/active = false;\s*queue.close\(\);\s*controller.abort\(\);\s*if \(requestRefresh.current === request\) requestRefresh.current = null;/);
 assert.match(s,/\}, \[userId, refresh, completeMode, sessionScope, trainingFields\]\);/);
 assert.doesNotMatch(s,/reload\(n => n \+ 1\)/);
});

test('duel metadata must match requested IDs and the current participant before paired RPCs',()=>{
 const a={id:'a',host_user_id:'owner',challenger_user_id:'rival'};
 const b={id:'b',host_user_id:'rival',challenger_user_id:'owner'};
 for(const rows of [[],[a],[b],[a,b]]) assert.equal(hasRequestedDuelMetadata(rows,['a','b'],'owner'),true);
 for(const rows of [[a,a],[a,{...a,status:'completed'}],[{...a,id:'c'}],[{...a,host_user_id:'other'}],[null],[[]],[{}],[{...a,id:42}]])
  assert.equal(hasRequestedDuelMetadata(rows,['a','b'],'owner'),false);
 const s=readFileSync(new URL('../src/hooks/useRunnerHistory.ts',import.meta.url),'utf8');
 assert.match(s,/if \(!hasRequestedDuelMetadata\(response.data, ids, userId!\)\) throw new Error\('Contradictory duel history response'\);/);
 assert.ok(s.indexOf('if (!hasRequestedDuelMetadata')<s.indexOf('const pairResponses ='));
});

test('account switches hide old personal history before effects or requests settle',()=>{
 const s=readFileSync(new URL('../src/hooks/useRunnerHistory.ts',import.meta.url),'utf8');
 const gate=s.match(/const visibleState = ([^;]+);/);
 const update=s.match(/setState\(prev => \((\{[^\n]+\})\)\);/);
 assert.ok(gate);assert.ok(update);
 const EMPTY={ownerId:null,races:[],ghostSessions:[],loading:false,error:null};
 const LOADING={...EMPTY,loading:true};
 const select=new Function('state','userId','EMPTY','LOADING','completeMode','sessionScope','trainingFields','return '+gate[1]);
 const start=new Function('prev','userId','EMPTY','completeMode','sessionScope','trainingFields','return ('+update[1].replace('userId!','userId')+')');
 const a={ownerId:'a',races:[{id:'private-a'}],ghostSessions:[{id:'ghost-a'}],loading:false,error:'old error'};
 assert.strictEqual(select(a,'a',EMPTY,LOADING,false),a);
 for(const user of ['b',null,undefined,'']){
  const visible=select(a,user,EMPTY,LOADING,false);
  assert.deepEqual(visible.races,[]);
  assert.deepEqual(visible.ghostSessions,[]);
  assert.equal(visible.error,null);
  assert.equal(visible.loading,Boolean(user));
 }
 const b=start(a,'b',EMPTY,false);
 assert.equal(b.ownerId,'b');
 assert.deepEqual(b.races,[]);
 assert.deepEqual(b.ghostSessions,[]);
 assert.equal(b.loading,true);
 assert.equal(b.error,null);
 assert.strictEqual(start(a,'a',EMPTY,false).races,a.races);
 assert.strictEqual(start(a,'a',EMPTY,false).ghostSessions,a.ghostSessions);
 assert.strictEqual(select(b,'b',EMPTY,LOADING,false),b);
 assert.strictEqual(select(b,'a',EMPTY,LOADING,false),LOADING);
 const complete={...a,completeMode:true,completeStatistics:{races:a.races,ghostSessions:a.ghostSessions}};
 assert.strictEqual(select(complete,'a',EMPTY,LOADING,true),complete);
 assert.strictEqual(select(complete,'a',EMPTY,LOADING,false),LOADING);
 assert.strictEqual(select(a,'a',EMPTY,LOADING,true),LOADING);
 assert.strictEqual(select(complete,'b',EMPTY,LOADING,true),LOADING);
 assert.deepEqual(start(complete,'a',EMPTY,true).races,[]);
 assert.equal(start(complete,'a',EMPTY,true).completeStatistics,undefined);
 const oldSession=new AbortController(), newSession=new AbortController();
 const bounded={...a,completeMode:false,sessionScope:oldSession.signal};
 assert.strictEqual(select(bounded,'a',EMPTY,LOADING,false,newSession.signal),LOADING);
 assert.strictEqual(select({...bounded,trainingFields:'times'},'a',EMPTY,LOADING,false,oldSession.signal,'performance'),LOADING);
 assert.deepEqual(start({...bounded,trainingFields:'performance'},'a',EMPTY,false,oldSession.signal,'times').ghostSessions,[]);
 const loading=start(bounded,'a',EMPTY,false,newSession.signal);
 assert.deepEqual(loading.races,[]);
 assert.deepEqual(loading.ghostSessions,[]);
 assert.equal(loading.loading,true);
 assert.strictEqual(loading.sessionScope,newSession.signal);
 assert.strictEqual(start(bounded,'a',EMPTY,false,oldSession.signal).races,a.races);
 const old={...complete,sessionScope:oldSession.signal};
 assert.strictEqual(select(old,'a',EMPTY,LOADING,true,oldSession.signal),old);
 assert.strictEqual(select(old,'a',EMPTY,LOADING,true,newSession.signal),LOADING);
 assert.match(s,/calculateActivityTotals\(statisticsRaces, statisticsGhostSessions,/);
 assert.match(s,/return \{ races: visibleState.races, ghostSessions: visibleState.ghostSessions,\s*loading: visibleState.loading, error: visibleState.error,/);
 assert.equal((s.match(/if \(active\) setState\(\{\s*ownerId: userId!,/g)||[]).length,2);
});

test('archived personal times validate ownership and uniqueness before history conversion',()=>{
 const s=readFileSync(new URL('../src/hooks/useRunnerHistory.ts',import.meta.url),'utf8');
 const archive=s.slice(s.indexOf("supabase.from('archived_personal_duel_times')"),s.indexOf('if (active) setState({'));
 assert.match(archive,/\.select\('id,user_id,occurred_at,target_distance_m,time_ms,steps_count,distance_m'\)/);
 assert.match(archive,/\.eq\('user_id', userId\)/);
 assert.match(archive,/if \(!active\) return;/);
 const guard=archive.match(/if \(!hasUniqueOwnedHistoryRows\(response.data, 'id', userId!\)\) throw new Error\('Contradictory archived history response'\);/);
 assert.ok(guard);
 assert.ok(archive.indexOf(guard[0])<archive.indexOf('archive = archivedPersonalTimes'));
 const check=new Function('response','userId','hasUniqueOwnedHistoryRows',guard[0].replace('userId!','userId')+'return true;');
 const own={id:'a',user_id:'owner',time_ms:8000};
 for(const rows of [[],[own],[own,{...own,id:'b'}]]) assert.equal(check({data:rows},'owner',hasUniqueOwnedHistoryRows),true);
 for(const rows of [[own,own],[{...own,user_id:'foreign'}],[{...own,user_id:undefined}],[{...own,id:''}],[{...own,id:42}],[null],[[]]]) {
   assert.throws(()=>check({data:rows},'owner',hasUniqueOwnedHistoryRows),/Contradictory archived history response/);
 }
});

test('malformed paired response stops queued RPCs before publishing a snapshot',async()=>{
 const s=readFileSync(new URL('../src/hooks/useRunnerHistory.ts',import.meta.url),'utf8');
 const start=s.indexOf('const pairResponses = await mapWithConcurrency(completed, 4, async duel => {');
 const end=s.indexOf('});',s.indexOf('return response;',start));
 assert.ok(start>=0&&end>start);
 const body=s.slice(s.indexOf('async duel => {',start)+'async duel => {'.length,end);
 const buildWorker=new Function('supabase','active','batch','withRequestDeadline','return async duel => {'+body+'}');
 const batch=new AbortController();
 const makeWorker=(supabase,active)=>buildWorker({rpc:(...args)=>({abortSignal:signal=>{assert.ok(signal);return supabase.rpc(...args);}})},active,batch,(request,ms,parent)=>{assert.equal(ms,15000);assert.strictEqual(parent,batch.signal);return request(parent);});
 const started=[];let release;
 const supabase={rpc:async (name,{p_duel_id:id})=>{
   started.push(id);
   if(id===0)return {data:null,error:null};
   await new Promise(resolve=>{release=resolve;});
   return {data:[],error:null};
 }};
 const result=mapWithConcurrency([0,1,2,3,4].map(id=>({id})),2,makeWorker(supabase,true));
 assert.deepEqual(started,[0,1]);
 await assert.rejects(result,/Invalid paired history response/);
 release();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(started,[0,1]);
 const valid=makeWorker({rpc:async()=>({data:[],error:null})},true);
 assert.deepEqual(await valid({id:0}),{data:[],error:null});
 const err=new Error('offline');
 await assert.rejects(makeWorker({rpc:async()=>({data:[],error:err})},true)({id:0}),e=>e===err);
 await assert.rejects(makeWorker({rpc:async()=>assert.fail('retired read')},false)({id:0}),/Retired history request/);
});
