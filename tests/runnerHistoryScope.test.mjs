import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import ts from 'typescript';

// Exercise the whole hook (including its render guard), real refresh queue,
// deadlines and history transforms. Only React scheduling, DOM and SDK are local doubles.
const file = new URL('../src/hooks/useRunnerHistory.ts', import.meta.url);
const dependencies = new Map();
for (const name of ['../lib/finishRefresh', '../lib/visibleRefresh', '../lib/requestDeadline',
  '../lib/sprintDistance', '../lib/mapWithConcurrency', '../db/getHistoryPairBatch', '../lib/profilePerformance', '../lib/runnerHistory']) {
  dependencies.set(name, await import(new URL(name + '.ts', file)));
}
const source = readFileSync(file, 'utf8').replaceAll('import.meta.env.', 'flags.');
const load = new Function('exports', 'require', 'window', 'document', 'flags',
  ts.transpileModule(source, {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText);

function mount(t) {
  const window = Object.assign(new EventTarget(), {setInterval(){ return 1; },clearInterval(){}});
  const document = Object.assign(new EventTarget(), {visibilityState:'visible'});
  const slots = [], effects = [], requests = [];
  let index = 0;
  const ref = initial => slots[index++] ??= {current:initial};
  const hooks = {
    useRef:ref,
    useState(initial) {
      const s = ref(typeof initial === 'function' ? initial() : initial);
      return [s.current, value => { s.current = typeof value === 'function' ? value(s.current) : value; }];
    },
    useMemo:fn => fn(),
    useCallback:fn => ref(fn).current,
    useEffect(run, deps) {
      const slot = ref();
      if (!slot.deps || deps.some((value, i) => value !== slot.deps[i])) {
        effects.push(() => { slot.cleanup?.(); slot.deps = deps; slot.cleanup = run(); });
      }
    },
  };
  t.after(() => { for (const slot of slots) slot.cleanup?.(); });
  const supabase = {
    rpc(name) { return this.from(name); },
    from(table) {
      const options = {};
      const query = {
        select:columns=>{ options.columns=columns; return query; }, eq:()=>query, order:()=>query,
        limit:n=>{ options.limit=n; return query; },
        in:(field,values)=>{ options.field=field; options.values=values; return query; },
        // Intentionally ignore cancellation so the test can deliver a late response.
        abortSignal:signal => new Promise(resolve => requests.push({table, signal, resolve, options})),
      };
      return query;
    },
  };
  const exports = {};
  load(exports, name => name === 'react' ? hooks : name === '../lib/supabaseClient' ? {supabase} :
    dependencies.get(name) ?? assert.fail('Unexpected dependency: ' + name), window, document, {});
  function render(session, fields) {
    index = 0;
    const view = exports.useRunnerHistory('owner', false, session.signal, fields);
    for (const effect of effects.splice(0)) effect();
    return view; // The pre-effect render, before any state updates from this commit.
  }
  const emit = type => window.dispatchEvent(new Event(type));
  return {render, requests, emit, reconnect:()=>emit('online')};
}

const created_at = '2025-01-01T12:00:00Z';
function respond([duels, ghosts], id) {
  assert.equal(duels.table, 'duel_results');
  assert.equal(ghosts.table, 'ghost_run_sessions');
  duels.resolve({data:[{duel_id:id, user_id:'owner', created_at, time_ms:9500}]});
  ghosts.resolve({data:[{id, user_id:'owner', created_at, target_distance_m:60, run_state:'finished',
    elapsed_ms:9300, steps_count:70, observed_distance_m:60}]});
}

async function populate(screen, session, id) {
  const {requests, render} = screen;
  respond(requests.slice(-2), id);
  await setImmediate();
  assert.equal(requests.at(-1).table, 'duels');
  requests.at(-1).resolve({data:[{id, host_user_id:'owner', created_at, status:'abandoned', target_distance_m:60}]});
  await setImmediate();
  const view = render(session);
  assert.equal(view.loading, false);
  assert.equal(view.error, null);
  assert.deepEqual(view.races.map(row=>row.id), [id]);
  assert.deepEqual(view.ghostSessions.map(row=>row.id), [id]);
  assert.equal(view.totals.ghostBestTimes[60], 9300);
  return view;
}

function empty(view, loading) {
  assert.equal(view.hasBoundedHistory, false);
  assert.equal(view.loading, loading);
  if (loading) assert.equal(view.error, null);
  else assert.match(view.error, /Sitzung/);
  for (const key of ['races','ghostSessions','statisticsRaces','statisticsGhostSessions']) {
    assert.deepEqual(view[key], [], key);
  }
  assert.equal(view.totals.recordedSessions, 0);
  assert.equal(view.totals.ghostBestTimes[60], null);
}

const timeColumns = 'id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted';
const performanceColumns = timeColumns + ',max_accel_mps2';
const missingAcceleration = {status:400, error:{code:'42703', message:'column ghost_run_sessions.max_accel_mps2 does not exist'}};
const training = [false, true].map((interrupted, i)=>({
  id:'training-'+i, user_id:'owner', created_at, target_distance_m:60, run_state:'finished',
  elapsed_ms:8123+i, observed_distance_m:60, steps_count:42, motion_permission:'granted',
  motion_samples:300, max_speed_mps:9, motion_gaps:0, interrupted,
}));

test('time-only history preserves the same training measurements in one read as the two-read performance fallback', async t=>{
  const {render, requests}=mount(t);
  const session=new AbortController();
  render(session);
  requests[0].resolve({data:[]});
  requests[1].resolve(missingAcceleration);
  await setImmediate();
  assert.equal(requests[2].table,'ghost_run_sessions');
  requests[2].resolve({data:training});
  await setImmediate();
  const full=render(session);
  assert.equal(full.error,null);
  assert.deepEqual(full.ghostSessions,training);
  const columns=()=>requests.filter(row=>row.table==='ghost_run_sessions').map(row=>row.options.columns);
  assert.deepEqual(columns(),[performanceColumns,timeColumns]);

  const start=requests.length;
  empty(render(session,'times'),true); // No previous selection even before the new effect commits.
  assert.deepEqual(requests.slice(start).map(row=>row.table),['duel_results','ghost_run_sessions']);
  requests[start].resolve({data:[]});
  requests[start+1].resolve({data:training});
  await setImmediate();
  const times=render(session,'times');
  assert.equal(times.loading,false);
  assert.equal(times.error,null);
  assert.deepEqual(times.ghostSessions,full.ghostSessions);
  assert.deepEqual(times.totals.ghostBestTimes,full.totals.ghostBestTimes);
  assert.deepEqual(columns(),[performanceColumns,timeColumns,timeColumns]);
});

test('switching from times to performance cancels the stale read and loads acceleration', async t=>{
  const {render, requests}=mount(t);
  const session=new AbortController();
  render(session,'times');
  const stale=requests.slice();
  assert.equal(stale[1].options.columns,timeColumns);
  render(session,'performance');
  assert.ok(stale.every(row=>row.signal.aborted));
  assert.equal(requests.length,4);
  assert.equal(requests[3].options.columns,performanceColumns);
  const current=[{...training[0],max_accel_mps2:3.2}];
  requests[2].resolve({data:[]});
  requests[3].resolve({data:current});
  await setImmediate();
  stale[0].resolve({data:[]});
  stale[1].resolve({data:training});
  await setImmediate();
  assert.deepEqual(render(session).ghostSessions,current);
  assert.equal(requests.length,4);
});

test('training reads surface access errors and never retry an already reduced selection', async t=>{
  const denied={status:403,error:{code:'42501',message:'permission denied for table ghost_run_sessions'}};
  for(const [fields,failure] of [['performance',denied],['times',denied],['times',missingAcceleration]]){
    const {render, requests}=mount(t);
    const session=new AbortController();
    render(session,fields);
    requests[0].resolve({data:[]});
    requests[1].resolve(failure);
    await setImmediate();
    const view=render(session,fields);
    assert.equal(requests.length,2);
    assert.equal(view.loading,false);
    assert.match(view.error,/nicht geladen/);
    assert.deepEqual(view.ghostSessions,[]);
  }
});

test('restoring the history view refreshes once and never revives a retired login', async t => {
  const screen = mount(t);
  const {render, requests, emit} = screen;
  const session = new AbortController();
  render(session);
  await populate(screen, session, 'first');
  emit('pageshow'); // Initial navigation already loaded the history.
  emit('pagehide');
  emit('online');
  emit('focus');
  assert.equal(requests.length, 3);
  emit('pageshow');
  emit('focus');
  assert.equal(requests.length, 5);
  await populate(screen, session, 'restored');
  assert.equal(requests.length, 6);
  emit('pagehide');
  session.abort();
  emit('pageshow');
  empty(render(session), false);
  assert.equal(requests.length, 6);
});

test('a confirmed empty profile survives reconnect but never a failed refresh or retry', async t=>{
  const {render,requests,reconnect}=mount(t);
  const session=new AbortController();
  empty(render(session),true);
  for(const request of requests)request.resolve({data:[]});
  await setImmediate();
  assert.equal(render(session).hasBoundedHistory,true);
  reconnect();
  const pending=render(session);
  assert.ok(pending.loading && pending.hasBoundedHistory);
  requests[2].resolve({error:{code:'403'}});
  requests[3].resolve({data:[]});
  await setImmediate();
  const failed=render(session);
  assert.ok(failed.error && !failed.hasBoundedHistory);
  failed.refresh();
  empty(render(session),true);
});

test('bounded history isolates two logins of the same user before effects and during loading', async t => {
  const screen = mount(t);
  const {render, requests} = screen;
  const old = new AbortController(), next = new AbortController();
  empty(render(old), true);
  const previous = await populate(screen, old, 'old');
  previous.refresh();
  const pending = requests.slice(-2);
  assert.equal(requests.length, 5);
  assert.ok(pending.every(item=>!item.signal.aborted));
  assert.equal(render(old).races[0].id, 'old'); // Same-session refresh preserves its snapshot.
  assert.equal(render(old).hasBoundedHistory, true);
  empty(render(next), true);
  empty(render(next), true);
  assert.ok(pending.every(item=>item.signal.aborted));
  assert.equal(requests.length, 7);
  old.abort();
  respond(pending, 'late');
  await setImmediate();
  empty(render(next), true);
  assert.equal(requests.length, 7);
  assert.ok(requests.slice(-2).every(item=>!item.signal.aborted));
  await populate(screen, next, 'new');
});

test('aborting bounded history cancels both reads, erases displayed results and retires queued refreshes', async t => {
  const screen = mount(t);
  const {render, requests, reconnect} = screen;
  const session = new AbortController();
  render(session);
  const view = await populate(screen, session, 'old');
  view.refresh();
  reconnect();
  const pending = requests.slice(-2);
  assert.equal(requests.length, 5);
  assert.ok(pending.every(item=>!item.signal.aborted));
  session.abort();
  assert.ok(pending.every(item=>item.signal.aborted));
  empty(render(session), false);
  respond(pending, 'late');
  await setImmediate();
  view.refresh();
  reconnect();
  await setImmediate();
  empty(render(session), false);
  assert.equal(requests.length, 5);
});

test('an already retired bounded session never starts a read even after reconnect', async t => {
  const {render, requests, reconnect} = mount(t);
  const session = new AbortController();
  session.abort();
  render(session);
  const view = render(session);
  empty(view, false);
  view.refresh();
  reconnect();
  await setImmediate();
  assert.equal(requests.length, 0);
});

test('an aborted duel lookup cannot request opponents or overwrite a new login after recovery', async t => {
  const screen = mount(t);
  const {render, requests} = screen;
  const old = new AbortController(), next = new AbortController();
  render(old);
  respond(requests, 'old');
  await setImmediate();
  const metadata = requests.at(-1);
  assert.equal(metadata.table, 'duels');
  old.abort();
  assert.equal(metadata.signal.aborted, true);
  empty(render(old), false);
  empty(render(next), true);
  await populate(screen, next, 'fresh');
  metadata.resolve({data:[{id:'old', host_user_id:'owner', challenger_user_id:'peer', created_at,
    status:'completed', target_distance_m:60}]});
  await setImmediate();
  assert.equal(requests.length, 6);
  const view = render(next);
  assert.deepEqual(view.races.map(row=>row.id), ['fresh']);
  assert.deepEqual(view.ghostSessions.map(row=>row.id), ['fresh']);
});

test('retired targets never request rival details or enter the visible history',async t=>{
  const {render,requests}=mount(t);
  const session=new AbortController();
  render(session);
  requests[0].resolve({data:[{duel_id:'old',user_id:'owner',created_at,time_ms:9500}]});
  requests[1].resolve({data:[{id:'old',user_id:'owner',created_at,target_distance_m:75,run_state:'finished',
    elapsed_ms:9300,steps_count:70,observed_distance_m:75}]});
  await setImmediate();
  requests[2].resolve({data:[{id:'old',host_user_id:'owner',challenger_user_id:'peer',created_at,
    status:'completed',target_distance_m:75}]});
  await setImmediate();
  assert.equal(requests.length,3);
  const view=render(session);
  assert.equal(view.error,null);
  assert.equal(view.loading,false);
  for(const key of ["races","ghostSessions","statisticsRaces","statisticsGhostSessions"])assert.deepEqual(view[key],[]);
  assert.equal(view.totals.recordedSessions,0);
});

test('150 newer retired sprints cannot crowd a current duel and Ghost out of history',async t=>{
  const session=new AbortController();
  const {render,requests}=mount(t);
  render(session);
  for (const {table,options,resolve} of requests.slice(0,2)) {
    const duel=table==='duel_results';
    const field=duel?'duels.target_distance_m':'target_distance_m';
    if(duel)assert.ok(options.columns.includes('duels!inner(target_distance_m)'));
    assert.equal(options.field,field);
    assert.deepEqual(options.values,[50,60,100]);
    assert.equal(options.limit,150);
    const rows=Array.from({length:151},(_,i)=>{
      const target_distance_m=i===150?60:75;
      const id='run-'+i;
      return {user_id:'owner',created_at,...(duel
        ? {duel_id:id,duels:{target_distance_m},time_ms:9500}
        : {id,target_distance_m,run_state:'finished',elapsed_ms:9300,steps_count:70,observed_distance_m:target_distance_m})};
    });
    resolve({data:rows.filter(r=>options.values.includes((duel?r.duels:r).target_distance_m)).slice(0,options.limit)});
  }
  await setImmediate();
  const meta=requests.at(-1);
  assert.equal(meta.table,'duels');
  assert.deepEqual(meta.options.values,['run-150']);
  meta.resolve({data:[{id:'run-150',host_user_id:'owner',created_at,status:'abandoned',target_distance_m:60}]});
  await setImmediate();
  const view=render(session);
  assert.equal(view.error,null);
  assert.deepEqual(view.races.map(r=>r.id),['run-150']);
  assert.deepEqual(view.ghostSessions.map(r=>r.id),['run-150']);
});
