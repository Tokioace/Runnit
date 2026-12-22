import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {duelStartWindowFor} from '../src/lib/duelStartLatch.ts';
import {mergeDuelReadiness} from '../src/lib/duelReadiness.ts';
import {isSprintDistance} from '../src/lib/sprintDistance.ts';
const lobby=readFileSync(new URL('../src/components/race/ReadyLobby.tsx',import.meta.url),'utf8');
const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
test('missed start is shown in the existing lobby status and disables readiness regardless of previous flags',()=>{
 assert.match(lobby,/startMissed = false/);
 assert.match(lobby,/startMissed\s*\? 'RENNSTART VERPASST\. DUELL ABBRECHEN UND EIN NEUES RENNEN STARTEN\.'/);
 assert.match(lobby,/disabled=\{startMissed \|\| mineReady \|\| readyBusy \|\| confirmAbort \|\| aborting \|\| !!props\.readyHold\}/);
 assert.match(lobby,/startMissed \? 'START VERPASST' : readyBusy \?/);
 assert.match(lobby,/readyError && !startMissed &&/);
});
test('a missed server start does not trigger new sensor permission, audio or Ready requests',()=>{
 const a=map.indexOf('<ReadyLobby'),b=map.indexOf('<RaceCountdown',a);
 assert.ok(a>=0&&b>a);
 const block=map.slice(a,b);
 assert.match(block,/startMissed=\{matchedDuel.startAt !== null && !matchedDuel.awaitingSprintSupport\}/);
 const handler=block.slice(block.indexOf('onReady={() => {'),block.indexOf('onSoundToggle='));
 const guard=handler.indexOf('if (matchedDuel.startAt !== null) return;');
 assert.ok(guard>=0);
 for(const marker of ['unlockRaceAudio()','requestDuelMotionPermission()','confirmMatchReady()'])
  assert.ok(handler.indexOf(marker)>guard,marker);
});

test('unconfirmed 60 m distinguishes a scheduled start from a missed start, even without further reads',()=>{
 const begin=map.indexOf('const pending = readPendingFinish(authUser.id, row.id);');
 const end=map.indexOf('    setMatchedDuel(previous => mergeDuelReadiness(previous, {\n      id:',begin);
 assert.ok(begin>=0 && end>begin);
 const recover=map.slice(begin,end).trim().slice(0,-1);
 const prune=map.split('const pruneExpired = () => {')[1].split('// Let an in-flight cancellation')[0];
 const missed=new Function('matchedDuel','return '+map.match(/startMissed=\{([^}]+)\}/)[1]);
 const serverStart=1700000000000;
 const row={id:'d',host_user_id:'a',challenger_user_id:'b',target_distance_m:60,host_ready:true,challenger_ready:true};
 let lobby=null,mono=1000,wall=serverStart-3000,pending=null,finish;
 const bindings={
  row,serverStart,startAt:new Date(serverStart).toISOString(),targetDistanceM:60,authUser:{id:'a'},key:'d:'+serverStart,
  performance:{now:()=>mono},Date:{now:()=>wall},lobbyClockRef:{current:null},
  matchStartHandledRef:{current:null},latestFinishPayloadRef:{current:null},readPendingFinish:()=>pending,
  startWindow:duelStartWindowFor(),mergeDuelReadiness,isSprintDistance,legacySprint60:m=>m===60,
  setMatchedDuel:update=>{lobby=typeof update==='function'?update(lobby):update;},
  setRace:race=>{assert.equal(race.status,'finished');finish=race;},
  setMatchOverlay:value=>assert.equal(value,null),setFinishSubmissionError:value=>assert.equal(value.unconfirmed,true),
 };
 const run=code=>new Function(...Object.keys(bindings),code)(...Object.values(bindings));
 run(recover);
 assert.equal(missed(lobby),false);
 mono+=12999;
 wall+=12999;
 run(prune);
 assert.equal(missed(lobby),false);
 mono++;
 wall++;
 run(prune);
 assert.equal(missed(lobby),true);
 // A fresh support confirmation plus a local clock rollback used to
 // restart this expired slot even though the lobby said it was missed.
 wall=serverStart-2000;
 bindings.legacySprint60=()=>false;
 run(recover);
 assert.equal(missed(lobby),true);
 lobby=null;
 wall=serverStart+20000;
 run(recover);
 assert.equal(missed(lobby),true);
 assert.equal(finish,undefined);
 pending={userId:'a',duelId:row.id,targetDistanceM:60,startedAt:serverStart,timeMs:9300};
 run(recover);
 assert.equal(lobby,null);
 assert.equal(bindings.latestFinishPayloadRef.current,pending);
 assert.equal(finish.endedAt,serverStart+pending.timeMs);
});
test('missed-start lobby retains the explicit server-confirmed abort and return-to-map actions',()=>{
 assert.match(lobby,/DUELL FÜR BEIDE ABBRECHEN/);
 assert.match(lobby,/onClick=\{\(\) => \{ void confirmExit\(\); \}\}/);
 assert.match(lobby,/await onAbort\(\);/);
 assert.match(lobby,/onClick=\{onBack\}/);
 assert.match(map,/onAbort=\{\(\) => confirmAbortMatchedDuel\(matchedDuel.id\)\}/);
 assert.match(map,/setMatchedDuel\(matchOverlay.lobby \?\? null\);/);
});

test('abort confirmation locks competing lobby actions until cancelled or resolved',()=>{
 assert.match(lobby,/disabled=\{startMissed \|\| mineReady \|\| readyBusy \|\| confirmAbort \|\| aborting \|\| !!props\.readyHold\}/);
 assert.match(lobby,/disabled=\{confirmAbort \|\| aborting\} onClick=\{onBack\}/);
 const ready=lobby.slice(lobby.indexOf('const onReady ='),lobby.indexOf('const onBack ='));
 const back=lobby.slice(lobby.indexOf('const onBack ='),lobby.indexOf('  return (',lobby.indexOf('const onBack =')));
 assert.match(ready,/confirmAbort \|\| abortPendingRef.current\) return;[\s\S]*requestReady\(\);/);
 assert.match(back,/confirmAbort \|\| abortPendingRef.current\) return;[\s\S]*returnToMap\(\);/);
 assert.match(lobby,/abortPendingRef.current \|\| readyBusy\) return;/);
 assert.match(lobby,/disabled=\{aborting \|\| readyBusy\} onClick=\{\(\) => \{ void confirmExit\(\); \}\}/);
 assert.match(lobby,/disabled=\{aborting\} onClick=\{\(\) => setConfirmAbort\(false\)\}/);
});
