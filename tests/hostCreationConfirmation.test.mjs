import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
test('a confirmed pair or result clears host setup before a delayed insert reply, without releasing its lock',()=>{
 const start=source.indexOf('// A lost insert response');
 const end=source.indexOf('// A new duel is a lobby',start);
 assert.ok(start>0 && end>start);
 const effect=source.slice(start,end);
 const useEffect=fn=>fn();
 const React={useLayoutEffect:useEffect};
 for(const distance of [50,60,100])for(const pending of [true,false]){
  for(const phase of ['draft','open','lobby','countdown','running','finished']){
   const log=[];
   const confirmed=['lobby','countdown','running','finished'].includes(phase);
   const chosen=phase==='open'&&!pending;
   const scope={
    React,useEffect,streetRace:true,hostOpen:true,authUser:{id:'host'},hostRecheck:1,
    hostingRunPendingRef:{current:pending},knownNonOpenRunIdsRef:{current:new Set()},
    matchedDuel:phase==='lobby'?{id:'race',targetDistanceM:distance}:null,
    matchOverlay:phase==='countdown'?{duelId:'race'}:null,
    race:{status:!confirmed||phase==='lobby'?'idle':phase},
    hostedOpenDuels:phase==='draft'?[]:[{hostUserId:'host',id:'race',distanceMeters:distance,expiresAt:'later'}],
    isOpenEventAvailable:()=>true,
    setHostOpen:value=>log.push(['open',value]),setHostLocation:value=>log.push(['point',value]),
    setRaceNotice:value=>log.push(['notice',value]),setSelectedRunId:id=>log.push(['select',id]),
    setArcadeMapView:view=>log.push(['view',view]),
   };
   new Function(...Object.keys(scope),effect)(...Object.values(scope));
   const expected=confirmed||chosen?[['open',false],['point',null]]:[];
   if(chosen)expected.push(['notice',null],['select','race'],['view','list']);
   assert.deepEqual(log,expected,phase+' pending='+pending);
   assert.equal(scope.hostingRunPendingRef.current,pending);
  }
 }
});

test('host creation rejects foreign owner or mismatched distance before publication',()=>{
 const guard=source.match(/if \(data.host_user_id !== authUser.id \|\| data.target_distance_m !== distanceMeters\) \{[\s\S]*?\}/);
 assert.ok(guard);
 const check=new Function('data','authUser','distanceMeters',guard[0]);
 assert.doesNotThrow(()=>check({host_user_id:'a',target_distance_m:50},{id:'a'},50));
 assert.throws(()=>check({host_user_id:'b',target_distance_m:50},{id:'a'},50));
 assert.throws(()=>check({host_user_id:'a',target_distance_m:75},{id:'a'},50));
 assert.ok(source.indexOf(guard[0])<source.indexOf('const created: OpenRun'));
});

test('only an unconfirmed public write switches the host dialog to read-only recovery',async()=>{
 const handler=source.slice(source.indexOf('const handleHostRun ='),source.indexOf('const handleCancelHostedRun ='))
  .replace('(distanceMeters: number)','(distanceMeters)').replace('const created: OpenRun','const created');
 const dialog=source.slice(source.indexOf('const submitHost ='),source.indexOf('if (!open) return null;',source.indexOf('const submitHost =')));
 for(const distance of [50,60,100])for(const failure of ['preflight','access','deadline','offline','empty','foreign','denied','duplicate']){
  const writes=[],reads=[],alerts=[],reviews=[];
  const point={lat:48,lng:9};
  const scope={
   authUser:{id:'runner'},currentUser:{username:'runner'},finishAccountRef:{current:'runner'},race:{status:'idle'},
   requireRaceAccount:()=>true,isSprintDistance:()=>true,legacySprint60:()=>false,hasConfirmedOrJoiningDuel:()=>false,
   street:false,streetRace:true,window:{location:{search:''}},document:{hidden:false},mapGpsQuality:()=>({issue:'ready'}),
   hostFix:{current:point},liveUserCoordsRef:{current:point},userCoords:point,hostLocation:point,canHostAt:()=>true,
   hostingRunPendingRef:{current:false},hostedCreationRevisionRef:{current:0},setHostRecheck(){},
   requestHostedDiscoveryRef:{current:()=>reads.push('owner')},supabase:{},
   withRequestDeadline:async()=>{if(failure==='preflight')throw Error('Request deadline exceeded');return {data:[]};},
   requestDuelAccess:async()=>{if(failure==='access')throw Error('Failed to fetch');return {};},
   createDuel:async(_,params)=>{
    writes.push(params.targetDistanceM);
    if(failure==='deadline')throw Error('Request deadline exceeded');
    if(failure==='offline')return {error:{message:'Failed to fetch'}};
    if(failure==='empty')return {data:null};
    if(failure==='foreign')return {data:{id:'other',status:'open',host_user_id:'other',target_distance_m:distance,expires_at:'later'}};
    return {error:{code:failure==='denied'?'42501':'23505'}};
   },
  };
  const onHost=new Function(...Object.keys(scope),handler+'return handleHostRun;')(...Object.values(scope));
  const view={onHost,distance,street:false,streetLayout:true,plannedPeer:undefined,unavailable:false,
   submittingRef:{current:false},setSubmitting(){},setHostError:value=>{if(value)alerts.push(value);},
   setCheckOpen:value=>reviews.push(value),onClose:()=>assert.fail('no confirmed creation')};
  await new Function(...Object.keys(view),dialog+'return submitHost();')(...Object.values(view));
  const uncertain=['deadline','offline','empty','foreign'].includes(failure);
  assert.deepEqual(reviews,uncertain?[true]:[],failure);
  assert.deepEqual(writes,['preflight','access'].includes(failure)?[]:[distance]);
  assert.deepEqual(reads,['owner']);
  assert.equal(alerts.length,1);
  if(uncertain)assert.match(alerts[0],/Bestätigung fehlt/);
  if(failure==='denied')assert.match(alerts[0],/Berechtigung/);
  if(failure==='duplicate')assert.match(alerts[0],/aktives Event/);
 }
});
