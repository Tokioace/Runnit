import {subscribeVisibleRefresh} from '../src/lib/visibleRefresh.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createStatsGoalRequests} from '../src/lib/statsGoalRequests.ts';
import {withRequestDeadline} from '../src/lib/requestDeadline.ts';
test('read generations supersede old responses without releasing the new read',()=>{
 const gate=createStatsGoalRequests();gate.open();
 const first=gate.beginRead(),second=gate.beginRead();
 assert.equal(first.current(),false);first.finish();
 assert.equal(second.current(),true);assert.equal(gate.beginSave(),null);
 second.finish();assert.ok(gate.beginSave());
});
test('save excludes duplicate saves, reads and refresh until completion',()=>{
 const gate=createStatsGoalRequests();gate.open();
 const write=gate.beginSave();assert.ok(write.current());
 assert.equal(gate.beginSave(),null);assert.equal(gate.beginRead(),null);
 assert.equal(gate.canRefresh(),false);
 write.finish();assert.equal(gate.canRefresh(),true);
 assert.ok(gate.beginRead());
});
test('retired write cannot release a new account operation',()=>{
 const gate=createStatsGoalRequests();gate.open();
 const old=gate.beginSave();gate.close();gate.open();
 const fresh=gate.beginSave();assert.equal(old.current(),false);
 old.finish();assert.equal(fresh.current(),true);fresh.finish();
 assert.equal(gate.canRefresh(),true);
});
test('closed screen cannot issue any new read or write',()=>{
 const gate=createStatsGoalRequests();gate.open();const read=gate.beginRead();
 gate.close();assert.equal(read.current(),false);
 assert.equal(gate.beginRead(),null);assert.equal(gate.beginSave(),null);
 assert.equal(gate.canRefresh(),false);
});
test('stats hook guards async completions and retires requests at layout cleanup',()=>{
 const s=readFileSync(new URL('../src/hooks/useStatsGoal.ts',import.meta.url),'utf8');
 assert.ok(s.includes('useLayoutEffect(()=>'));
 assert.ok(s.includes('return()=>gate.close()'));
 assert.ok(s.includes('if(!write.current())return false'));
 assert.ok(s.includes('if(!current())return'));
 assert.ok(s.includes('if(write.current()){write.finish();setSaving(false);}'));
 assert.ok(s.includes('if(requests.current.canRefresh())setRevision'));
});


