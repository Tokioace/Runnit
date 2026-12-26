import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSharingRoundTrip } from '../scripts/qa-course-http.mjs';
import { sharedCourses, SharedCoursesUnavailable } from '../src/db/sharedCourses.ts';
import { createAuthSessionLifetime } from '../src/lib/authSessionLifetime.ts';
import { lengthOf } from '../src/street/geometry.ts';

const key = n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const user = key(1), id = key(2), course = key(3);
const link = {id,course_id:course};
const own = {...link,name:'Mein Weg'};
const points = [[0,0],[0.001,0],[0.002,0]];
const path = {id,name:'Aero Park',points,meters:lengthOf(points)};
const publish = {action:'publish',id,course};
const get = {action:'get',id}, list = {action:'list'}, mine = {action:'mine'};
const empty = {links:[],courses:[]};
const ok = items=>({status:200,error:null,data:{ok:true,items}});
function login(n=6, revision=0) {
  const payload = Buffer.from(JSON.stringify({sub:user,session_id:key(n)})).toString('base64url');
  return {access_token:'fixture.'+payload+'.'+revision,expires_at:Math.floor(Date.now()/1000)+3600,user:{id:user}};
}
const session = login();
const next = ()=>new Promise(resolve=>setImmediate(resolve));

function client(reply) {
  const calls = [];
  const owner = createAuthSessionLifetime();
  const sdk = {
    calls,session,owner,sessionSignal:owner.update(session),
    auth:{
      async getSession(){return {data:{session:sdk.session},error:null};},
      async getUser(token){
        assert.equal(token,sdk.session.access_token);
        return {data:{user:session.user},error:null};
      },
    },
    rpc(name,args){
      const headers = {};
      return {
        setHeader(key,value){headers[key]=value;return this;},
        abortSignal(signal){
          calls.push({name,args,headers,signal});
          return typeof reply==='function' ? reply() : reply;
        },
      };
    },
    run:(request,signal=new AbortController().signal)=>sharedCourses(sdk,user,sdk.sessionSignal,request,signal),
  };
  return sdk;
}

test('one pinned request per action transmits only explicit share keys and returns distinct private and public projections', async()=>{
  for (const [request,items,expected] of [
    [mine,[own],{...empty,links:[own]}], [publish,[link],{...empty,links:[link]}],
    [list,[path],{...empty,courses:[path]}], [get,[path],{...empty,courses:[path]}],
    [{action:'report',id},[],empty], [{action:'withdraw',id},[],empty],
  ]) {
    const sdk = client(ok(items));
    const intent = {...request};
    const response = sdk.run(intent);
    Object.assign(intent,{action:'withdraw',id:key(4),course:key(5)});
    const result = await response;
    assert.deepEqual(result,expected);
    if (result.courses.length) assert.notEqual(result.courses[0].points[0],points[0]);
    if (result.links.length) assert.notEqual(result.links[0],link);
    assert.equal(sdk.calls.length,1);
    const {signal,...rpc} = sdk.calls[0];
    assert.ok(signal instanceof AbortSignal);
    assert.deepEqual(rpc,{name:'shared_courses',headers:{Authorization:'Bearer '+session.access_token},
      args:{p_action:request.action,p_id:request.id??null,p_course:request.course??null}});
  }
});

test('malformed intent, private metadata, invalid UUIDs and retired logins cannot dispatch',async()=>{
  const sdk = client(ok([]));
  for (const bad of [null,{},[],{action:'delete',id},{...mine,id},{...list,user_id:user},{...get,course},
    {action:'report'}, {...get,id:id.replace('4000','1000')}, {...publish,id:'local-'+id},
    {...publish,course:id}, {...publish,course:course.replace('8000','7000')}, {...publish,points}])
    await assert.rejects(sdk.run(bad));
  await assert.rejects(sdk.run(publish,AbortSignal.abort()));
  await assert.rejects(sharedCourses(sdk,'',sdk.sessionSignal,mine,new AbortController().signal));
  assert.equal(sdk.calls.length,0);
});

test('wrong, expired or changing accounts cannot send a share or receive another private directory',async()=>{
  for (const wrong of [null,{...session,user:{id:key(8)}},{...session,access_token:''},{...session,expires_at:0}]) {
    const sdk = client(ok([link]));
    sdk.session = wrong;
    await assert.rejects(sdk.run(publish));
    assert.equal(sdk.calls.length,0);
  }
  for (const change of [false,true]) {
    const sdk = client(ok([link]));
    sdk.auth.getUser = async()=>{
      if (change) sdk.session = {...session,access_token:'replacement'};
      return {data:{user:change ? session.user : {id:key(8)}},error:null};
    };
    await assert.rejects(sdk.run(publish));
    assert.equal(sdk.calls.length,0);
  }
  const sdk = client(()=>{sdk.session={...session,access_token:'replacement'};return ok([link]);});
  await assert.rejects(sdk.run(mine));
  assert.equal(sdk.calls.length,1);
});

