import test from 'node:test';
import assert from 'node:assert/strict';
import {
  openPrivateDirectory, PrivateCourseWriteUnavailable,
  checkPrivateCourses, confirmPrivateCourse, getPrivateCourse, privateCourseWriter, listPrivateCourses, savePrivateCourse, deletePrivateCourse, PrivateCoursesUnavailable,
} from '../src/db/privateCourses.ts';
import { createClient } from '@supabase/supabase-js';
import { createAuthSessionLifetime } from '../src/lib/authSessionLifetime.ts';
import { subscribePrivateVisit } from '../src/lib/contactRefresh.ts';
import { lengthOf } from '../src/street/geometry.ts';

const user = '00000000-0000-4000-8000-000000000071';
const other = '00000000-0000-4000-8000-000000000072';
const id = '20000000-0000-4000-8000-000000000071';
const parent = '20000000-0000-4000-8000-000000000072';
const draft = {id, name:'Park', parent, points:[[0,0],[0.001,0],[0.002,0]]};
const row = {id, name:draft.name, points:draft.points, user_id:user, parent_id:parent,
  meters:lengthOf(draft.points), created_at:'2026-12-13T00:00:00.000Z'};
const signal = new AbortController().signal;
function login(session_id = id, revision = 0) {
  const payload = Buffer.from(JSON.stringify({sub:user,session_id})).toString('base64url');
  return {access_token:'synthetic.'+payload+'.'+revision,expires_at:Math.floor(Date.now()/1000)+3600,user:{id:user}};
}
const active = login();
const owner = createAuthSessionLifetime().update(active);
const ok = data => ({data, status:200, error:null});
const failure = (status, code, message) => ({data:null, status, error:{code,message}});
const missing = failure(404,'PGRST205',"Could not find the table 'public.private_courses' in the schema cache");

// Supabase builders dispatch when awaited, after all filters and cancellation
// are attached. A late mock transport may deliberately ignore cancellation.
function sdk(...responses) {
  const calls = [];
  function query(call) {
    return {
      select(columns,options) { call.columns=columns; if(options?.count)call.count=options.count; return this; },
      eq(key, value) { call.filters.push([key,value]); return this; },
      or(value) { call.or=value; return this; },
      order(key, {ascending}) { call.order.push([key,ascending]); return this; },
      limit(size) { call.limit=size; return this; },
      setHeader(name,value) { assert.equal(name,'Authorization'); call.bearer=value; return this; },
      abortSignal(request) { call.signal=request; return this; },
      then(resolve,reject) {
        calls.push(call);
        const answer = responses.shift();
        return Promise.resolve().then(() => {
          assert.ok(call.signal instanceof AbortSignal);
          assert.notEqual(answer,undefined,'unexpected request');
          return typeof answer==='function' ? answer() : answer;
        }).then(resolve,reject);
      },
    };
  }
  const client = {
    calls,active,verified:[],
    auth:{
      async getSession(){ return {data:{session:client.active},error:null}; },
      async getUser(token){
        client.verified.push(token);
        return {data:{user:active.user},error:null};
      },
    },
    from(table) { return query({table,filters:[],order:[]}); },
    rpc(name,args) { return query({name,args}); },
  };
  return client;
}

test('directory selects at most 100 owned versions per page in stable order', async () => {
  const rows = [{...row,parent_id:null}];
  const client = sdk(ok(rows),ok([]));
  const {courses:result,next} = await listPrivateCourses(client,user,owner,signal);
  assert.equal(next,undefined);
  assert.deepEqual(result,[{...draft,parent:undefined,meters:row.meters}]);
  assert.notEqual(result[0].points[0],rows[0].points[0]);
  const {signal:request,bearer,...call} = client.calls[0];
  assert.equal(bearer,'Bearer '+active.access_token);
  assert.deepEqual(call,{table:'private_courses',columns:'id,user_id,name,points,meters,parent_id,created_at',
    filters:[['user_id',user]],order:[['created_at',false],['id',true]],limit:100,count:'exact'});
  assert.deepEqual((await listPrivateCourses(client,user,owner,signal)).courses,[]);
});