test('weekly goal read is bounded and retired reads cannot publish or release newer operations',async()=>{
 const src=readFileSync(new URL('../src/hooks/useStatsGoal.ts',import.meta.url),'utf8');
 const start=src.indexOf('  useEffect(()=>{\n    if(!userId)return;');
 const end=src.indexOf('  const save=useCallback',start);
 assert.ok(start>=0&&end>start);
 assert.match(src,/\.eq\('user_id',userId\)\.abortSignal\(signal\)\.maybeSingle\(\),15000,controller.signal\)/);
 const body=src.slice(start,end).replace('saved as typeof ALLOWED_GOALS_M[number]','saved');
 for(const outcome of ['success','missing','server-error','timeout','retired','superseded','guest']){
  const gate=createStatsGoalRequests();gate.open();
  const updates=[],calls=[];
  let resolve,cleanup;
  const response=new Promise(yes=>{resolve=yes;});
  const supabase={from:table=>({select:column=>({eq:(key,id)=>({abortSignal:signal=>({maybeSingle:()=>{
   calls.push({table,column,key,id,signal});return response;
  }})})})})};
  const bounded=(fn,ms,parent)=>{assert.equal(ms,15000);return withRequestDeadline(fn,5,parent);};
  new Function('useEffect','userId','requests','setLoading','setError','setGoalM','supabase','withRequestDeadline','DEFAULT_GOAL_M','ALLOWED_GOALS_M','revision',body)(
   fn=>{cleanup=fn();},outcome==='guest'?null:'A',{current:gate},
   v=>updates.push(['loading',v]),v=>updates.push(['error',v]),v=>updates.push(['goal',v]),supabase,bounded,1000,[1000,3000,5000,10000],0);
  assert.equal(calls.length,outcome==='guest'?0:1);
  if(outcome==='guest'){assert.deepEqual(updates,[]);continue;}
  assert.equal(calls[0].id,'A');
  assert.equal(gate.beginSave(),null);
  if(outcome==='retired'||outcome==='superseded'){
   cleanup();assert.equal(calls[0].signal.aborted,true);
  }
  let successor;
  if(outcome==='superseded'){successor=gate.beginRead();assert.ok(successor.current());}
  if(outcome==='success')resolve({data:{user_id:'A',weekly_distance_goal_m:5000},error:null});
  if(outcome==='missing')resolve({data:null,error:null});
  if(outcome==='server-error')resolve({data:null,error:Error('network')});
  if(outcome==='retired'||outcome==='superseded')resolve({data:{user_id:'A',weekly_distance_goal_m:10000},error:null});
  await new Promise(yes=>setTimeout(yes,20));
  const expected=[['loading',true],['error',null]];
  if(outcome==='success'||outcome==='missing')expected.push(['goal',outcome==='success'?5000:1000],['loading',false]);
  if(outcome==='server-error')expected.push(['error','Das Wochenziel konnte nicht aus Supabase geladen werden.'],['loading',false]);
  if(outcome==='timeout')expected.push(['error','Das Wochenziel konnte nicht geladen werden.'],['loading',false]);
  assert.deepEqual(updates,expected);
  assert.equal(calls[0].signal.aborted,['timeout','retired','superseded'].includes(outcome));
  if(outcome==='timeout'){
   resolve({data:{user_id:'A',weekly_distance_goal_m:10000},error:null});await Promise.resolve();await Promise.resolve();
   assert.deepEqual(updates,expected);
  }
  if(successor){assert.ok(successor.current());assert.equal(gate.beginSave(),null);successor.finish();}
  assert.ok(gate.beginSave());cleanup();
 }
});


