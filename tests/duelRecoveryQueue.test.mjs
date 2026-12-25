import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createDuelRecoveryQueue,isCurrentRecovery} from '../src/lib/duelRecovery.ts';
const turn=()=>new Promise(resolve=>setImmediate(resolve));
test('focus, visibility and interval triggers never overlap requests',async()=>{
 let calls=0,concurrent=0,peak=0;
 const releases=[];
 const queue=createDuelRecoveryQueue(async()=>{
  calls++;concurrent++;peak=Math.max(peak,concurrent);
  await new Promise(resolve=>releases.push(resolve));concurrent--;
 });
 queue.request();queue.request();queue.request();queue.request();
 assert.equal(calls,1);
 releases.shift()();await turn();assert.equal(calls,2);
 releases.shift()();await turn();assert.equal(calls,2);assert.equal(peak,1);
 queue.close();
});
test('closing recovery cancels queued retries; network rejection allows later retry',async()=>{
 let calls=0,release;
 const queue=createDuelRecoveryQueue(async()=>{
  calls++;
  if(calls===1)throw Error('offline');
  await new Promise(resolve=>{release=resolve;});
 });
 queue.request();await turn();queue.request();queue.request();
 assert.equal(calls,2);queue.close();release();await turn();queue.request();
 assert.equal(calls,2);
});
test('newer confirmed transition or changed account invalidates an old response',()=>{
 assert.equal(isCurrentRecovery(true,'a','a',3,3),true);
 for(const args of [[false,'a','a',3,3],[true,'b','a',3,3],[true,null,'a',3,3],[true,'a','a',4,3]]){
  assert.equal(isCurrentRecovery(...args),false);
 }
});
test('map checks account and revision after both reads and closes the queue',()=>{
 const screen=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const recovery=screen.slice(screen.indexOf('// Mobile Safari may suspend Realtime'),screen.indexOf('// No Realtime subscription'));
 assert.match(recovery,/createDuelRecoveryQueue\(async/);
 assert.match(recovery,/isCurrentRecovery\(active, finishAccountRef.current, authUser.id/);
 assert.match(recovery,/if \(!current\(\) \|\| recoveryController\.signal\.aborted\) return/);
 assert.match(recovery,/if \(!activeId\) \{\s*if \(error\) return;/);
 assert.match(recovery,/if \(!current\(\) \|\| statusError \|\| activeDuelIdRef.current !== activeId\) return/);
 assert.match(recovery,/active = false;\s*queue.close\(\);\s*recoveryController\.abort\(\)/);
 for(const name of ['clearAbortedDuel','showCompletedDuel','closeCompletedDuel','applyMatchedDuel']){
  const start=screen.indexOf('const '+name+' = React.useCallback');
  const end=screen.indexOf('}, [authUser?.id]);',start);
  assert.match(screen.slice(start,end),/recoveryRevisionRef.current \+= 1/);
 }
});

test('routine polls skip a slow recovery without scheduling an extra read',async()=>{
 let calls=0;
 const releases=[];
 const queue=createDuelRecoveryQueue(async()=>{
  calls++;
  await new Promise(resolve=>releases.push(resolve));
 });
 queue.poll();queue.poll();queue.poll();
 assert.equal(calls,1);
 releases.shift()();await turn();assert.equal(calls,1);
 queue.poll();assert.equal(calls,2);
 releases.shift()();await turn();queue.close();
});
test('explicit reconnect still schedules one follow-up while routine polls are skipped',async()=>{
 let calls=0;
 const releases=[];
 const queue=createDuelRecoveryQueue(async()=>{
  calls++;
  await new Promise(resolve=>releases.push(resolve));
 });
 queue.poll();queue.request();queue.request();queue.poll();
 assert.equal(calls,1);
 releases.shift()();await turn();assert.equal(calls,2);
 queue.poll();queue.poll();
 releases.shift()();await turn();assert.equal(calls,2);
 queue.close();queue.poll();queue.request();assert.equal(calls,2);
});
test('map uses routine polls only for the interval and explicit requests for visible reconnect',()=>{
 const screen=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const recovery=screen.slice(screen.indexOf('// Mobile Safari may suspend Realtime'),screen.indexOf('// No Realtime subscription'));
 assert.match(recovery,/setInterval\(\(\) => \{ if \(document.visibilityState === 'visible'\) queue.poll\(\); \}, 4_000\)/);
 assert.match(recovery,/const whenVisible = \(\) => \{\s*if \(document.visibilityState === 'visible'\) \{\s*queue.request\(\)/);
});

test('a rejected candidate does not suppress the exact active-duel status read',()=>{
 const screen=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const recover=screen.slice(screen.indexOf('const queue = createDuelRecoveryQueue'),screen.indexOf('const whenVisible ='));
 const start=recover.indexOf('const recoveryBlocked = reserveStoredDuel();');
 const end=recover.indexOf('// A different match',start);
 assert.ok(start>=0&&end>start);
 const check=new Function('data','activeDuelIdRef','endedDuelIdsRef','completedDuelIdsRef','applyMatchedDuel','current','reserveStoredDuel',recover.slice(start,end)+'return "fallback";');
 for(const accepted of [true,false]){
  let revision=0,calls=0;
  const result=check({id:'active'},{current:'active'},{current:new Set()},{current:new Set()},()=>{calls++;if(accepted)revision++;},()=>revision===0,()=>false);
  assert.equal(calls,1);
  assert.equal(result,accepted?undefined:'fallback');
 }
 assert.equal(check({id:'active'},{current:'active'},{current:new Set()},{current:new Set()},
   ()=>assert.fail('blocked recovery started a duel'),()=>true,()=>true),undefined);
 assert.match(recover,/\.eq\('id', activeId\)\.maybeSingle\(\)/);
 const transition=screen.slice(screen.indexOf('const applyMatchedDuel ='),screen.indexOf('// Display only profile nicknames'));
 assert.ok(transition.indexOf('duelStartLatch.current.accept')<transition.indexOf('recoveryRevisionRef.current += 1'));
});

test('match recovery releases a timed-out candidate or exact status read without applying its late terminal row',{timeout:10000},async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const screen=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const start=screen.indexOf('let firstRecovery = true;');
 const end=screen.indexOf('requestMatchRecoveryRef.current = queue.request;',start);
 assert.ok(start>=0&&end>start);
 const block=screen.slice(start,end);
 assert.equal((block.match(/await withRequestDeadline\(/g)||[]).length,2);
 assert.equal((block.match(/\.abortSignal\(signal\)/g)||[]).length,2);
 const setup=new Function('createDuelRecoveryQueue','isCurrentRecovery','withRequestDeadline','supabase','active','finishAccountRef','authUser','recoveryRevisionRef','activeDuelIdRef','endedDuelIdsRef','completedDuelIdsRef','applyMatchedDuel','readActiveDuelId','setMatchedDuel','canReleaseUnconfirmedDuelHint','unconfirmedRecoveryHintRef','clearAbortedDuel','showCompletedDuel','recoveryController','streetRace','setPreviewMatchClear','reserveStoredDuel','directDuelId','previewRevisionRef','street',block+'return queue;');
 for(const target of [50,60,100]) for(const stalled of ['candidate','status']) for(const retired of [false,true]){
  const calls=[],transitions=[],signals=[];
  const row={id:'race',status:'completed',host_user_id:'runner',challenger_user_id:'rival',target_distance_m:target};
  let release,stalledOnce=false,markStarted;
  const started=new Promise(r=>{markStarted=r;});
  const supabase={from:table=>{
   assert.equal(table,'duels');
   let kind,signal;
   const q={select:()=>q,eq:(key)=>{kind=key==='status'?'candidate':'status';return q;},or:()=>q,order:()=>q,limit:()=>q,
    abortSignal:s=>{signal=s;return q;},maybeSingle:()=>{
     calls.push(kind);signals.push(signal);assert.ok(signal instanceof AbortSignal);
     if(kind===stalled&&!stalledOnce){stalledOnce=true;return new Promise(r=>{release=r;markStarted();});}
     return Promise.resolve({data:kind==='candidate'?null:row,error:null});
    }};
   return q;
  }};
  let finished;
  const confirmed=new Promise(r=>{finished=r;});
  const controller=new AbortController();
  const queue=setup(createDuelRecoveryQueue,isCurrentRecovery,(request,ms,parent)=>{assert.equal(ms,15000);assert.equal(parent,controller.signal);return withRequestDeadline(request,retired?1000:20,parent);},supabase,true,{current:'runner'},{id:'runner'},{current:0},{current:'race'},{current:new Set()},{current:new Set()},
   ()=>assert.fail('unexpected match'),()=>null,()=>assert.fail('cleared lobby'),()=>false,{current:null},()=>assert.fail('inferred abort'),v=>{transitions.push(v);finished();},controller,true,owner=>assert.equal(owner,null,'active recovery must keep the demo closed'),()=>{},null,{current:0},true);
  queue.request();
  await started;
  assert.ok(release);
  // A stalled discovery must recover the known race without any second
  // trigger. A stalled status read still needs a coalesced follow-up.
  if(stalled==='status'||retired){queue.request();queue.request();queue.poll();}
  if(retired){
   queue.close();controller.abort();await turn();
   assert.equal(signals[stalled==='candidate'?0:1].aborted,true);
   release({data:row,error:null});await turn();
   assert.deepEqual(calls,stalled==='candidate'?['candidate']:['candidate','status']);
   assert.deepEqual(transitions,[]);continue;
  }
  await confirmed;
  assert.deepEqual(calls,stalled==='candidate'?['candidate','status']:['candidate','status','candidate','status']);
  assert.equal(signals[stalled==='candidate'?0:1].aborted,true);
  assert.deepEqual(transitions,[row]);
  release({data:{...row,status:'abandoned'},error:null});
  await turn();
  assert.deepEqual(transitions,[row]);
  queue.close();
 }
 const ghost=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const recovery=ghost.slice(ghost.indexOf('// A lost response can also prevent the initial readback.'),ghost.indexOf('const exportJson ='));
 assert.match(recovery,/await withRequestDeadline\(signal => supabase.from\('ghost_run_sessions'\)/);
 assert.match(recovery,/if \(!current\(\) \|\| status !== 200 \|\| error !== null \|\| !matchesGhostSave\(payload, data\)\) return;/);
 assert.doesNotMatch(recovery,/\.insert\(|\.upsert\(|\.update\(/);
});

test('shared duel recovery retains synchronous fire-and-forget dispatch and retirement',async()=>{
 let calls=0,release;
 const queue=createDuelRecoveryQueue(()=>{
  calls++;
  if(calls===1)throw Error('synchronous read failure');
  return new Promise(resolve=>{release=resolve;});
 });
 assert.equal(queue.request(),undefined);
 assert.equal(calls,1);
 await turn();
 assert.equal(queue.poll(),undefined);
 assert.equal(calls,2);
 assert.equal(queue.request(),undefined);
 queue.close();queue.close();
 release();await turn();
 assert.equal(queue.request(),undefined);
 assert.equal(queue.poll(),undefined);
 assert.equal(calls,2);
});

test('manual verification waits for one fresh read after an in-flight poll',async()=>{
 const requests=[]
 const queue=createDuelRecoveryQueue(()=>{
   const task=Promise.withResolvers()
   requests.push(task)
   return task.promise
 })
 queue.poll()
 let done=false
 const checked=queue.requestAndWait().then(()=>{done=true})
 queue.poll()
 assert.equal(requests.length,1)
 requests[0].resolve()
 await turn()
 assert.equal(requests.length,2)
 assert.equal(done,false)
 requests[1].reject(Error('offline'))
 await checked
 assert.equal(done,true)
 queue.close()
 await queue.requestAndWait()
 assert.equal(requests.length,2)
});

test('a local Ready attempt switches only a confirmed lobby to time-bounded exact recovery',async()=>{
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const start=source.indexOf('let firstRecovery = true;');
 const block=source.slice(start,source.indexOf('requestMatchRecoveryRef.current = queue.request;',start));
 const expression=source.slice(source.indexOf('const readyLobbyId ='),source.indexOf('const [raceSoundEnabled'));
 const choose=new Function('street','matchedDuel','ownReady','readyBusy','readyRequestError',expression+'return readyLobbyId;');
 assert.equal((source.match(/\[authUser\?\.id, directDuelId, pendingReady, applyMatchedDuel/g)??[]).length,1);
 const selector=source.slice(source.indexOf('const directDuelId ='),source.indexOf('const replayId = race.status'));
 const prioritize=new Function('street','race','readyLobbyId',selector+'return directDuelId;');
 for(const status of ['countdown','running']){
  const race={status,duelId:'active'};
  assert.equal(prioritize(false,race,null),'active');
  assert.equal(prioritize(true,race,null),null);
  assert.equal(prioritize(false,{status,duelId:'demo-run-1'},null),null);
 }
 assert.equal(prioritize(false,{status:'idle'},'race'),'race');
 assert.equal(prioritize(false,{status:'finished',duelId:'active'},null),null);
 const lobby={id:'race',startAt:null};
 for(const [mine,busy,error] of [[false,true,null],[false,false,'lost'],[true,false,null]]){
  assert.equal(choose(false,lobby,mine,busy,error),'race');
  assert.equal(choose(true,lobby,mine,busy,error),null);
  assert.equal(choose(false,{...lobby,startAt:'scheduled'},mine,busy,error),null);
 }
 assert.equal(choose(false,lobby,false,false,null),null);
 for(const target of [50,60,100])for(const hint of [null,'race']){
  const calls=[],updates=[],budgets=[];
  const response={id:'race',host_user_id:'host',challenger_user_id:'peer',status:'matched',
   host_ready:true,challenger_ready:true,target_distance_m:target,start_at:'2026-12-17T22:00:10Z'};
  const recoveryController=new AbortController();
  let stallSignal;
  const supabase={from(table){
   assert.equal(table,'duels');
   let key,signal;
   const query={select:()=>query,eq:name=>{key=name;return query;},or:()=>query,order:()=>query,limit:()=>query,
    abortSignal:s=>{signal=s;return query;},maybeSingle(){
     calls.push(key);
     if(key==='status')return Promise.resolve({data:null,error:true});
     if(!stallSignal){stallSignal=signal;return new Promise(()=>{});}
     return Promise.resolve({data:response,error:null});
    }};
   return query;
  }};
  const scope={createDuelRecoveryQueue,isCurrentRecovery,supabase,active:true,finishAccountRef:{current:'host'},
   authUser:{id:'host'},recoveryController,directDuelId:'race',pendingReady:null,street:false,inspectDuelRecovery:()=>({pending:null,hint:null}),previewRevisionRef:{current:0},recoveryRevisionRef:{current:0},
   activeDuelIdRef:{current:'race'},unconfirmedRecoveryHintRef:{current:hint},
   streetRace:true,reserveStoredDuel(){},setPreviewMatchClear(){},applyMatchedDuel:row=>updates.push(row),
   withRequestDeadline:(request,ms,parent)=>{budgets.push(ms);return withRequestDeadline(request,15,parent);}};
  const queue=new Function(...Object.keys(scope),block+'return queue;')(...Object.values(scope));
  await queue.requestAndWait();
  assert.ok(stallSignal?.aborted);
  assert.deepEqual(updates,[]);
  await queue.requestAndWait();
  assert.deepEqual(calls,hint?['status','id','status','id']:['id','id']);
  assert.deepEqual(budgets,hint?[15000,15000,15000,15000]:[3000,3000]);
  assert.deepEqual(updates,[response]);
  queue.close();
 }
});

test('a saved finish on restart bypasses discovery only for the same account and reserved race',async()=>{
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const start=source.indexOf('let firstRecovery = true;');
 const block=source.slice(start,source.indexOf('requestMatchRecoveryRef.current = queue.request;',start));
 for(const distance of [50,60,100]){
  const calls=[],updates=[],readers=[],budgets=[];
  const row={id:'race',host_user_id:'owner',challenger_user_id:'peer',status:'completed',target_distance_m:distance};
  let saved='race',result;
  const scope={createDuelRecoveryQueue,isCurrentRecovery,active:true,finishAccountRef:{current:'owner'},
   authUser:{id:'owner'},recoveryController:new AbortController(),directDuelId:null,street:false,
   previewRevisionRef:{current:0},recoveryRevisionRef:{current:0},activeDuelIdRef:{current:'race'},
   unconfirmedRecoveryHintRef:{current:'race'},streetRace:true,reserveStoredDuel(){},setPreviewMatchClear(){},
   inspectDuelRecovery:owner=>{readers.push(owner);return {pending:saved,hint:null};},
   showCompletedDuel:record=>updates.push(record),
   withRequestDeadline:async(request,ms)=>{budgets.push(ms);return request(new AbortController().signal);},
   supabase:{from(table){
    let filter;
    const q={select:()=>q,eq:(key,value)=>{filter=[table,key,value];return q;},or:()=>q,order:()=>q,limit:()=>q,
     abortSignal:()=>q,maybeSingle(){calls.push(filter);return filter[1]==='status'?{data:null,error:true}:result;}};
    return q;
   }}};
  const queue=new Function(...Object.keys(scope),block+'return queue;')(...Object.values(scope));
  for(result of [{data:{...row,id:'other'}},{data:{...row,host_user_id:'another'}},{data:row,error:true}]){
   await queue.requestAndWait();
   assert.deepEqual(updates,[]);
  }
  result={data:row,error:null};
  await queue.requestAndWait();
  assert.deepEqual(updates,[row]);
  assert.deepEqual(calls,Array(4).fill(['duels','id','race']));
  assert.deepEqual(budgets,[3000,3000,3000,3000]);
  assert.deepEqual(readers,Array(4).fill('owner'));
  // Re-evaluate the account's storage on each retry. A stale UI is not proof.
  for(saved of [null,'different']){
   result={data:null,error:true};
   await queue.requestAndWait();
   assert.deepEqual(calls.slice(-2),[['duels','status','matched'],['duels','id','race']]);
  }
  queue.close();
 }
});

test('a private match blocks the live preview click and an older empty response until the queued read completes',async()=>{
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const owner='host',clear=[],pending=[];
 const scope={
  createDuelRecoveryQueue,isCurrentRecovery,active:true,finishAccountRef:{current:owner},authUser:{id:owner},
  recoveryRevisionRef:{current:0},previewRevisionRef:{current:0},activeDuelIdRef:{current:null},
  recoveryController:new AbortController(),directDuelId:null,street:true,streetRace:true,hostingRunPendingRef:{current:false},
  joiningRunRef:{current:null},awaitingFinish:()=>false,reserveStoredDuel(){},readActiveDuelId:()=>null,
  setMatchedDuel(){},setPreviewMatchClear:id=>clear.push(id),
  withRequestDeadline:()=>{const p=Promise.withResolvers();pending.push(p);return p.promise;}
 };
 const extract=(from,to,result)=>{
  const start=source.indexOf(from),end=source.indexOf(to,start);
  assert.ok(start>=0&&end>start);
  return new Function(...Object.keys(scope),source.slice(start,end)+';return '+result)(...Object.values(scope));
 };
 const queue=extract('let firstRecovery = true;','requestMatchRecoveryRef.current = queue.request;', 'queue');
 const click=()=>extract('const previewRevision = previewRevisionRef.current;', '// The rankings page', 'canLeaveMap');
 const previous=click();
 assert.ok(previous());
 queue.poll();
 Object.assign(scope,{payload:{eventType:'INSERT'},row:{status:'matched',challenger_user_id:owner},
   requestMatchRecoveryRef:{current:queue.request}});
 extract("if (payload.eventType === 'INSERT' && row.status === 'matched'", "if (payload.eventType === 'UPDATE' && row.status === 'matched'",'null');
 assert.equal(previous(),false);
 assert.deepEqual(clear,[null]);
 pending[0].resolve({data:null,error:null});
 await turn();
 assert.deepEqual(clear,[null]);
 assert.equal(pending.length,2);
 pending[1].resolve({data:null,error:null});
 await turn();
 assert.deepEqual(clear,[null,owner]);
 assert.ok(click()());
 scope.joiningRunRef.current='race';
 assert.equal(click()(),false);
 queue.close();
});

test('only a new exact negative Ready read releases the matching failed gesture',async()=>{
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8')
 const start=source.indexOf('let firstRecovery = true;')
 const block=source.slice(start,source.indexOf('requestMatchRecoveryRef.current = queue.request;',start))
 for(const targetDistanceM of [50,60,100])for(const owner of ['host','peer']){
  const check={id:'race',hostUserId:'host',challengerUserId:'peer',targetDistanceM}
  const failed={duelId:'race',check,message:'lost'}
  const row={id:'race',status:'matched',target_distance_m:targetDistanceM,start_at:null,
   host_user_id:'host',challenger_user_id:'peer',host_ready:owner!=='host',challenger_ready:owner!=='peer'}
  let error=failed,result,updates=0
  const scope={createDuelRecoveryQueue,isCurrentRecovery,active:true,finishAccountRef:{current:owner},authUser:{id:owner},
   recoveryController:new AbortController(),directDuelId:'race',street:false,streetRace:true,inspectDuelRecovery:()=>({pending:null,hint:null}),
   previewRevisionRef:{current:0},recoveryRevisionRef:{current:0},activeDuelIdRef:{current:'race'},
   unconfirmedRecoveryHintRef:{current:null},reserveStoredDuel(){},applyMatchedDuel(){updates++},
   setReadyError:fn=>{error=fn(error)},withRequestDeadline:async()=>result}
  const make=pendingReady=>new Function(...Object.keys(scope),'pendingReady',block+'return queue;')(...Object.values(scope),pendingReady)
  const prior=make(null)
  const fresh=make(failed)
  result={data:row}
  await prior.requestAndWait()
  assert.equal(updates,1)
  assert.equal(error,failed)
  prior.close()
  const mine=owner==='host'?'host_ready':'challenger_ready'
  for(const sample of [null,{...row,id:'other'},{...row,host_user_id:'other'},{...row,challenger_user_id:'other'},
    {...row,target_distance_m:75},{...row,start_at:'not a date'},{...row,[mine]:null},{...row,[mine]:'false'},
    {...row,[mine]:true},{...row,[mine]:undefined},{...row,host_ready:undefined},{...row,challenger_ready:undefined}]){
   result={data:sample}
   await fresh.requestAndWait()
   assert.equal(error,failed)
  }
  result={data:row,error:true}
  await fresh.requestAndWait()
  assert.equal(error,failed)
  const newer={...failed}
  error=newer
  result={data:row}
  await fresh.requestAndWait()
  assert.equal(error,newer)
  error=failed
  await fresh.requestAndWait()
  assert.deepEqual(error,{duelId:'race',message:'Noch nicht bereit. Bitte erneut tippen.'})
  fresh.close()
 }
})

test('relaunch reads the reserved duel before discovery and falls back only after checking the hint',async()=>{
 const {createDuelStartLatch}=await import('../src/lib/duelStartLatch.ts')
 const {canReleaseUnconfirmedDuelHint}=await import('../src/lib/duelRecoveryHint.ts')
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8')
 const start=source.indexOf('let firstRecovery = true;')
 const block=source.slice(start,source.indexOf('requestMatchRecoveryRef.current = queue.request;',start))
 for(const distance of [50,60,100])for(const owner of ['host','peer']){
  const row={id:'race',status:'matched',host_user_id:'host',challenger_user_id:'peer',
   host_ready:owner==='host',challenger_ready:owner==='peer',target_distance_m:distance,start_at:null}
  const calls=[],updates=[],budgets=[]
  let result={data:row,error:null},discovery={data:null,error:true}
  const scope={createDuelRecoveryQueue,isCurrentRecovery,active:true,finishAccountRef:{current:owner},authUser:{id:owner},
   recoveryController:new AbortController(),directDuelId:null,street:false,streetRace:true,inspectDuelRecovery:()=>({pending:null,hint:'race'}),
   previewRevisionRef:{current:0},recoveryRevisionRef:{current:0},activeDuelIdRef:{current:'race'},
   unconfirmedRecoveryHintRef:{current:'race'},reserveStoredDuel(){},applyMatchedDuel:r=>updates.push(r),
   setPreviewMatchClear(){},pendingReady:null,endedDuelIdsRef:{current:new Set()},completedDuelIdsRef:{current:new Set()},
   withRequestDeadline:async(request,ms)=>{budgets.push(ms);return request(new AbortController().signal)},
   supabase:{from(table){
    let filter
    const q={select:()=>q,eq:(key,value)=>{filter=[table,key,value];return q},or:()=>q,order:()=>q,limit:()=>q,
     abortSignal:()=>q,maybeSingle(){calls.push(filter);return filter[1]==='status'?discovery:result}}
    return q
   }}}
  const errors=[]
  scope.createDuelRecoveryQueue=task=>createDuelRecoveryQueue(()=>task().catch(error=>errors.push(error)))
  const make=()=>new Function(...Object.keys(scope),block+'return queue;')(...Object.values(scope))
  const exact=['duels','id','race'],list=['duels','status','matched']
  const restored=make()
  await restored.requestAndWait()
  assert.deepEqual(calls,[exact])
  assert.deepEqual(budgets,[3000])
  assert.deepEqual(updates,[row])
  restored.close()
  updates.length=0
  for(result of [{data:row,error:true},{data:{...row,id:'other'}},{data:{...row,host_user_id:'a',challenger_user_id:'b'}}]){
   calls.length=0
   const retry=make()
   await retry.requestAndWait()
   assert.deepEqual(calls,[exact])
   assert.deepEqual(updates,[])
   result={data:row,error:null}
   await retry.requestAndWait()
   assert.deepEqual(calls,[exact,list,exact])
   assert.deepEqual(updates,[row])
   updates.length=0
   retry.close()
  }
  // An absent row can be stale. Queue ordinary discovery immediately, but
  // recheck the original ID before yielding it to a different match.
  calls.length=0
  result={data:null,error:null}
  const next={...row,id:'different'}
  discovery={data:next,error:null}
  const forgotten=[]
  Object.assign(scope,{latestFinishPayloadRef:{current:null},readPendingFinish:()=>null,
   canReleaseUnconfirmedDuelHint,
   duelStartLatch:{current:createDuelStartLatch()},forgetActiveDuelId:(...args)=>forgotten.push(args)})
  const stale=make()
  await stale.requestAndWait()
  assert.deepEqual(calls,[exact,list,exact])
  assert.deepEqual(errors,[])
  assert.deepEqual(forgotten,[[owner,'race']])
  assert.deepEqual(updates,[next])
  stale.close()
 }
})

test('locked finish storage and clock holds keep both list reads without probing a different stored ID',async()=>{
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8')
 const start=source.indexOf('let firstRecovery = true;')
 const block=source.slice(start,source.indexOf('requestMatchRecoveryRef.current = queue.request;',start))
 const reads=[],errors=[],holds=[]
 let hold='unavailable'
 const scope={createDuelRecoveryQueue:task=>createDuelRecoveryQueue(()=>task().catch(error=>errors.push(error))),
  isCurrentRecovery,active:true,finishAccountRef:{current:'host'},authUser:{id:'host'},
  recoveryController:new AbortController(),directDuelId:null,street:false,streetRace:true,
  previewRevisionRef:{current:0},recoveryRevisionRef:{current:0},activeDuelIdRef:{current:'other'},
  unconfirmedRecoveryHintRef:{current:'other'},reserveStoredDuel(){holds.push(hold);return hold},
  inspectDuelRecovery:()=>({pending:null,hint:null,hold}),
  withRequestDeadline:async request=>request(new AbortController().signal),
  supabase:{from(){
   const q={select:()=>q,eq:(key,value)=>{reads.push([key,value]);return q},or:()=>q,order:()=>q,limit:()=>q,
    abortSignal:()=>q,maybeSingle:()=>({data:null,error:null})}
   return q
  }}}
 const queue=new Function(...Object.keys(scope),block+'return queue;')(...Object.values(scope))
 await queue.requestAndWait()
 hold='clock'
 await queue.requestAndWait()
 queue.close()
 assert.deepEqual(errors,[])
 assert.deepEqual(holds,['unavailable','clock'])
 assert.deepEqual(reads,[['status','matched'],['status','matched']])
})
