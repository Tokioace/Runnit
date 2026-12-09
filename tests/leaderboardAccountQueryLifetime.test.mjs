import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {currentLeaderboardSnapshot} from '../src/lib/leaderboardSnapshot.ts';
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
 assert.ok(app.includes("<LeaderboardScreen key={auth.user?.id ?? 'guest'}"));
 assert.ok(screen.includes('currentLeaderboardSnapshot(board,boardKey)'));
 assert.ok(screen.includes('currentLeaderboardSnapshot(consentResult,consentKey)'));
 assert.ok(screen.includes('const loading=tab!==\'rivals\'&&!currentBoard;'));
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
 assert.ok(s.includes('rows.filter(row=>row.rank_position<=10)'));
 assert.ok(s.includes('r.rank_position>10&&r.user_id!==userId'));
 assert.ok(s.includes('upset_wins:r.upset_wins'));
});


test('public ladder and records distinguish confirmed empty lists from missing or malformed responses for guests and accounts',async()=>{
 const src=read('src/screens/LeaderboardScreen.tsx');
 const start=src.indexOf("const response=await withRequestDeadline(signal=>(tab==='ladder'");
 const end=src.indexOf('\n   }catch',start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(start,end)
  .replace('const normalized:BoardRow[]','const normalized')
  .replace(' as PublicRow[]','').replace(' as RecordRow[]','').replace('value:r.metric_value!','value:r.metric_value');
 const row={rank_position:1,user_id:'runner',username:'Runner',wins_count:2,races_count:3,metric_value:6000};
 for(const userId of [undefined,'account']){
  for(const [tab,regional,rpc] of [['ladder',false,'list_beta_duel_leaderboard'],['records',false,'list_beta_runnit_records'],['records',true,'list_beta_runnit_regional_records']]){
   for(const [data,error,active] of [[null,null,true],[undefined,null,true],[{},null,true],[false,null,true],['',null,true],[0,null,true],[[],Error('network'),true],[[],null,true],[[row],null,true],[[row],null,false]]){
    const calls=[],updates=[];
    const load=new Function('supabase','tab','regional','regionArgs','metric','distance','active','setBoard','boardKey','withRequestDeadline','controller',
     'return async()=>{try{'+body+'}catch{if(active)setBoard({key:boardKey,rows:[],error:"failed"});}}')(
     {rpc:(name,args)=>{calls.push([name,args]);return {abortSignal:async()=>({data,error})};}},tab,regional,{p_scope:'city'},'times',50,active,
     value=>updates.push(value),JSON.stringify([userId,tab,regional]),request=>request({}),{signal:{}});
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
 const start=src.indexOf(" useEffect(()=>{\n  if(tab==='rivals')");
 const end=src.indexOf(" useEffect(()=>{\n  const focus=",start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(start,end)
  .replaceAll('const normalized:BoardRow[]','const normalized')
  .replace(' as EloRow[]','').replace(' as PublicRow[]','').replace(' as RecordRow[]','')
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
   new Function('useEffect','tab','eloEnabled','regional','regionArgs','supabase','withRequestDeadline','userId','boardKey','consentKey','metric','distance','setBoard','setConsentResult',body)(
    fn=>cleanups.push(fn()),tab,eloEnabled,regional,{p_scope:'global'},supabase,bounded,userId,'board','consent','times',50,v=>boards.push(v),v=>consents.push(v));
   assert.equal(calls.length,Number(tab!=='rivals')+Number(Boolean(userId)));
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
