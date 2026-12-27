import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { syntheticPoint, createGpsSprint, advanceGpsSprint, MAX_LIVE_FIX_AGE_MS } from '../src/lib/sprintGps.ts';
import { primeGpsSprint } from '../src/lib/gpsField.ts';
import { ghostSummary } from '../src/lib/ghostRunSummary.ts';
import { determineDuelOutcome } from '../src/lib/duelOutcome.ts';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const start = 100000;
const sample = (m,t) => syntheticPoint(m,t,3);

test('solo GPS run finishes only when two independent accepted fixes cross target', () => {
  let state = primeGpsSprint(createGpsSprint(50,start), sample(0,start-100));
  state = advanceGpsSprint(state,sample(20,start+3000));
  state = advanceGpsSprint(state,sample(51,start+7500));
  assert.equal(state.finishTimestampMs,null);
  state = advanceGpsSprint(state,sample(55,start+8500));
  assert.ok(state.finishTimestampMs !== null);
  const summary = ghostSummary(state,53,200,1,'granted',false,true);
  assert.equal(summary.run_state,'finished');
  assert.equal(summary.target_distance_m,50);
  assert.equal(summary.steps_count,53);
  assert.equal(summary.motion_samples,200);
  assert.equal(summary.gps_accepted,4);
  assert.ok(summary.elapsed_ms>0);
});

test('stopped GPS run never fabricates finish time or a win even with movement', () => {
  let state = primeGpsSprint(createGpsSprint(100,start),sample(0,start-100));
  state = advanceGpsSprint(state,sample(30,start+5000));
  const summary = ghostSummary(state,0,0,0,'unavailable',true,false);
  assert.equal(summary.run_state,'stopped');
  assert.equal(summary.elapsed_ms,null);
  assert.equal(summary.motion_permission,'unavailable');
  assert.equal(summary.interrupted,true);
  assert.equal(determineDuelOutcome([], 'any', 'completed'),'pending');
});

test('Ghost Run is accessible from Home and saved solo sessions appear in Stats', () => {
  const app=source('src/App.tsx');const home=source('src/screens/DashboardScreen.tsx');const stats=source('src/screens/StatsScreen.tsx');assert.match(app,/path="\/ghost-run"/);assert.match(home,/to="\/ghost-run"/);assert.match(stats,/ghostSessions/);assert.match(stats,/\/login\?next=%2Fstats/);
});

