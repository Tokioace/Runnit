import test from 'node:test';
import { duelStartWindowFor } from '../src/lib/duelStartLatch.ts';
import { raceMonotonicElapsedMs } from '../src/lib/raceClockIntegrity.ts';
import assert from 'node:assert/strict';
import { estimateDuelClock, duelServerNow, sampleDuelClock, requestDuelClock, fetchDuelClock, watchDuelClock, duelMonotonicDeadline, duelClockDiscontinuous } from '../src/lib/duelClock.ts';

test('independent monotonic origins converge on the same server clock', () => {
  const epoch = 1800000000000;
  const a = estimateDuelClock(100, 140, epoch);
  const b = estimateDuelClock(9000, 9200, epoch);
  assert.equal(duelServerNow(a, 1120), epoch + 1000);
  assert.equal(duelServerNow(b, 10100), epoch + 1000);
  assert.equal(a.uncertaintyMs, 20);
  assert.equal(b.uncertaintyMs, 100);
});
test('reject invalid, reversed and excessively delayed samples', () => {
  for (const args of [[NaN, 10, 1000], [10, 9, 1000], [0, 2001, 1000], [0, 10, Infinity], [-1, 10, 1000], [0, 10, 0]]) {
    assert.equal(estimateDuelClock(...args), null);
  }
  const sample = estimateDuelClock(10, 20, 1000);
  assert.equal(duelServerNow(sample, 14), null);
  assert.equal(duelServerNow(sample, NaN), null);
});
test('asymmetric transit remains within half round-trip uncertainty', () => {
  const sample = estimateDuelClock(0, 100, 10000);
  const estimated = duelServerNow(sample, 100);
  for (const trueTime of [10000, 10020, 10100]) {
    assert.ok(Math.abs(estimated - trueTime) <= sample.uncertaintyMs);
  }
});

test('sampling selects the lowest RTT and tolerates a failed request', async () => {
  const times = [0, 100, 110, 120, 140];
  let calls = 0;
  const best = await sampleDuelClock(async () => {
    calls++;
    if (calls === 2) throw new Error('network');
    return 1800000000000 + calls;
  }, () => times.shift());
  assert.equal(calls, 3);
  assert.equal(best.uncertaintyMs, 10);
  assert.equal(best.anchorServerMs, 1800000000003);
});
test('sampling rejects malformed responses and cancellation', async () => {
  assert.equal(await sampleDuelClock(async () => '123', () => 0), null);
  const controller = new AbortController();
  let calls = 0;
  assert.equal(await sampleDuelClock(async () => {
    calls++;
    controller.abort();
    return 1800000000000;
  }, () => 0, controller.signal), null);
  assert.equal(calls, 1);
});

test('clock transport returns data only for successful responses', async () => {
  assert.equal(await requestDuelClock(async () => ({data: 123, error: null})), 123);
  assert.equal(await requestDuelClock(async () => ({data: 123, error: 'missing RPC'})), null);
  assert.equal(await requestDuelClock(async () => { throw Error('offline'); }), null);
});
test('clock transport times out even when RPC never resolves', async () => {
  let observed;
  assert.equal(await requestDuelClock(signal => {
    observed = signal;
    return new Promise(() => {});
  }, undefined, 5), null);
  assert.equal(observed.aborted, true);
});
test('clock transport propagates caller cancellation', async () => {
  const controller = new AbortController();
  let observed;
  const pending = requestDuelClock(signal => {
    observed = signal;
    controller.abort();
    return new Promise(() => {});
  }, controller.signal);
  assert.equal(await pending, null);
  assert.equal(observed.aborted, true);
});

test('clock RPC adapter uses the existing client and forwards abort signals', async () => {
  let calls = 0;
  let now = 0;
  const sample = await fetchDuelClock({
    rpc(name) {
      assert.equal(name, 'duel_server_clock');
      calls++;
      return { abortSignal(signal) {
        assert.equal(signal.aborted, false);
        return Promise.resolve({data: 1800000000000, error: null});
      }};
    }
  }, undefined, () => now += 10);
  assert.equal(calls, 3);
  assert.equal(sample.uncertaintyMs, 5);
});
test('missing staged clock RPC is handled without a fabricated time', async () => {
  const client = {rpc: () => ({abortSignal: async () => ({data: null, error: {code: 'PGRST202'}})})};
  assert.equal(await fetchDuelClock(client, undefined, () => 0), null);
});