test('directory keeps server precision and UUID ties across pages even with a smaller server cap', async () => {
  const createdAt='2026-03-01T10:00:00.123459+00:00';
  const first={...row,created_at:createdAt,parent_id:null};
  const tie={...first,id:parent};
  const earlier={...first,id:'10000000-0000-4000-8000-000000000071',created_at:'2026-03-01T10:00:00.123458Z'};
  const client=sdk({...ok([first]),status:206,count:3},{...ok([tie,earlier]),count:2});
  const {next}=await listPrivateCourses(client,user,owner,signal);
  assert.deepEqual(next,{id,createdAt});
  const page=await listPrivateCourses(client,user,owner,signal,next);
  assert.deepEqual(page.courses.map(c=>c.id),[parent,earlier.id]);
  assert.equal(page.next,undefined);
  assert.deepEqual(client.calls[1].filters,[['user_id',user]]);
  assert.equal(client.calls[1].or,`created_at.lt."${createdAt}",and(created_at.eq."${createdAt}",id.gt.${id})`);
  assert.equal(client.calls[1].bearer,'Bearer '+active.access_token);
});

test('older page rejects overlaps, reversed rows, unconfirmed emptiness and malformed cursors', async () => {
  const cursor={id,createdAt:row.created_at};
  const older={...row,created_at:'2026-12-12T00:00:00Z',parent_id:null,id:parent};
  for (const response of [ok([row]),ok([older,row]),ok([]),{...ok([]),count:1},
    {...ok([older]),count:0},ok([{...older,user_id:other}])]) {
    await assert.rejects(listPrivateCourses(sdk(response),user,owner,signal,cursor));
  }
  const empty=await listPrivateCourses(sdk({...ok([]),count:0}),user,owner,signal,cursor);
  assert.deepEqual(empty.courses,[]);
  assert.equal(empty.next,undefined);
  const client=sdk();
  for (const bad of [{...cursor,id:'local-'+id},{...cursor,createdAt:row.created_at+'"'},{...cursor,createdAt:'?'}])
    await assert.rejects(listPrivateCourses(client,user,owner,signal,bad));
  assert.equal(client.calls.length,0);
});

test('delayed older page is retired with the original login', async () => {
  const lifetime=createAuthSessionLifetime();
  const scope=lifetime.update(active);
  const client=sdk(()=>{lifetime.close();return {...ok([]),count:0};});
  await assert.rejects(listPrivateCourses(client,user,scope,signal,{id,createdAt:row.created_at}));
  assert.equal(client.calls.length,1);
});

function directoryVisits(scope) {
  const win=Object.assign(new EventTarget(),{navigator:{onLine:true}});
  const doc=Object.assign(new EventTarget(),{visibilityState:'visible'});
  const views=[];
  const close=subscribePrivateVisit(scope,view=>views.push(view),()=>{},win,doc);
  return {views,close,connect(online){
    win.navigator.onLine=online;
    win.dispatchEvent(new Event(online?'online':'offline'));
  },page(type){win.dispatchEvent(new Event(type));}};
}

test('reconnect discards the old directory cursor and authenticates a fresh first page exactly once',async()=>{
  const {views,close,connect,page}=directoryVisits(owner);
  const started=Promise.withResolvers(),reply=Promise.withResolvers();
  const client=sdk({...ok([row]),status:206,count:2},()=>{
    started.resolve();
    return reply.promise;
  },{...ok([]),count:0});
  try {
    const {next}=await openPrivateDirectory(client,user,owner,views[0]);
    const old=listPrivateCourses(client,user,owner,views[0],next);
    await started.promise;
    connect(false);
    assert.ok(client.calls[1].signal.aborted);
    page('pagehide');
    connect(true);
    page('focus');
    assert.equal(views.length,1);
    page('pageshow');
    connect(true);
    page('focus');
    assert.equal(views.length,2);
    await assert.rejects(old);
    const fresh=await openPrivateDirectory(client,user,owner,views[1]);
    assert.deepEqual(fresh.courses,[]);
    assert.equal(fresh.next,undefined);
    assert.equal(client.calls[2].or,undefined);
    assert.equal(client.verified.length,3);
    await assert.rejects(listPrivateCourses(client,user,owner,views[0],next));
    assert.equal(client.calls.length,3);
  } finally {
    reply.resolve(ok([{...row,id:parent,parent_id:null}]));
    close();
  }
});

test('same runner signing in again retires a delayed selection and cannot reopen the old directory',async()=>{
  const lifetime=createAuthSessionLifetime();
  const scope=lifetime.update(active);
  const {views,close,connect,page}=directoryVisits(scope);
  const first={...row,parent_id:null,id:parent};
  const client=sdk({...ok([first]),count:2,status:206},()=>{
    lifetime.update(login(parent));
    return ok([row]);
  });
  await assert.rejects(openPrivateDirectory(client,user,scope,views[0],id));
  assert.ok(views[0].aborted);
  assert.ok(client.calls[1].signal.aborted);
  connect(false);
  connect(true);
  page('pageshow');
  assert.equal(views.length,1);
  assert.equal(client.calls.length,2);
  close();
  lifetime.close();
});

