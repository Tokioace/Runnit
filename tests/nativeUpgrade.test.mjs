import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { isNativeAuthRuntime } from '../src/lib/authRedirect.ts';
import { nativeAuthStorageForWindow } from '../src/lib/nativeAuthStorage.ts';
import { createAuthSessionLifetime } from '../src/lib/authSessionLifetime.ts';
import { pruneRaceRecoveryStorage, readPendingFinish } from '../src/lib/pendingDuelFinish.ts';
import { readActiveDuelId } from '../src/lib/activeDuelStorage.ts';
import { decodeCompleteStatisticsSnapshot } from '../src/db/readCompleteRunnerStatistics.ts';
import { calculateStatsOverview } from '../src/lib/statsDashboard.ts';
import { assertLeaderboardRows, currentLeaderboardSnapshot } from '../src/lib/leaderboardSnapshot.ts';
import { SPRINT_DISTANCES, RECORDED_DISTANCES } from '../src/lib/sprintDistance.ts';

// Frozen storage contracts from 1.0 (951), 42b5e79a. Do not seed via the new
// app's writers. Only the bridge and server data are synthetic, no device I/O.
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const owner = id(1), other = id(2), duel = id(3), ghost = id(4), pending = id(5);
const key = 'sb-upgrade-auth-token';
const authKeys=[key,key+'-code-verifier',key+'-user'];
const created_at = '2026-11-18T10:00:00Z';
const asOf = new Date('2026-11-19T10:00:00Z');

function session(userId, sessionId) {
  const claims = Buffer.from(JSON.stringify({ sub: userId, session_id: sessionId })).toString('base64url');
  return JSON.stringify({
    user: { id: userId }, access_token: `synthetic.${claims}.invalid`,
    refresh_token: 'synthetic', expires_at: Math.floor(Date.now() / 1000) + 3600,
  });
}

function install(t) {
  const existing = session(owner, id(6));
  const vault = new Map([[key, existing]]);
  const finish = { userId: owner, duelId: pending, startedAt: Date.now() - 30000,
    timeMs: 12900, targetDistanceM: 75, metrics: { distanceM: 75.5, stepsCount: 50, stepLengthAvgM: 1.51 } };
  const saved = new Map([
    ['runnit:active-duel:v1:' + owner, pending],
    ['runnit:pending-finish:v1:' + owner, JSON.stringify(finish)],
    ['runnit:music-enabled', '0'], ['runnit:music-volume-v2', '0.25'], ['runnit:sfx-volume', '0.5'],
  ]);
  const local = new Map(saved);
  const tab = new Map([['runnit:tab', 'profile']]);
  // Neither stale WebView copy may win over the existing Keychain entry.
  for(const area of [local,tab]){
    area.set(key, session(other, id(7)));
    area.set(key+'-code-verifier', 'synthetic-code');
    area.set(key+'-user', 'synthetic-user');
  }
  const sessionStorage = {
    get length() { return tab.size; },
    key: i => [...tab.keys()][i] ?? null,
    removeItem: k => tab.delete(k),
  };
  const localStorage = {
    get length() { return local.size; },
    key: i => [...local.keys()][i] ?? null,
    getItem: k => local.get(k) ?? null,
    removeItem: k => local.delete(k),
    setItem: (k, v) => local.set(k, v),
  };
  const Capacitor = {
    async nativePromise(plugin, method, { key: k, value }) {
      assert.equal(plugin, 'RunnitSessionVault');
      assert.equal(k, key);
      if (method === 'readSession') return { value: vault.get(k) ?? null };
      if (method === 'writeSession') return void vault.set(k, value);
      if (method === 'removeSession') return void vault.delete(k);
      assert.fail('Unexpected vault call');
    },
  };
  let requests = 0;
  t.after(() => {
    delete globalThis.window;
    assert.equal(requests, 0, 'Offline restore attempted a network request');
  });
  async function boot() {
    globalThis.window = { location: { href: 'capacitor://localhost/' }, localStorage, sessionStorage, Capacitor };
    assert.ok(isNativeAuthRuntime());
    const storage = nativeAuthStorageForWindow();
    pruneRaceRecoveryStorage();
    // Exercise the SDK's default project key and persisted-session decoder.
    const client = createClient('https://upgrade.invalid', 'synthetic', {
      auth: { storage, persistSession: true, detectSessionInUrl: false, autoRefreshToken: false },
      global: { fetch: async () => { requests++; return new Response(null, { status: 403 }); } },
    });
    const { data, error } = await client.auth.getSession();
    assert.equal(error, null);
    assert.deepEqual(local, saved);
    assert.deepEqual([...tab], [['runnit:tab','profile']]);
    return { storage, session: data.session };
  }
  return { boot, vault, finish, existing };
}

