import {isSprintDistance, SPRINT_DISTANCES} from '../src/lib/sprintDistance.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withRequestDeadline} from '../src/lib/requestDeadline.ts';
import {createFinishRefresh} from '../src/lib/finishRefresh.ts';
import {subscribeVisibleRefresh} from '../src/lib/visibleRefresh.ts';
import {mapWithConcurrency} from '../src/lib/mapWithConcurrency.ts';
import {getHistoryPairBatch} from '../src/db/getHistoryPairBatch.ts';
const source=readFileSync(new URL('../src/hooks/useRunnerHistory.ts',import.meta.url),'utf8');
test('all six history query paths including legacy Ghost fallback share the effect cancellation signal',()=>{
 assert.equal(source.split('.abortSignal(signal)').length-1,6);
 assert.equal(source.split('withRequestDeadline(signal =>').length-1,6);
 assert.equal(source.split('15000, batch.signal)').length-1,6);
 assert.match(source,/controller.signal.addEventListener\('abort', retireBatch, \{ once: true \}\)/);
 assert.match(source,/catch \{\s*\/\/[^\n]*\n\s*batch.abort\(\);/);
 assert.match(source,/finally \{\s*controller.signal.removeEventListener\('abort', retireBatch\);/);
 const fallback=source.slice(source.indexOf('const readTimes ='),source.indexOf('if (ghostResponse.error)'));
 assert.match(fallback,/\.eq\('user_id', userId\)\.in\('target_distance_m', SPRINT_DISTANCES\)\.order\('created_at', \{ ascending: false \}\)\.order\('id', \{ ascending: false \}\)\.limit\(150\)\.abortSignal\(signal\), 15000, batch.signal\)/);
 assert.match(fallback,/trainingFields==='times' \? readTimes\(\) : readPerformance\(\)/);
 assert.match(fallback,/trainingFields==='performance' &&\s*isMissingGhostAccelerationRead\(initialGhostResponse.status, initialGhostResponse.error\)\s*\? await readTimes\(\) : initialGhostResponse;\s*if \(!active\) return;/);
 assert.match(source,/active = false;\s*queue.close\(\);\s*controller.abort\(\);/);
 assert.ok(source.includes("if (!active) throw new Error('Retired history request')"));
});


test('actual history effect releases stalled stages and cancels only the failed or retired batch',async()=>{
 const start=source.indexOf('  useEffect(() => {\n    if (!userId) {');
 const end=source.indexOf('  // Calendar boundaries',start);
 assert.ok(start>=0&&end>start);
 const body=source.slice(start,end)
  .replaceAll('userId!','userId')
  .replace(' as StoredDuelResult[]','').replace('let duels: StoredDuel[]','let duels')
  .replace(' as StoredDuel[]','').replace('new Map<string, readonly PairedResult[]>()','new Map()')
  .replace(' as PairedResult[]','').replace('let archive: RaceHistoryItem[]','let archive')
  .replaceAll("import.meta.env.VITE_ACCOUNT_DELETION_REQUESTS_ENABLED === 'true'","true")
  .replace("await import('../db/readCompleteRunnerStatistics')","({readCompleteRunnerStatistics: readCompleteRunnerStatisticsMock})")
  .replace("import.meta.env.VITE_HISTORY_PAIR_BATCH_ENABLED === 'true'","batchEnabled")
  .replace(' as StoredArchivedPersonalTime[]','').replace(' as StoredGhostSession[]','');
 for(const stage of ['duel_results','ghost_run_sessions','fallback','duels','paired','archive','retire','batch']){
  const batchEnabled=stage==='batch';
  const EMPTY={ownerId:null,races:[],ghostSessions:[],loading:false,error:null};
  let state=EMPTY,cleanup,reads=0,stalled=false;
  const calls=[],updates=[],pending=[],listeners=new Map();
  const target=prefix=>({addEventListener:(name,fn)=>listeners.set(prefix+name,fn),removeEventListener:(name,fn)=>{assert.equal(listeners.get(prefix+name),fn);listeners.delete(prefix+name);}});
  const window=target('w:'),document={...target('d:'),visibilityState:'visible'};
  const requestRefresh={current:null};
  const own=Array.from({length:6},(_,i)=>({duel_id:String(i),user_id:'A'}));
  const duels=own.map(row=>({id:row.duel_id,status:'completed',target_distance_m:60}));
  const transport=(kind,signal)=>{
   const batch=reads;
   calls.push({kind,signal,batch});
   if(batch===1&&(kind===stage||stage==='retire'||(stage==='duel_results'&&kind==='ghost_run_sessions'))){
    stalled=true;
    return new Promise(resolve=>pending.push({resolve,kind,signal}));
   }
   if(kind==='ghost_run_sessions'&&stage==='fallback'&&batch===1)return Promise.resolve({error:{code:'missing'},status:400,data:null});
   return Promise.resolve({error:null,data:kind==='duel_results'?own:kind==='duels'?duels:[]});
  };
  const query=(table,columns)=>{const q={eq:()=>q,order:()=>q,limit:()=>q,in:()=>q,
   abortSignal:signal=>transport(table==='archived_personal_duel_times'?'archive':table==='ghost_run_sessions'&&!columns.includes('max_accel_mps2')?'fallback':table,signal)};return q;};
  const supabase={from:table=>({select:columns=>query(table,columns)}),rpc:(name,args)=>({abortSignal:signal=>name==='get_duel_history_pairs'
   ? transport('batch',signal).then(response=>({...response,data:args.p_duel_ids.map(duel_id=>({duel_id,results:[]}))}))
   : transport('paired',signal)})};
  const bounded=(fn,ms,parent)=>{assert.equal(ms,15000);return withRequestDeadline(fn,5,parent);};
  new Function('SPRINT_DISTANCES','isSprintDistance','useEffect','userId','EMPTY','setState','completeMode','sessionScope','readCompleteRunnerStatisticsMock','supabase','withRequestDeadline','createFinishRefresh','subscribeVisibleRefresh','mapWithConcurrency','getHistoryPairBatch','batchEnabled','isMissingGhostAccelerationRead','hasUniqueOwnedHistoryRows','hasRequestedDuelMetadata','hasValidGhostHistoryMeasurements','raceHistoryFromServer','archivedPersonalTimes','requestRefresh','refresh','window','document','trainingFields',body)(
   SPRINT_DISTANCES,isSprintDistance,fn=>{cleanup=fn();},'A',EMPTY,update=>{state=typeof update==='function'?update(state):update;if(state.loading)reads++;updates.push({...state});},false,undefined,()=>assert.fail('complete read must remain disabled'),supabase,bounded,createFinishRefresh,subscribeVisibleRefresh,mapWithConcurrency,
   (client,ids,signal)=>getHistoryPairBatch({rpc:(name,args)=>({abortSignal:()=>bounded(child=>client.rpc(name,args).abortSignal(child),15000,signal)})},ids,signal),batchEnabled,
   (_,error)=>error?.code==='missing',()=>true,()=>true,()=>true,()=>[],()=>[],requestRefresh,()=>requestRefresh.current?.(),window,document,'performance');
  for(let i=0;i<60&&!stalled;i++)await Promise.resolve();
  assert.ok(stalled,stage);assert.equal(reads,1);
  requestRefresh.current();requestRefresh.current();
  if(stage==='retire')cleanup();
  await new Promise(resolve=>setTimeout(resolve,30));
  if(stage==='retire'){
   assert.equal(reads,1);assert.equal(requestRefresh.current,null);assert.equal(listeners.size,0);
   assert.equal(updates.length,1);
  }else{
   assert.equal(reads,2,stage);
   assert.ok(updates.some(v=>!v.loading&&v.error));
   assert.equal(state.loading,false);assert.equal(state.error,null);
   assert.ok(calls.filter(c=>c.batch===2).every(c=>!c.signal.aborted));
  }
  assert.ok(pending.every(p=>p.signal.aborted));
  if(stage==='paired')assert.equal(calls.filter(c=>c.batch===1&&c.kind==='paired').length,4);
  if(stage==='batch'){assert.equal(calls.filter(c=>c.kind==='batch').length,2);assert.equal(calls.filter(c=>c.kind==='paired').length,0);}
  const count=updates.length;
  for(const p of pending)p.resolve({data:[],error:null});
  for(let i=0;i<20;i++)await Promise.resolve();
  assert.equal(updates.length,count);
  if(stage!=='retire')cleanup();
 }
});


test('all bounded history sources have stable server ordering before their existing limit',()=>{
 const duel=source.split("supabase.from('duel_results')")[1].split('.abortSignal')[0];
 assert.ok(duel.includes(".order('created_at', { ascending: false }).order('duel_id', { ascending: false }).limit(150)"));
 const ghosts=source.split("supabase.from('ghost_run_sessions')").slice(1);
 assert.equal(ghosts.length,2);
 for(const q of ghosts) assert.ok(q.split('.abortSignal')[0].includes(".order('created_at', { ascending: false }).order('id', { ascending: false }).limit(150)"));
 const archive=source.split("supabase.from('archived_personal_duel_times')")[1].split('.abortSignal')[0];
 assert.ok(archive.includes(".order('occurred_at', { ascending:false }).order('id', { ascending: false }).limit(150)"));
});


test('complete history mode reuses the actual queue, keeps bounded lists and fails closed on retirement or error',async()=>{
 const start=source.indexOf('  useEffect(() => {\n    if (!userId) {');
 const end=source.indexOf('  // Calendar boundaries',start);
 const body=source.slice(start,end)
  .replaceAll('userId!','userId')
  .replace(' as StoredDuelResult[]','').replace('let duels: StoredDuel[]','let duels')
  .replace(' as StoredDuel[]','').replace('new Map<string, readonly PairedResult[]>()','new Map()')
  .replace(' as PairedResult[]','').replace('let archive: RaceHistoryItem[]','let archive')
  .replaceAll("import.meta.env.VITE_ACCOUNT_DELETION_REQUESTS_ENABLED === 'true'","true")
  .replace("import.meta.env.VITE_HISTORY_PAIR_BATCH_ENABLED === 'true'","false")
  .replace("await import('../db/readCompleteRunnerStatistics')","({readCompleteRunnerStatistics: readCompleteRunnerStatisticsMock})")
  .replace(' as StoredArchivedPersonalTime[]','').replace(' as StoredGhostSession[]','');
 const EMPTY={ownerId:null,races:[],ghostSessions:[],loading:false,error:null};
 const rows=Array.from({length:151},(_,i)=>({id:String(i)}));
 for(const stage of ['success','error','foreign','retire','session-change','session-after-success','missing-session']){
  let state=EMPTY,cleanup,release,signal,reads=0;const updates=[];
  const session=new AbortController();
  const requestRefresh={current:null};
  const target={addEventListener(){},removeEventListener(){},visibilityState:'visible'};
  const readCompleteRunnerStatisticsMock=(_client,owner,options)=>{
   assert.equal(owner,'A');assert.equal(options.includeArchive,true);signal=options.signal;reads++;
   return new Promise(resolve=>{release=resolve;});
  };
  const launch=new Function('useEffect','userId','EMPTY','setState','completeMode','sessionScope','readCompleteRunnerStatisticsMock','supabase','createFinishRefresh','subscribeVisibleRefresh','requestRefresh','refresh','window','document','trainingFields',body);
  launch(fn=>{cleanup=fn();},'A',EMPTY,update=>{state=typeof update==='function'?update(state):update;updates.push(state);},true,stage==='missing-session'?undefined:session.signal,readCompleteRunnerStatisticsMock,{from(){assert.fail('legacy reads must not run');}},createFinishRefresh,subscribeVisibleRefresh,requestRefresh,()=>requestRefresh.current?.(),target,target,'performance');
  for(let i=0;i<20&&!release;i++)await Promise.resolve();
  if(stage==='missing-session'){
   assert.equal(reads,0);assert.equal(state.loading,false);assert.match(state.error,/Vollständige Statistik/);cleanup();continue;
  }
  assert.equal(reads,1);assert.equal(state.loading,true);assert.equal(state.completeStatistics,undefined);
  if(stage==='retire'){cleanup();assert.equal(signal.aborted,true);}
  if(stage==='session-change'){session.abort();assert.equal(signal.aborted,true);requestRefresh.current?.();assert.equal(reads,1);}
  if(stage==='error')release(Promise.reject(Error('offline')));
  else release({ownerId:stage==='foreign'?'B':'A',races:rows,ghostSessions:rows,performance:{speed:10}});
  await new Promise(resolve=>setImmediate(resolve));
  if(stage==='success'||stage==='session-after-success'){
   assert.equal(state.races.length,150);assert.equal(state.ghostSessions.length,150);
   assert.strictEqual(state.completeStatistics.races,rows);assert.strictEqual(state.completeStatistics.ghostSessions,rows);
   assert.equal(state.completeStatistics.performance.speed,10);assert.equal(state.loading,false);assert.equal(state.error,null);
   if(stage==='session-after-success'){session.abort();assert.equal(state.completeStatistics,undefined);assert.deepEqual(state.races,[]);assert.match(state.error,/Sitzung/);requestRefresh.current?.();assert.equal(reads,1);}
  }else if(stage==='retire')assert.equal(updates.length,1);
  else if(stage==='session-change'){assert.equal(updates.length,2);assert.equal(state.completeStatistics,undefined);assert.match(state.error,/Sitzung/);}
  else {assert.equal(state.loading,false);assert.match(state.error,/Vollständige Statistik/);assert.equal(state.completeStatistics,undefined);assert.deepEqual(state.races,[]);}
  if(stage!=='retire')cleanup();
 }
 assert.match(source,/statisticsComplete: Boolean\(completeStatistics\)/);
 assert.match(source,/const statisticsRaces = completeStatistics\?\.races \?\? visibleState.races/);
});

test('bounded history filters sprint targets ahead of every cap, including archive and the six most recent Ghost runs',()=>{
 const ghost=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const queries=[...source.matchAll(/supabase\.from\('(duel_results|ghost_run_sessions|archived_personal_duel_times)'\)([^;]*?)\.limit\(150\)/g)];
 assert.deepEqual(queries.map(q=>q[1]),['duel_results','ghost_run_sessions','ghost_run_sessions','archived_personal_duel_times']);
 for(const [,table,query] of queries){
  if(table==='duel_results'){
   assert.ok(query.includes('duels!inner(target_distance_m)'));
   assert.ok(query.includes(".in('duels.target_distance_m', SPRINT_DISTANCES)"));
  }else assert.ok(query.includes(".in('target_distance_m', SPRINT_DISTANCES)"));
 }
 assert.match(ghost,/from\('ghost_run_sessions'\)[^;]+\.in\('target_distance_m', SPRINT_DISTANCES\)[^;]+\.limit\(6\)/);
});