test('return to an older private version reads only the first page and the selected ID',async()=>{
  const first={...row,parent_id:null,id:parent};
  for(const count of [2,4000]){
    const client=sdk({...ok([first]),count,status:206},ok([row]));
    const page=await openPrivateDirectory(client,user,owner,signal,id);
    assert.equal(page.selected.id,id);
    assert.equal(!!page.next,count>2);
    assert.deepEqual(client.calls[1].filters,[['user_id',user],['id',id]]);
    assert.equal(client.calls.length,2);
  }
});

test('return rechecks a removed version and never substitutes another runner’s row',async()=>{
  const first={...row,parent_id:null,id:parent};
  const head={...ok([first]),count:3,status:206};
  const client=sdk(head,ok([]));
  const page=await openPrivateDirectory(client,user,owner,signal,id);
  assert.equal(page.selected,null);
  assert.equal(page.next.id,parent);
  for(const reply of [failure(503),ok([{...row,user_id:other}]),ok([first])])
    await assert.rejects(openPrivateDirectory(sdk(head,reply),user,owner,signal,id));
  const scope=createAuthSessionLifetime();
  const retired=sdk(head,()=>{scope.close();return ok([row]);});
  await assert.rejects(openPrivateDirectory(retired,user,scope.update(active),signal,id));
});

test('no extra lookup if the first page contains the selection or is complete',async()=>{
  for(const count of [1,5]){
    const client=sdk({...ok([row]),count});
    const page=await openPrivateDirectory(client,user,owner,signal,count===1?parent:id);
    assert.equal(page.selected,null);
    assert.equal(client.calls.length,1);
  }
});

test('missing-table fallback requires an exact PostgREST response for this relation', async () => {
  const sqlMissing = failure(404,'42P01','relation "public.private_courses" does not exist');
  for (const response of [missing,sqlMissing])
    await assert.rejects(listPrivateCourses(sdk(response),user,owner,signal),PrivateCoursesUnavailable);
  for (const response of [{...missing,status:403}, {...missing,data:[]}, failure(404,'PGRST205','missing'),
    failure(404,'42P01','relation "public.users" does not exist'), failure(404,'PGRST202',missing.error.message),
    failure(401,'42501'), failure(503), () => { throw Error('offline'); }])
    await assert.rejects(listPrivateCourses(sdk(response),user,owner,signal),e=>!(e instanceof PrivateCoursesUnavailable));
});

test('a malformed, foreign, oversized or duplicate response fails the entire directory', async () => {
  const invalid = [null, [row,row], Array(101).fill(row), [null]];
  for (const bad of [{id:'local-'+id},{user_id:other},{name:''},{name:'x'.repeat(65)},{parent_id:id},
    {parent_id:undefined},{parent_id:'bad'},{created_at:'?'},{points:[[0,0],[0,0]]},
    {meters:NaN},{meters:'200'},{meters:row.meters+1}])
    invalid.push([{...row,id:parent,parent_id:null},{...row,...bad}]);
  for (const data of invalid) await assert.rejects(listPrivateCourses(sdk(ok(data)),user,owner,signal));
});

test('save validates a snapshot and reads back the same owner, ID, version and ordered points after one write', async () => {
  for (const answer of [ok(id),failure(0),failure(408),failure(503),()=>{throw Error('response lost');}]) {
    const client = sdk(answer,ok([row]));
    const input = structuredClone(draft);
    const saving = savePrivateCourse(client,user,owner,input,signal);
    input.points[0][0]=42;
    assert.deepEqual(await saving,{id});
    assert.equal(client.calls.length,2);
    const [write,read] = client.calls;
    assert.equal(write.name,'save_private_course');
    assert.deepEqual(write.args,{p_user_id:user,p_id:id,p_name:draft.name,p_points:draft.points,p_parent_id:parent});
    assert.equal(read.table,'private_courses');
    assert.deepEqual(read.filters,[['user_id',user],['id',id]]);
  }
});