test('native startup purges only SDK keys without reading them despite individual storage failures',async t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'window');
  t.after(()=>{
    if(original)Object.defineProperty(globalThis,'window',original);
    else delete globalThis.window;
  });
  const stale=[...authKeys,'sb-former-auth-token','sb-former-auth-token-user','sb-former-auth-token-code-verifier'];
  const unrelated=[key+'-backup',key+'-user-code-verifier','runnit:music-volume-v2'];
  for(const blocked of ['localStorage','sessionStorage',null]){
    const reads=[];
    const areas=['localStorage','sessionStorage'];
    const retained=new Map(areas.map(name=>[name,new Set([...stale,...unrelated])]));
    const stored=session(owner,id(6));
    const win={Capacitor:{async nativePromise(plugin,method,options){
      assert.deepEqual([plugin,method,options],['RunnitSessionVault','readSession',{key}]);
      return {value:stored};
    }}};
    for(const name of areas)Object.defineProperty(win,name,{get(){
      if(name===blocked)throw new Error('Storage unavailable');
      const keys=retained.get(name);
      return {
        get length(){return keys.size},
        key:i=>[...keys][i]??null,
        getItem:k=>{reads.push(k);return null},
        removeItem:k=>{
          if(!blocked&&name==='localStorage'&&k===key+'-code-verifier')throw new Error('Blocked removal');
          keys.delete(k);
        },
      };
    }});
    globalThis.window=win;
    const adapter=nativeAuthStorageForWindow();
    for(const name of areas){
      const expected=name===blocked?stale:!blocked&&name==='localStorage'?[key+'-code-verifier']:[];
      assert.deepEqual(retained.get(name),new Set([...expected,...unrelated]));
    }
    assert.equal(await adapter.getItem(key),stored);
    assert.deepEqual(reads,[]);
  }
});

test('951 vault survives upgrade and restart, pending 75 m finish follows only its owner', async t => {
  const { boot, vault, finish, existing } = install(t);
  const lifetime = createAuthSessionLifetime();
  t.after(() => lifetime.close());
  const first = await boot();
  assert.equal(first.session.user.id, owner);
  const signal = lifetime.update(first.session);
  assert.equal(signal.aborted, false);
  const restart = await boot();
  assert.equal(lifetime.update(restart.session), signal);
  assert.equal(vault.get(key), existing);
  assert.equal(readActiveDuelId(restart.session.user.id), pending);
  assert.deepEqual(readPendingFinish(owner, pending), finish);

  await restart.storage.removeItem(key);
  const loggedOut = await boot();
  assert.equal(loggedOut.session, null);
  lifetime.update(loggedOut.session);
  assert.equal(signal.aborted, true);
  await loggedOut.storage.setItem(key, session(other, id(8)));
  const switched = await boot();
  assert.equal(switched.session.user.id, other);
  assert.equal(readActiveDuelId(switched.session.user.id), null);
  assert.equal(readPendingFinish(switched.session.user.id, pending), null);
  await switched.storage.setItem(key, existing);
  assert.deepEqual(readPendingFinish((await boot()).session.user.id, pending), finish);
});