test('two devices translate the same server start to their own monotonic deadlines', () => {
  const epoch = 1800000000000;
  const a = estimateDuelClock(100, 140, epoch);
  const b = estimateDuelClock(9000, 9200, epoch);
  assert.equal(duelMonotonicDeadline(a, epoch + 10000, 1120), 10120);
  assert.equal(duelMonotonicDeadline(b, epoch + 10000, 10100), 19100);
});
test('deadline conversion rejects stale calibration and preserves missed starts', () => {
  const sample = estimateDuelClock(0, 20, 100000);
  assert.equal(duelMonotonicDeadline(sample, 101000, 60011), null);
  assert.equal(duelMonotonicDeadline(sample, Infinity, 20), null);
  assert.equal(duelMonotonicDeadline(sample, 101000, 2010), 1010);
});

// Exercise the actual MapScreen effect with the normal RPC adapter and a
// frozen monotonic clock, including transports that ignore cancellation.
const flush = () => new Promise(resolve => setImmediate(resolve));
async function lobbyClock(t) {
  const {readFileSync} = await import('node:fs');
  const {isSprintDistance} = await import('../src/lib/sprintDistance.ts');
  const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
  const block = source.slice(source.indexOf('// Calibrate only while'), source.indexOf('// Display only profile nicknames'));
  const bind = new Function('useEffect', 'authUser', 'matchedDuel', 'watchDuelClock', 'supabase',
    'finishAccountRef', 'activeDuelIdRef', 'lobbyClockRef', 'setClockWarning', 'street',
    'isSprintDistance', 'duelMonotonicDeadline', block);
  t.mock.method(performance, 'now', () => 1000);
  t.mock.timers.enable({apis:['setInterval']});
  globalThis.window = Object.assign(new EventTarget(), {setInterval, clearInterval});
  globalThis.document = Object.assign(new EventTarget(), {visibilityState:'visible'});
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  const session = new AbortController();
  const f = {
    session, clock:{current:null}, account:{current:'a'}, duel:{current:'d'}, calls:[], warnings:[],
    reply:async () => ({data:1800000000000, error:null}),
    visible(state) {
      document.visibilityState = state;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    page(name) { window.dispatchEvent(new Event(name)); },
  };
  const client = {rpc:() => ({abortSignal(signal) { f.calls.push(signal); return f.reply(); }})};
  const mount = startAt => bind(effect => { f.close = effect(); }, {id:'a', sessionSignal:session.signal},
    {id:'d', startAt, targetDistanceM:60}, watchDuelClock, client, f.account, f.duel, f.clock,
    warning => f.warnings.push(warning), false, isSprintDistance, duelMonotonicDeadline);
  mount('2026-01-01T00:00:00Z');
  assert.equal(f.close, undefined);
  f.warnings.length = 0;
  mount(null);
  await flush();
  assert.equal(f.calls.length, 3);
  assert.equal(f.clock.current.sample.anchorServerMs, 1800000000000);
  return f;
}

test('pagehide retires a partial calibration until pageshow, even if visibility stays visible', async t => {
  const f = await lobbyClock(t);
  const old = Promise.withResolvers(), fresh = Promise.withResolvers();
  f.reply = () => f.calls.length === 4 ? {data:1800000000010} : old.promise;
  t.mock.timers.tick(30000);
  await flush();
  assert.equal(f.calls.length, 5);
  f.page('pagehide');
  assert.equal(f.calls.at(-1).aborted, true);
  assert.equal(f.clock.current, null);
  f.visible('visible');
  t.mock.timers.tick(30000);
  await flush();
  assert.equal(f.calls.length, 5);
  f.reply = () => fresh.promise;
  f.page('pageshow');
  f.visible('visible');
  old.resolve({data:1800000000011});
  await flush();
  t.mock.timers.tick(30000);
  await flush();
  assert.equal(f.calls.length, 6);
  assert.equal(f.clock.current, null);
  assert.deepEqual(f.warnings, [null,null]);
  fresh.resolve({data:1800000900000});
  await flush();
  assert.equal(f.calls.length, 8);
  assert.equal(f.clock.current.sample.anchorServerMs, 1800000900000);
  f.close();
  assert.equal(f.clock.current, null);
  f.page('pageshow');
  f.visible('visible');
  t.mock.timers.tick(30000);
  await flush();
  assert.equal(f.calls.length, 8);
});

test('failed polling preserves a fresh clock, but hidden pages must recalibrate before reuse', async t => {
  const f = await lobbyClock(t);
  const prior = f.clock.current;
  f.reply = async () => ({data:null, error:'offline'});
  t.mock.timers.tick(30000);
  await flush();
  assert.equal(f.clock.current, prior);
  assert.equal(f.warnings.at(-1), null);
  const delayed = Promise.withResolvers();
  f.reply = () => delayed.promise;
  f.visible('visible');
  await flush();
  f.visible('hidden');
  assert.equal(f.calls.at(-1).aborted, true);
  assert.equal(f.clock.current, null);
  f.page('pagehide');
  f.page('pageshow');
  await flush();
  assert.equal(f.calls.length, 7);
  f.reply = async () => ({data:null, error:'offline'});
  f.visible('visible');
  await flush();
  assert.deepEqual(f.warnings.at(-1), {accountId:'a', duelId:'d'});
  delayed.resolve({data:1800000000001});
  await flush();
  assert.equal(f.clock.current, null);
  f.reply = async () => ({data:1800000900000});
  f.visible('visible');
  await flush();
  assert.equal(f.warnings.at(-1), null);
  assert.equal(f.clock.current.sample.anchorServerMs, 1800000900000);
  f.close();
});

test('account, duel and login changes retire lobby clock results', async t => {
  const f = await lobbyClock(t);
  f.visible('hidden');
  f.account.current = 'other';
  f.visible('visible');
  await flush();
  f.account.current = 'a';
  f.duel.current = 'other';
  t.mock.timers.tick(30000);
  await flush();
  assert.equal(f.clock.current, null);
  f.duel.current = 'd';
  const delayed = Promise.withResolvers();
  f.reply = () => delayed.promise;
  t.mock.timers.tick(30000);
  await flush();
  f.session.abort();
  assert.equal(f.calls.at(-1).aborted, true);
  delayed.resolve({data:1800000000001});
  f.page('pageshow');
  t.mock.timers.tick(30000);
  await flush();
  assert.equal(f.calls.length, 10);
  assert.deepEqual(f.warnings, [null,null]);
  assert.equal(f.clock.current, null);
  // React cleanup of the retired session must not clear its replacement.
  const replacement = {accountId:'a', duelId:'d', sample:estimateDuelClock(0,0,1800000900000)};
  f.clock.current = replacement;
  f.close();
  assert.equal(f.clock.current, replacement);
});

test('duel measurement epoch is separate from persisted server start', async () => {
  const {readFileSync} = await import('node:fs');
  const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('startedAt={race.measurementStartedAt ?? race.startedAt}'));
  assert.ok(source.includes('endedAt - (race.measurementStartedAt ?? race.startedAt)'));
  assert.ok(source.includes('endedAt: serverEndedAt'));
  assert.ok(source.includes('timeMs: Math.round(timeMs), startedAt: race.startedAt'));
});

