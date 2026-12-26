import {displayRunnerName as display} from '../src/lib/displayRunnerName.ts';
import {createDuelFinishEvidence,nextDuelReadFailure} from '../src/lib/duelFinishEvidence.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createFinishRefresh} from '../src/lib/finishRefresh.ts';
import {subscribeVisibleRefresh} from '../src/lib/visibleRefresh.ts';
import {raceForeground} from '../src/lib/raceForeground.ts';
import {validateDuelResultRows} from '../src/lib/duelOutcome.ts';

test('poll, focus and visibility triggers cannot overlap a pending result read',async()=>{
 let calls=0,release;
 const refresh=createFinishRefresh(()=>{calls++;return new Promise(resolve=>{release=resolve;});},()=>assert.fail('unexpected error'));
 const first=refresh.refresh();
 await Promise.all([refresh.refresh(),refresh.refresh(),refresh.refresh()]);
 assert.equal(calls,1);
 release();await first;
 const second=refresh.refresh();assert.equal(calls,2);
 release();await second;
});
test('a rejected read reports an error and permits a later retry',async()=>{
 let calls=0,errors=0;
 const refresh=createFinishRefresh(async()=>{if(++calls===1)throw Error('offline');},()=>{errors++;});
 await refresh.refresh();assert.equal(errors,1);
 await refresh.refresh();assert.equal(calls,2);assert.equal(errors,1);
});
test('closing a result screen ignores late failure and refuses further reads',async()=>{
 let calls=0,errors=0,reject;
 const refresh=createFinishRefresh(()=>{calls++;return new Promise((_,r)=>{reject=r;});},()=>{errors++;});
 const first=refresh.refresh();refresh.close();
 reject(Error('late network failure'));await first;await refresh.refresh();
 assert.equal(calls,1);assert.equal(errors,0);
});
test('finish screen owns its polling lifetime and guards successful responses',()=>{
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 assert.match(source,/const request = createFinishRefresh\(async \(\) =>/);
 assert.match(source,/await withRequestDeadline\(signal => supabase.from\('duels'\)[\s\S]*?\.abortSignal\(signal\)\.eq\('id', duelId\)\.maybeSingle\(\), 15000, recoveryController\.signal\);\s*if \(!active \|\| recoveryController\.signal\.aborted\) return;/);
 assert.match(source,/const resultsResponse = await getDuelResults\(supabase, duelId, recoveryController\.signal\);\s*if \(!active \|\| recoveryController\.signal\.aborted\) return;/);
 assert.match(source,/const refresh = request.refresh;/);
 assert.match(source,/active = false;\s*request.close\(\);\s*recoveryController\.abort\(\);/);
 assert.match(source,/window.clearInterval\(timer\)/);
});

test('confirmed absence or nonmembership clears all previously displayed result data',()=>{
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 const denied=source.slice(source.indexOf('if (!duel ||'),source.indexOf('const resultsResponse = await'));
 assert.match(denied,/duel.host_user_id !== userId && duel.challenger_user_id !== userId/);
 assert.match(denied,/setRows\(\[\]\);\s*setHostId\(null\);\s*setChallengerId\(null\);\s*setStatus\('unavailable'\);/);
 assert.match(denied,/return;/);
 assert.ok(source.indexOf('if (!duel ||') < source.indexOf('await getDuelResults(supabase, duelId, recoveryController.signal)'));
});
test('temporary query errors remain distinct from confirmed access loss',()=>{
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 const transient=source.slice(source.indexOf('if (duelResponse.error)'),source.indexOf('const duel = duelResponse.data'));
 assert.match(transient,/setFetchError\(/);
 assert.doesNotMatch(transient,/setRows|setStatus/);
});
test('a different duel cannot inherit the previous finish screen state',()=>{
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 assert.match(source,/<DuelFinishScreen\s+key=\{race.duelId\}/);
});

test('confirmed abandonment never depends on a result RPC',()=>{
 const s=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 const abandoned=s.slice(s.indexOf("if (duel.status === 'abandoned')"),s.indexOf('const resultsResponse = await'));
 assert.match(abandoned,/setRows\(\[\]\);/);
 assert.match(abandoned,/setStatus\('abandoned'\);\s*setFetchError\(null\);\s*return;/);
 assert.ok(s.indexOf("if (duel.status === 'abandoned')")<s.indexOf('await getDuelResults(supabase, duelId, recoveryController.signal)'));
});
test('missing results can be minimized and cancellation allows a local exit without retrying or aborting the duel',()=>{
 const s=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 assert.match(s,/const terminalWithoutResult = status === 'abandoned' \|\| status === 'unavailable' \|\|\s*\(status === 'completed' && !completed\);/);
 assert.match(s,/submissionError && !completed && !terminalWithoutResult/);
 assert.match(s,/!completed && !terminalWithoutResult && \(/);
 assert.match(s,/\) : terminalWithoutResult \? \(\s*<button[^>]*onClick=\{onClose\}/);
 assert.match(s,/const canMinimize = status === 'unavailable' \|\| \(regular && !onRetryLocal && !!readFailure\?\.repeated/);
 const missing=s.slice(s.indexOf(") : canMinimize ? ("),s.indexOf(") : terminalWithoutResult ? ("));
 assert.match(missing,/minimize\(true\)/);
 assert.doesNotMatch(missing,/onClose|onAbort|onRetrySubmit/);
 assert.doesNotMatch(s,/status === 'unavailable'[^\n]*\n\s*pendingTrace\.discard/);
 assert.match(s,/status === 'abandoned' \? 'ABGEBROCHEN · ZUR KARTE »' : 'ZUR KARTE »'/);
});
test('an unexpected server status is not treated as confirmed absence',()=>{
 const s=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 assert.match(s,/duel.status === 'matched' \? 'matched' : 'unexpected'/);
 assert.doesNotMatch(s,/duel.status === 'matched' \? 'matched' : 'unavailable'/);
});

test('a wrong duel ID is rejected before participant, terminal or result processing',()=>{
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 const guardStart=source.indexOf('if (duel && duel.id !== duelId)');
 const membership=source.indexOf('if (!duel ||');
 assert.ok(guardStart>=0 && membership>guardStart);
 const guard=source.slice(guardStart,membership);
 assert.match(guard,/if \(duel && duel.id !== duelId\) \{\s*setFetchError\([^;]+\);\s*return;\s*\}/);
 assert.doesNotMatch(guard,/setStatus|setRows|setHostId|setChallengerId|getDuelResults/);
 assert.ok(membership<source.indexOf("if (duel.status === 'abandoned')"));
 assert.ok(membership<source.indexOf("if (duel.status === 'completed')"));
});

test('missing or malformed result lists are read failures and retain prior results',()=>{
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 const start=source.indexOf('if (!Array.isArray(resultsResponse.data))');
 const end=source.indexOf('// Do not replace a confirmed snapshot',start);
 assert.ok(start>=0&&end>start);
 const guard=source.slice(start,end);
 assert.doesNotMatch(guard,/setRows|setStatus|setHostId|setChallengerId/);
 const check=new Function('resultsResponse','setFetchError',guard+'return true;');
 for(const invalid of [null,undefined,{},'bad',42]){
  let message;
  assert.equal(check({data:invalid},x=>{message=x;}),undefined);
  assert.match(message,/Rennergebnisse konnten nicht eindeutig geladen werden/);
 }
 for(const data of [[],[{user_id:'runner',time_ms:9000}]]) assert.equal(check({data},()=>assert.fail('valid list rejected')),true);
 assert.match(source,/setRows\(resultsResponse.data as DuelResultRow\[\]\);/);
 assert.doesNotMatch(source,/resultsResponse.data \?\? \[\]/);
});
test('malformed optional participant names cannot crash the result display',()=>{
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 for(const invalid of [undefined,null,42,{},[],false,'','  ','runner@example.invalid','X\u202eAdmin',
   '10000000-0000-4000-8000-000000000001','X'.repeat(25)]) assert.equal(display(invalid),'RUNNER');
 assert.equal(display('🚀'.repeat(24)),'🚀'.repeat(24));
 assert.match(source,/displayRunnerName\(rematch\?\.peer.name \?\? other.username\)/);
 assert.equal(display(' Runner A '),'Runner A');
 assert.match(source,/displayRunnerName\(mine\?\.username\)/);
 assert.match(source,/displayRunnerName\(other\?\.username\)/);
});

test('contradictory participant snapshots cannot replace confirmed finish rows',()=>{
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 const start=source.indexOf('if (validateDuelResultRows(resultsResponse.data');
 const end=source.indexOf('if (!evidence.acceptsTimes',start);
 assert.ok(start>=0&&end>start);
 const guard=source.slice(start,end);
 assert.doesNotMatch(guard,/setRows|setStatus|setHostId|setChallengerId/);
 assert.ok(end<source.indexOf('setRows(resultsResponse.data as DuelResultRow[]);',end));
 const check=new Function('resultsResponse','duel','validateDuelResultRows','setFetchError',guard.replace(' as DuelResultRow[]','')+'return true;');
 const duel={host_user_id:'host',challenger_user_id:'challenger'};
 const a={user_id:'host',time_ms:9000},b={user_id:'challenger',time_ms:10000};
 for(const rows of [[a,a],[a,{...b,user_id:'foreign'}],[a,{...b,time_ms:0}],[a,{...b,time_ms:NaN}],[null],[a,b,b]]){
  let error;
  assert.equal(check({data:rows},duel,validateDuelResultRows,x=>{error=x;}),undefined);
  assert.match(error,/Widersprüchliche Rennergebnisse/);
 }
 for(const rows of [[],[a],[a,b],[b,a]]) assert.equal(check({data:rows},duel,validateDuelResultRows,()=>assert.fail('valid rows rejected')),true);
});

test('a temporarily invisible duel can recover only the same pair and exact prior times',async()=>{
 for(const target of [50,60,100,75]){
  const s=finishHarness(target);
  const original={...s.duel};
  const first={user_id:'host',time_ms:9000};
  s.results=[first];await s.read();
  assert.equal(s.status,'matched');
  for(const hidden of [null,{...original,host_user_id:'different'}]){
   s.duel=hidden;await s.read();
   assert.equal(s.status,'unavailable');assert.deepEqual(s.shown,[]);
   assert.equal(s.host,null);assert.equal(s.rival,null);assert.equal(s.distance,undefined);
  }
  s.duel={...original,challenger_user_id:'other'};await s.read();
  assert.equal(s.status,'unavailable');assert.equal(s.reads,1);
  s.duel=original;s.results=[];await s.read();
  assert.equal(s.status,'unavailable');assert.deepEqual(s.shown,[]);
  s.results=[first];await s.read();
  assert.equal(s.status,'matched');assert.deepEqual(s.shown,[first]);assert.equal(s.error,null);
  s.duel={...original,status:'completed'};
  s.results=[first,{user_id:'rival',time_ms:9001}];await s.read();
  assert.equal(s.status,'completed');assert.equal(s.distance,target);
  assert.deepEqual(s.shown,s.results);
 }
});

test('contradictory terminal responses cannot retire or poison a temporarily missing finish',async()=>{
 for(const status of ['completed','abandoned']){
  const s=finishHarness();
  const race=s.duel;
  await s.read();
  s.duel=null;await s.read();
  s.duel={...race,status,challenger_user_id:'substitute'};await s.read();
  assert.equal(s.status,'unavailable');assert.equal(s.reads,1);
  s.duel=race;await s.read();
  assert.equal(s.status,'matched');assert.equal(s.error,null);
 }
});

test('confirmed terminal finish states cannot regress to waiting or enable another write',async()=>{
 const rows=[{user_id:'host',time_ms:9000},{user_id:'rival',time_ms:10000}];
 for(const terminal of ['completed','abandoned']){
  const s=finishHarness();
  s.results=rows;
  await s.read();assert.equal(s.status,'matched');assert.equal(s.distance,undefined);
  s.duel.status=terminal;await s.read();
  assert.equal(s.status,terminal);assert.deepEqual(s.shown,terminal==='completed'?rows:[]);
  assert.equal(s.distance,terminal==='completed'?60:undefined);
  const before=s.reads;
  for(const stale of ['matched','open','unknown',null,terminal==='completed'?'abandoned':'completed']){
   s.duel.status=stale;await s.read();
   assert.equal(s.status,terminal);
   assert.equal(s.reads,before);
   assert.deepEqual(s.shown,terminal==='completed'?rows:[]);
   assert.match(s.error,/Rennstatus ist widersprüchlich/);
  }
  s.duel.status=terminal;await s.read();assert.equal(s.error,null);
  const prior=s.duel;
  s.duel=null;await s.read();assert.equal(s.status,'unavailable');assert.deepEqual(s.shown,[]);
  assert.equal(s.distance,undefined);
  s.duel={...prior,status:'matched'};await s.read();assert.equal(s.status,'unavailable');
  s.duel=prior;await s.read();assert.equal(s.status,terminal);assert.equal(s.error,null);
  assert.deepEqual(s.shown,terminal==='completed'?rows:[]);
 }
});

test('finish reads time out independently, retain confirmed state and recover without accepting late responses',{timeout:3000},async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 const db=readFileSync(new URL('../src/db/getDuelResults.ts',import.meta.url),'utf8');
 const bounded=(fn,ms,parent)=>{assert.equal(ms,15000);assert.ok(parent instanceof AbortSignal);return withRequestDeadline(fn,25,parent);};
 const makeRpc=new Function('withRequestDeadline',db.slice(db.indexOf('export async function')).replace('export async function getDuelResults(supabase: SupabaseClient, duelId: string, parentSignal?: AbortSignal)','async function getDuelResults(supabase, duelId, parentSignal)')+'return getDuelResults;');
 const getDuelResults=makeRpc(bounded);
 const start=source.indexOf("let terminalConfirmed = '';");
 const end=source.indexOf('const refresh = request.refresh;',start);
 assert.ok(start>=0&&end>start);
 const block=source.slice(start,end).replaceAll(' as DuelResultRow[]','');
 const setup=new Function('supabase','duelId','userId','withRequestDeadline','getDuelResults','createFinishRefresh','validateDuelResultRows','setRows','setHostId','setChallengerId','setStatus','setFetchError','setConfirmedTarget','createDuelFinishEvidence','targetDistanceM','matchesStartedRace','uncertainRef','setVerifiedAttempt','let active = true;const foreground={visible:()=>true},stopVisibleRefresh={canPoll:()=>true};'+block+'return request;');
 for(const target of [50,60,100])for(const stalled of ['status','results']){
  const duel={id:'duel',status:'completed',host_user_id:'runner',challenger_user_id:'rival',target_distance_m:target};
  const rows=[{user_id:'runner',time_ms:8000},{user_id:'rival',time_ms:9000}];
  const calls=[],signals=[],errors=[],distances=[];
  let status='loading',shown=[],release,markStarted,stalledOnce=false;
  const started=new Promise(resolve=>{markStarted=resolve;});
  const read=(kind,signal)=>{
   calls.push(kind);signals.push(signal);
   assert.ok(signal instanceof AbortSignal);
   if(kind===stalled&&!stalledOnce){
    stalledOnce=true;
    return new Promise(resolve=>{release=resolve;markStarted();});
   }
   return Promise.resolve({data:kind==='status'?duel:rows,error:null});
  };
  const supabase={from:table=>{
   assert.equal(table,'duels');
   let signal;
   const q={select:()=>q,abortSignal:s=>{signal=s;return q;},eq:(key,id)=>{assert.equal(key,'id');assert.equal(id,'duel');return q;},maybeSingle:()=>read('status',signal)};
   return q;
  },rpc:(name,args)=>{
   assert.equal(name,'get_duel_results');assert.deepEqual(args,{p_duel_id:'duel'});
   return {abortSignal:signal=>read('results',signal)};
  }};
  const request=setup(supabase,'duel','runner',bounded,getDuelResults,createFinishRefresh,validateDuelResultRows,x=>{shown=x;},()=>{},()=>{},x=>{status=x;},x=>errors.push(x),x=>distances.push(x),createDuelFinishEvidence,target,()=>true,{current:null},()=>{});
  const first=request.refresh();
  await started;
  assert.equal(status,stalled==='results'?'completed':'loading');
  await request.refresh(true);await request.refresh(true);await request.refresh();
  await first;
  assert.deepEqual(calls,stalled==='status'?['status','status','results']:['status','results','status','results']);
  assert.equal(signals[stalled==='status'?0:1].aborted,true);
  assert.equal(status,'completed');
  assert.deepEqual(shown,rows);
  assert.match(errors[0],/Rennstatus konnte nicht geladen werden/);
  assert.equal(errors.at(-1),null);
  assert.deepEqual(distances,[target]);
  release({data:stalled==='status'?{...duel,status:'abandoned'}:[{user_id:'runner',time_ms:1}],error:null});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(status,'completed');assert.deepEqual(shown,rows);
  request.close();
 }
 const ghost=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 assert.match(ghost,/await withRequestDeadline\(signal => supabase.from\('ghost_run_sessions'\)/);
});

async function finishEffect(){
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 const db=readFileSync(new URL('../src/db/getDuelResults.ts',import.meta.url),'utf8');
 const getDuelResults=new Function('withRequestDeadline',db.slice(db.indexOf('export async function')).replace('export async function getDuelResults(supabase: SupabaseClient, duelId: string, parentSignal?: AbortSignal)','async function getDuelResults(supabase, duelId, parentSignal)')+'return getDuelResults;')(withRequestDeadline);
 const start=source.indexOf('  useEffect(() => {\n    if (isDemo) return;');
 const end=source.indexOf('  const validatedResults =',start);
 assert.ok(start>=0&&end>start);
 const block=source.slice(start,end).replaceAll(' as DuelResultRow[]','');
 const setup=new Function('useEffect','isDemo','supabase','duelId','userId','withRequestDeadline','getDuelResults','createFinishRefresh','validateDuelResultRows','setRows','setHostId','setChallengerId','setStatus','setFetchError','document','window','subscribeVisibleRefresh','refreshResults','createDuelFinishEvidence','targetDistanceM','matchesStartedRace','uncertainRef','setVerifiedAttempt','raceForeground','setConfirmAbort','setConfirmedTarget',block);
 return {setup,getDuelResults,withRequestDeadline};
}

for(const distance of [50,60,100,75]) test('returning to '+distance+' m retires stale receipts and keeps the confirmed time',async()=>{
 const {setup,getDuelResults,withRequestDeadline}=await finishEffect();
 for(const gap of ['pause','resume alone','pagehide','hidden']){
  const check=Object.assign(new EventTarget(),{open:false});
  const doc=Object.assign(new EventTarget(),{visibilityState:'visible',querySelector:()=>check.open?check:null});
  let tick,cleanup,proof,rows,confirming=true;
  const win=Object.assign(new EventTarget(),{setInterval:fn=>{tick=fn;return 1;},clearInterval:()=>{}});
  const duel={id:'duel',status:'matched',host_user_id:'runner',challenger_user_id:'rival',target_distance_m:distance};
  const q={select:()=>q,abortSignal:()=>q,eq:()=>q,maybeSingle:async()=>({data:duel,error:null})};
  const reads=[],errors=[],refresh={},attempt={unconfirmed:true};
  const supabase={from:()=>q,rpc:()=>({abortSignal:signal=>{
   const deferred=Promise.withResolvers();
   reads.push({...deferred,signal});
   return deferred.promise;
  }})};
  const turn=()=>new Promise(setImmediate);
  // Node can clear currentTarget after the first listener. In the WebView
  // both the foreground observer and the screen listen on the same document.
  const send=(target,name)=>target.dispatchEvent(Object.defineProperty(new Event(name),'currentTarget',{value:target}));
  const noop=()=>{};
  setup(fn=>{cleanup=fn();},false,supabase,'duel','runner',withRequestDeadline,getDuelResults,createFinishRefresh,
   validateDuelResultRows,v=>{rows=v;},noop,noop,noop,v=>{if(v)errors.push(v);},doc,win,subscribeVisibleRefresh,
   refresh,createDuelFinishEvidence,distance,()=>true,{current:attempt},v=>{proof=v;},()=>raceForeground(doc,win),v=>{confirming=v;},noop);
  try{
   await turn();
   reads[0].resolve({data:[],error:null});
   await turn();
   assert.ok(proof);
   const previous=proof;
   const pending=refresh.current();
   await turn();
   if(gap==='pagehide')send(win,'pagehide');
   else if(gap==='hidden'){doc.visibilityState='hidden';send(doc,'visibilitychange');}
   else if(gap==='pause')send(doc,'pause');
   else {check.open=true;send(doc,'resume');}
   assert.equal(proof,null,gap);
   assert.ok(previous.signal.aborted && reads[1].signal.aborted);
   assert.equal(confirming,false);
   reads[1].resolve({data:[],error:null});
   await pending;
   tick();send(win,'online');await turn();
   assert.equal(reads.length,2);
   assert.equal(proof,null);
   if(gap==='pagehide')send(win,'pageshow');
   else if(gap==='hidden'){doc.visibilityState='visible';send(doc,'visibilitychange');}
   else if(gap==='pause')send(doc,'resume');
   else {check.open=false;send(check,'close');}
   await turn();
   assert.equal(reads.length,3);
   assert.equal(proof,null);
   const times=[{user_id:'runner',time_ms:8100}];
   reads[2].resolve({data:times,error:null});
   await turn();
   assert.equal(proof.attempt,attempt);
   assert.equal(proof.signal.aborted,false);
   assert.deepEqual(errors,[]);
   if(gap==='pause'){
    const saved=proof;
    const older=refresh.current();
    await turn();
    const recovery=refresh.current('lost-abort');
    assert.ok(reads[3].signal.aborted && saved.signal.aborted);
    reads[3].resolve({data:times,error:null});
    await turn();
    assert.equal(proof,null);
    assert.equal(reads.length,5);
    reads[4].resolve({data:[],error:null});
    await Promise.all([older,recovery]);
   }else{
    send(doc,'pause');send(doc,'resume');await turn();
    reads[3].resolve({data:[],error:null});
    await turn();
   }
   assert.deepEqual(rows,times);
   assert.equal(proof,null);
   assert.deepEqual(errors,['Bereits bestätigte Zeiten fehlen oder weichen ab.']);
  } finally {cleanup();}
 }
});

test('retiring a duel finish effect aborts either read and suppresses queued refresh and late results',async()=>{
 const {setup,getDuelResults,withRequestDeadline}=await finishEffect();
 for(const stalled of ['status','results']){
  const duel={id:'duel',status:'completed',host_user_id:'runner',challenger_user_id:'rival',target_distance_m:60};
  const calls=[],changes=[],listeners=new Map();
  let release,markStarted,child,cleanup;
  const started=new Promise(resolve=>{markStarted=resolve;});
  const read=(kind,signal)=>{
   calls.push(kind);
   if(kind===stalled){child=signal;return new Promise(r=>{release=r;markStarted();});}
   return Promise.resolve({data:duel,error:null});
  };
  let signal;
  const q={select:()=>q,abortSignal:s=>{signal=s;return q;},eq:()=>q,maybeSingle:()=>read('status',signal)};
  const supabase={from:()=>q,rpc:()=>({abortSignal:s=>read('results',s)})};
  const events={addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)};
  const setter=key=>value=>changes.push([key,value]);
  const refreshResults={};
  setup(fn=>{cleanup=fn();},false,supabase,'duel','runner',withRequestDeadline,getDuelResults,createFinishRefresh,validateDuelResultRows,setter('rows'),setter('host'),setter('challenger'),setter('status'),setter('error'),{...events,visibilityState:'visible'},{...events,setInterval:()=>1,clearInterval:()=>{}},subscribeVisibleRefresh,refreshResults,createDuelFinishEvidence,60,()=>true,{current:null},()=>{},()=>({visible:()=>true}),()=>{},()=>{});
  await started;
  const queued=listeners.get('online');queued();
  assert.equal(typeof refreshResults.current,'function');
  const receiptRead=refreshResults.current();
  const before=changes.slice();
  cleanup();assert.equal(child.aborted,true);await receiptRead;await refreshResults.current();
  release({data:stalled==='status'?duel:[{user_id:'runner',time_ms:8000},{user_id:'rival',time_ms:9000}],error:null});
  await new Promise(resolve=>setImmediate(resolve));queued();
  assert.deepEqual(calls,stalled==='status'?['status']:['status','results']);
  assert.deepEqual(changes,before);assert.equal(listeners.size,0);
 }
});

test('a receipt must wait for the fresh read behind an older poll',async()=>{
 const reads=[];
 const request=createFinishRefresh(()=>new Promise(resolve=>reads.push(resolve)),()=>assert.fail('read failed'));
 const poll=request.refresh();
 let recovered=0;
 const receipt=()=>request.refreshAndWait().then(()=>recovered++);
 const checks=Promise.all([receipt(),receipt()]);
 await request.refresh(true);
 assert.equal(reads.length,1);
 reads[0]();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(recovered,0);
 assert.equal(reads.length,2);
 reads[1]();
 await Promise.all([checks,poll]);
 assert.equal(recovered,2);
 assert.equal(reads.length,2);
});

function finishHarness(target=60) {
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 const start=source.indexOf("let terminalConfirmed = '';");
 const end=source.indexOf('}, () => {',start);
 assert.ok(start>=0&&end>start);
 const block=source.slice(start,end).replace('const request = createFinishRefresh(async () => {','return async () => {').replaceAll(' as DuelResultRow[]','')+'};';
 const createRead=new Function('supabase','duelId','userId','getDuelResults','withRequestDeadline','validateDuelResultRows','setRows','setHostId','setChallengerId','setStatus','setFetchError','setConfirmedTarget','createDuelFinishEvidence','targetDistanceM','matchesStartedRace','uncertainRef','setVerifiedAttempt','let active = true;const foreground={visible:()=>true},stopVisibleRefresh={canPoll:()=>true};'+block);
 const state={duel:{id:'duel',host_user_id:'host',challenger_user_id:'rival',status:'matched',target_distance_m:target},
   status:'loading',error:null,readFailure:null,shown:[],reads:0,results:[],attempt:{current:null}};
 const supabase={from:()=>({select:()=>({abortSignal:()=>({eq:()=>({maybeSingle:async()=>({data:state.duel,error:null})})})})})};
 state.read=createRead(supabase,'duel','host',async()=>{
   state.reads++;
   return state.rpc ? state.rpc() : {data:state.results,error:null};
 },fn=>fn(new AbortController().signal),validateDuelResultRows,x=>{state.shown=x;},x=>{state.host=x;},x=>{state.rival=x;},
   x=>{state.status=x;},x=>{state.error=x;state.readFailure=nextDuelReadFailure(state.readFailure,x);},
   x=>{state.distance=x;},createDuelFinishEvidence,target,()=>true,state.attempt,x=>{state.verified=x?.attempt;});
 return state;
}

test('waiting for an opponent or a verdict keeps the last snapshot until a valid refresh',async()=>{
 const pair=[{user_id:'host',time_ms:8214},{user_id:'rival',time_ms:8213}];
 for(const rows of [pair.slice(0,1),pair]){
  const s=finishHarness();
  s.results=rows;await s.read();
  assert.equal(s.readFailure,null);
  s.rpc=async()=>({error:{message:'unavailable'}});
  await s.read();
  assert.equal(s.readFailure.repeated,false);
  assert.match(s.readFailure.message,/Rennstatus konnte nicht geladen werden/);
  assert.deepEqual(s.shown,rows);
  // A contradictory response is another failure, not a recovery.
  s.rpc=undefined;s.results=[];await s.read();
  assert.equal(s.readFailure.repeated,true);
  assert.match(s.readFailure.message,/bestätigte Zeiten fehlen/);
  assert.deepEqual(s.shown,rows);assert.equal(s.status,'matched');
  s.results=pair;await s.read();
  assert.equal(s.readFailure,null);assert.deepEqual(s.shown,pair);
  s.results=null;await s.read();
  assert.equal(s.readFailure.repeated,false);
 }
});

test('a matched pair cannot become a win on a mismatched completion or a stalled final read',async()=>{
 const rows=[{user_id:'host',time_ms:9000},{user_id:'rival',time_ms:10000}];
 for (const conflict of [{target_distance_m:100},{target_distance_m:undefined},{target_distance_m:'60'},
   {host_user_id:'rival',challenger_user_id:'host'},{challenger_user_id:'substitute'}]){
  const s=finishHarness();
  s.results=rows;
  await s.read();
  assert.deepEqual(s.shown,rows);
  const valid={...s.duel,status:'completed'};
  s.duel={...valid,...conflict};
  await s.read();
  assert.equal(s.status,'unavailable');assert.deepEqual(s.shown,[]);assert.ok(s.error);assert.equal(s.reads,1);
  s.duel=valid;
  await s.read();
  assert.deepEqual(s.shown,rows);assert.equal(s.distance,60);assert.equal(s.error,null);
 }
 const s=finishHarness();
 s.results=rows;await s.read();
 s.duel.status='completed';
 let release,started;
 const reading=new Promise(resolve=>{started=resolve;});
 s.rpc=()=>new Promise(resolve=>{release=resolve;started();});
 const request=s.read();await reading;
 assert.equal(s.status,'completed');assert.deepEqual(s.shown,[]);assert.equal(s.distance,undefined);
 release({error:{message:'timeout'}});await request;
 assert.deepEqual(s.shown,[]);assert.ok(s.error);
});

test('stored times cannot be erased, spliced or changed by later reads, including archive recovery',async()=>{
 for (const target of [50,60,100,75]) {
  const s=finishHarness(target);
  const a={user_id:'host',time_ms:9000}, b={user_id:'rival',time_ms:10000};
  s.results=[a];await s.read();
  for (const rows of [[],[b],[{...a,time_ms:11000}]]) {
   s.results=rows;await s.read();assert.deepEqual(s.shown,[a]);assert.ok(s.error);
  }
  s.duel.status='completed';
  s.results=[b];await s.read();assert.deepEqual(s.shown,[]);assert.ok(s.error);
  s.results=[a,b];await s.read();assert.equal(s.error,null);assert.equal(s.distance,target);
  for(const rows of [[],[a],[b],[{...a,time_ms:11000},b],[a,{...b,time_ms:9000}]]){
   s.results=rows;await s.read();assert.deepEqual(s.shown,[a,b]);assert.ok(s.error);
  }
  s.results=[b,{...a,trace_complete:true}];await s.read();
  assert.equal(s.error,null);assert.deepEqual(s.shown,s.results);
  s.duel.host_user_id='replacement';await s.read();
  assert.equal(s.status,'unavailable');assert.deepEqual(s.shown,[]);
 }
});

test('unconfirmed or invalid reads cannot enable a new write or declare a fractional result',()=>{
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 assert.match(source,/if \(status !== 'matched' \|\| fetchError \|\| resultDataError \|\| !mayRetry \|\| checking\) return;/);
 assert.match(source,/status === 'matched' && !fetchError && !resultDataError && mayRetry && \(/);
 for (const time_ms of [0.9,8000.5,Number.MAX_SAFE_INTEGER+1])
  assert.equal(validateDuelResultRows([{user_id:'host',time_ms}],'host','rival'),null);
});

test('only a clean snapshot started after this exact lost acknowledgement can permit retry',async()=>{
 for(const target of [50,60,100]){
  const state=finishHarness(target);
  for(let retry=0;retry<2;retry++){
   const snapshot=Promise.withResolvers(),started=Promise.withResolvers();
   state.rpc=()=>{started.resolve();return snapshot.promise;};
   const stale=state.read();
   await started.promise;
   const attempt={unconfirmed:true};
   state.attempt.current=attempt;
   snapshot.resolve({data:[],error:null});
   await stale;
   assert.notEqual(state.verified,attempt);
   for(const failure of [{data:null,error:{message:'gateway'}},{data:[{user_id:'foreign',time_ms:8000}],error:null}]){
    state.rpc=async()=>failure;
    await state.read();
    assert.ok(state.error);
    assert.notEqual(state.verified,attempt);
   }
   state.rpc=null;
   await state.read();
   assert.equal(state.error,null);
   assert.equal(state.verified,attempt);
   assert.deepEqual(state.shown,[]);
  }
  state.results=[{user_id:'host',time_ms:8123}];
  await state.read();
  assert.deepEqual(state.shown,state.results);
  state.results=[];
  await state.read();
  assert.ok(state.error);
  assert.equal(state.shown[0].time_ms,8123);
 }
});

test('pending time cards distinguish an unanswered lookup from an outstanding opponent time',()=>{
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 const start=source.indexOf('const pendingCards =');
 const end=source.indexOf('const awaitingVerdict =',start);
 assert.ok(start>0&&end>start);
 const cards=new Function('regular','status','mine','other','readFailure','resultDataError','currentReceipt=true',
   "const awaitingResult=regular && status==='matched' && mine!==undefined;"+
   source.slice(start,end)+'return [missingMine,missingOther,awaitingOther];');
 const mine={time_ms:8214},other={time_ms:8213};
 const failed=nextDuelReadFailure(null,'Offline');
 assert.deepEqual(cards(true,'loading'),[true,true,false]);
 assert.deepEqual(cards(true,'matched',undefined,other),[true,false,false]);
 assert.deepEqual(cards(true,'matched',mine),[false,true,true]);
 assert.deepEqual(cards(true,'matched',mine,undefined,null,null,false),[false,true,false]);
 assert.deepEqual(cards(true,'matched',mine,undefined,failed),[false,true,false]);
 assert.deepEqual(cards(true,'matched',mine,undefined,null,'Invalid pair'),[false,true,false]);
 assert.deepEqual(cards(true,'matched',mine,undefined,nextDuelReadFailure(failed,null)),[false,true,true]);
 assert.deepEqual(cards(true,'matched',mine,other,failed),[false,false,false]);
 for(const state of ['unavailable','abandoned','completed','unexpected']){
   assert.deepEqual(cards(true,state),[false,false,false]);
 }
 assert.deepEqual(cards(false,'matched',mine),[false,false,false]);
});
