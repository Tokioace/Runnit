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
  if(outcome==='success')resolve({data:{weekly_distance_goal_m:5000},error:null});
  if(outcome==='missing')resolve({data:null,error:null});
  if(outcome==='server-error')resolve({data:null,error:Error('network')});
  if(outcome==='retired'||outcome==='superseded')resolve({data:{weekly_distance_goal_m:10000},error:null});
  await new Promise(yes=>setTimeout(yes,20));
  const expected=[['loading',true],['error',null]];
  if(outcome==='success'||outcome==='missing')expected.push(['goal',outcome==='success'?5000:1000],['loading',false]);
  if(outcome==='server-error')expected.push(['error','Das Wochenziel konnte nicht aus Supabase geladen werden.'],['loading',false]);
  if(outcome==='timeout')expected.push(['error','Das Wochenziel konnte nicht geladen werden.'],['loading',false]);
  assert.deepEqual(updates,expected);
  assert.equal(calls[0].signal.aborted,['timeout','retired','superseded'].includes(outcome));
  if(outcome==='timeout'){
   resolve({data:{weekly_distance_goal_m:10000},error:null});await Promise.resolve();await Promise.resolve();
   assert.deepEqual(updates,expected);
  }
  if(successor){assert.ok(successor.current());assert.equal(gate.beginSave(),null);successor.finish();}
  assert.ok(gate.beginSave());cleanup();
 }
});
