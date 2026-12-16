import test from 'node:test';
import assert from 'node:assert/strict';
import {getEffectsVolume,setEffectsVolume} from '../src/lib/arcadeRaceAudio.ts';
import {runPreviewSmoke,shouldRunPreviewSmoke,streetEntry,sensorEntry,verifyUpgrade951} from '../src/lib/nativePreviewSmoke.ts';
import {createNativeAuthStorage} from '../src/lib/nativeAuthStorage.ts';
test('smoke enabled only by explicit preview flag on bundled origin',()=>{
 assert.equal(shouldRunPreviewSmoke('true','capacitor://localhost/'),true);
 for(const url of ['https://localhost/','https://runnit.example/','capacitor://evil.test/'])assert.equal(shouldRunPreviewSmoke('true',url),false);
 assert.equal(shouldRunPreviewSmoke(undefined,'capacitor://localhost/'),false);
});
function bridge(failRead=false,failPing=false){
 const values=new Map(),calls=[],surfaces=[];
 return {values,calls,surfaces,async nativePromise(plugin,method,options){
  calls.push(method);
  if(method==='previewPing'){assert.equal(plugin,'RunnitSensorProbe');return {ready:!failPing};}
  assert.equal(plugin,'RunnitSessionVault');
  if(method==='writeSession')values.set(options.key,options.value);
  if(method==='readSession')return {value:failRead&&values.size?'wrong':values.get(options.key)??null};
  if(method==='removeSession')values.delete(options.key);
  if(method==='previewSmokeComplete'){assert.equal(values.size,0);surfaces.push(options);}
 }};
}
test('smoke marker requires native ping and write/read/delete/read',async()=>{
 const b=bridge();await runPreviewSmoke(b,async()=>({surface:'home'}));
 assert.deepEqual(b.surfaces,[{surface:'home'}]);
 assert.deepEqual(b.calls,['previewPing','writeSession','readSession','removeSession','readSession','previewSmokeComplete']);
 assert.equal(b.values.size,0);
});
test('the offline check waits for the Home capture and never marks a failed, unarmed or non-offline denial',async()=>{
 for(const scenario of ['observed','missing','unarmed','online','failed']){
  const b=bridge(),ack=Promise.withResolvers(),calls=b.nativePromise;
  let checked=false;
  b.nativePromise=async(...args)=>{
   const result=await calls(...args);
   if(args[2].surface==='home')return ack.promise;
   return result;
  };
  const smoke=runPreviewSmoke(b,async()=>({surface:'home'}),scenario==='online'?undefined:async()=>{
   checked=true;
   if(scenario==='failed')throw Error('Missing denial');
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(checked,false);
  assert.deepEqual(b.surfaces,[{surface:'home'}]);
  ack.resolve(scenario==='missing'?undefined:{checkDeniedLocation:scenario==='unarmed'?'true':true});
  if(scenario==='online'||scenario==='failed')await assert.rejects(smoke);
  else await smoke;
  assert.equal(checked,scenario==='observed'||scenario==='failed');
  assert.deepEqual(b.surfaces.map(item=>item.surface),scenario==='observed'?['home','denied']:['home']);
 }
});
test('failed synthetic round trip cleans up and never records success',async()=>{
 const b=bridge(true);await assert.rejects(runPreviewSmoke(b),/mismatch/);
 assert.equal(b.values.size,0);assert.ok(!b.calls.includes('previewSmokeComplete'));
 const p=bridge(false,true);await assert.rejects(runPreviewSmoke(p),/not ready/);
 assert.deepEqual(p.calls,['previewPing']);
});
test('intro capture acknowledgement precedes a real start action and second surface',async()=>{
 const b=bridge();
 let release,started=false;
 const ack=new Promise(resolve=>{release=resolve});
 const call=b.nativePromise;
 b.nativePromise=async(...args)=>{
  const result=await call(...args);
  if(args[2].surface==='intro')await ack;
  return result;
 };
 const smoke=runPreviewSmoke(b,async()=>started?{surface:'home'}:{
  surface:'intro',action:{isConnected:true,click(){started=true}}
 });
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(started,false);
 assert.deepEqual(b.surfaces,[{surface:'intro'}]);
 release();
 await smoke;
 assert.equal(started,true);
 assert.deepEqual(b.surfaces,[{surface:'intro'},{surface:'home'}]);
});
test('unknown screens, timeouts, stale and broken start buttons cannot prove Home',async()=>{
 for(const probe of [
  async()=>({surface:'welcome'}),async()=>{throw Error('timeout')},
  async()=>({surface:'intro',action:{isConnected:false}}),
  async()=>({surface:'intro',action:{isConnected:true,click(){}}})
 ]){
  const b=bridge();
  await assert.rejects(runPreviewSmoke(b,probe));
  assert.ok(b.surfaces.every(s=>s.surface==='intro'));
  assert.equal(b.values.size,0);
 }
});
function surfaceFixture(pathname){
 const rect={left:30,top:60,right:260,bottom:110,width:230,height:50};
 const logo={complete:true,naturalWidth:840,naturalHeight:216,getAttribute:()=>'/street/wordmark.svg',
  getBoundingClientRect:()=>rect};
 const action={getBoundingClientRect:()=>rect,contains:el=>el===action,matches:()=>false};
 const root={
  querySelector:q=>q==='.run-print'?root:q.includes('img')?logo:action,
  querySelectorAll:()=>[50,60,100].map(d=>({getAttribute:()=>d+' Meter'}))
 };
 const doc={visibilityState:'visible',fonts:{status:'loaded'},documentElement:{scrollWidth:390},
  querySelector:()=>root,elementFromPoint:(x,y)=>x===145&&y===85?action:null};
 const view={document:doc,location:{pathname},innerWidth:390,innerHeight:844,
  getComputedStyle:n=>({visibility:'visible',opacity:n.opacity??'1',display:'block',
   backgroundImage:pathname==='/intro'?'url(/street/intro-hero.webp)':'url(/street/velocity.webp)'})};
 return {view,root,action,logo,doc,rect};
}
function sensorFixture(){
 const f=surfaceFixture('/native-sensors');
 f.view.location.href='capacitor://localhost/native-sensors';
 f.action.textContent='Sensortest starten';
 f.stop={textContent:'Beenden',disabled:true,opacity:'.5',getBoundingClientRect:()=>f.rect};
 f.notice={textContent:'Standortzugriff verweigert. Bitte iOS-Einstellungen prüfen.',getBoundingClientRect:()=>f.rect};
 f.root.querySelectorAll=()=>[f.action,f.stop];
 f.root.querySelector=q=>q==='h1'?{textContent:'Native Sensor-Diagnose'}:q==='p[role="status"]'?f.notice:f.report;
 return f;
}
test('denial must be visible in the actual local diagnostic with an enabled retry and no measurements',()=>{
 const f=sensorFixture();
 assert.equal(sensorEntry(f.view,true),f.action);
 assert.equal(sensorEntry(f.view,false),null);
 f.notice.textContent='Bereit für einen lokalen 30-Sekunden-Sensortest.';
 assert.equal(sensorEntry(f.view,false),f.action);
 assert.equal(sensorEntry(f.view,true),null);
 for(const modify of [
  f=>f.view.location.href+='?test=1', f=>f.view.location.href='https://localhost/native-sensors',
  f=>f.doc.visibilityState='hidden', f=>f.doc.fonts.status='loading', f=>f.rect.bottom=945,
  f=>f.action.disabled=true, f=>f.stop.disabled=false, f=>f.report={}, f=>f.doc.elementFromPoint=()=>null,
  f=>f.stop.opacity='.49', f=>f.stop.parentElement={opacity:'.5'}, f=>f.action.opacity='.5',
  f=>f.notice.opacity=0, f=>f.notice.textContent='Standortberechtigung bestätigen und erneut starten.',
  f=>f.notice.textContent='Sensoren konnten nicht gestartet werden.',f=>f.root.querySelectorAll=()=>[]
 ]){
  const fixture=sensorFixture();
  modify(fixture);
  assert.equal(sensorEntry(fixture.view,true),null);
 }
});
test('both Street routes require visible artwork, hit target, viewport fit and loaded fonts',()=>{
 for(const path of ['/home','/intro']){
  assert.equal(streetEntry(surfaceFixture(path).view).surface,path.slice(1));
  for(const breakIt of [
    f=>f.view.location.pathname='/login', f=>f.view.location.hash='#callback',
    f=>f.doc.visibilityState='hidden', f=>f.doc.fonts.status='loading',
    f=>f.doc.documentElement.scrollWidth++,f=>f.doc.querySelector=()=>null,
    f=>f.doc.elementFromPoint=()=>null,f=>f.rect.bottom=850,f=>f.rect.height=31,
    f=>f.action.matches=()=>true,f=>f.action.parentElement={opacity:'.4'},
    f=>f.logo.naturalWidth=0,f=>f.logo.complete=false,f=>f.logo.getAttribute=()=>'/fallback',
    f=>f.view.getComputedStyle=()=>({backgroundImage:'none'})
  ]){
   const fixture=surfaceFixture(path);
   breakIt(fixture);
   assert.equal(streetEntry(fixture.view),null);
  }
 }
 const home=surfaceFixture('/home');
 home.root.querySelectorAll=()=>[50,75,100].map(d=>({getAttribute:()=>d+' Meter'}));
 assert.equal(streetEntry(home.view),null);
});

// The old build's frozen wire format. No call to the new application's
// writers may repair a missing vault or WebView record during the check.
const originalKey='sb-runnit-upgrade951-auth-token';
const roundTripKey='sb-runnit-preview-smoke-auth-token';
const userId='00000000-0000-4000-8000-000000000951';
const other='00000000-0000-4000-8000-000000000952';
const duelId='766a3d21-bd91-4951-8417-12daeb88ba95';
const active='runnit:active-duel:v1:';
const pending='runnit:pending-finish:v1:';
const sound='runnit:sfx-volume';

function upgradeFixture(t){
 const previous=globalThis.window;
 const saved=getEffectsVolume();
 const now=1_800_000_000_000;
 t.mock.method(Date,'now',()=>now);
 const startedAt=now-30000;
 const fixture={schema:'runnit-951-upgrade-v1',userId,duelId,startedAt};
 const finish={userId,duelId,startedAt,timeMs:12900,targetDistanceM:75};
 const original=new Map([[active+userId,duelId],[pending+userId,JSON.stringify(finish)],[sound,'0.37']]);
 const calls=[],markers=[],writes=[];
 let temporary=null;
 const failWrite=()=>{writes.push(true);throw Error('Upgrade fixture is read-only');};
 const localStorage={getItem:key=>state.local.get(key)??null,setItem:failWrite,removeItem:failWrite};
 const sessionStorage={getItem:key=>state.session.get(key)??null,setItem:failWrite,removeItem:failWrite};
 // The audio module reads its initial setting once at module load, which
 // precedes installation of this mock in the Node test runner.
 setEffectsVolume(.37);
 globalThis.window={localStorage,sessionStorage};
 t.after(()=>{
   if(previous===undefined)delete globalThis.window;
   else globalThis.window=previous;
   setEffectsVolume(saved);
   assert.equal(writes.length,0);
 });
 const state={
  fixture,finish,calls,markers,
  reset(){
    calls.length=markers.length=0;
    state.local=new Map(original);
    state.session=new Map();
    state.value=JSON.stringify(fixture);
    state.ping={ready:true,upgrade951:true};
    state.home={checkDeniedLocation:true};
    state.started=false;
  },
  async nativePromise(plugin,method,options){
    calls.push(method);
    if(method==='previewPing'){
      assert.equal(plugin,'RunnitSensorProbe');
      assert.deepEqual(options,{});
      return state.ping;
    }
    assert.equal(plugin,'RunnitSessionVault');
    if(method==='previewSmokeComplete'){
      markers.push(options);
      if(options.surface==='home')return state.home;
      return;
    }
    if(options.key===originalKey){
      if(method!=='readSession')return failWrite();
      assert.deepEqual(options,{key:originalKey});
      return {value:state.value};
    }
    assert.equal(options.key,roundTripKey);
    if(method==='writeSession'){temporary=options.value;return;}
    if(method==='removeSession'){temporary=null;return;}
    assert.equal(method,'readSession');
    return {value:temporary};
  },
  async probe(){
    calls.push('probe');
    if(state.started)return {surface:'home'};
    return {surface:'intro',action:{isConnected:true,click(){state.started=true;calls.push('click');}}};
  },
  async offline(){calls.push('offline');},
  run(){return runPreviewSmoke(state,state.probe,state.offline);}
 };
 state.reset();
 return state;
}

test('offline simulator upgrade reads 951 state before Intro and discloses only the boolean on its first marker',async t=>{
 const f=upgradeFixture(t);
 const original=new Map(f.local),vault=f.value;
 await f.run();
 assert.deepEqual(f.calls,['previewPing','writeSession','readSession','removeSession','readSession','readSession',
   'probe','previewSmokeComplete','click','probe','previewSmokeComplete','offline','previewSmokeComplete']);
 assert.deepEqual(f.markers,[{surface:'intro',upgrade951:true},{surface:'home'},{surface:'denied'}]);
 assert.equal(f.value,vault);
 assert.deepEqual(f.local,original);
});

test('after initial success account checkpoints reject loss or reassignment of the unrelated 951 finish',async t=>{
 const f=upgradeFixture(t);
 await f.run();
 const account={id:'00000000-0000-4000-8000-000000000953',proof:f.value};
 const check=()=>verifyUpgrade951(createNativeAuthStorage(f),account);
 await check();
 for(const change of [
   ()=>f.local.delete(pending+userId),
   ()=>f.local.delete(active+userId),
   ()=>f.local.set(pending+userId,JSON.stringify({...f.finish,targetDistanceM:60})),
   ()=>f.local.set(pending+userId,JSON.stringify({...f.finish,timeMs:12340})),
   ()=>f.local.set(pending+account.id,JSON.stringify(f.finish)),
   ()=>f.local.set(active+account.id,duelId),
   ()=>f.local.delete(sound),
   ()=>{f.value=account.proof+' ';},
 ]){
   f.reset();
   change();
   await assert.rejects(check(),{message:'Unconfirmed simulator upgrade'});
   assert.deepEqual(f.calls,['readSession']);
 }
});

test('disabled upgrade, ambiguous ping or non-offline mode cannot access 951 evidence',async t=>{
 const f=upgradeFixture(t);
 for(const ping of [{ready:true,upgrade951:'true'},{ready:true,upgrade951:null},{ready:false,upgrade951:true},
   {ready:true,upgrade951:true,userId},{ready:true,upgrade951:true,extra:'unexpected'}]){
   f.reset();
   f.ping=ping;
   await assert.rejects(f.run());
   assert.deepEqual(f.calls,['previewPing']);
 }
 f.reset();
 await assert.rejects(runPreviewSmoke(f,f.probe),/Offline/);
 assert.deepEqual(f.calls,['previewPing']);
});

test('upgrade rejects missing, stale, crossed and malformed 951 records without mutating or exposing them',async t=>{
 const f=upgradeFixture(t);
 const vault=patch=>()=>{f.value=JSON.stringify({...f.fixture,...patch});};
 const local=patch=>()=>{f.local.set(pending+userId,JSON.stringify({...f.finish,...patch}));};
 const shifted=startedAt=>()=>{vault({startedAt})();local({startedAt})();};
 for(const breakIt of [
   ()=>{f.value=null;},()=>{f.value='not-json-private';},()=>{f.value='{}';},
   vault({schema:'v2'}),vault({userId:other}),vault({duelId:other}),vault({extra:'unexpected'}),
   vault({startedAt:f.fixture.startedAt-1}),shifted(Date.now()-29999),shifted(Date.now()-14400001),
   local({userId:other}),local({duelId:other}),local({timeMs:12901}),local({timeMs:'12900'}),
   local({targetDistanceM:60}),local({metrics:{}}),local({measurementStartedAt:f.finish.startedAt}),
   ()=>f.local.set(pending+userId,'not-json-private'),()=>f.local.delete(pending+userId),
   ()=>f.local.delete(active+userId),()=>f.local.set(active+userId,other),
   ()=>f.local.set(active+other,duelId),()=>f.local.set(pending+other,JSON.stringify(f.finish)),
   ()=>f.local.delete(sound),()=>f.local.set(sound,'0.5'),
   ()=>f.local.set(originalKey,f.value),()=>f.session.set(originalKey,f.value),
   ()=>{const id=duelId.replace('-4951-','-1951-');vault({duelId:id})();local({duelId:id})();f.local.set(active+userId,id);},
   ()=>{f.local.get=()=>{throw Error('blocked private storage');};},
 ]){
   f.reset();
   breakIt();
   await assert.rejects(f.run(),{message:'Unconfirmed simulator upgrade'});
   assert.ok(!f.calls.includes('probe'));
   assert.deepEqual(f.markers,[]);
 }
 f.reset();
 setEffectsVolume(1);
 await assert.rejects(f.run(),{message:'Unconfirmed simulator upgrade'});
 assert.deepEqual(f.markers,[]);
});

test('upgrade requires the Intro action and armed denial even with valid 951 storage',async t=>{
 const f=upgradeFixture(t);
 for(const entry of [{surface:'home'},{surface:'intro',action:{isConnected:false}}]){
   await assert.rejects(runPreviewSmoke(f,async()=>entry,f.offline),/upgrade intro/);
   assert.deepEqual(f.markers,[]);
 }
 f.home={checkDeniedLocation:'true'};
 await assert.rejects(f.run(),/upgrade denial/);
 assert.deepEqual(f.markers,[{surface:'intro',upgrade951:true},{surface:'home'}]);
 assert.ok(!f.calls.includes('offline'));
});