test('public routes are bounded, independently measured, and never expose owner or private identifiers',async()=>{
  const fifty = Array.from({length:50},(_,i)=>({...path,id:key(i+10)}));
  assert.deepEqual((await client(ok(fifty)).run(list)).courses,fifty);
  assert.deepEqual(await client(ok([])).run(list),empty);
  for (const rows of [[...fifty,path],[path,path],[link],[null]])
    await assert.rejects(client(ok(rows)).run(list));
  for (const patch of [{user_id:user},{course_id:course},{parent_id:null},{id:'local-'+id},
    {name:'park '},{name:'a\nb'},{name:''},{name:'🏃'.repeat(65)},
    {meters:'222'},{meters:path.meters+0.0001},{meters:Infinity},{meters:NaN},
    {points:null},{points:[[0,0],[0,0.001,0]]},{points:[[0,0],[0,90]]},
  ])
    await assert.rejects(client(ok([fifty[0],{...path,...patch}])).run(list));
  for (const invalid of [[[0,0],[0,0.0001]],[[0,0],[0,1]],[[0,0],[0,0],points[2]]])
    await assert.rejects(client(ok([{...path,points:invalid,meters:lengthOf(invalid)}])).run(get));
  for (const rows of [[],fifty.slice(0,1),[path,...fifty.slice(0,1)]])
    await assert.rejects(client(ok(rows)).run(get));
  const rounded = {...path,name:'🏃'.repeat(64),meters:path.meters+0.000001};
  assert.deepEqual((await client(ok([rounded])).run(get)).courses,[{...rounded,meters:path.meters}]);
});

test('mine validates all private mappings, publish confirms both IDs, and withdrawal and report require an empty receipt',async()=>{
  const links = Array.from({length:51},(_,i)=>({id:key(10+i),course_id:key(100+i),name:"Weg "+i}));
  assert.deepEqual((await client(ok(links)).run(mine)).links,links);
  for (const rows of [[link],[{...own,name:''}],[{...own,name:'Bad\n'}],[own,own],[own,{...own,id:key(4)}],[own,{...own,course_id:key(4)}],
    [{...own,course_id:id}],[{...own,course_id:'invalid'}],[{...own,user_id:user}],[path]])
    await assert.rejects(client(ok(rows)).run(mine));
  for (const rows of [[],[link,links[0]],[{...link,id:key(4)}],[{...link,course_id:key(4)}]])
    await assert.rejects(client(ok(rows)).run(publish));
  for (const action of ['withdraw','report'])
    await assert.rejects(client(ok([link])).run({action,id}));
});

test('only a missing RPC is unavailable and uncertain writes never retry or expose transport details',async()=>{
  const missing = {status:404,data:null,error:{code:'PGRST202'}};
  await assert.rejects(client(missing).run(list),SharedCoursesUnavailable);
  for (const reply of [{...missing,status:403},{...missing,data:[]},{...missing,error:{code:'PGRST205'}},
    {...ok([link]),status:503},{...ok([link]),error:{message:'secret'}},
    ...[null,[link],{ok:false,items:[]},{ok:1,items:[link]},{ok:true,items:[link],user_id:user},
      {ok:true,items:link}].map(data=>({...ok([]),data})),
    ()=>{throw Error('secret');},()=>Promise.reject(Error('secret'))]) {
    const sdk = client(reply);
    await assert.rejects(sdk.run(publish),error=>!(error instanceof SharedCoursesUnavailable) && !error.message.includes('secret'));
    assert.equal(sdk.calls.length,1);
  }
});

test('one shared deadline and session cancellation retire pending verification and ignore late mutation replies',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for (const auth of [true,false]) for (const timeout of [true,false]) {
    const deferred = Promise.withResolvers(), controller = new AbortController();
    const sdk = client(()=>deferred.promise);
    if (auth) sdk.auth.getUser = ()=>deferred.promise;
    const response = sdk.run(publish,controller.signal);
    await next();
    assert.equal(sdk.calls.length,auth?0:1);
    if (timeout) t.mock.timers.tick(15000);
    else controller.abort();
    await assert.rejects(response);
    if (!auth) assert.equal(sdk.calls[0].signal.aborted,true);
    deferred.resolve(auth?{data:{user:session.user},error:null}:ok([link]));
    await next();
    assert.equal(sdk.calls.length,auth?0:1);
  }
});

test('a later login to the same account cannot authorize the first action from an old route screen',async()=>{
  for (const action of [mine,list,get,publish,{action:'withdraw',id},{action:'report',id}]) {
    const sdk = client(ok([]));
    sdk.session = login(7); // SDK has changed before the Auth callback updates React.
    let verified = 0;
    sdk.auth.getUser = async()=>{ verified++; return {data:{user:session.user},error:null}; };
    await assert.rejects(sdk.run(action));
    assert.equal(verified,0);
    assert.equal(sdk.calls.length,0);
  }
  const sdk = client(ok([own]));
  for (const unbound of [undefined,AbortSignal.abort(),new AbortController().signal])
    await assert.rejects(sharedCourses(sdk,user,unbound,mine,new AbortController().signal));
  assert.equal(sdk.calls.length,0);
});

