import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkPrivateCourses, getPrivateCourse, privateCourseWriter, listPrivateCourses, savePrivateCourse, deletePrivateCourse, PrivateCoursesUnavailable,
} from '../src/db/privateCourses.ts';
import { lengthOf } from '../src/street/geometry.ts';

const user = '00000000-0000-4000-8000-000000000071';
const other = '00000000-0000-4000-8000-000000000072';
const id = '20000000-0000-4000-8000-000000000071';
const parent = '20000000-0000-4000-8000-000000000072';
const draft = {id, name:'Park', parent, points:[[0,0],[0.001,0],[0.002,0]]};
const row = {id, name:draft.name, points:draft.points, user_id:user, parent_id:parent,
  meters:lengthOf(draft.points), created_at:'2026-12-13T00:00:00.000Z'};
const signal = new AbortController().signal;
const ok = data => ({data, status:200, error:null});
const failure = (status, code, message) => ({data:null, status, error:{code,message}});
const missing = failure(404,'PGRST205',"Could not find the table 'public.private_courses' in the schema cache");

// Supabase builders dispatch when awaited, after all filters and cancellation
// are attached. A late mock transport may deliberately ignore cancellation.
function sdk(...responses) {
  const calls = [];
  function query(call) {
    return {
      select(columns) { call.columns=columns; return this; },
      eq(key, value) { call.filters.push([key,value]); return this; },
      order(key, {ascending}) { call.order.push([key,ascending]); return this; },
      limit(size) { call.limit=size; return this; },
      maybeSingle() { call.single=true; return this; },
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
  return {
    calls,
    from(table) { return query({table,filters:[],order:[]}); },
    rpc(name,args) { return query({name,args}); },
  };
}

test('directory selects only the latest 100 owned versions in stable order', async () => {
  const rows = [{...row,parent_id:null}];
  const client = sdk(ok(rows),ok([]));
  const result = await listPrivateCourses(client,user,signal);
  assert.deepEqual(result,[{...draft,parent:undefined,meters:row.meters}]);
  assert.notEqual(result[0].points[0],rows[0].points[0]);
  const {signal:request,...call} = client.calls[0];
  assert.deepEqual(call,{table:'private_courses',columns:'id,user_id,name,points,meters,parent_id,created_at',
    filters:[['user_id',user]],order:[['created_at',false],['id',true]],limit:100});
  assert.deepEqual(await listPrivateCourses(client,user,signal),[]);
});

test('missing-table fallback requires an exact PostgREST response for this relation', async () => {
  const sqlMissing = failure(404,'42P01','relation "public.private_courses" does not exist');
  for (const response of [missing,sqlMissing])
    await assert.rejects(listPrivateCourses(sdk(response),user,signal),PrivateCoursesUnavailable);
  for (const response of [{...missing,status:403}, {...missing,data:[]}, failure(404,'PGRST205','missing'),
    failure(404,'42P01','relation "public.users" does not exist'), failure(404,'PGRST202',missing.error.message),
    failure(401,'42501'), failure(503), () => { throw Error('offline'); }])
    await assert.rejects(listPrivateCourses(sdk(response),user,signal),e=>!(e instanceof PrivateCoursesUnavailable));
});

test('a malformed, foreign, oversized or duplicate response fails the entire directory', async () => {
  const invalid = [null, [row,row], Array(101).fill(row), [null]];
  for (const bad of [{id:'local-'+id},{user_id:other},{name:''},{name:'x'.repeat(65)},{parent_id:id},
    {parent_id:undefined},{parent_id:'bad'},{created_at:'?'},{points:[[0,0],[0,0]]},
    {meters:NaN},{meters:'200'},{meters:row.meters+1}])
    invalid.push([{...row,id:parent,parent_id:null},{...row,...bad}]);
  for (const data of invalid) await assert.rejects(listPrivateCourses(sdk(ok(data)),user,signal));
});

test('save validates a snapshot and reads back the same owner, ID, version and ordered points after one write', async () => {
  for (const answer of [ok(id),failure(0),failure(408),failure(503),()=>{throw Error('response lost');}]) {
    const client = sdk(answer,ok(row));
    const input = structuredClone(draft);
    const saving = savePrivateCourse(client,user,input,signal);
    input.points[0][0]=42;
    assert.deepEqual(await saving,{id});
    assert.equal(client.calls.length,2);
    const [write,read] = client.calls;
    assert.equal(write.name,'save_private_course');
    assert.deepEqual(write.args,{p_user_id:user,p_id:id,p_name:draft.name,p_points:draft.points,p_parent_id:parent});
    assert.equal(read.table,'private_courses');
    assert.deepEqual(read.filters,[['user_id',user],['id',id]]);
    assert.equal(read.single,true);
  }
});

test('no save confirmation on mismatch, ambiguous read, access refusal or conflicting intent', async () => {
  for (const data of [null, {...row,user_id:other}, {...row,id:other}, {...row,parent_id:null},
    {...row,name:'Elsewhere'}, {...row,points:[...row.points].reverse()}]) {
    const client = sdk(ok(id),ok(data));
    await assert.rejects(savePrivateCourse(client,user,draft,signal));
    assert.equal(client.calls.length,2);
  }
  for (const denied of [ok(other),failure(409,'23505'),failure(403,'42501')]) {
    const client = sdk(denied,ok(row));
    await assert.rejects(savePrivateCourse(client,user,draft,signal));
    assert.equal(client.calls.length,1);
  }
  const client = sdk(failure(503),failure(503),ok(id),ok(row));
  await assert.rejects(savePrivateCourse(client,user,draft,signal));
  assert.equal(client.calls.length,2);
  assert.deepEqual(await savePrivateCourse(client,user,draft,signal),{id});
  assert.deepEqual(client.calls[0].args,client.calls[2].args);
});

test('delete requires a positive boolean from this one targeted RPC, never inferred absence', async () => {
  const client = sdk(ok(true));
  await deletePrivateCourse(client,user,id,signal);
  assert.equal(client.calls[0].name,'delete_private_course');
  assert.deepEqual(client.calls[0].args,{p_user_id:user,p_id:id});
  for (const answer of [ok(null),ok(false),ok('true'),{...ok(true),status:500},
    {...ok(true),error:{}},failure(503),()=>{throw Error('response lost');}]) {
    const failed = sdk(answer);
    await assert.rejects(deletePrivateCourse(failed,user,id,signal));
    assert.equal(failed.calls.length,1);
  }
});

test('invalid inputs never dispatch to the SDK', async () => {
  const client = sdk();
  for (const bad of [{id:'local-'+id},{parent:id},{name:' '},{points:[[0,0],[0,0.00001]]}])
    await assert.rejects(savePrivateCourse(client,user,{...draft,...bad},signal));
  await assert.rejects(deletePrivateCourse(client,user,'local-'+id,signal));
  await assert.rejects(listPrivateCourses(client,'',signal));
  assert.equal(client.calls.length,0);
});

test('session retirement cancels each phase and suppresses late replies, including a committed save', async () => {
  for (const [action,before,late] of [
    [(client,s)=>listPrivateCourses(client,user,s),[],ok([row])],
    [(client,s)=>getPrivateCourse(client,user,id,s),[],ok(row)],
    [(client,s)=>checkPrivateCourses(client,user,s),[],ok([])],
    [(client,s)=>savePrivateCourse(client,user,draft,s),[],ok(id)],
    [(client,s)=>savePrivateCourse(client,user,draft,s),[ok(id)],ok(row)],
    [(client,s)=>deletePrivateCourse(client,user,id,s),[],ok(true)],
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

test('editor checks one owned key without downloading stored paths or offering uploads on ambiguous access', async () => {
  const client = sdk(ok([]),ok([{id,user_id:user}]));
  await checkPrivateCourses(client,user,signal);
  await checkPrivateCourses(client,user,signal);
  assert.equal(client.calls[0].columns,'id,user_id');
  assert.equal(client.calls[0].limit,1);
  assert.deepEqual(client.calls[0].filters,[['user_id',user]]);
  await assert.rejects(checkPrivateCourses(sdk(missing),user,signal),PrivateCoursesUnavailable);
  for (const response of [ok(null),ok([row,row]),ok([{id,user_id:other}]),ok([{}]),failure(403)])
    await assert.rejects(checkPrivateCourses(sdk(response),user,signal),e=>!(e instanceof PrivateCoursesUnavailable));
});

test('direct version links require the requested owner and ID even outside the directory window', async () => {
  const client = sdk(ok(row),ok(null),ok({...row,id:other}),ok({...row,user_id:other}));
  assert.equal((await getPrivateCourse(client,user,id,signal)).id,id);
  assert.equal(await getPrivateCourse(client,user,id,signal),null);
  await assert.rejects(getPrivateCourse(client,user,id,signal));
  await assert.rejects(getPrivateCourse(client,user,id,signal));
  await assert.rejects(getPrivateCourse(client,user,'local-'+id,signal));
  assert.equal(client.calls.length,4);
  for (const call of client.calls) assert.deepEqual(call.filters,[['user_id',user],['id',id]]);
});

test('editor explicitly retries with the same UUID until name, geometry, parent or editor changes', async () => {
  const client = sdk(...Array(6).fill(failure(409)));
  const write = privateCourseWriter(client,user,signal);
  const input = {name:draft.name,points:draft.points,parent,public:false};
  await assert.rejects(write({...input,public:true},signal));
  await assert.rejects(write(input,AbortSignal.abort()));
  assert.equal(client.calls.length,0);
  for (const attempt of [input,structuredClone(input),{...input,name:'B'},{...input,name:'B',parent:undefined},
    {...input,name:'B',parent:undefined,points:draft.points.toReversed()}])
    await assert.rejects(write(attempt,signal),/Speicherung nicht bestätigt/);
  await assert.rejects(privateCourseWriter(client,user,signal)({...input,name:'B',parent:undefined,points:draft.points.toReversed()},signal));
  const attempts = client.calls.map(c=>c.args.p_id);
  assert.equal(attempts.length,6);
  assert.equal(attempts[0],attempts[1]);
  assert.equal(new Set(attempts).size,5);
});

test('both session retirement and editor dismissal prevent a late save from initiating readback', async () => {
  for (const retireAccount of [true,false]) {
    const session = new AbortController(), editor = new AbortController();
    const started = Promise.withResolvers(), pending = Promise.withResolvers();
    const client = sdk(()=>{started.resolve();return pending.promise});
    const write = privateCourseWriter(client,user,session.signal);
    const result = write({name:draft.name,points:draft.points,public:false},editor.signal);
    await started.promise;
    (retireAccount ? session : editor).abort();
    await assert.rejects(result);
    assert.ok(client.calls[0].signal.aborted);
    pending.resolve(ok(client.calls[0].args.p_id));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(client.calls.length,1);
  }
});

test('directory accepts Postgres character counts and btrim boundaries while new edits are normalized',async()=>{
  for (const name of ['🏃'.repeat(64),'\u00a0Park']) {
    const [saved]=await listPrivateCourses(sdk(ok([{...row,name}])),user,signal);
    assert.equal(saved.name,name);
  }
  await assert.rejects(listPrivateCourses(sdk(ok([{...row,name:'🏃'.repeat(65)}])),user,signal));
  const client=sdk();
  await assert.rejects(savePrivateCourse(client,user,{...draft,name:'\u00a0Park'},signal));
  assert.equal(client.calls.length,0);
});