test('calibrated countdown and measurement share the same local start', async () => {
  const {readFileSync} = await import('node:fs');
  const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('calibration.duelId === row.id'));
  assert.ok(source.includes('startWindow.observe(row.id, serverStart, calibratedDeadline, localNow, monoNow)'));
  assert.ok(source.includes('startsAt={matchOverlay.measurementStartedAt ?? matchOverlay.startsAt}'));
  assert.ok(source.includes('startedAt: race.startsAt, measurementStartedAt: handoffWall + (deadline - handoffMono)'));
});

test('calibrated countdown uses monotonic deadline and preserves legacy fallback', async () => {
 const {readFileSync} = await import('node:fs');
 const source = readFileSync(new URL('../src/components/race/RaceCountdown.tsx', import.meta.url), 'utf8');
 assert.ok(source.includes('monotonicDeadline === undefined ? Date.now() : performance.now()'));
 const map = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
 assert.ok(map.includes('monotonicDeadline={matchOverlay.monotonicDeadline}'));
});

test('GO recovery uses monotonic time for calibrated and fallback deadlines', async () => {
 const {readFileSync} = await import('node:fs');
 const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
 assert.ok(source.includes('startWindow.expired(handoffWall, handoffMono)'));
 assert.ok(source.includes('isDuelStartRecoverable(deadline, handoffMono)'));
});