test('a readable course table does not prove that the private save function exists',async()=>{
  const message='Could not find the function public.save_private_course(p_id, p_name, p_parent_id, p_points, p_user_id) in the schema cache';
  const absent=failure(404,'PGRST202',message);
  const direct=sdk(absent);
  await assert.rejects(savePrivateCourse(direct,user,owner,draft,signal),PrivateCourseWriteUnavailable);
  assert.equal(direct.calls.length,1);
  const editor=sdk(ok([]),absent);
  await checkPrivateCourses(editor,user,owner,signal);
  const write=privateCourseWriter(editor,user,owner);
  await assert.rejects(write({...draft,public:false},signal),PrivateCourseWriteUnavailable);
  assert.deepEqual(editor.calls.map(c=>c.name||c.columns),['id,user_id','save_private_course']);

  // Neither an unrelated missing function nor a malformed reply may disable saving.
  for(const response of [failure(403,'PGRST202',message),failure(404,'PGRST205',message),
    failure(404,'PGRST202',message.replace('save_private_course','delete_private_course')),
    failure(404,'PGRST202',message.replace('p_parent_id, ','')),failure(404,'PGRST202','Function unavailable'),
    {...absent,data:[]},{...absent,data:undefined}]){
    const client=sdk(response);
    await assert.rejects(privateCourseWriter(client,user,owner)({...draft,public:false},signal),
      e=>!(e instanceof PrivateCourseWriteUnavailable)&&/Speicherung nicht bestätigt/.test(e.message));
    assert.equal(client.calls.length,1);
  }
  // An ambiguous gateway reply still requires readback, even with the same payload.
  const gateway=sdk({...absent,status:503},ok([row]));
  assert.deepEqual(await savePrivateCourse(gateway,user,owner,draft,signal),{id});
  assert.deepEqual(gateway.calls.map(c=>c.name||c.table),['save_private_course','private_courses']);
});

test('no save confirmation on mismatch, ambiguous read, access refusal or conflicting intent', async () => {
  for (const data of [null, {...row,user_id:other}, {...row,id:other}, {...row,parent_id:null},
    {...row,name:'Elsewhere'}, {...row,points:[...row.points].reverse()}]) {
    const client = sdk(ok(id),ok(data===null?[]:[data]));
    await assert.rejects(savePrivateCourse(client,user,owner,draft,signal));
    assert.equal(client.calls.length,2);
  }
  for (const denied of [ok(other),failure(409,'23505'),failure(403,'42501')]) {
    const client = sdk(denied,ok([row]));
    await assert.rejects(savePrivateCourse(client,user,owner,draft,signal));
    assert.equal(client.calls.length,1);
  }
  const client = sdk(failure(503),failure(503),ok(id),ok([row]));
  await assert.rejects(savePrivateCourse(client,user,owner,draft,signal));
  assert.equal(client.calls.length,2);
  assert.deepEqual(await savePrivateCourse(client,user,owner,draft,signal),{id});
  assert.deepEqual(client.calls[0].args,client.calls[2].args);
});

test('delete requires a positive boolean from this one targeted RPC, never inferred absence', async () => {
  const client = sdk(ok(true));
  await deletePrivateCourse(client,user,owner,id,signal);
  assert.equal(client.calls[0].name,'delete_private_course');
  assert.deepEqual(client.calls[0].args,{p_user_id:user,p_id:id});
  for (const answer of [ok(null),ok(false),ok('true'),{...ok(true),status:500},
    {...ok(true),error:{}},failure(503),()=>{throw Error('response lost');}]) {
    const failed = sdk(answer);
    await assert.rejects(deletePrivateCourse(failed,user,owner,id,signal));
    assert.equal(failed.calls.length,1);
  }
});

test('invalid inputs never dispatch to the SDK', async () => {
  const client = sdk();
  for (const bad of [{id:'local-'+id},{parent:id},{name:' '},{points:[[0,0],[0,0.00001]]}])
    await assert.rejects(savePrivateCourse(client,user,owner,{...draft,...bad},signal));
  await assert.rejects(deletePrivateCourse(client,user,owner,'local-'+id,signal));
  await assert.rejects(listPrivateCourses(client,'',owner,signal));
  assert.equal(client.calls.length,0);
});

test('session retirement cancels each phase and suppresses late replies, including a committed save', async () => {
  for (const [action,before,late] of [
    [(client,s)=>listPrivateCourses(client,user,owner,s),[],ok([row])],
    [(client,s)=>getPrivateCourse(client,user,owner,id,s),[],ok([row])],
    [(client,s)=>confirmPrivateCourse(client,user,owner,draft,s),[],ok([row])],
    [(client,s)=>checkPrivateCourses(client,user,owner,s),[],ok([])],
    [(client,s)=>savePrivateCourse(client,user,owner,draft,s),[],ok(id)],
    [(client,s)=>savePrivateCourse(client,user,owner,draft,s),[ok(id)],ok([row])],
    [(client,s)=>deletePrivateCourse(client,user,owner,id,s),[],ok(true)],
  ]) {
    const retired = sdk();
    await assert.rejects(action(retired,AbortSignal.abort()));
    assert.equal(retired.calls.length,0);
    const controller = new AbortController();
    const started = Promise.withResolvers(), pending = Promise.withResolvers();
    const client = sdk(...before,()=>{started.resolve(); return pending.promise;});
    const result = action(client,controller.signal);
    await started.promise;
    controller.abort();
    await assert.rejects(result);
    assert.equal(client.calls.at(-1).signal.aborted,true);
    pending.resolve(late);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(client.calls.length,before.length+1);
  }
});

