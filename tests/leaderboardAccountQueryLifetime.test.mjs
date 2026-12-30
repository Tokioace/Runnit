import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import {recordMovement} from '../src/lib/rankingMovement.ts';
import {formatRaceSeconds} from '../src/lib/raceTimeDisplay.ts';
import { pendingConsentWrite, withConsentWrite } from '../src/lib/rankingPrivacy.ts';
import {subscribeVisibleRefresh} from '../src/lib/visibleRefresh.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assertLeaderboardRows,currentLeaderboardSnapshot} from '../src/lib/leaderboardSnapshot.ts';
import {withRequestDeadline} from '../src/lib/requestDeadline.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const key=(account,tab,metric,distance,revision)=>JSON.stringify([account,tab,metric,distance,revision]);
test('old leaderboard data cannot be rendered for another account, tab, metric, distance or refresh',()=>{
 const original=key('A','records','times',50,0);
 const snapshot={key:original,rows:[{value:6000}],error:null};
 assert.equal(currentLeaderboardSnapshot(snapshot,original),snapshot);
 for(const next of [key('B','records','times',50,0),key(null,'records','times',50,0),key('A','ladder','times',50,0),key('A','records','speed',50,0),key('A','records','times',100,0),key('A','records','times',50,1)]){
  assert.equal(currentLeaderboardSnapshot(snapshot,next),null);
 }
 assert.equal(currentLeaderboardSnapshot(null,original),null);
});
test('old errors and ranking consent do not follow the new query or account',()=>{
 const snapshot={key:'A',value:true,error:'old'};
 assert.equal(currentLeaderboardSnapshot(snapshot,'B'),null);
 assert.equal(currentLeaderboardSnapshot(snapshot,'A'),snapshot);
});
test('Legends remounts with account and scopes async state before rendering',()=>{
 const app=read('src/App.tsx'),screen=read('src/screens/LeaderboardScreen.tsx');
 assert.ok(app.includes("<LeaderboardScreen key={raceSessionKey(auth.user)}"));
 assert.ok(screen.includes('currentLeaderboardSnapshot(board,boardKey)'));
 assert.ok(screen.includes('currentLeaderboardSnapshot(consentResult,consentKey)'));
 assert.ok(screen.includes('const loading=tab!==\'rivals\'&&!skipBoard&&!currentBoard;'));
 assert.ok(screen.includes('if(active)setBoard({key:boardKey'));
 assert.ok(screen.includes('if(active)setConsentResult({key:consentKey'));
 assert.ok(screen.includes('return()=>{active=false;controller.abort();};'));
});

test('Elo is explicitly gated and own rank never enters the top ten list',()=>{
 const s=read('src/screens/LeaderboardScreen.tsx');
 assert.ok(s.includes("import.meta.env.VITE_BETA_ELO_ENABLED === 'true'"));
 assert.ok(s.includes("if(tab==='ladder'&&eloEnabled)"));
 assert.ok(s.includes("rpc('list_beta_runnit_elo',{p_limit:10})"));
 assert.ok(s.includes("rpc('list_beta_duel_leaderboard'"));
 assert.ok(s.includes('rows.filter(row=>row.rank_position<=limit)'));
 assert.ok(s.includes('assertLeaderboardRows(response.data as EloRow[],10,userId)'));
 assert.ok(s.includes('assertLeaderboardRows(response.data as (PublicRow|RecordRow)[],recordLimit,regional?userId:undefined)'));
 assert.ok(s.includes('upset_wins:r.upset_wins'));
});


function compileRecordRead(...args){
 return new Function('recordMovement','sessionSignal',...args)
   .bind(null,recordMovement,new AbortController().signal);
}

function rankingRead(src){
 const start=src.indexOf("const lookAhead=regional");
 const end=src.indexOf('\n   }catch',start);
 assert.ok(start>=0&&end>start);
 return src.slice(start,end)
  .replace('const normalized:BoardRow[]','const normalized')
  .replace(' as (PublicRow|RecordRow)[]','').replace(' as PublicRow[]','').replace(' as RecordRow[]','').replace('value:r.metric_value!','value:r.metric_value');
}

