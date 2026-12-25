import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isSprintDistance } from '../src/lib/sprintDistance.ts';
import { createDuelWriteGate } from '../src/lib/duelWriteGate.ts';
import { parsePendingFinish } from '../src/lib/pendingDuelFinish.ts';

const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
const runner = '00000000-0000-4000-8000-000000000011';
const id = '00000000-0000-4000-8000-000000000012';
const lobby = { id, hostUserId:runner, challengerUserId:'rival', startAt:null, targetDistanceM:75 };
function section(from, to) {
  const start = source.indexOf(from), end = source.indexOf(to, start);
  assert.ok(start >= 0 && end > start);
  return source.slice(start, end);
}
function run(code, bindings) {
  return new Function('legacySprint60', ...Object.keys(bindings), code)(meters=>bindings.legacy && meters===60,...Object.values(bindings));
}

test('recovered 75 m lobby blocks the Ready gesture before audio, motion or network in both builds', () => {
  const controls = section('const archivedLobby =', 'const gpsSignal =');
  const handler = section('onReady={() => {', 'onSoundToggle=');
  for (const legacy of [false,true]) for (const street of (legacy?[false]:[false,true])) for (const targetDistanceM of [50, 60, 75, 100]) {
    const calls = [];
    const readyHandler = handler.slice('onReady={'.length, handler.lastIndexOf('}'));
    const hold = run(controls + '(' + readyHandler + ')(); return readyHold;', {
      legacy, street, ownReady:false, readyRequestError:null, matchedDuel:{...lobby, targetDistanceM}, isSprintDistance, sessionChecking:false,
      sessionProblem:false, insecureContext:false, unsupported:false, locating:false, locationError:null,
      gpsProblem:null, displayedGps:{issue:'ready'}, retrySession:{current:false}, document:{hidden:false},
      raceSoundEnabled:true, unlockRaceAudio:()=>calls.push('audio'),
      requestDuelMotionPermission:()=>calls.push('motion'), confirmMatchReady:()=>calls.push('ready'),
    });
    const blocked = targetDistanceM === 75 || legacy && targetDistanceM === 60;
    assert.equal(Boolean(hold), blocked);
    assert.deepEqual(calls, blocked ? [] : ['audio','motion','ready']);
  }
});

test('missing 60 m confirmation never tells a returning participant to abort a scheduled duel', () => {
  const code = section('const archivedLobby =', 'const gpsSignal =');
  for (const ownReady of [false,true]) {
    const [hold,hint] = run(code + 'return [readyHold, readyHint];', {
      legacy:true, street:true, ownReady, readyRequestError:null,
      matchedDuel:{...lobby,targetDistanceM:60,hostReady:ownReady,startAt:ownReady?Date.now()+9000:null},
      isSprintDistance, gpsProblem:null, displayedGps:{issue:'ready'},
    });
    assert.match(hold,/nicht bestätigt/i);
    assert.match(hint,/60 m.*Server/i);
    assert.doesNotMatch(hint,/abbrechen|verpasst|50 m|100 m/i);
  }
});

test('the cancel reason remains neutral after an earlier Ready on either client', () => {
  for (const street of [false, true]) {
    const message = run(section('const archivedLobby =', 'const gpsSignal =') +
      'return street ? readyHint : readyError;', {
      street, ownReady:true, readyRequestError:null, matchedDuel:{...lobby,hostReady:true}, isSprintDistance,
      gpsProblem:null, displayedGps:{issue:'ready'},
    });
    assert.match(message, /Duell abbrechen/);
    assert.doesNotMatch(message, /Archiv|75/i);
  }
});

test('direct Ready is also blocked while a user-confirmed abort can still retire the restored duel', async () => {
  const calls = [];
  const actions = stripTypeScriptTypes(section('const confirmAbortMatchedDuel =', '// Joining and starting races'));
  const { confirmMatchReady, confirmAbortMatchedDuel } = run(actions + 'return {confirmMatchReady, confirmAbortMatchedDuel};', {
    matchedDuel:lobby, authUser:{id:runner}, readyBusy:false, isSprintDistance,
    finishAccountRef:{current:runner}, activeDuelIdRef:{current:id}, endedDuelIdsRef:{current:new Set()},
    completedDuelIdsRef:{current:new Set()}, duelWriteGate:{current:createDuelWriteGate()}, supabase:{},
    setReadyBusy:()=>{}, setReadyError:()=>{}, clearReadyRequest:()=>{},
    requestDuelAccess:async user=>{
      calls.push(['access',user.id]);
      return {signal:new AbortController().signal,preview:true};
    },
    readyForDuel:async (_, duelId)=>{ calls.push(['ready', duelId]); return {error:true}; },
    requestMatchRecoveryRef:{current:null},
    abortMatchedDuel:async (_, duelId,access)=>{ calls.push(['abort',duelId,access.preview]); return {id:duelId,status:'abandoned'}; },
    clearAbortedDuel:(...args)=>calls.push(['retire',...args]),
  });
  await confirmMatchReady();
  assert.deepEqual(calls, []);
  await confirmAbortMatchedDuel(id);
  assert.deepEqual(calls, [['access',runner], ['abort',id,true], ['retire',id,false]]);
});

test('a confirmed legacy start with a pending finish restores its original 75 m and time before countdown checks', () => {
  const startedAt = 1700000000000;
  const pending = parsePendingFinish({userId:runner, duelId:id, startedAt, timeMs:9123, targetDistanceM:75},
    runner, id, startedAt + 12000);
  assert.ok(pending);
  const latestFinishPayloadRef = {current:null};
  let race;
  run(section('const pending = readPendingFinish(authUser.id, row.id);', 'const calibration ='), {
    row:{id}, authUser:{id:runner}, readPendingFinish:()=>pending, serverStart:startedAt, targetDistanceM:75,
    latestFinishPayloadRef, matchStartHandledRef:{current:null}, key:id + ':' + startedAt,
    setMatchedDuel:()=>{}, setMatchOverlay:()=>{}, setFinishSubmissionError:()=>{}, setRace:value=>{ race=value; },
  });
  assert.equal(latestFinishPayloadRef.current, pending);
  assert.deepEqual(race, {status:'finished', duelId:id, startedAt, endedAt:startedAt + 9123, targetDistanceM:75});
});