test('private training rechecks the exact owned version even when length and ID still match', async () => {
  for (const changed of [null, {...row,name:'Another path'}, {...row,parent_id:null},
    {...row,points:row.points.toReversed()}]) {
    const client = sdk(ok([row]),ok(changed===null?[]:[changed]));
    assert.equal(await confirmPrivateCourse(client,user,owner,draft,signal),true);
    assert.equal(await confirmPrivateCourse(client,user,owner,draft,signal),false);
    assert.equal(client.verified.length,2);
    for (const call of client.calls) {
      assert.equal(call.table,'private_courses');
      assert.deepEqual(call.filters,[['user_id',user],['id',id]]);
    }
  }
  for (const reply of [ok([{...row,user_id:other}]),ok([{...row,id:other}]),failure(503),missing])
    await assert.rejects(confirmPrivateCourse(sdk(reply),user,owner,draft,signal));
});

test('editor checks one owned key without downloading stored paths or offering uploads on ambiguous access', async () => {
  const client = sdk(ok([]),ok([{id,user_id:user}]));
  await checkPrivateCourses(client,user,owner,signal);
  await checkPrivateCourses(client,user,owner,signal);
  assert.equal(client.calls[0].columns,'id,user_id');
  assert.equal(client.calls[0].limit,1);
  assert.deepEqual(client.calls[0].filters,[['user_id',user]]);
  await assert.rejects(checkPrivateCourses(sdk(missing),user,owner,signal),PrivateCoursesUnavailable);
  for (const response of [ok(null),ok([row,row]),ok([{id,user_id:other}]),ok([{}]),failure(403)])
    await assert.rejects(checkPrivateCourses(sdk(response),user,owner,signal),e=>!(e instanceof PrivateCoursesUnavailable));
});

test('direct version links require the requested owner and ID even outside the directory window', async () => {
  const client = sdk(ok([row]),ok([]),ok([{...row,id:other}]),ok([{...row,user_id:other}]));
  assert.equal((await getPrivateCourse(client,user,owner,id,signal)).id,id);
  assert.equal(await getPrivateCourse(client,user,owner,id,signal),null);
  await assert.rejects(getPrivateCourse(client,user,owner,id,signal));
  await assert.rejects(getPrivateCourse(client,user,owner,id,signal));
  await assert.rejects(getPrivateCourse(client,user,owner,'local-'+id,signal));
  assert.equal(client.calls.length,4);
  for (const call of client.calls) assert.deepEqual(call.filters,[['user_id',user],['id',id]]);
});

test('editor explicitly retries with the same UUID until name, geometry, parent or editor changes', async () => {
  const client = sdk(failure(409),{...ok([]),count:0},...Array(5).fill(failure(409)));
  const write = privateCourseWriter(client,user,owner);
  const input = {name:draft.name,points:draft.points,parent,public:false};
  await assert.rejects(write({...input,public:true},signal));
  await assert.rejects(write(input,AbortSignal.abort()));
  assert.equal(client.calls.length,0);
  for (const attempt of [input,structuredClone(input),{...input,name:'B'},{...input,name:'B',parent:undefined},
    {...input,name:'B',parent:undefined,points:draft.points.toReversed()}])
    await assert.rejects(write(attempt,signal),/Speicherung nicht bestätigt/);
  await assert.rejects(privateCourseWriter(client,user,owner)({...input,name:'B',parent:undefined,points:draft.points.toReversed()},signal));
  const attempts = client.calls.filter(c=>c.args).map(c=>c.args.p_id);
  assert.equal(attempts.length,6);
  assert.equal(attempts[0],attempts[1]);
  assert.equal(new Set(attempts).size,5);
});

