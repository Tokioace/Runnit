import test from 'node:test';
import assert from 'node:assert/strict';
import {runPreviewSmoke,shouldRunPreviewSmoke,streetEntry} from '../src/lib/nativePreviewSmoke.ts';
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