test('public ladder and records distinguish confirmed empty lists from missing or malformed responses for guests and accounts',async()=>{
 const src=read('src/screens/LeaderboardScreen.tsx');
 const body=rankingRead(src);
 const row={rank_position:1,user_id:'runner',username:'Runner',wins_count:2,races_count:3,metric_value:6000};
 for(const userId of [undefined,'account']){
  for(const [tab,regional,rpc] of [['ladder',false,'list_beta_duel_leaderboard'],['records',false,'list_beta_runnit_records'],['records',true,'list_beta_runnit_regional_records']]){
   for(const [data,error,active] of [[null,null,true],[undefined,null,true],[{},null,true],[false,null,true],['',null,true],[0,null,true],[[],Error('network'),true],[[],null,true],[[row],null,true],[[row],null,false]]){
    const calls=[],updates=[];
    const load=compileRecordRead('supabase','tab','regional','regionArgs','metric','distance','active','setBoard','boardKey','withRequestDeadline','controller','assertLeaderboardRows','userId','legacyTotals',
     'return async()=>{try{'+body+'}catch{if(active)setBoard({key:boardKey,rows:[],error:"failed"});}}')(
     {rpc:(name,args)=>{calls.push([name,args]);return {abortSignal:async()=>({data,error})};}},tab,regional,{p_scope:'city'},'times',50,active,
     value=>updates.push(value),JSON.stringify([userId,tab,regional]),request=>request({}),{signal:{}},assertLeaderboardRows,userId,false);
    await load();
    assert.equal(calls.length,1);assert.equal(calls[0][0],rpc);
    if(!active){assert.equal(updates.length,0);continue;}
    assert.equal(updates.length,1);
    assert.equal(Boolean(updates[0].error),Boolean(error)||!Array.isArray(data));
    assert.equal(updates[0].rows.length,Array.isArray(data)&&!error?data.length:0);
    if(Array.isArray(data)&&data.length&&!error)assert.equal(updates[0].rows[0].value,tab==='ladder'?2:6000);
   }
  }
 }
 assert.match(src,/catch\{if\(active\)setBoard\(\{key:boardKey,rows:\[\],error:'Wertung konnte nicht geladen werden\.'\}\);\}/);
 assert.match(src,/if\(!userId\)\{setConsentResult\(null\);return;\}/);
});