test('both session retirement and editor dismissal prevent a late save from initiating readback', async () => {
  for (const retireAccount of [true,false]) {
    const session = createAuthSessionLifetime(), editor = new AbortController();
    const started = Promise.withResolvers(), pending = Promise.withResolvers();
    const client = sdk(()=>{started.resolve();return pending.promise});
    const write = privateCourseWriter(client,user,session.update(active));
    const result = write({name:draft.name,points:draft.points,public:false},editor.signal);
    await started.promise;
    if (retireAccount) session.close(); else editor.abort();
    await assert.rejects(result);
    assert.ok(client.calls[0].signal.aborted);
    pending.resolve(ok(client.calls[0].args.p_id));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(client.calls.length,1);
  }
});

test('directory accepts Postgres character counts and btrim boundaries while new edits are normalized',async()=>{
  for (const name of ['🏃'.repeat(64),'\u00a0Park']) {
    const {courses:[saved]}=await listPrivateCourses(sdk(ok([{...row,name}])),user,owner,signal);
    assert.equal(saved.name,name);
  }
  await assert.rejects(listPrivateCourses(sdk(ok([{...row,name:'🏃'.repeat(65)}])),user,owner,signal));
  const client=sdk();
  await assert.rejects(savePrivateCourse(client,user,owner,{...draft,name:'\u00a0Park'},signal));
  assert.equal(client.calls.length,0);
});

test('private operations reject stale same-owner logins and missing session bindings before any API dispatch',async()=>{
  for (const action of [
    (client,scope)=>checkPrivateCourses(client,user,scope,signal),
    (client,scope)=>getPrivateCourse(client,user,scope,id,signal),
    (client,scope)=>listPrivateCourses(client,user,scope,signal),
    (client,scope)=>savePrivateCourse(client,user,scope,draft,signal),
    (client,scope)=>deletePrivateCourse(client,user,scope,id,signal),
  ]) {
    for (const [scope,actual] of [
      [owner,login(parent)],[owner,null],[owner,{...active,expires_at:0}],[owner,{...active,user:{id:other}}],
      [owner,{...active,access_token:'malformed'}],[undefined,active],[AbortSignal.abort(),active],
      [new AbortController().signal,active],
    ]) {
      const client = sdk();
      client.active = actual;
      await assert.rejects(action(client,scope));
      assert.deepEqual(client.verified,[]);
      assert.deepEqual(client.calls,[]);
    }
  }
});

test('a same-owner replacement during verification, write, readback or delete cannot confirm a private version',async()=>{
  for (const phase of ['verification','save','readback','delete','directory']) {
    const change = data=>()=>{ client.active=login(parent); return ok(data); };
    const client = sdk(...({
      verification:[ok(id)], save:[change(id)], readback:[ok(id),change([row])],
      delete:[change(true)],directory:[change([row])],
    })[phase]);
    if (phase==='verification') client.auth.getUser=async()=>{
      client.active=login(parent);
      return {data:{user:active.user},error:null};
    };
    if (phase==='delete') await assert.rejects(deletePrivateCourse(client,user,owner,id,signal));
    else if (phase==='directory') await assert.rejects(listPrivateCourses(client,user,owner,signal));
    else await assert.rejects(savePrivateCourse(client,user,owner,draft,signal));
    assert.equal(client.calls.length,phase==='verification'?0:phase==='readback'?2:1);
  }
});

test('a same-login token refresh allows manual retry with the original UUID and freshly verified bearer',async()=>{
  const auth=createAuthSessionLifetime();
  const client=sdk(failure(409),{...ok([]),count:0},failure(409));
  const write=privateCourseWriter(client,user,auth.update(active));
  const input={name:draft.name,points:draft.points,public:false};
  await assert.rejects(write(input,signal));
  client.active=login(id,1);
  auth.update(client.active);
  await assert.rejects(write(input,signal));
  assert.equal(client.calls.length,3);
  assert.deepEqual(client.calls[1].filters,[['user_id',user],['id',client.calls[0].args.p_id]]);
  assert.equal(client.calls[0].args.p_id,client.calls[2].args.p_id);
  assert.deepEqual(client.verified,[active.access_token,client.active.access_token,client.active.access_token]);
  assert.deepEqual(client.calls.map(c=>c.bearer),client.verified.map(token=>'Bearer '+token));
});

test('private save deadlines never dispatch after late Auth and only read back a timed-out write once',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for (const auth of [true,false]) {
    const late=Promise.withResolvers();
    const client=sdk(()=>late.promise,ok([row]));
    if (auth) client.auth.getUser=()=>late.promise;
    const pending=savePrivateCourse(client,user,owner,draft,signal);
    await new Promise(resolve=>setImmediate(resolve));
    t.mock.timers.tick(15000);
    if (auth) await assert.rejects(pending);
    else {
      assert.deepEqual(await pending,{id});
      assert.equal(client.calls[0].signal.aborted,true);
      assert.equal(client.calls[1].table,'private_courses');
    }
    late.resolve(auth?{data:{user:active.user},error:null}:ok(id));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(client.calls.length,auth?0:2);
  }
});