test('duel motion epoch is carried from validated GO through race mount', async () => {
 const {readFileSync} = await import('node:fs');
 const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
 const overlay = source.slice(source.indexOf('function RaceOverlay('));
 assert.ok(source.includes('clockEpochOffsetMs: handoffWall - handoffMono'));
 assert.ok(source.includes('clockEpochOffsetMs={race.clockEpochOffsetMs}'));
 assert.ok(overlay.includes('const motionEpoch = clockEpochOffsetMs;'));
 assert.ok(!overlay.includes('useState(() => Date.now() - performance.now())'));
 assert.ok(overlay.includes('motionEventSample(event, motionEpoch, monoNow)'));
});

test('live duel timer advances monotonically while GPS notices retain GPS epoch', async () => {
 const {readFileSync} = await import('node:fs');
 const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
 const overlay = source.slice(source.indexOf('function RaceOverlay('));
 assert.ok(overlay.includes('timerAnchor.elapsedMs + raceMonotonicElapsedMs(timerAnchor.monoMs, monoNow)'));
 assert.ok(overlay.includes('duelGpsLiveNotice(measurementRef.current.sprint, Date.now(), gpsErrorNotice)'));
});

test('clock discontinuity rejects forward and backward jumps but tolerates small jitter', () => {
  assert.equal(duelClockDiscontinuous(100000, 101020, 1000), false);
  assert.equal(duelClockDiscontinuous(100000, 102000, 1000), true);
  assert.equal(duelClockDiscontinuous(100000, 100000, 1000), true);
  assert.equal(duelClockDiscontinuous(100000, NaN, 1000), true);
});
test('clock integrity latch prevents subsequent GPS finish processing', async () => {
  const {readFileSync} = await import('node:fs');
  const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
  const overlay = source.slice(source.indexOf('function RaceOverlay('));
  const guard = overlay.slice(overlay.indexOf('const measurementClockInvalid ='), overlay.indexOf('const [liveStepCount'));
  assert.match(guard, /if \(clockInvalidRef\.current\) return true;/);
  assert.match(guard, /if \(!duelClockDiscontinuous\(motionEpoch, wallMs, monoMs\)\) return false;/);
  assert.ok(guard.includes('clockInvalidRef.current = true'));
  const gps = overlay.indexOf('if (measurementClockInvalid(receivedAtMs, performance.now())) return;');
  const motion = overlay.indexOf('if (measurementClockInvalid(Date.now(), monoNow)) return;');
  assert.ok(gps >= 0 && gps < overlay.indexOf('const next = advanceDuelGpsMeasurement'));
  assert.ok(motion >= 0 && motion < overlay.indexOf('const sample = motionEventSample'));
  assert.ok(overlay.includes('}, receivedAtMs);'));
  assert.ok(overlay.includes('finishedRef.current || clockInvalidRef.current) return;'));
  const ghost = readFileSync(new URL('../src/screens/GhostRunScreen.tsx', import.meta.url), 'utf8');
  const ghostMotion = ghost.slice(ghost.indexOf('const handler = (event: DeviceMotionEvent)'));
  assert.ok(ghostMotion.indexOf('if (stopAtDurationLimit()) return;') >= 0);
  assert.ok(ghostMotion.indexOf('if (stopAtDurationLimit()) return;') < ghostMotion.indexOf('motionEventSample('));
});

test('duel drift tolerance retains inclusive 250 ms boundary', () => {
  for (const drift of [-250, 250]) assert.equal(duelClockDiscontinuous(100000, 101000 + drift, 1000), false);
  for (const drift of [-251, 251]) assert.equal(duelClockDiscontinuous(100000, 101000 + drift, 1000), true);
  assert.equal(duelClockDiscontinuous(Infinity, 101000, 1000), true);
});