test('solo run reuses real GPS evaluator and same live IMU peak detector as 1v1', () => {
  const ghost = source('src/screens/GhostRunScreen.tsx');
  const map = source('src/screens/MapScreen.tsx');
  assert.match(ghost,/advanceLiveGpsSprint\(prior, sample, observedNow\)/);
  const gps = source('src/lib/sprintGps.ts');
  const live = gps.slice(gps.indexOf('export function advanceLiveGpsSprint('), gps.indexOf('export function runGpsSimulation('));
  assert.match(live,/if \(!isFreshLiveGpsFix\(sample, receivedAtMs\)\)/);
  const freshness = gps.slice(gps.indexOf('export function isFreshLiveGpsFix('), gps.indexOf('export function advanceLiveGpsSprint('));
  assert.match(freshness,/Number\.isFinite\(receivedAtMs\) && Number\.isFinite\(sample\.timestampMs\)/);
  assert.match(freshness,/sample\.timestampMs <= receivedAtMs && receivedAtMs - sample\.timestampMs <= MAX_LIVE_FIX_AGE_MS/);
  assert.equal(MAX_LIVE_FIX_AGE_MS, 3000);
  assert.match(live,/const next = advanceGpsSprint\(state, sample\);\s*return hasGpsObservationGap\(state.lastAccepted, sample\)\s*\? separateGpsCrossingAfterGap\(state, next\) : next;/);
  assert.match(ghost,/new LiveStepPeakCounter\(0, 'sprint'\)/);
  assert.match(map,/new LiveStepPeakCounter\(0, 'sprint'\)/);
  assert.match(ghost,/const startMs = Date\.now\(\);/);
  assert.match(ghost,/isFreshStartFix\(anchor, startMs\)/);
  assert.match(ghost,/primeGpsSprint\(createGpsSprint\(target, startMs\), anchor\)/);
  assert.match(ghost,/motionTraceRef\.current\.push\(/);
  assert.match(ghost,/gpsTraceRef\.current\.push\(/);
  const acquisition=source('src/lib/duelMotionEvidence.ts');
  assert.match(acquisition,/const a = event\.acceleration;/);
  assert.match(ghost,/const sample = motionEventSample\(event, start - monoStart, performance.now\(\)\);/);
  assert.match(map,/const sample = motionEventSample\(event, motionEpoch, monoNow\);/);
  assert.match(ghost,/ax: safeNumber\(sample\.ax\), ay: safeNumber\(sample\.ay\), az: safeNumber\(sample\.az\)/);
  assert.doesNotMatch(ghost,/event\.acceleration/);
  assert.match(ghost,/onDone=\{beginRun\}/);
  assert.match(ghost,/startsAt=\{countdownAt\}/);
  assert.match(ghost,/stopRun\('finished'/);
  assert.match(ghost,/stopRun\('stopped'/);
});

test('privacy: relative GPS/IMU export does not contain raw latitude longitude user identity', () => {
  const ghost = source('src/screens/GhostRunScreen.tsx');
  const sql = source('supabase/migrations/20261117_001_private_ghost_run_sessions.sql');
  assert.match(ghost,/east_m:/);
  assert.match(ghost,/north_m:/);
  assert.match(ghost,/raw_location_included: false/);
  assert.match(ghost,/GPS \+ LIVE IMU/);
  assert.match(ghost,/JSON\.stringify\(report\)/);
  assert.match(ghost,/\.from\('ghost_run_sessions'\)\.insert\(/);
  assert.doesNotMatch(ghost,/\.from\('ghost_runs'\)\.insert\(/);
  assert.doesNotMatch(sql,/latitude|longitude|raw_imu|trace_json|gps_trace/i);
  assert.match(sql,/ALTER TABLE public\.ghost_run_sessions ENABLE ROW LEVEL SECURITY/);
  assert.match(sql,/FOR SELECT TO authenticated USING \(\(select auth\.uid\(\)\) = user_id\)/);
  assert.match(sql,/FOR INSERT TO authenticated WITH CHECK \(\(select auth\.uid\(\)\) = user_id\)/);
  assert.match(sql,/REVOKE ALL ON public\.ghost_run_sessions FROM PUBLIC, anon, authenticated/);
});

test('no simultaneous solo session when user has an active 1v1 and no rank credit', () => {
  const ghost = source('src/screens/GhostRunScreen.tsx');
  assert.match(ghost,/\.in\('status', \['open', 'matched'\]\)/);
  assert.match(ghost,/Du hast noch ein aktives 1v1-Duell/);
  assert.match(ghost,/Keine Ranglistenwertung/);
  assert.match(ghost,/source: 'ios-web-beta'/);
  assert.match(ghost,/saveEnabledRef\.current/);
});

test('2 player result screen persists after finishing until each player closes independently', () => {
  const map = source('src/screens/MapScreen.tsx');
  const finish = source('src/components/race/DuelFinishScreen.tsx');
  assert.match(map,/const closeCompletedDuel = React\.useCallback/);
  assert.match(map,/endedDuelIdsRef\.current\.add\(duelId\)/);
  assert.match(map,/forgetActiveDuelId\(authUser\.id, duelId\)/);
  assert.match(map,/onClose=\{\(\) => closeCompletedDuel\(race\.duelId\)\}/);
  assert.match(finish,/outcome === 'won'/);
  assert.match(finish,/outcome === 'lost'/);
  assert.match(finish,/outcome === 'tie'/);
  assert.match(finish,/status === 'completed'/);
  assert.match(finish,/window\.setInterval/);
});

test('private Ghost Run summaries normalize fractional GPS finish timestamps to database integer milliseconds', () => {
  const initial = createGpsSprint(50, start);
  for (const [duration, expected] of [[8123.25,8123],[8123.75,8124],[0.25,1],[8000,8000]]) {
    const state = {...initial, finishTimestampMs: start + duration};
    const summary = ghostSummary(state, 30, 100, 0, 'granted', false, true);
    assert.equal(summary.elapsed_ms, expected);
    assert.ok(Number.isInteger(summary.elapsed_ms));
    assert.equal(state.finishTimestampMs, start + duration);
    assert.equal(ghostSummary(state, 30, 100, 0, 'granted', false, false).elapsed_ms,null);
  }
  assert.equal(ghostSummary(initial,0,0,0,'unavailable',false,true).elapsed_ms,null);
});


test('existing compact Ghost result keeps intrinsic widths and all terminal controls constrained',()=>{
 const css=source('src/styles/ghostRun.css');
 const screen=source('src/screens/GhostRunScreen.tsx');
 // Inspect the effective declarations from the existing compact-layout rules
 // rather than matching the older superseded nowrap heading.
 const compact=css.slice(css.indexOf('/* Keep intrinsic grid widths'));
 assert.match(compact,/\.runnit-ghost-page\{[^}]*width:100%;max-width:100%/);
 assert.match(compact,/\.runnit-ghost-wrap\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
 assert.match(compact,/\.runnit-ghost-card\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
 assert.match(compact,/\.runnit-ghost-wrap>\*\s*,\.runnit-ghost-card>\*\{min-width:0;max-width:100%\}/);
 assert.match(compact,/\.runnit-ghost-hero h1\{[^}]*white-space:normal;overflow-wrap:anywhere/);
 assert.match(compact,/\.runnit-ghost-page \.race-arcade-primary,\.runnit-ghost-page \.race-arcade-danger-link\{[^}]*min-width:0;width:100%;max-width:100%;white-space:normal;overflow-wrap:anywhere/);
 assert.match(compact,/\.runnit-ghost-grid>div\{min-width:0;/);
 assert.match(compact,/\.runnit-ghost-grid small\{[^}]*overflow-wrap:anywhere/);
 assert.match(compact,/\.runnit-ghost-secondary\{[^}]*min-height:44px;[^}]*white-space:normal/);
 assert.match(compact,/\.runnit-ghost-status,\.runnit-ghost-small\{[^}]*overflow-wrap:anywhere/);
 assert.match(compact,/\.runnit-ghost-result\{[^}]*safe-area-inset-top[^}]*safe-area-inset-bottom/);
 assert.match(screen,/showSummary \? ' runnit-ghost-result' : ''/);
 const finishStart=screen.indexOf('{showSummary && (');
 const finish=screen.slice(finishStart,screen.indexOf('{!isActive && !showSummary',finishStart));
 const download=screen.slice(screen.indexOf('const exportAction = ('),screen.indexOf('<main data-sprint='));
 assert.match(download,/onClick=\{exportJson\}/);
 assert.match(finish,/\{!stoppedReport && exportAction\}[\s\S]*?onClick=\{reset\}[\s\S]*?\{stoppedReport && exportAction\}/);
 assert.match(finish,/onClick=\{reset\}/);
 assert.match(finish,/onClick=\{guardFinishExit\}/);
 assert.match(finish,/saveStatus === 'error'[\s\S]*?saveSummary\(showSummary, true\)/);
 assert.match(finish,/saveStatus === 'saving' && saveCheck === 'retrying' &&\s*<button[^>]*disabled>/);
 assert.match(screen,/setSaveStatus\('saved'\);\s*if \(retry\) setSaveCheck\('confirmed'\);/);
 for(const destination of ['/profile','/map']){
  assert.ok(finish.includes('to="'+destination+'" className="runnit-ghost-secondary" onClick={guardFinishExit}'));
 }
 assert.match(screen,/<details className="runnit-ghost-safety"><summary>Sicherheit &amp; Messhinweise<\/summary>/);
 // Keep the existing vertical accessibility fallback; no forced clipping.
 assert.doesNotMatch(css,/overflow-y\s*:\s*(hidden|clip)/);
});


test('current Ghost saves stay private and legacy leaderboard table is read-only in staged session guard', () => {
  const ghost=source('src/screens/GhostRunScreen.tsx');
  const map=source('src/screens/MapScreen.tsx');
  const guard=source('db/release-candidates/session_access_guard.sql');
  assert.match(ghost,/from\('ghost_run_sessions'\)\.insert\(payload\)/);
  assert.doesNotMatch(ghost+map,/from\(['"]ghost_runs['"]\)\s*\.(?:insert|upsert|update|delete)\(/);
  assert.match(guard,/REVOKE ALL ON TABLE public\.ghost_runs, public\.ghost_run_sessions,[\s\S]*?FROM PUBLIC, anon, authenticated;/);
  assert.match(guard,/GRANT SELECT ON public\.ghost_runs TO authenticated;/);
  assert.match(guard,/GRANT SELECT, DELETE ON public\.ghost_run_sessions TO authenticated;/);
  assert.match(guard,/GRANT INSERT \(id,user_id,target_distance_m,run_state,elapsed_ms,[\s\S]*?source\)\s+ON public\.ghost_run_sessions TO authenticated;/);
  assert.match(map,/source: 'server-unverified'/);
});


test('private Ghost writes retain recovery UUID and optional acceleration but not client storage timestamps', () => {
 const ghost = source('src/screens/GhostRunScreen.tsx');
 const guard = source('db/release-candidates/session_access_guard.sql');
 const acceleration = source('db/release-candidates/ghost_acceleration_storage.sql');
 const columns = guard.match(/GRANT INSERT \((id,user_id,[\s\S]*?)\)\s+ON public\.ghost_run_sessions TO authenticated;/)?.[1];
 assert.ok(columns);
 assert.deepEqual(columns.split(',').map(s=>s.trim()),['id','user_id','target_distance_m','run_state','elapsed_ms','observed_distance_m','steps_count','gps_accepted','gps_rejected','motion_samples','motion_gaps','max_speed_mps','motion_permission','interrupted','source']);
 assert.match(ghost,/const legacyPayload = \{ id: saveIdRef.current, user_id: user.id, \.\.\.item, source: 'ios-web-beta' \}/);
 assert.match(guard,/CHECK \(\(run_state='finished' AND elapsed_ms IS NOT NULL\)\s+OR \(run_state='stopped' AND elapsed_ms IS NULL\)\) NOT VALID/);
 for(const sql of [guard,acceleration]) assert.match(sql,/GRANT INSERT \(max_accel_mps2\) ON public\.ghost_run_sessions TO authenticated;/);
});