test('real SDK sends the verified bearer for private save, exact readback and deletion',async()=>{
  const observed=[];
  const client=createClient('https://runnit-preview.invalid','offline',{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:async(url,init)=>{
      const {pathname,searchParams}=new URL(url);
      observed.push([pathname,new Headers(init.headers).get('authorization'),searchParams.get('id')]);
      if (pathname==='/rest/v1/rpc/save_private_course') return Response.json(id);
      if (pathname==='/rest/v1/private_courses') return Response.json([row]);
      if (pathname==='/rest/v1/rpc/delete_private_course') return Response.json(true);
      throw Error('unexpected request');
    }},
  });
  client.auth.getSession=async()=>({data:{session:active},error:null});
  client.auth.getUser=async token=>{
    assert.equal(token,active.access_token);
    return {data:{user:active.user},error:null};
  };
  assert.deepEqual(await savePrivateCourse(client,user,owner,draft,signal),{id});
  await deletePrivateCourse(client,user,owner,id,signal);
  const pin='Bearer '+active.access_token;
  assert.deepEqual(observed,[
    ['/rest/v1/rpc/save_private_course',pin,null],
    ['/rest/v1/private_courses',pin,'eq.'+id],
    ['/rest/v1/rpc/delete_private_course',pin,null],
  ]);
});

test('returning to an unconfirmed route after another edit recovers the first ID without resending',async()=>{
  const client=sdk(failure(503),failure(503),failure(409),()=>ok([{...row,id:client.calls[0].args.p_id}]));
  const write=privateCourseWriter(client,user,owner);
  const input={...draft,public:false};
  await assert.rejects(write(input,signal));
  await assert.rejects(write({...input,name:'Park West'},signal));
  const first=client.calls[0].args.p_id;
  assert.notEqual(client.calls[2].args.p_id,first);
  assert.deepEqual(await write(structuredClone(input),signal),{id:first});
  assert.deepEqual(client.calls.map(c=>c.name||'read'),['save_private_course','read','save_private_course','read']);
  assert.deepEqual(client.calls[3].filters,[['user_id',user],['id',first]]);
});

test('only a confirmed empty result permits an explicit second write of the original snapshot',async()=>{
  const client=sdk(failure(503),failure(503),{...ok([]),count:0},()=>ok(client.calls[0].args.p_id),
    ()=>ok([{...row,id:client.calls[0].args.p_id}]));
  const write=privateCourseWriter(client,user,owner);
  const input=structuredClone({...draft,public:false});
  await assert.rejects(write(input,signal));
  const retry=write(input,signal);
  input.points.reverse();
  assert.deepEqual(await retry,{id:client.calls[0].args.p_id});
  assert.deepEqual(client.calls.map(c=>c.name||'read'),['save_private_course','read','read','save_private_course','read']);
  assert.equal(client.calls[2].count,'exact');
  assert.deepEqual(client.calls[0].args,client.calls[3].args);
  assert.deepEqual(client.calls[3].args.p_points,draft.points);
});

test('ambiguous or conflicting route reads never confirm or authorize another upload',async()=>{
  for (const reply of [()=>failure(503),()=>ok(null),()=>ok([]),()=>({...ok([]),count:1}),()=>({...ok([]),status:206,count:0}),
    r=>ok(r),r=>ok([r,r]),r=>ok([{...r,user_id:other}]),r=>ok([{...r,id:other}]),
    r=>ok([{...r,points:r.points.toReversed()}]),r=>ok([{...r,name:'Park West'}]),r=>ok([{...r,parent_id:null}])]) {
    const client=sdk(failure(503),failure(503),()=>reply({...row,id:client.calls[0].args.p_id}));
    const write=privateCourseWriter(client,user,owner);
    const input={...draft,public:false};
    await assert.rejects(write(input,signal));
    await assert.rejects(write(input,signal),/Speicherung nicht bestätigt/);
    assert.deepEqual(client.calls.map(c=>c.name||'read'),['save_private_course','read','read']);
  }
});

