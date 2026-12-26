import {isSprintDistance, SPRINT_DISTANCES} from '../src/lib/sprintDistance.ts';
import {accountRow} from '../src/lib/accountRow.ts';
import {createAuthSessionLifetime} from '../src/lib/authSessionLifetime.ts';
import { pendingConsentWrite, withConsentWrite } from '../src/lib/rankingPrivacy.ts';
import {subscribeVisibleRefresh} from '../src/lib/visibleRefresh.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withRequestDeadline } from '../src/lib/requestDeadline.ts';
import { createStatsGoalRequests } from '../src/lib/statsGoalRequests.ts';
const source = readFileSync(new URL('../src/screens/ProfileScreen.tsx', import.meta.url), 'utf8');
// Match the end after the initial read begins, not an earlier layout effect.
function profileReadEffect() {
 const start=source.indexOf('    let active = true;');
 const end=source.indexOf('  }, [user?.id]);',start);
 assert.ok(start>=0&&end>start,'profile read effect boundaries');
 return source.slice(start,end);
}
test('profile effect bounds identity and all database reads with shared retirement', () => {
  const effect = profileReadEffect();
  assert.match(effect, /const controller = new AbortController\(\)/);
  for (const table of ['duel_results', 'ghost_run_sessions']) {
    const query = effect.split("supabase.from('" + table + "')")[1]?.split(',\n')[0];
    assert.ok(query?.includes('.abortSignal(signal)'), table);
    assert.ok(query?.includes('15000, controller.signal)'), table);
  }
  assert.match(effect, /return \(\) => \{ active = false; controller\.abort\(\); \}/);
  assert.equal(effect.split('withRequestDeadline(').length-1,4);
  assert.match(source,/withRequestDeadline\(signal => supabase.from\('users'\).select\('id,leaderboard_opt_in'\).eq\('id', user.id\).abortSignal\(signal\).maybeSingle\(\), 15000, controller.signal\)/);
  assert.match(effect,/withRequestDeadline\(\(\) => supabase\.auth\.getUser\(\), 15000, controller\.signal\)/);
  assert.match(effect, /if \(!active\) return;/);
});

test('optional Ghost acceleration fallback remains owner-scoped and abortable', () => {
  const effect = profileReadEffect();
  const queries = effect.split("supabase.from('ghost_run_sessions')").slice(1);
  assert.equal(queries.length,2);
  for (const query of queries) assert.match(query,/\.eq\('user_id', user.id\)\.eq\('run_state', 'finished'\)\.in\('target_distance_m', SPRINT_DISTANCES\)\.order\('created_at', \{ ascending: false \}\)\.order\('id', \{ ascending: false \}\)\.limit\(200\)\.abortSignal\(signal\), 15000, controller\.signal\)/);
  assert.match(effect,/if \(!active\) return;[\s\S]*const ghosts = isMissingGhostAccelerationRead\(initialGhosts.status, initialGhosts.error\)[\s\S]*: initialGhosts;\s*if \(!active\) return;/);
});

test('both Ghost profile queries include the target distance for finish-aligned stride', () => {
 const queries=source.split("supabase.from('ghost_run_sessions')").slice(1);
 assert.equal(queries.length,2);
 for (const query of queries) assert.ok(query.split(".eq('user_id'")[0].includes('target_distance_m'));
});

test('both Ghost profile reads request existing motion completeness evidence', () => {
 const queries=source.split("supabase.from('ghost_run_sessions')").slice(1);
 assert.equal(queries.length,2);
 for (const query of queries) for (const field of ['motion_samples','motion_gaps','interrupted'])
  assert.ok(query.split(".eq('user_id'")[0].includes(field),field);
});

test('profile requests existing duel motion evidence in the same owner-scoped query', () => {
 const query=source.split("supabase.from('duel_results')")[1].split(',\n')[0];
 assert.match(query,/metrics_json/);
 assert.match(query,/duels!inner\(target_distance_m\)/);
 assert.match(query,/\.in\('duels.target_distance_m', SPRINT_DISTANCES\).*\.limit\(200\)/);
 assert.match(query,/\.eq\('user_id', user.id\)/);
 assert.match(query,/\.abortSignal\(signal\), 15000, controller\.signal\)/);
});