test('951 duel and private Ghost keep 75 m IDs, records and outcome across account changes', async t => {
  const { boot, existing } = install(t);
  const snapshot = {
    ownerId: owner, archive: [],
    duels: [{ duel_id: duel, user_id: owner, created_at, time_ms: 11500, distance_m: 75.5, steps_count: 40 }],
    metadata: [{ id: duel, status: 'completed', target_distance_m: 75, host_user_id: owner, challenger_user_id: other, created_at }],
    pairs: [{ duel_id: duel, results: [{ user_id: owner, time_ms: 11500 }, { user_id: other, time_ms: 12300 }] }],
    ghosts: [{ id: ghost, user_id: owner, created_at, target_distance_m: 75, run_state: 'finished',
      elapsed_ms: 11000, observed_distance_m: 76, steps_count: 42 }],
  };
  const board = { key: owner + ':times:75', rows: [
    { rank_position: 1, user_id: owner, username: 'A', races_count: 1, wins_count: 1, metric_value: 11500 },
    { rank_position: 2, user_id: other, username: 'B', races_count: 1, wins_count: 0, metric_value: 12300 },
  ] };
  const decode = userId => decodeCompleteStatisticsSnapshot(snapshot, userId, false, asOf);
  function check(userId) {
    const { races, ghostSessions } = decode(userId);
    assert.deepEqual(races.map(r => [r.id, r.distanceM, r.timeMs, r.outcome]), [[duel, 75, 11500, 'won']]);
    assert.deepEqual(ghostSessions.map(g => g.id), [ghost]);
    const stats = calculateStatsOverview(races, ghostSessions, asOf);
    assert.deepEqual(stats.bestTimes, { 50: null, 60: null, 75: 11500, 100: null });
    assert.deepEqual(stats.ghostBestTimes, { 50: null, 60: null, 75: 11000, 100: null });
    assert.equal(stats.totalRecordedDistanceM, 151.5);
    const ranking = currentLeaderboardSnapshot(board, userId + ':times:75');
    assertLeaderboardRows(ranking.rows, 100);
    assert.equal(ranking.rows[0].metric_value, stats.bestTimes[75]);
    assert.equal(currentLeaderboardSnapshot(board, userId + ':times:60'), null);
    return stats;
  }
  assert.deepEqual(SPRINT_DISTANCES, [50, 60, 100]);
  assert.ok(RECORDED_DISTANCES.includes(75));
  const first = await boot();
  const baseline = check(first.session.user.id);
  await first.storage.setItem(key, session(other, id(9)));
  const switched = await boot();
  assert.throws(() => decode(switched.session.user.id), /account not confirmed/);
  assert.equal(currentLeaderboardSnapshot(board, switched.session.user.id + ':times:75'), null);
  await switched.storage.setItem(key, existing);
  assert.deepEqual(check((await boot()).session.user.id), baseline);
});

test('late native bridge recovers the 951 vault on the same storage adapter without volatile writes',async t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'window');
  t.after(()=>{
    if(original)Object.defineProperty(globalThis,'window',original);
    else delete globalThis.window;
  });
  const existing=session(owner,id(6));
  const reads=[];
  const win={location:{href:'capacitor://localhost/profile'}};
  globalThis.window=win;
  const storage=nativeAuthStorageForWindow();
  const unavailable=/Native session storage unavailable/;
  await assert.rejects(storage.getItem(key),unavailable);
  await assert.rejects(storage.setItem(key,'do-not-cache'),unavailable);
  await assert.rejects(storage.removeItem(key),unavailable);
  win.Capacitor={};
  await assert.rejects(storage.getItem(key),unavailable);
  win.Capacitor={async nativePromise(plugin,method,options){
    reads.push([plugin,method,options.key,this===win.Capacitor]);
    return {value:existing};
  }};
  assert.equal(await storage.getItem(key),existing);
  assert.deepEqual(reads,[['RunnitSessionVault','readSession',key,true]]);
  delete win.Capacitor;
  await assert.rejects(storage.getItem(key),unavailable);
});