test('only an explicitly missing preference gets the default; malformed data preserves the last goal',async()=>{
 const src=readFileSync(new URL('../src/hooks/useStatsGoal.ts',import.meta.url),'utf8');
 const start=src.indexOf('  useEffect(()=>{\n    if(!userId)return;');
 const end=src.indexOf('  const save=useCallback',start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(start,end).replace('saved as typeof ALLOWED_GOALS_M[number]','saved');
 for(const [data,error,expected] of [
  ...[1000,3000,5000,10000].map(v=>[{user_id:'A',weekly_distance_goal_m:v},null,v]),
  [null,null,1000],
  ...[undefined,{},[],{user_id:'B',weekly_distance_goal_m:3000},{weekly_distance_goal_m:3000},{user_id:'A',weekly_distance_goal_m:null},{weekly_distance_goal_m:undefined},{weekly_distance_goal_m:'3000'},{weekly_distance_goal_m:2000},{weekly_distance_goal_m:NaN},{weekly_distance_goal_m:Infinity},{weekly_distance_goal_m:-1000},{weekly_distance_goal_m:3000.5}].map(v=>[v,null,null]),
  [{user_id:'A',weekly_distance_goal_m:1000},Error('network'),null]
 ]){
  const gate=createStatsGoalRequests();gate.open();
  let goal=5000,loading=false,message=null,cleanup,reads=0;
  const supabase={from:()=>({select:()=>({eq:()=>({abortSignal:()=>({maybeSingle:async()=>{reads++;return {data,error};}})})})})};
  new Function('useEffect','userId','requests','setLoading','setError','setGoalM','supabase','withRequestDeadline','DEFAULT_GOAL_M','ALLOWED_GOALS_M','revision',body)(
   fn=>{cleanup=fn();},'A',{current:gate},v=>{loading=v;},v=>{message=v;},v=>{goal=v;},supabase,fn=>fn({}),1000,[1000,3000,5000,10000],0);
  for(let i=0;i<10;i++)await Promise.resolve();
  assert.equal(reads,1);assert.equal(goal,expected??5000);
  assert.equal(Boolean(message),expected===null);assert.equal(loading,false);
  assert.ok(gate.beginSave());cleanup();
 }
});

test('goal recovery reuses guarded refresh on visible focus, reconnect and visibility changes',()=>{
 const src=readFileSync(new URL('../src/hooks/useStatsGoal.ts',import.meta.url),'utf8');
 const start=src.indexOf('  useEffect(()=>{\n    if(!userId)return;\n    return subscribeVisibleRefresh(');
 const end=src.indexOf('  return {goalM,loading,saving,error,refresh,save};',start);
 assert.ok(start>=0&&end>start);
 const refreshStart=src.indexOf('  const refresh=useCallback(');
 const refreshEnd=src.indexOf('  useEffect(',refreshStart);
 const gate=createStatsGoalRequests();gate.open();
 let revision=0;
 const refresh=new Function('useCallback','requests','setRevision',src.slice(refreshStart,refreshEnd)+'\nreturn refresh;')(fn=>fn,{current:gate},fn=>{revision=fn(revision);});
 for(const userId of [null,'A']){
  const listeners=new Map();
  const target=prefix=>({addEventListener:(name,fn)=>listeners.set(prefix+name,fn),removeEventListener:(name,fn)=>{assert.equal(listeners.get(prefix+name),fn);listeners.delete(prefix+name);}});
  const window=target('w:'),document={...target('d:'),visibilityState:'visible'};
  let cleanup;
  new Function('useEffect','userId','window','document','refresh','subscribeVisibleRefresh',src.slice(start,end))(fn=>{cleanup=fn();},userId,window,document,refresh,(fn,w,d)=>subscribeVisibleRefresh(fn,w,d,{now:()=>100}));
  if(!userId){assert.equal(listeners.size,0);assert.equal(cleanup,undefined);continue;}
  assert.deepEqual([...listeners.keys()],['w:focus','w:online','d:visibilitychange']);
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
});


test('weekly goal save requires a matching owner and value and ignores retired completions',async()=>{
 const src=readFileSync(new URL('../src/hooks/useStatsGoal.ts',import.meta.url),'utf8');
 const start=src.indexOf('  const save=useCallback');
 const end=src.indexOf('  useEffect(',start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(start,end)
  .replace('async(next:number):Promise<boolean>','async(next)')
  .replace('next as typeof ALLOWED_GOALS_M[number]','next');
 for(const outcome of ['success','wrong-owner','missing-owner','wrong-value','missing','error','rejected','retired-success','retired-error','guest','invalid']){
  const gate=createStatsGoalRequests();gate.open();
  const updates=[],calls=[];
  let resolve,reject;
  const response=new Promise((yes,no)=>{resolve=yes;reject=no;});
  const supabase={from:table=>({upsert:(payload,options)=>({select:columns=>({single:()=>{
   calls.push({table,payload,options,columns});return response;
  }})})})};
  const save=new Function('useCallback','userId','requests','setSaving','setError','setGoalM','supabase','ALLOWED_GOALS_M','withRequestDeadline',body+'\nreturn save;')(
   fn=>fn,outcome==='guest'?null:'A',{current:gate},v=>updates.push(['saving',v]),v=>updates.push(['error',v]),v=>updates.push(['goal',v]),supabase,[1000,3000,5000,10000],withRequestDeadline);
  const pending=save(outcome==='invalid'?2000:3000);
  if(outcome==='guest'||outcome==='invalid'){
   assert.equal(await pending,false);assert.deepEqual(calls,[]);assert.deepEqual(updates,[]);continue;
  }
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0],{table:'runner_stats_preferences',payload:{user_id:'A',weekly_distance_goal_m:3000},options:{onConflict:'user_id'},columns:'user_id,weekly_distance_goal_m'});
  assert.equal(await save(5000),false);
  assert.equal(calls.length,1);assert.equal(gate.canRefresh(),false);
  let successor;
  if(outcome.startsWith('retired')){gate.close();gate.open();successor=gate.beginSave();}
  if(outcome==='rejected'||outcome==='retired-error')reject(Error('transport'));
  else resolve({error:outcome==='error'?Error('server'):null,data:outcome==='missing'?null:{
   ...(outcome==='missing-owner'?{}:{user_id:outcome==='wrong-owner'?'B':'A'}),
   weekly_distance_goal_m:outcome==='wrong-value'?5000:3000}});
  assert.equal(await pending,outcome==='success');
  const expected=[['saving',true],['error',null]];
  if(!successor){
   if(outcome==='success')expected.push(['goal',3000],['error',null]);
   else expected.push(['error','Speichern des Wochenziels konnte nicht bestätigt werden. Bitte lade die Daten erneut.']);
   expected.push(['saving',false]);
   assert.equal(gate.canRefresh(),true);
  }else{assert.ok(successor.current());assert.equal(gate.canRefresh(),false);successor.finish();}
  assert.deepEqual(updates,expected);
 }
});


test('a slow goal save warns without releasing the write gate or dispatching a second thenable',async()=>{
 const src=readFileSync(new URL('../src/hooks/useStatsGoal.ts',import.meta.url),'utf8');
 const start=src.indexOf('  const save=useCallback');
 const end=src.indexOf('  useEffect(',start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(start,end)
  .replace('async(next:number):Promise<boolean>','async(next)')
  .replace('next as typeof ALLOWED_GOALS_M[number]','next');
 for(const outcome of ['late-success','late-error','retired-before-warning','retired-after-warning','fast-success','fast-error']){
  const gate=createStatsGoalRequests();gate.open();
  const updates=[],calls=[];
  let resolve,reject,dispatches=0;
  const response=new Promise((yes,no)=>{resolve=yes;reject=no;});
  // PostgREST builders execute on then(), not at construction.
  const supabase={from:table=>({upsert:(payload,options)=>({select:columns=>({single:()=>{
   calls.push({table,payload,options,columns});
   return {then(yes,no){dispatches++;return response.then(yes,no);}};
  }})})})};
  const bounded=(fn,ms)=>{assert.equal(ms,15000);return withRequestDeadline(fn,5);};
  const save=new Function('useCallback','userId','requests','setSaving','setError','setGoalM','supabase','ALLOWED_GOALS_M','withRequestDeadline',body+'\nreturn save;')(
   fn=>fn,'A',{current:gate},v=>updates.push(['saving',v]),v=>updates.push(['error',v]),v=>updates.push(['goal',v]),supabase,[1000,3000,5000,10000],bounded);
  const pending=save(3000);
  assert.equal(await save(5000),false);
  assert.equal(dispatches,1);assert.equal(calls.length,1);
  assert.equal(gate.canRefresh(),false);assert.equal(gate.beginRead(),null);
  const initial=[['saving',true],['error',null]];
  assert.deepEqual(updates,initial);
  let successor;
  if(outcome==='retired-before-warning'){gate.close();gate.open();successor=gate.beginSave();}
  const fast=outcome.startsWith('fast');
  if(fast){
   if(outcome==='fast-error')reject(Error('transport'));
   else resolve({data:{user_id:'A',weekly_distance_goal_m:3000},error:null});
  }
  await new Promise(yes=>setTimeout(yes,20));
  const warning=['error','Speicherbestätigung steht noch aus. Weitere Änderungen sind gesperrt.'];
  if(!fast){
   assert.deepEqual(updates,outcome==='retired-before-warning'?initial:[...initial,warning]);
   assert.equal(gate.canRefresh(),false);
   assert.equal(await save(5000),false);
   assert.equal(dispatches,1);assert.equal(calls.length,1);
  }
  if(outcome==='retired-after-warning'){gate.close();gate.open();successor=gate.beginSave();}
  const before=updates.slice();
  if(!fast){
   if(outcome==='late-error')reject(Error('transport'));
   else resolve({data:{user_id:'A',weekly_distance_goal_m:3000},error:null});
  }
  const success=outcome==='late-success'||outcome==='fast-success';
  assert.equal(await pending,success);
  if(successor){
   assert.deepEqual(updates,before);assert.ok(successor.current());successor.finish();
  }else{
   const expected=fast?initial:[...initial,warning];
   if(success)expected.push(['goal',3000],['error',null]);
   else expected.push(['error','Speichern des Wochenziels konnte nicht bestätigt werden. Bitte lade die Daten erneut.']);
   expected.push(['saving',false]);
   assert.deepEqual(updates,expected);
  }
  assert.equal(gate.canRefresh(),true);assert.equal(dispatches,1);assert.equal(calls.length,1);
 }
});