test('profile performance uses the same ownership and uniqueness checks as private history for both race modes',async()=>{
 const {hasUniqueOwnedHistoryRows}=await import('../src/lib/runnerHistory.ts');
 const {profilePerformance}=await import('../src/lib/profilePerformance.ts');
 const effect=profileReadEffect();
 const duelQuery=effect.split("supabase.from('duel_results')")[1].split(".eq('user_id'")[0];
 assert.match(duelQuery,/select\('duel_id,user_id,/);
 for(const query of effect.split("supabase.from('ghost_run_sessions')").slice(1))
  assert.match(query.split(".eq('user_id'")[0],/select\('id,user_id,/);
 const start=effect.indexOf('if (duels.error || ghosts.error'),end=effect.indexOf('setPerformance(profilePerformance(duelRows, ghostRows));',start);
 assert.ok(start>=0&&end>start);
 const body=effect.slice(start,end+'setPerformance(profilePerformance(duelRows, ghostRows));'.length).replaceAll(' as SpeedRow[]','');
 const apply=new Function('isSprintDistance','duels','ghosts','user','hasUniqueOwnedHistoryRows','profilePerformance','setPerformanceError','setPerformance',body);
 const duel={duel_id:'d',user_id:'runner',duels:{target_distance_m:60},max_speed_mps:8,max_accel_mps2:4};
 const ghost={id:'g',user_id:'runner',target_distance_m:100,max_speed_mps:7,max_accel_mps2:5};
 const response=data=>({data,error:null});
 const run=(d,g)=>{const changes=[];apply(isSprintDistance,d,g,{id:'runner'},hasUniqueOwnedHistoryRows,profilePerformance,e=>changes.push(['error',e]),v=>changes.push(['performance',v]));return changes;};
 for(const [row,key] of [[duel,'duel_id'],[ghost,'id']]){
  for(const invalid of [null,undefined,{},false,'bad',[null],[{...row,user_id:'other'}],[{...row,[key]:''}],[row,row]]){
   const d=key==='duel_id'?invalid:[duel],g=key==='id'?invalid:[ghost];
   assert.deepEqual(run(response(d),response(g)),[['error',true]]);
  }
 }
 assert.deepEqual(run({data:[],error:{code:'42501'}},response([])),[['error',true]]);
 assert.deepEqual(run(response([]),{data:[],error:{code:'42501'}}),[['error',true]]);
 assert.deepEqual(run(response([]),response([])),[['performance',{speed:null,acceleration:null,stride:null,cadence:null}]]);
 for(const target of [75,null,undefined,'60']){
   const oldDuel={...duel,duel_id:'old',duels:{target_distance_m:target},max_speed_mps:12};
   const oldSolo={...ghost,id:'old',target_distance_m:target,max_accel_mps2:12};
   assert.deepEqual(run(response([oldDuel,duel]),response([oldSolo,ghost])),run(response([duel]),response([ghost])));
 }
 assert.deepEqual(run(response([duel]),response([ghost])),[['performance',{speed:8,acceleration:5,stride:null,cadence:null}]]);
});


test('profile initial and fallback reads settle on timeout or rejection without publishing retired results',async()=>{
 const start=source.indexOf('  useEffect(() => {\n    let active = true;');
 const end=source.indexOf('  }, [user?.id]);',start)+'  }, [user?.id]);'.length;
 assert.ok(start>=0&&end>start);
 const body=source.slice(start,end).replaceAll(' as SpeedRow[]','');
 for(const stage of ['identity','duel_results','ghost_run_sessions','fallback','rejection','retired','success']){
  const updates=[],calls=[],pending=[];
  let cleanup;
  const row={error:null,data:[]};
  const transport=(kind,signal)=>{
   calls.push({kind,signal});
   if(stage==='retired'||kind===stage&&stage!=='success')return new Promise(resolve=>pending.push({resolve,kind,signal}));
   if(stage==='rejection'&&kind==='duel_results')return Promise.reject(Error('transport'));
   if(stage==='fallback'&&kind==='ghost_run_sessions')return Promise.resolve({error:{code:'missing'},status:400,data:null});
   if(kind==='identity')return Promise.resolve({error:null,data:{user:{id:'A',user_metadata:{}}}});
   if(kind==='users')return Promise.resolve({error:null,data:{id:'A',leaderboard_opt_in:true}});
   return Promise.resolve(row);
  };
  const query=(table,columns)=>{let signal;const kind=table==='ghost_run_sessions'&&!columns.includes('max_accel_mps2')?'fallback':table;
   const q={eq:()=>q,in:()=>q,order:()=>q,limit:()=>q,abortSignal:s=>{signal=s;return q;},maybeSingle:()=>transport(kind,signal),then:(yes,no)=>transport(kind,signal).then(yes,no)};return q;};
  const supabase={auth:{getUser:()=>transport('identity',undefined)},from:table=>({select:columns=>query(table,columns)})};
  const set=name=>value=>updates.push([name,value]);
  const bounded=(fn,ms,parent)=>{assert.equal(ms,15000);return withRequestDeadline(fn,5,parent);};
  new Function('isSprintDistance','SPRINT_DISTANCES','useEffect','user','completeMode','EMPTY_PROFILE','EMPTY_PERFORMANCE','setProfile','setDraft','setPerformance','setPerformanceError','setOptedIn','setProfileLoading','setProfileReadError','setConsentLoading','setConsentError','supabase','withRequestDeadline','profileFromMetadata','isMissingGhostAccelerationRead','hasUniqueOwnedHistoryRows','profilePerformance',body)(
   isSprintDistance,SPRINT_DISTANCES,fn=>{cleanup=fn();},{id:'A'},false,{},{},set('profile'),set('draft'),set('performance'),set('performanceError'),set('optedIn'),set('profileLoading'),set('profileReadError'),set('consentLoading'),set('consentError'),supabase,bounded,()=>({loaded:true}),(_,e)=>e?.code==='missing',()=>true,()=>({valid:true}));
  for(let i=0;i<30;i++)await Promise.resolve();
  if(stage==='retired')cleanup();
  const before=updates.slice();
  await new Promise(resolve=>setTimeout(resolve,25));
  if(stage==='retired')assert.deepEqual(updates,before);
  else if(stage==='success'){
   assert.deepEqual(updates.at(-1),['performance',{valid:true}]);
   assert.ok(updates.some(v=>v[0]==='profileLoading'&&v[1]===false));
  }else{
   assert.ok(updates.some(v=>v[0]==='performanceError'&&v[1]===true));
   assert.ok(updates.some(v=>v[0]==='profileLoading'&&v[1]===false));
   assert.equal(updates.some(v=>v[0]==='profileReadError'&&v[1]===true),stage!=='fallback');
   assert.ok(updates.every(v=>!['consentError','consentLoading','optedIn'].includes(v[0])));
  }
  assert.ok(pending.every(p=>!p.signal||p.signal.aborted));
  const count=updates.length;
  for(const p of pending)p.resolve(p.kind==='identity'?{error:null,data:{user:{id:'A',user_metadata:{}}}}:row);
  for(let i=0;i<30;i++)await Promise.resolve();
  assert.equal(updates.length,count);
  if(stage!=='retired')cleanup();
 }
});


test('profile consent accepts only a confirmed account Boolean and cannot turn unknown into a false opt-out',()=>{
 const start=source.indexOf('      if (consent.error || consent.data?.id');
 const end=source.indexOf('    })().catch',start);
 assert.ok(start>=0&&end>start);
 const apply=new Function('consent','user','setConsentError','setOptedIn',source.slice(start,end));
 for(const [data,error,expected] of [
  [{id:'A',leaderboard_opt_in:true},null,true],
  [{id:'A',leaderboard_opt_in:false},null,false],
  ...[undefined,null,{}, {id:'B',leaderboard_opt_in:true},{leaderboard_opt_in:false},{id:'A',leaderboard_opt_in:null},{id:'A',leaderboard_opt_in:'false'},{id:'A',leaderboard_opt_in:0}].map(v=>[v,null,null]),
  [{id:'A',leaderboard_opt_in:true},Error('network'),null]
 ]){
  let value=null,message='';
  apply({data,error},{id:'A'},v=>{message=v;},v=>{value=v;});
  assert.equal(value,expected);
  assert.equal(Boolean(message),expected===null);
 }
 assert.match(source,/select\('id,leaderboard_opt_in'\)\.eq\('id', user.id\)/);
 assert.match(source,/checked=\{optedIn === true\} disabled=\{consentLoading \|\| consentSaving \|\| optedIn === null\}/);
 assert.match(source,/Nicht bestätigt/);
});

test('profile consent save confirms both owner and value and leaves uncertain responses unknown',async()=>{
 const start=source.indexOf('  async function saveConsent(');
 const end=source.indexOf('  return { optedIn, consentLoading',start);
 assert.ok(start>=0&&end>start);
 const body=source.slice(start,end).replace('next: boolean','next');
 for(const [prior,data,error,expected] of [
  [false,{id:'A',leaderboard_opt_in:true},null,true],
  [true,{id:'A',leaderboard_opt_in:false},null,false],
  [false,{id:'B',leaderboard_opt_in:true},null,null],
  [false,{leaderboard_opt_in:true},null,null],
  [false,{id:'A',leaderboard_opt_in:false},null,null],
  [false,null,null,null],
  [false,{id:'A',leaderboard_opt_in:true},Error('network'),null],
  [null,{id:'A',leaderboard_opt_in:true},null,null]
 ]){
  let value=prior,message='',saving=false;const calls=[];
  const gate=createStatsGoalRequests();gate.open();
  const session={user:{id:'A'},access_token:'h.'+Buffer.from(JSON.stringify({sub:'A',session_id:'00000000-0000-4000-8000-000000000001'})).toString('base64url')+'.s'};
  const sessionSignal=createAuthSessionLifetime().update(session);
  const supabase={auth:{getSession:async()=>({data:{session}})},from:table=>({update:payload=>({eq:(key,id)=>({
   setHeader(header,value){
    assert.equal(header,'Authorization');assert.equal(value,'Bearer '+session.access_token);return this;
   },
   select:columns=>({abortSignal:signal=>({single:async()=>{
    calls.push({table,payload,key,id,columns});return {data,error};
   }})})})})})};
  const save=new Function('accountRow','withConsentWrite','user','consentSaving','consentLoading','optedIn','setConsentSaving','setConsentError','setOptedIn','beginAccountMutation','supabase','consentRequests','withRequestDeadline',body+'\nreturn saveConsent;')(
   accountRow,withConsentWrite,{id:'A',sessionSignal},false,false,prior,v=>{saving=v;},v=>{message=v;},v=>{value=v;},()=>()=>{},supabase,{current:gate},withRequestDeadline);
  await save(!prior);
  assert.equal(value,expected);assert.equal(saving,false);
  assert.equal(calls.length,prior===null?0:1);
  if(prior!==null){
   assert.deepEqual(calls[0],{table:'users',payload:{leaderboard_opt_in:!prior},key:'id',id:'A',columns:'id,leaderboard_opt_in'});
   assert.equal(Boolean(message),expected===null);
  }
 }
});


test('privacy loads on entry, clears stale consent before paint and never touches profile drafts',async()=>{
 const start=source.indexOf("  useLayoutEffect(() => {\n    if (!user?.id || pane !== 'privacy') return;\n    const read = consentRequests.current.beginRead();");
 const end=source.indexOf('  useEffect(() => {',start+1);
 assert.ok(start>=0&&end>start);
 const body=source.slice(start,end);
 assert.doesNotMatch(body,/setProfile|setDraft|setPerformance|auth.getUser/);
 assert.ok(body.includes('[user?.id, user?.sessionSignal, pane, consentRevision]'));
 assert.ok(source.includes("useRankingConsent(auth, 'privacy')"));
 for(const scenario of ['success','timeout','retired','superseded','guest','saving','reopen']){
  const gate=createStatsGoalRequests();gate.open();
  const updates=[],calls=[],pending=[];
  const supabase={from:table=>({select:columns=>({eq:(key,id)=>({abortSignal:signal=>({maybeSingle:()=>{
   calls.push({table,columns,key,id,signal});return new Promise(resolve=>pending.push(resolve));
  }})})})})};
  const bounded=(fn,ms,parent)=>{assert.equal(ms,15000);return withRequestDeadline(fn,5,parent);};
  const launch=(pane='privacy')=>{let cleanup;new Function('pendingConsentWrite','useLayoutEffect','user','consentRequests','setOptedIn','setConsentLoading','setConsentError','supabase','withRequestDeadline','consentRevision','pane',body)(
   pendingConsentWrite,fn=>{cleanup=fn();},scenario==='guest'?null:{id:'A'},{current:gate},v=>updates.push(['value',v]),v=>updates.push(['loading',v]),v=>updates.push(['error',v]),supabase,bounded,0,pane);return cleanup;};
  if(scenario==='reopen'){
   launch(null);launch('account');
   assert.equal(calls.length,0);
  }
  let write;if(scenario==='saving')write=gate.beginSave();
  const cleanup=launch();
  if(scenario==='guest'||scenario==='saving'){assert.equal(calls.length,0);assert.deepEqual(updates,[]);if(write){assert.ok(write.current());write.finish();}continue;}
  assert.equal(calls.length,1);assert.equal(calls[0].id,'A');assert.equal(gate.beginSave(),null);
  if(scenario==='reopen'){
   pending[0]({data:{id:'A',leaderboard_opt_in:true},error:null});
   await new Promise(resolve=>setImmediate(resolve));
   assert.deepEqual(updates.slice(-2),[['value',true],['loading',false]]);
   cleanup();launch(null);
   assert.equal(calls.length,1);
   const close=launch();
   assert.equal(calls.length,2);
   assert.deepEqual(updates.slice(-3),[['value',null],['loading',true],['error','']]);
   assert.equal(gate.beginSave(),null);
   pending[1]({data:{id:'A',leaderboard_opt_in:false},error:null});
   await new Promise(resolve=>setImmediate(resolve));
   assert.deepEqual(updates.slice(-2),[['value',false],['loading',false]]);
   close();
   continue;
  }
  if(scenario==='success')pending[0]({data:{id:'A',leaderboard_opt_in:false},error:null});
  if(scenario==='retired'||scenario==='superseded')cleanup();
  let next;if(scenario==='superseded'){next=launch();pending[1]({data:{id:'A',leaderboard_opt_in:true},error:null});}
  await new Promise(resolve=>setTimeout(resolve,20));
  if(scenario==='success'||scenario==='superseded')assert.deepEqual(updates.slice(-3),[['error',''],['value',scenario==='superseded'],['loading',false]]);
  if(scenario==='timeout')assert.deepEqual(updates.slice(-2),[['error','Datenschutz-Einstellung konnte nicht geladen werden.'],['loading',false]]);
  if(scenario==='retired')assert.deepEqual(updates,[['value',null],['loading',true],['error','']]);
  assert.equal(calls[0].signal.aborted,['timeout','retired','superseded'].includes(scenario));
  const count=updates.length;pending[0]({data:{id:'A',leaderboard_opt_in:true},error:null});
  for(let i=0;i<20;i++)await Promise.resolve();
  assert.equal(updates.length,count);
  assert.ok(gate.canRefresh());next?.();cleanup();
 }
});

test('visible privacy recovery reuses guarded refresh and removes event listeners',()=>{
 const start=source.indexOf("  useEffect(() => {\n    if (!user?.id || pane !== 'privacy') return;");
 const terminator='  }, [user?.id, pane, refreshConsent]);';
 const end=source.indexOf(terminator,start)+terminator.length;
 assert.ok(source.slice(start,end).endsWith(terminator),'privacy recovery effect boundary');
 assert.ok(start>=0&&end>start);
 const refreshStart=source.indexOf('  const refreshConsent = useCallback');
 const refreshEnd=source.indexOf('  useLayoutEffect(',refreshStart);
 const gate=createStatsGoalRequests();gate.open();let revision=0;
 const refresh=new Function('useCallback','consentRequests','setConsentRevision',source.slice(refreshStart,refreshEnd)+'\nreturn refreshConsent;')(
  fn=>fn,{current:gate},fn=>{revision=fn(revision);});
 for(const [user,pane] of [[null,'privacy'],[{id:'A'},'editor'],[{id:'A'},'privacy']]){
  const listeners=new Map();
  const target=prefix=>({addEventListener:(name,fn)=>listeners.set(prefix+name,fn),removeEventListener:(name,fn)=>{assert.equal(listeners.get(prefix+name),fn);listeners.delete(prefix+name);}});
  const window=target('w:'),document={...target('d:'),visibilityState:'visible'};
  let cleanup;
  new Function('useEffect','user','pane','window','document','refreshConsent','subscribeVisibleRefresh',source.slice(start,end))(fn=>{cleanup=fn();},user,pane,window,document,refresh,(fn,w,d)=>subscribeVisibleRefresh(fn,w,d,{now:()=>100}));
  if(!user||pane!=='privacy'){assert.equal(listeners.size,0);continue;}
  assert.equal(listeners.size,3);
  listeners.get('w:focus')();listeners.get('d:visibilitychange')();assert.equal(revision,1);
   listeners.get('w:online')();assert.equal(revision,2);
   document.visibilityState='hidden';for(const fn of listeners.values())fn();assert.equal(revision,2);
   document.visibilityState='visible';const write=gate.beginSave();assert.ok(write);
   for(const fn of listeners.values())fn();assert.equal(revision,2);
   write.finish();listeners.get('w:online')();assert.equal(revision,3);
   refresh();assert.equal(revision,4);
   const late=[...listeners.values()];cleanup();assert.equal(listeners.size,0);
   for(const fn of late)fn();assert.equal(revision,4);
 }
 assert.match(source,/onClick=\{refreshConsent\}>ERNEUT LADEN/);
});


test('bounded private duel performance read has a stable unique tie-breaker',()=>{
 const query=profileReadEffect().split("supabase.from('duel_results')")[1].split('.abortSignal')[0];
 assert.ok(query.includes(".order('created_at', { ascending: false }).order('duel_id', { ascending: false }).limit(200)"));
});