test('Ghost uses the existing monotonic countdown and checks GO against the same deadline', async () => {
  const {readFileSync} = await import('node:fs');
  const {canStartGhostCountdown} = await import('../src/lib/ghostCountdown.ts');
  const {gpsFieldClockChanged} = await import('../src/lib/gpsField.ts');
  const ghost = readFileSync(new URL('../src/screens/GhostRunScreen.tsx', import.meta.url), 'utf8');
  assert.ok(ghost.includes('deadline: mono + ARCADE_COUNTDOWN_SECONDS * 1000'));
  assert.ok(ghost.includes('monotonicDeadline={countdownClockRef.current?.deadline}'));
  assert.ok(ghost.includes('canStartGhostCountdown(clock.deadline, startMono, document.visibilityState'));
  assert.ok(ghost.includes('gpsFieldClockChanged(clock.wall, clock.mono, startMs, startMono)'));
  assert.ok(ghost.includes('isFreshStartFix(anchor, startMs)'));
  const wall = 1800000000000, mono = 5000, deadline = mono + 10000;
  assert.equal(canStartGhostCountdown(deadline, deadline-1, true), false);
  assert.equal(canStartGhostCountdown(deadline, deadline, true), true);
  assert.equal(canStartGhostCountdown(deadline, deadline+700, true), true);
  assert.equal(canStartGhostCountdown(deadline, deadline+701, true), false);
  assert.equal(canStartGhostCountdown(deadline, deadline, false), false);
  for (const drift of [-500,500]) {
    assert.equal(gpsFieldClockChanged(wall,mono,wall+10000+drift,deadline),false);
    assert.equal(canStartGhostCountdown(deadline,deadline,true),true);
  }
  assert.equal(gpsFieldClockChanged(wall,mono,wall+12000,deadline),true);
});