test('retiring the editor or login during the retry read prevents any later write',async()=>{
  for (const retireAccount of [true,false]) {
    const session=createAuthSessionLifetime(), editor=new AbortController();
    const started=Promise.withResolvers(), pending=Promise.withResolvers();
    const client=sdk(failure(409),()=>{started.resolve();return pending.promise});
    const write=privateCourseWriter(client,user,session.update(active));
    const input={...draft,public:false};
    await assert.rejects(write(input,editor.signal));
    const retry=write(input,editor.signal);
    await started.promise;
    if(retireAccount) session.close(); else editor.abort();
    await assert.rejects(retry);
    pending.resolve(ok([]));
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(client.calls.map(c=>c.name||'read'),['save_private_course','read']);
  }
});

test('real SDK distinguishes empty HTTP bodies and JSON null from an empty route list', async()=>{
  const bodies=['','null','{}','[]'];
  const client=createClient('https://runnit-preview.invalid','offline',{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:async()=>new Response(bodies.shift(),{status:200,headers:{'Content-Type':'application/json'}})},
  });
  client.auth.getSession=async()=>({data:{session:active},error:null});
  client.auth.getUser=async()=>({data:{user:active.user},error:null});
  for(let i=0;i<3;i++)await assert.rejects(getPrivateCourse(client,user,owner,id,signal));
  assert.equal(await getPrivateCourse(client,user,owner,id,signal),null);
  assert.equal(bodies.length,0);
});

test('real SDK requires a zero count before an empty result may authorize resending a private route',async()=>{
  const reads=[new Response('[]',{status:404}), Response.json([]), Response.json([],{headers:{'Content-Range':'*/0'}})];
  const writes=[], preferences=[];
  const client=createClient('https://runnit-preview.invalid','offline',{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:async(url,init)=>{
      if(init.method==='POST'){
        writes.push(JSON.parse(init.body));
        return Response.json({message:'Conflict'},{status:409});
      }
      preferences.push(new Headers(init.headers).get('Prefer'));
      return reads.shift();
    }},
  });
  client.auth.getSession=async()=>({data:{session:active},error:null});
  client.auth.getUser=async()=>({data:{user:active.user},error:null});
  const write=privateCourseWriter(client,user,owner);
  for(const count of [1,1,1,2]){
    await assert.rejects(write({...draft,public:false},signal));
    assert.equal(writes.length,count);
  }
  assert.deepEqual(writes[0],writes[1]);
  assert.deepEqual(preferences,Array(3).fill('count=exact'));
});

test('returning to a private draft checks only its attempted version and never resends',async()=>{
  const saved=()=>({...row,id:client.calls[0].args.p_id});
  const client=sdk(failure(503),failure(503),{...ok([]),count:0},
    ()=>ok([{...saved(),points:row.points.toReversed()}]),
    ()=>ok([{...saved(),parent_id:null}]),
    ()=>ok([{...saved(),name:'Changed'}]),
    ()=>ok([saved()]));
  const input={name:draft.name,points:draft.points,parent,public:false};
  const write=privateCourseWriter(client,user,owner);
  assert.equal(await write.confirm(input,signal),null);
  await assert.rejects(write(input,signal));
  for(const changed of [{name:'West'},{points:row.points.toReversed()},{parent:undefined},{public:true}]){
    assert.equal(await write.confirm({...input,...changed},signal),null);
  }
  assert.equal(client.calls.length,2);
  for(let i=0;i<4;i++)assert.equal(await write.confirm(input,signal),null);
  assert.equal(await write.confirm(input,signal),saved().id);
  assert.deepEqual(client.calls.map(c=>c.name||'read'),['save_private_course',...Array(6).fill('read')]);
  for(const read of client.calls.slice(1))assert.deepEqual(read.filters,[['user_id',user],['id',saved().id]]);
});

test('passive confirmation rejects an old login, even if an identical route arrives late',async()=>{
  for(const leave of ['editor','account']){
    const lifetime=createAuthSessionLifetime(),editor=new AbortController();
    const started=Promise.withResolvers(),pending=Promise.withResolvers();
    const client=sdk(failure(503),failure(503),()=>{started.resolve();return pending.promise});
    const write=privateCourseWriter(client,user,lifetime.update(active));
    const input={name:draft.name,points:draft.points,parent,public:false};
    await assert.rejects(write(input,editor.signal));
    const check=write.confirm(input,editor.signal);
    await started.promise;
    if(leave==='editor')editor.abort();else lifetime.update(login(other));
    await assert.rejects(check);
    assert.ok(client.calls[2].signal.aborted);
    pending.resolve(ok([{...row,id:client.calls[0].args.p_id}]));
    await assert.rejects(write.confirm(input,editor.signal));
    assert.equal(client.calls.length,3);
  }
});