test('Legends ranking and consent effects bound reads and abort retired transports',async()=>{
 const src=read('src/screens/LeaderboardScreen.tsx');
 assert.match(src,/\.eq\('id',userId!\)\.abortSignal\(signal\)\.maybeSingle\(\)/);
 assert.doesNotMatch(src,/\.maybeSingle\(\)\.abortSignal\(/);
 const start=src.indexOf(" useEffect(()=>{\n  if(tab==='rivals'||skipBoard)");
 const end=src.indexOf(" useEffect(()=>{\n  return subscribeVisibleRefresh(",start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(start,end)
  .replaceAll('const normalized:BoardRow[]','const normalized')
  .replaceAll(' as EloRow[]','').replace(' as (PublicRow|RecordRow)[]','').replace(' as PublicRow[]','').replace(' as RecordRow[]','')
  .replace('value:r.metric_value!','value:r.metric_value').replace("eq('id',userId!)","eq('id',userId)");
 for(const [tab,eloEnabled,regional,userId] of [['ladder',true,false,'A'],['ladder',true,true,'A'],['ladder',false,false,undefined],['records',false,false,'A'],['records',false,true,'A'],['rivals',false,false,'A'],['rivals',false,false,undefined]]){
  for(const outcome of ['timeout','retired','success']){
   const cleanups=[],calls=[],boards=[],consents=[],requests=[];
   const transport=kind=>({abortSignal(signal){
    calls.push({kind,signal});
    let resolve;
    const promise=new Promise(yes=>{resolve=yes;});
    requests.push({kind,resolve});
    return promise;
   }});
   // Match the SDK builder contract: maybeSingle is terminal and does not
   // expose abortSignal. The query must receive the signal first.
   const supabase={rpc:name=>transport(name),from:()=>({select:()=>({eq:()=>({abortSignal:signal=>({maybeSingle:()=>transport('consent').abortSignal(signal)})})})})};
   const bounded=(fn,ms,parent)=>{
    assert.equal(ms,15000);
    return withRequestDeadline(fn,5,parent);
   };
   // A retired session's unfinished save must not block a new guest board.
   const session=new AbortController();
   const hold=Promise.withResolvers();
   const pending=userId?undefined:withConsentWrite(session.signal,()=>hold.promise);
   if(!userId)session.abort();
   new Function('recordMovement','skipBoard','pendingConsentWrite','sessionSignal','useEffect','tab','eloEnabled','regional','regionArgs','supabase','withRequestDeadline','userId','boardKey','consentKey','metric','distance','setBoard','setConsentResult','assertLeaderboardRows','legacyTotals','podiumEnabled',body)(
    recordMovement,false,pendingConsentWrite,session.signal,fn=>cleanups.push(fn()),tab,eloEnabled,regional,{p_scope:'global'},supabase,bounded,userId,'board','consent','times',50,v=>boards.push(v),v=>consents.push(v),assertLeaderboardRows,false,false);
   assert.equal(calls.length,Number(tab!=='rivals')+Number(Boolean(userId)));
   hold.resolve();await pending;
   if(outcome==='retired')for(const cleanup of cleanups)cleanup?.();
   if(outcome==='success')for(const request of requests)request.resolve({data:request.kind==='consent'?{leaderboard_opt_in:true}:[],error:null});
   await new Promise(resolve=>setTimeout(resolve,20));
   const board=boards.at(-1),consent=consents.at(-1);
   if(tab==='rivals'||outcome==='retired')assert.equal(board,null);
   else{assert.equal(Boolean(board.error),outcome==='timeout');assert.deepEqual(board.rows,[]);}
   if(!userId||outcome==='retired')assert.equal(consent,null);
   else assert.equal(consent.value,outcome==='success'?true:null);
   assert.ok(calls.every(call=>call.signal.aborted===(outcome!=='success')));
   const before=[boards.length,consents.length];
   for(const request of requests)request.resolve({data:request.kind==='consent'?{leaderboard_opt_in:false}:[],error:null});
   await Promise.resolve();await Promise.resolve();
   assert.deepEqual([boards.length,consents.length],before);
   if(outcome!=='retired')for(const cleanup of cleanups)cleanup?.();
  }
 }
});


test('ranking identity validation shares structural invariants and preserves the own-rank exception',()=>{
 const row={rank_position:1,user_id:'A',username:'Runner A',races_count:3,wins_count:2};
 for(const limit of [10,11,100]){
  assert.doesNotThrow(()=>assertLeaderboardRows([],limit));
  assert.doesNotThrow(()=>assertLeaderboardRows([row,{...row,rank_position:2,user_id:'B'}],limit));
  for(const patch of [{rank_position:0},{rank_position:1.5},{rank_position:NaN},{rank_position:'1'},{user_id:''},{user_id:' '},{user_id:null},{username:''},{username:undefined},{races_count:0},{races_count:1.5},{races_count:'3'},{wins_count:-1},{wins_count:4},{wins_count:NaN},{wins_count:'2'}]){
   assert.throws(()=>assertLeaderboardRows([{...row,...patch}],limit),/Invalid leaderboard row/);
  }
  assert.throws(()=>assertLeaderboardRows([null],limit),/Invalid leaderboard row/);
  assert.throws(()=>assertLeaderboardRows([row,{...row,rank_position:2}],limit),/Duplicate leaderboard rows/);
  assert.throws(()=>assertLeaderboardRows([row,{...row,user_id:'B'}],limit),/Duplicate leaderboard rows/);
  const own={...row,rank_position:limit+3};
  assert.throws(()=>assertLeaderboardRows([own],limit),/Invalid leaderboard row/);
  assert.throws(()=>assertLeaderboardRows([own],limit,'B'),/Invalid leaderboard row/);
  assert.throws(()=>assertLeaderboardRows([own],limit,'A'),/Invalid leaderboard row/);
  const top=Array.from({length:limit},(_,i)=>({...row,user_id:'top-'+i,rank_position:i+1}));
  assert.doesNotThrow(()=>assertLeaderboardRows([...top,own],limit,'A'));
  assert.doesNotThrow(()=>assertLeaderboardRows([...top].reverse(),limit));
  assert.throws(()=>assertLeaderboardRows([{...row,rank_position:2}],limit),/Invalid leaderboard row/);
  assert.throws(()=>assertLeaderboardRows([row,{...row,user_id:'B',rank_position:3}],limit),/Invalid leaderboard row/);
  assert.throws(()=>assertLeaderboardRows([...top.slice(0,-1),own],limit,'A'),/Invalid leaderboard row/);
  assert.doesNotThrow(()=>assertLeaderboardRows([{...row,wins_count:0}],limit));
 }
});

test('switching to unpaged records cannot promote a slower time or a lower score above the viewer',async()=>{
 const body=rankingRead(read('src/screens/LeaderboardScreen.tsx'));
 const load=compileRecordRead('supabase','assertLeaderboardRows','setBoard','regional','tab','metric',
   "const active=true,controller={},legacyTotals=false,userId='me',regionArgs={p_scope:'city'},distance=100,"+
   "boardKey='board',withRequestDeadline=fn=>fn({});return async()=>{"+body+"}");
 async function query(tab,metric,regional,values){
  // The RPC can return rows out of transport order. Its rank column must
  // still agree with its own metric, including a separate personal place.
  const data=values.map((value,i)=>({
   rank_position:i===100?280:i+1,user_id:i===values.length-1?'me':'r'+i,username:'Runner '+i,
   races_count:10,wins_count:tab==='ladder'?value:2,metric_value:value,
  })).reverse();
  let board;
  await load({rpc:()=>({abortSignal:async()=>({data,error:null})})},assertLeaderboardRows,
   next=>{board=next;},regional,tab,metric)();
  return board.rows.map(row=>row.value);
 }
 for(const regional of [false,true]){
  for(const [tab,metric,best,next] of [['records','times',6120,6500],['records','speed',10,9],['ladder','times',8,3]]){
   if(tab==='ladder'&&regional)continue;
   await assert.rejects(query(tab,metric,regional,[next,best]),/order/);
   assert.deepEqual(await query(tab,metric,regional,[best,best,next]),[best,best,next]);
  }
 }
 await assert.rejects(query('records','times',true,[...Array(100).fill(7000),6900]),/order/);
});

test('global and regional ELO reject inverted ratings before publishing podium or recording rank changes',async()=>{
 const src=read('src/screens/LeaderboardScreen.tsx');
 const start=src.indexOf("if(tab==='ladder'&&eloEnabled){");
 const end=src.indexOf('\n    }',start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(src.indexOf('{',start)+1,end).replace('const normalized:BoardRow[]','const normalized').replaceAll(' as EloRow[]','');
 const load=compileRecordRead('supabase','assertLeaderboardRows','setBoard','regional',
  "const active=true,controller={},userId='me',regionArgs={p_scope:'city'},"+
  "boardKey='board',withRequestDeadline=fn=>fn({});return async()=>{"+body+"}");
 const row=(rank_position,user_id,rating)=>({rank_position,user_id,username:user_id,rating,
  races_count:Math.max(3,20-rank_position),wins_count:2,upset_wins:0});
 for(const regional of [false,true]){
  const boards=[];
  const query=data=>load({rpc:name=>{
   assert.equal(name,regional?'list_beta_runnit_regional_elo':'list_beta_runnit_elo');
   return {abortSignal:async()=>({data,error:null})};
  }},assertLeaderboardRows,board=>boards.push(board),regional)();
  // Tied points keep the server's places even with unordered transport rows.
  const tied=[row(2,'me',1500),row(1,'rival',1500)];
  await query(tied);
  assert.deepEqual(boards[0].rows.map(r=>r.user_id),['rival','me']);
  await assert.rejects(query([row(1,'me',1490),row(2,'rival',1500)]),/order/);
  const top=Array.from({length:10},(_,i)=>row(i+1,'r'+i,1600-i));
  await assert.rejects(query([...top,row(280,'me',1592)]),/order/);
  assert.equal(boards.length,1);
  await query(tied);
  assert.equal(boards[1].changes.size,0);
  await query([...top,row(280,'me',1591)]);
  assert.equal(boards[2].changes.get('me'),2-280);
 }
});

test('record response uses the SQL value contract without changing measurement eligibility',async()=>{
 const src=read('src/screens/LeaderboardScreen.tsx');
 const body=rankingRead(src);
 const row={rank_position:1,user_id:'A',username:'Runner A',races_count:3,wins_count:2};
 const values={times:[0.5,6000],speed:[0.1,100],acceleration:[0.1,100],wins:[2],streak:[0,1,2],duels:[3]};
 for(const [metric,valid] of Object.entries(values)){
  const invalid=[undefined,NaN,Infinity,-Infinity,-1,'2',{},...(metric==='times'||metric==='speed'||metric==='acceleration'?[0]:metric==='wins'?[0,1,3]:metric==='duels'?[0,2,4]:[0.5,3])];
  for(const regional of [false,true]){
   for(const [value,expected] of [...valid.map(v=>[v,'valid']),[null,'empty'],...invalid.map(v=>[v,'error'])]){
    const results=[],calls=[];
    const load=compileRecordRead('supabase','tab','regional','regionArgs','metric','distance','active','setBoard','boardKey','withRequestDeadline','controller','assertLeaderboardRows','userId','legacyTotals',
     'return async()=>{try{'+body+'}catch{setBoard({rows:[],error:"failed"});}}')(
     {rpc:(name,args)=>{
       calls.push([name,args]);
       return {abortSignal:async()=>({data:[{...row,metric_value:value}],error:null})};
     }},'records',regional,{p_scope:'city'},metric,60,true,v=>results.push(v),'board',request=>request({}),{signal:{}},assertLeaderboardRows,'A',false);
    await load();
    // Old servers validate the distance even for cross-distance metrics.
    const params={p_metric:metric,p_distance_m:metric==='times'?60:50};
    assert.deepEqual(calls,[regional
      ? ['list_beta_runnit_regional_records',{...params,p_limit:100,p_scope:'city'}]
      : ['list_beta_runnit_records',{...params,p_limit:100}]]);

    assert.equal(results.length,1);
    assert.equal(Boolean(results[0].error),expected==='error');
    assert.equal(results[0].rows.length,expected==='valid'?1:0);
    if(expected==='valid')assert.equal(results[0].rows[0].value,value);
   }
  }
 }
});


test('ranking consent distinguishes explicit false from unknown and never applies a retired response',async()=>{
 const src=read('src/screens/LeaderboardScreen.tsx');
 const start=src.indexOf(" useEffect(()=>{\n  if(!userId){setConsentResult(null);return;}");
 const end=src.indexOf(" useEffect(()=>{\n  return subscribeVisibleRefresh(",start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(start,end).replace("eq('id',userId!)","eq('id',userId)");
 for(const [data,error,expected] of [
  [{leaderboard_opt_in:true},null,true],[{leaderboard_opt_in:false},null,false],
  [{leaderboard_opt_in:null},null,null],[{leaderboard_opt_in:undefined},null,null],
  [{leaderboard_opt_in:'false'},null,null],[{leaderboard_opt_in:'true'},null,null],
  [{leaderboard_opt_in:0},null,null],[{},null,null],[null,null,null],
  [undefined,null,null],[{leaderboard_opt_in:true},Error('network'),null]
 ]){
  for(const retired of [false,true]){
   let resolve,cleanup;const updates=[],reads=[];
   const promise=new Promise(yes=>{resolve=yes;});
   const supabase={from:table=>({select:column=>({eq:(key,id)=>({abortSignal:signal=>({maybeSingle:()=>{
    reads.push({table,column,key,id,signal});return promise;
   }})})})})};
   new Function('pendingConsentWrite','sessionSignal','useEffect','userId','setConsentResult','supabase','withRequestDeadline','consentKey',body)(
    pendingConsentWrite,undefined,fn=>{cleanup=fn();},'A',v=>updates.push(v),supabase,fn=>fn({}),'A:1');
   assert.equal(reads.length,1);assert.equal(reads[0].id,'A');
   if(retired)cleanup();
   resolve({data,error});for(let i=0;i<8;i++)await Promise.resolve();
   assert.deepEqual(updates,retired?[null]:[null,{key:'A:1',value:expected}]);
   if(!retired)cleanup();
  }
 }
});

test('visible reconnect reuses the existing ranking refresh and detaches all listeners',()=>{
 const src=read('src/screens/LeaderboardScreen.tsx');
 const start=src.indexOf(" useEffect(()=>{\n  return subscribeVisibleRefresh(");
 const end=src.indexOf('\n const selectTab=',start);
 assert.ok(start>=0&&end>start);
 const listeners=new Map();
 const target=prefix=>({addEventListener:(name,fn)=>listeners.set(prefix+name,fn),
  removeEventListener:(name,fn)=>{assert.equal(listeners.get(prefix+name),fn);listeners.delete(prefix+name);}});
 const window=target('w:'),document={...target('d:'),visibilityState:'visible'};
 let cleanup,refreshes=0;
 new Function('useEffect','window','document','refresh','userId','subscribeVisibleRefresh',src.slice(start,end))(
  fn=>{cleanup=fn();},window,document,()=>refreshes++,'A',(fn,w,d)=>subscribeVisibleRefresh(fn,w,d,{now:()=>100}));
 assert.deepEqual([...listeners.keys()],['w:focus','w:online','d:visibilitychange']);
 listeners.get('d:visibilitychange')();listeners.get('w:focus')();assert.equal(refreshes,1);
  listeners.get('w:online')();assert.equal(refreshes,2);
  document.visibilityState='hidden';for(const fn of listeners.values())fn();assert.equal(refreshes,2);
  document.visibilityState='visible';listeners.get('w:focus')();listeners.get('d:visibilitychange')();assert.equal(refreshes,3);
  const late=[...listeners.values()];cleanup();assert.equal(listeners.size,0);
  for(const fn of late)fn();assert.equal(refreshes,3);
  assert.match(src,/\},\[userId,refresh\]\);/);
});

test('951 exposes current single-distance times and personal history, never mixed public totals',()=>{
 const src=read('src/screens/LeaderboardScreen.tsx');
 const expression=name=>src.split('const '+name+'=')[1].split(';')[0];
 const decide=new Function('legacySprint60','tab','distance','chosenMetric',
   ['legacyTotals','personalOnly','metric','skipBoard'].map(name=>'const '+name+'='+expression(name)+';').join('')+
   'return {legacyTotals,personalOnly,metric,skipBoard}');
 for(const distance of [50,60,100]){
  const old=d=>d===60;
  for(const kind of ['times','speed','acceleration','wins','streak','duels']){
   assert.deepEqual(decide(old,'records',distance,kind),{
    legacyTotals:true,personalOnly:false,metric:'times',skipBoard:distance===60});
   assert.deepEqual(decide(()=>false,'records',distance,kind),{
    legacyTotals:false,personalOnly:false,metric:kind,skipBoard:false});
  }
  assert.equal(decide(old,'ladder',distance,'wins').skipBoard,true);
  assert.equal(decide(()=>false,'ladder',distance,'wins').skipBoard,false);
 }
 assert.ok(src.includes('showTotals={!legacyTotals}'));
 assert.match(src,/showTotals\?countLabel\(row.races_count,'Duell','Duelle'\):\s*ties.has\(row.value\)\?<span aria-hidden="true">Zeitgleich<\/span>:'Bestzeit'/);
});

test('951 regional records check the eleventh time without adding a runner or guessing an isolated personal rank',async()=>{
 const src=read('src/screens/LeaderboardScreen.tsx');
 const ui=read('src/street/social/RankingUI.tsx');
 // Exercise the actual board, clock and rank components with decorative art omitted.
 const code=ui.slice(ui.indexOf('const thousandths='),ui.indexOf('type Scene =')).replaceAll('export ','')+
   src.slice(src.indexOf('function countLabel'),src.indexOf('export default function LeaderboardScreen'));
 const compiled=ts.transpileModule(code,{fileName:'board.tsx',compilerOptions:{
   target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React
 }}).outputText;
 function podium({leaders,time}){
  return leaders.map(place=>React.createElement('div',{key:place.id,'data-rank':place.rank},place.name,' · ',time(place)));
 }
 const Board=new Function('React','formatRaceSeconds','RaceCrest','Crown','RankingPodium','useRankingRows','RankChange',
   compiled+'\nreturn Board;')(React,formatRaceSeconds,()=>null,()=>null,podium,(rows,start)=>({rows:rows.slice(start)}),()=>null);
 const load=compileRecordRead('supabase','userId','setBoard','assertLeaderboardRows','legacyTotals','regional','withRequestDeadline',
   "const active=true,controller={},tab='records',metric='times',distance=50,boardKey='test',regionArgs={p_scope:'city'};"+
   'return async()=>{'+rankingRead(src)+'}');
 async function query(data,userId,legacy=true,regional=true){
  const calls=[],updates=[];
  await load({rpc:(name,args)=>{
   calls.push([name,args.p_limit]);
   return {abortSignal:async()=>({data,error:null})};
  }},userId,v=>updates.push(v),assertLeaderboardRows,legacy,regional,fn=>fn({}))();
  assert.deepEqual(calls,[[regional?'list_beta_runnit_regional_records':'list_beta_runnit_records',regional&&legacy?11:100]]);
  const [{rows}]=updates;
  return renderToStaticMarkup(React.createElement(Board,{rows,userId,title:'50 m',metric:'times',showTotals:!legacy,regional,limit:legacy?10:100}));
 }
 const row=(rank,time)=>({rank_position:rank,user_id:'u'+rank,username:'Runner-'+rank,metric_value:time,races_count:rank===10?250:1,wins_count:0});
 const top=Array.from({length:10},(_,i)=>row(i+1,7000+i*10));
 const tied=[...top,row(11,7090)];
 for(const viewer of [undefined,'u10','u11']){
  const html=await query(tied.toReversed(),viewer);
  assert.equal(html.match(/data-rank=/g)?.length,10);
  assert.match(html,/data-rank="1">Runner-1 · 7,00 s/);
  assert.match(html,/data-rank="tie".*Runner-10.*Zeitgleich/);
  assert.doesNotMatch(html,/Runner-11|#11|250 Duelle/);
  if(viewer==='u11')assert.match(html,/Du · Zeitgleich/);
 }
 const apart=await query([...top,row(11,7091),row(21,8010)],'u21');
 assert.match(apart,/data-rank="10"/);
 assert.match(apart,/Deine Bestzeit · 8,01 s/);
 assert.doesNotMatch(apart,/Zeitgleich|#21|Runner-11|Runner-21/);
 await assert.rejects(query([...top,row(21,8010)],'u21',false),/Invalid leaderboard row/);
 assert.match(await query(tied,'u11',true,false),/Du · Zeitgleich/);
 const full=Array.from({length:100},(_,i)=>row(i+1,7000+i*10));
 assert.match(await query(full,'u100',true,false),/Deine Bestzeit · 7,99 s/);
 assert.match(await query(full,'u99',true,false),/Dein Rang <b>#99/);
 const separate=await query([...full,row(280,9800)],'u280',false,true);
 assert.equal(separate.match(/data-rank=/g)?.length,100);
 assert.doesNotMatch(separate,/Runner-280|#280/);
 const modern=await query(full,'u100',false,false);
 assert.equal(modern.match(/data-rank=/g)?.length,100);
 assert.match(modern,/data-rank="100".*Runner-100.*7,99 s/);
 assert.doesNotMatch(modern,/Dein Rang <b>#100/);
 const deadHeat=await query([row(1,7100),row(2,7100),row(3,7300)],'u2');
 assert.doesNotMatch(deadHeat,/ranking-crown/);
 assert.equal(deadHeat.match(/data-rank="tie"/g)?.length,2);
 for(const invalid of [[...top,row(12,7100)],[...tied,row(15,8100)],...[
   7089,0,7090.5,null
 ].map(t=>[...top,row(11,t)])])await assert.rejects(query(invalid,'u21'),/Invalid (leaderboard row|regional time|regional order|record value)/);
});