test('same-owner logins cannot take over verification, a private directory reply or publication readback',async()=>{
  const verifying = client(ok([link]));
  verifying.auth.getUser = async()=>{
    verifying.session = login(7);
    return {data:{user:session.user},error:null};
  };
  await assert.rejects(verifying.run(publish));
  assert.equal(verifying.calls.length,0);
  for (const request of [mine,publish]) {
    const sdk = client(()=>{ sdk.session=login(7); return ok([request===mine?own:link]); });
    await assert.rejects(sdk.run(request));
    await assert.rejects(sdk.run(mine));
    assert.equal(sdk.calls.length,1);
  }
});

test('a refresh keeps the screen login and pins the new bearer on the next route query',async()=>{
  const sdk = client(ok([own]));
  await sdk.run(mine);
  sdk.session = login(6,1);
  assert.equal(sdk.owner.update(sdk.session),sdk.sessionSignal);
  assert.deepEqual((await sdk.run(mine)).links,[own]);
  assert.deepEqual(sdk.calls.map(call=>call.headers.Authorization),
    ['Bearer '+session.access_token,'Bearer '+sdk.session.access_token]);
});

test('revoking the owning login retires pending verification and transport even while the screen stays open',async()=>{
  for (const auth of [true,false]) {
    const deferred = Promise.withResolvers(), screen = new AbortController();
    const sdk = client(()=>deferred.promise);
    if (auth) sdk.auth.getUser = ()=>deferred.promise;
    const pending = sdk.run(publish,screen.signal);
    await next();
    sdk.owner.update(login(7));
    await assert.rejects(pending);
    assert.equal(screen.signal.aborted,false);
    if (!auth) assert.equal(sdk.calls[0].signal.aborted,true);
    deferred.resolve(auth?{data:{user:session.user},error:null}:ok([link]));
    await next();
    assert.equal(sdk.calls.length,auth?0:1);
  }
});

// Exercise the isolated HTTP probe itself. A gateway outage must not count
// as enforced privacy, nor may a new code cancel a previous report.
async function sharingProbe(change) {
  const owner=session.access_token,peerId=key(9);
  const claims=Buffer.from(JSON.stringify({sub:peerId,session_id:key(10)})).toString('base64url');
  const peer='fixture.'+claims+'.0';
  const route={...path,id:course,meters:path.meters+0.000001};
  const calls=[];
  let current,reported=false;
  async function call(url,token,client,body,signal){
    assert.equal(url,'/rpc/shared_courses');
    assert.equal(client,'modern');
    assert.ok(signal instanceof AbortSignal);
    const action=body.p_action;
    calls.push([token===owner?'owner':'peer',action]);
    let response=ok([]);
    if(action==='publish'){
      assert.equal(token,owner);
      assert.equal(body.p_course,course);
      current=body.p_id;
      response=ok([{id:current,course_id:course}]);
    }else if(action==='withdraw'){
      assert.equal(token,owner);
      assert.equal(current,body.p_id);
      current=undefined;
    }else if(action==='mine'&&current){
      response=ok([{id:current,course_id:course,name:path.name}]);
    }else if(action==='report'){
      assert.equal(token,peer);
      reported=true;
    }else if(action==='get'){
      response=body.p_id===current && (token===owner||!reported)
        ? ok([{...route,id:current}]) : {status:200,data:{ok:false,items:[]}};
    }
    return change?.({response,action,reported,current,token,peer})??response;
  }
  await checkSharingRoundTrip({call,check:assert.ok,modern:'modern',owner,peer,ownerId:user,peerId},route);
  return calls;
}

test('sharing probe reads back ambiguous writes once and uses the exact session for each action',async()=>{
  assert.deepEqual(await sharingProbe(),[
    ['owner','publish'],['owner','mine'],['peer','get'],['peer','report'],
    ['peer','list'],['peer','get'],['owner','withdraw'],['owner','mine'],['owner','get'],
    ['owner','publish'],['owner','get'],['peer','list'],['peer','get'],['owner','withdraw'],['owner','mine'],
  ]);
});

test('sharing probe distinguishes report enforcement from a missing response or private field leak',async()=>{
  await assert.rejects(sharingProbe(({action,reported})=>action==='get'&&reported?{status:503,data:null}:undefined),
    /sharing dispatch get/);
  await assert.rejects(sharingProbe(({action,reported})=>action==='get'&&!reported?ok([{...path,user_id:user}]):undefined),
    /sharing payload get/);
  const published=new Set();
  await assert.rejects(sharingProbe(({action,current,token,peer})=>{
    if(action==='publish')published.add(current);
    if(published.size===2&&action==='get'&&token===peer)return ok([{...path,id:current}]);
  }),/sharing denial get/);
});
