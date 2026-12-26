import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DuelMotionCapture } from '../src/lib/duelMotionEvidence.ts';
import { ghostRhythmDiagnostic, summarizeCapturedRhythm, isLocalRhythmDiagnostic } from '../src/lib/rhythmRaceDiagnostic.ts';
import { replayRhythmPrefix } from '../src/lib/rhythmStream.ts';

const trace=(start=0,length=481)=>Array.from({length},(_,i)=>{
 const t=i/60,ax=6+5*Math.sin(2*Math.PI*1.5*t);
 return {timestampMs:start+Math.round(t*1000),ax,ay:0,az:0,accelerationMagnitudeMps2:ax};
});
const raw=xs=>xs.map(s=>({t_ms:s.timestampMs,ax:s.ax,ay:s.ay,az:s.az,magnitude:s.accelerationMagnitudeMps2,steps:999}));
test('same retained vectors and finish prefix produce identical Ghost and Duel aggregates',()=>{
 const xs=trace(),finish=6123,start=1700000000000;
 const ghost=ghostRhythmDiagnostic(raw(xs),finish,null,false,0);
 const c=new DuelMotionCapture(start);
 xs.forEach(s=>assert.equal(c.push({...s,timestampMs:start+s.timestampMs}),true));
 const read=c.rhythmDiagnosticReader(start+finish,0),duel=read();
 assert.deepEqual(duel,ghost);
 assert.equal(duel.candidateCount,replayRhythmPrefix(xs,0,finish).candidateEvents.length);
 assert.equal(duel.sampleCount,xs.filter(s=>s.timestampMs<=finish).length);
 assert.ok(isLocalRhythmDiagnostic(duel));
 assert.equal(duel.status,'observed-prefix');
 assert.equal(duel.harmonicCandidateCount,0);
 assert.ok(duel.minFrequencyHz>1&&duel.maxFrequencyHz<2);
 assert.doesNotMatch(JSON.stringify(duel),/timestampMs|candidateEvents|motionWindows|accelerationMagnitude|latitude|userId/);
 assert.equal(read(),duel);
});
test('retained terminal reader is independent of later pushes and capture interruptions',()=>{
 const c=new DuelMotionCapture(0),xs=trace();
 xs.slice(0,361).forEach(s=>c.push(s));
 const read=c.rhythmDiagnosticReader(6000,0);
 c.resumeAfter(6100);
 xs.filter(s=>s.timestampMs>6100).forEach(s=>c.push(s));
 assert.deepEqual(read(),ghostRhythmDiagnostic(raw(xs.slice(0,361)),6000,null,false,0));
 const interrupted=c.rhythmDiagnosticReader(8000,1)();
 assert.equal(interrupted.reason,'interrupted');assert.equal(interrupted.candidateCount,null);
 assert.ok(isLocalRhythmDiagnostic(interrupted));
});
test('missing, truncated, interrupted, malformed and high-rate captures fail closed',()=>{
 const xs=trace(),d=raw(xs);
 const unavailable=[
  ghostRhythmDiagnostic([],null,null,false,0),
  ghostRhythmDiagnostic(d,null,9000,false,0),
  ghostRhythmDiagnostic(d,5000,4500,false,1),
  ghostRhythmDiagnostic(d,5000,null,true,1),
  ghostRhythmDiagnostic([{...d[0],ax:NaN},...d.slice(1)],null,null,false,0),
  summarizeCapturedRhythm(xs.map(({ax,ay,az,...s})=>s),0,8000,false,false,0),
  summarizeCapturedRhythm(xs,0,-1,false,false,0),
  summarizeCapturedRhythm(Array.from({length:1201},(_,i)=>({...xs[0],timestampMs:i/100})),0,12,false,false,0),
 ];
 for(const r of unavailable){assert.equal(r.status,'unavailable');assert.equal(r.candidateCount,null);assert.ok(isLocalRhythmDiagnostic(r));}
 assert.equal(ghostRhythmDiagnostic(d,5000,7000,false,0).status,'observed-prefix');
 const partial=ghostRhythmDiagnostic(d.filter(s=>s.t_ms<3000||s.t_ms>4000),null,null,false,1);
 assert.equal(partial.status,'partial');assert.ok(partial.gapCount>=1);assert.ok(isLocalRhythmDiagnostic(partial));
});
test('aggregate validator rejects private fields, impossible counts and wrong origin',()=>{
 const r=ghostRhythmDiagnostic(raw(trace()),null,null,false,0);
 assert.ok(isLocalRhythmDiagnostic(r));
 for(const bad of [{...r,ax:0},{...r,timeOrigin:'native_arm'},{...r,candidateCount:-1},{...r,harmonicCandidateCount:r.candidateCount+1},{...r,sampleCount:0},{...r,minFrequencyHz:5},{...r,status:'partial'},{...r,diagnosticOnly:false},null,{}])assert.equal(isLocalRhythmDiagnostic(bad),false);
 const still=ghostRhythmDiagnostic(raw(trace().map(s=>({...s,ax:0,accelerationMagnitudeMps2:0}))),null,null,false,0);
 assert.equal(still.candidateCount,0);assert.equal(still.minFrequencyHz,null);assert.ok(isLocalRhythmDiagnostic(still));
});
test('manual share is the only computation boundary and payload remains aggregate-only',()=>{
 const src=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const ghost=src('src/screens/GhostRunScreen.tsx'),map=src('src/screens/MapScreen.tsx'),duel=src('src/components/race/DuelFinishScreen.tsx');
 const action=ghost.slice(ghost.indexOf('const exportJson ='),ghost.indexOf('const reset ='));
 assert.match(action,/rhythm_diagnostic: ghostRhythmDiagnostic\(/);
 assert.doesNotMatch(ghost.slice(ghost.indexOf('const stopRun ='),ghost.indexOf('const stopAtDurationLimit =')),/ghostRhythmDiagnostic/);
 assert.match(map,/rhythmDiagnosticReader=\{race.rhythmDiagnosticReader\}/);
 const block=map.slice(map.indexOf('onFinish={(endedAt, metrics, referenceReport, rhythmDiagnosticReader) => {'),map.indexOf('<DuelFinishScreen'));
 assert.doesNotMatch(block.slice(block.indexOf('const payload: PendingFinish')),/rhythmDiagnosticReader|rhythm_diagnostic/);
 const share=duel.slice(duel.indexOf('const exportJson ='),duel.indexOf('const retrySubmission ='));
 assert.match(share,/rhythm_diagnostic: rhythmDiagnosticReader\(\)/);
 assert.doesNotMatch(share,/supabase|localStorage|sessionStorage/);
});
test('stopped Ghost counts late Web GO acquisition once alongside internal gaps',()=>{
 const rows=raw(trace(251));
 const late=ghostRhythmDiagnostic(rows,null,null,false,0);
 assert.equal(late.status,'partial');assert.equal(late.gapCount,1);
 assert.equal(late.sampleCount,rows.length);
 assert.ok(isLocalRhythmDiagnostic(late));
 assert.deepEqual(ghostRhythmDiagnostic(rows,null,null,false,1),late);
 const gap=rows.filter(s=>s.t_ms<2200||s.t_ms>3200);
 for(const reported of [0,1,2]){
  const both=ghostRhythmDiagnostic(gap,null,null,false,reported);
  assert.equal(both.gapCount,2);assert.equal(both.status,'partial');
 }
 assert.equal(ghostRhythmDiagnostic(raw(trace(250)),null,null,false,0).status,'observed-prefix');
 for(const t_ms of [-1,NaN,null,'251']){
  const broken=ghostRhythmDiagnostic([{...rows[0],t_ms},...rows.slice(1)],null,null,false,0);
  assert.equal(broken.status,'unavailable');assert.equal(broken.gapCount,null);
 }
});