test('both race modes check clock integrity during sensor silence using existing timers', async () => {
  const {readFileSync} = await import('node:fs');
  const map = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
  const overlay = map.slice(map.indexOf('function RaceOverlay('));
  const timer = overlay.slice(overlay.indexOf('const watchIdRef'), overlay.indexOf('// Use GPS fix timestamps'));
  assert.match(timer, /if \(!isLive\(\)\) return;/);
  assert.match(timer, /if \(!clockInvalidRef\.current && \(!finishedRef\.current \|\| abortBusyRef\.current\)\)/);
  assert.match(timer, /measurementClockInvalid\(Date\.now\(\), monoNow\)/);
  assert.ok(timer.indexOf('measurementClockInvalid(') < timer.indexOf('setElapsedMs('));
  assert.equal((timer.match(/setInterval\(/g) || []).length, 1);
  assert.match(timer, /clearInterval\(id\)/);
  // A transient clock jump followed by recovery still crosses the existing
  // integrity threshold while the watchdog runs; the existing latch persists.
  const epoch = 100000;
  assert.equal(duelClockDiscontinuous(epoch, 101000, 1000), false);
  assert.equal(duelClockDiscontinuous(epoch, 102001, 1500), true);
  assert.equal(duelClockDiscontinuous(epoch, 102000, 2000), false);
  const ghost = readFileSync(new URL('../src/screens/GhostRunScreen.tsx', import.meta.url), 'utf8');
  assert.match(ghost, /if \(!stopAtDurationLimit\(moment, monoNow\) && monoStart !== null\) \{\s*setLiveElapsedMs\(raceMonotonicElapsedMs\(monoStart, monoNow\)\);/);
});

test('duel GO rejects countdown clock jumps before either calibrated or fallback handoff', async () => {
  const {readFileSync} = await import('node:fs');
  const map = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
  assert.ok(map.includes('monotonicDeadline: deadline, clockEpochOffsetMs, lobby:'));
  assert.ok(map.includes('clockEpochOffsetMs: wallNow - monoNow'));
  const handoff = map.slice(map.indexOf('const handoffWall = Date.now()'), map.indexOf('{race.status === \'running\' && authUser'));
  assert.ok(handoff.includes('const clockChanged = duelClockDiscontinuous(matchOverlay.clockEpochOffsetMs, handoffWall, handoffMono)'));
  assert.ok(handoff.includes('if (clockChanged || !isDuelStartRecoverable('));
  assert.ok(handoff.indexOf('return false;') < handoff.indexOf("setRace({ status: 'running'"));
  assert.ok(handoff.includes('setMatchedDuel(matchOverlay.lobby ?? null)'));
  assert.ok(handoff.includes('handoffWall + (deadline - handoffMono)'));
  const {gpsFieldClockChanged} = await import('../src/lib/gpsField.ts');
  const wall = 1800000000000, mono = 5000, end = mono + 10000;
  for (const drift of [-2000, -1001, 1001, 2000]) {
    assert.equal(duelClockDiscontinuous(wall - mono, wall + 10000 + drift, end), true);
    assert.equal(gpsFieldClockChanged(wall, mono, wall + 10000 + drift, end), true);
  }
  for (const drift of [-250, 0, 250]) {
    assert.equal(duelClockDiscontinuous(wall - mono, wall + 10000 + drift, end), false);
    assert.equal(gpsFieldClockChanged(wall, mono, wall + 10000 + drift, end), false);
  }
});

test('delayed duel mount preserves GO-relative timer and latches clock discontinuity before callbacks', async () => {
  const {readFileSync} = await import('node:fs');
  const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
  const overlay = source.slice(source.indexOf('function RaceOverlay('));
  const start = overlay.indexOf('const [timerAnchor] = useState(() => {');
  const end = overlay.indexOf('  });', start);
  assert.ok(start >= 0 && end > start);
  const body = overlay.slice(start + 'const [timerAnchor] = useState(() => {'.length, end);
  const mount = new Function('startedAt', 'clockEpochOffsetMs', 'performance', 'Date', 'duelClockDiscontinuous', 'raceMonotonicElapsedMs', body);
  const wall = 1800000000000, goMono = 5000, epoch = wall - goMono;
  for (const delay of [0, 40, 750]) {
    const mono = goMono + delay;
    for (const drift of [-2000, -251, -250, 0, 250, 251, 2000]) {
      const actual = mount(wall, epoch, {now: () => mono}, {now: () => wall + delay + drift}, duelClockDiscontinuous, raceMonotonicElapsedMs);
      assert.equal(actual.elapsedMs, delay);
      assert.equal(actual.monoMs, mono);
      assert.equal(actual.clockInvalid, Math.abs(drift) > 250);
    }
    const lateGo = mount(wall - 300, epoch, {now: () => mono}, {now: () => wall + delay}, duelClockDiscontinuous, raceMonotonicElapsedMs);
    assert.equal(lateGo.elapsedMs, delay + 300);
  }
  assert.ok(overlay.includes('useRef(timerAnchor.clockInvalid)'));
  assert.ok(overlay.includes('timerAnchor.clockInvalid ? clockInvalidNotice : null'));
  const ghost = readFileSync(new URL('../src/screens/GhostRunScreen.tsx', import.meta.url), 'utf8');
  assert.ok(ghost.includes('startedRef.current = startMs'));
  assert.ok(ghost.includes('monotonicStartRef.current = startMono'));
  assert.ok(ghost.includes('motionEventSample(event, start - monoStart, performance.now())'));
});

test('Ghost existing timer uses one monotonic observation for guard and live display; retired and stopped callbacks cannot update', async () => {
  const {readFileSync}=await import('node:fs');
  const {gpsFieldClockChanged}=await import('../src/lib/gpsField.ts');
  const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
  const anchor=source.indexOf('const isGpsLive = gpsLifetime.current.capture();',source.indexOf('const handler = (event: DeviceMotionEvent)'));
  const timerStart=source.indexOf('const timer = window.setInterval(() => {',anchor);
  const marker='const timer = window.setInterval(() => {';
  const timerEnd=source.indexOf('    }, 75);',timerStart);
  assert.ok(anchor>=0 && timerStart>anchor && timerEnd>timerStart);
  const body=source.slice(timerStart+marker.length,timerEnd);
  const tick=new Function('isGpsLive','phaseRef','Date','performance','monotonicStartRef','stopAtDurationLimit','setLiveElapsedMs','raceMonotonicElapsedMs',body);
  const wall=1800000000000, start=5000;
  for(const distance of [50,60,100]){
    let live=true, phase='running', updates=[], stopped=0;
    const startRef={current:start};
    for(const [delta,drift] of [[100,0],[175,1000],[250,-100],[325,250],[400,1001]]){
      const mono=start+delta, now=wall+delta+drift;
      const guard=(w,m)=>{
        assert.equal(w,now);assert.equal(m,mono);
        const invalid=gpsFieldClockChanged(wall,start,w,m);
        if(invalid)stopped++;
        return invalid;
      };
      tick(()=>live,{current:phase},{now:()=>now},{now:()=>mono},startRef,guard,v=>updates.push(v),raceMonotonicElapsedMs);
    }
    assert.deepEqual(updates,[100,175,250,325],String(distance));
    assert.equal(stopped,1);
    const reject=()=>{throw Error('retired or stopped timer touched measurement')};
    live=false;
    tick(()=>live,{current:phase},{now:reject},{now:reject},startRef,reject,reject,raceMonotonicElapsedMs);
    live=true;phase='finished';
    tick(()=>live,{current:phase},{now:reject},{now:reject},startRef,reject,reject,raceMonotonicElapsedMs);
    phase='running';startRef.current=null;
    tick(()=>live,{current:phase},{now:()=>wall},{now:()=>start},startRef,()=>true,reject,raceMonotonicElapsedMs);
  }
  assert.equal(raceMonotonicElapsedMs(5000,4999),0);
  assert.match(source,/monotonicStartRef.current = startMono;\s*setLiveElapsedMs\(0\);/);
  const reset=source.slice(source.indexOf('const reset ='),source.indexOf('const elapsedMs ='));
  assert.match(reset,/monotonicStartRef.current = null;\s*setLiveElapsedMs\(0\);/);
  assert.ok(source.includes("summary?.elapsed_ms ?? (phase === 'running' ? liveElapsedMs : null)"));
  assert.ok(source.includes('now - fixTimestampMs'));
  assert.ok(source.includes('advanceLiveGpsSprint(prior, sample, observedNow)'));
  assert.ok(source.includes('ghostSummary(state, finalSteps,'));
});

async function mapDuelClockSteps() {
 const {readFileSync}=await import('node:fs');
 const {isDuelStartRecoverable}=await import('../src/lib/duelStartLatch.ts');
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const start=source.indexOf('const calibratedDeadline =');
 const end=source.indexOf('if (eligible &&',start);
 assert.ok(start>=0&&end>start);
 const admission=new Function('startWindow','calibration','authUser','row','serverStart','monoNow','localNow','duelMonotonicDeadline',source.slice(start,end)+'return {calibratedDeadline,deadline,measurementStartedAt};');
 const admit=(...args)=>admission(duelStartWindowFor(),...args);
 const goStart=source.indexOf('const deadline = matchOverlay.monotonicDeadline;');
 const goEnd=source.indexOf('return true;',goStart);
 assert.ok(goStart>=0&&goEnd>goStart);
 const handoff=new Function('startWindow','matchOverlay','Date','performance','duelClockDiscontinuous','isDuelStartRecoverable','setRace','setMatchedDuel','setDismissedMatchId','setRaceNotice','race','unconfirmed',source.slice(goStart,goEnd)+'return true;');
 const go=(...args)=>handoff(duelStartWindowFor(),...args);
 return {source,admit,go,isDuelStartRecoverable};
}

test('Street 1v1 reaches the same GO on skewed phones only with a valid RPC calibration', async () => {
 const {admit,go,isDuelStartRecoverable}=await mapDuelClockSteps();
 const epoch=1800000000000,serverStart=epoch+5000;
 async function phone(id,origin,skew,offline){
  // Simulated elapsed time is independent of each phone's two clocks.
  // Only the middle request has symmetric transit and the shortest RTT.
  let elapsed=0;
  const transit=[[30,90],[10,10],[80,20]],calls=[];
  const mono=()=>origin+elapsed,wall=()=>epoch+elapsed+skew;
  const client={rpc(name){
   calls.push(name);
   return {async abortSignal(){
    const [outward,back]=transit.shift();
    const data=epoch+elapsed+outward;
    elapsed+=outward+back;
    if(offline)throw Error('offline');
    return {data,error:null};
   }};
  }};
  const sample=await fetchDuelClock(client,undefined,mono);
  assert.deepEqual(calls,Array(3).fill('duel_server_clock'));
  if(offline)assert.equal(sample,null);
  else assert.equal(sample.uncertaintyMs,10);
  const calibration=sample && {accountId:id,duelId:'d',sample};
  const {calibratedDeadline,deadline,measurementStartedAt}=admit(
   calibration,{id},{id:'d'},serverStart,mono(),wall(),duelMonotonicDeadline);
  assert.equal(calibratedDeadline,offline?null:origin+5000);
  assert.equal(measurementStartedAt,offline?serverStart:serverStart+skew);
  const overlay={monotonicDeadline:deadline,clockEpochOffsetMs:wall()-mono()};
  elapsed=deadline-origin;
  let race;
  assert.ok(go(overlay,{now:wall},{now:mono},duelClockDiscontinuous,isDuelStartRecoverable,
   value=>{race=value},()=>{},()=>{},()=>{},{duelId:'d',startsAt:serverStart,targetDistanceM:60},false));
  assert.equal(race.startedAt,serverStart);
  assert.equal(race.measurementStartedAt,wall());
  return epoch+elapsed;
 }
 const starts=offline=>Promise.all([phone('a',100,1500,offline),phone('b',90000,-2200,offline)]);
 assert.deepEqual(await starts(false),[serverStart,serverStart]);
 // A monotonic countdown alone cannot correct an existing wall-clock offset.
 assert.deepEqual(await starts(true),[serverStart-1500,serverStart+2200]);
});

test('calibrated, missing and stale server calibration keep a fixed GO across small wall corrections', async () => {
 const {source,admit,go,isDuelStartRecoverable}=await mapDuelClockSteps();
 const server=1800000000000, mono=1000, wall=server-30000;
 const serverStart=server+10000;
 const matching={accountId:'u',duelId:'d',sample:estimateDuelClock(mono,mono,server)};
 const stale={...matching,sample:estimateDuelClock(0,0,server-60001)};
 for(const distance of [50,60,100]){
  for(const [sample,expected] of [[matching,11000],[null,41000],[{...matching,duelId:'other'},41000],[stale,41000]]){
   const initialMono=sample===stale?60001:mono;
   const projected=admit(sample,{id:'u'},{id:'d'},serverStart,initialMono,wall,duelMonotonicDeadline);
   const deadline=sample===stale?100001:expected;
   assert.equal(projected.deadline,deadline);
   assert.equal(projected.measurementStartedAt,wall+(deadline-initialMono));
   const overlay={monotonicDeadline:deadline,clockEpochOffsetMs:wall-initialMono,lobby:{id:'d'}};
   for(const delay of [0,250,9999,10000]){
    for(const unconfirmed of [false,true])for(const drift of [-251,-250,0,250,251]){
     let result=null,restored=null;
     const handoffMono=deadline+delay, handoffWall=wall+(handoffMono-initialMono)+drift;
     const ok=go(overlay,{now:()=>handoffWall},{now:()=>handoffMono},duelClockDiscontinuous,isDuelStartRecoverable,v=>{result=v},v=>{restored=v},()=>{},()=>{},{duelId:'d',startsAt:serverStart,targetDistanceM:distance},unconfirmed);
     const accepted=!unconfirmed&&delay<10000&&Math.abs(drift)<=250;
     assert.equal(ok,accepted);
     if(accepted){
      assert.equal(result.startedAt,serverStart);
      assert.equal(result.targetDistanceM,distance);
      assert.equal(result.measurementStartedAt-result.clockEpochOffsetMs,deadline);
      assert.equal(handoffWall-result.measurementStartedAt,delay);
     }else{
      assert.equal(result.status,'idle');
      assert.deepEqual(restored,{id:'d'});
     }
    }
   }
  }
 }
 assert.match(source,/monotonicDeadline: monoNow \+ ARCADE_COUNTDOWN_SECONDS \* 1000, clockEpochOffsetMs: wallNow - monoNow/);
 assert.ok(source.includes('monotonicDeadline={matchOverlay.monotonicDeadline}'));
});

test('retired lobby calibration cannot dispatch an RPC queued before cancellation', async () => {
 const controller = new AbortController();
 let calls = 0;
 const pending = requestDuelClock(async () => { calls++; return {data:123,error:null}; },controller.signal);
 controller.abort();
 assert.equal(await pending,null);
 assert.equal(calls,0);
});

test('clock deadline rejects pre-aborted lobbies without dispatch', async () => {
 const controller = new AbortController();
 controller.abort();
 let calls = 0;
 assert.equal(await requestDuelClock(async () => { calls++; return {data:123,error:null}; },controller.signal),null);
 assert.equal(calls,0);
});

test('late clock responses cannot survive timeout or lobby retirement', async () => {
 for (const outcome of ['timeout','retired']) {
  const controller = new AbortController();
  let child, release;
  const pending = requestDuelClock(signal => {
   child = signal;
   return new Promise(resolve => { release = resolve; });
  },controller.signal,outcome === 'timeout' ? 5 : 1000);
  await Promise.resolve();
  assert.ok(child);
  if (outcome === 'retired') controller.abort();
  assert.equal(await pending,null);
  assert.equal(child.aborted,true);
  release({data:1800000000000,error:null});
  await new Promise(resolve => setImmediate(resolve));
 }
});

test('retirement after RPC resolution still discards the sample', async () => {
 const controller = new AbortController();
 const result = await requestDuelClock(async () => {
  queueMicrotask(() => controller.abort());
  return {data:123,error:null};
 },controller.signal);
 assert.equal(result,null);
});
