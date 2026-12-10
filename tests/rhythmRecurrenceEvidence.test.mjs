import test from 'node:test';
import assert from 'node:assert/strict';
import { replayRhythmPrefix, RhythmStream } from '../src/lib/rhythmStream.ts';
import { analyzeRhythmWindow } from '../src/lib/rhythmWindow.ts';
const mode='adaptive-activity-v1';
const samples=(seconds,f)=>Array.from({length:Math.round(seconds*60)},(_,i)=>{
 const timestampMs=Math.round(i*1000/60),ax=f(timestampMs/1000);
 return {timestampMs,ax,ay:0,az:0,accelerationMagnitudeMps2:Math.abs(ax)};
});
const slow=t=>t%1.1<.18?7:0;
const fast=t=>5+3*Math.sin(2*Math.PI*2.8*t);
test('adaptive recurrence evidence is attached to actual group and candidates',()=>{
 const xs=samples(8,slow),seen=[],rejected=[];
 const a=replayRhythmPrefix(xs,0,xs.at(-1).timestampMs,r=>rejected.push(r),d=>seen.push(d),mode);
 assert.ok(a.candidateEvents.length>0);
 for(const e of a.candidateEvents){
  assert.ok(e.recurrence);
  const r=e.recurrence;
  assert.ok(r.islandCount>=3);
  assert.ok(r.minCenterIntervalMs>=650&&r.maxCenterIntervalMs<=1700);
  assert.ok(r.minCenterIntervalMs<=r.meanCenterIntervalMs&&r.meanCenterIntervalMs<=r.maxCenterIntervalMs);
  assert.ok(seen.some(d=>d.adaptive&&d.reason==='accepted'&&d.availableAtOffsetMs===e.availableAtOffsetMs&&
   Math.round(d.startMs)<=e.offsetMs&&Math.round(d.endMs)>=e.offsetMs&&
   JSON.stringify(d.recurrence)===JSON.stringify(r)));
 }
 assert.ok(rejected.every(e=>e.recurrence));
});
test('recurrence provenance never attaches to duration-eligible V8 groups',()=>{
 const xs=samples(6,fast),seen=[];
 const a=analyzeRhythmWindow(xs,d=>seen.push(d),mode);
 assert.deepEqual(a,analyzeRhythmWindow(xs));
 assert.ok(a.length>0);
 assert.ok(seen.every(d=>!d.recurrence));
 const b=replayRhythmPrefix(xs,0,xs.at(-1).timestampMs);
 assert.ok(b.candidateEvents.every(e=>!e.recurrence));
});
test('snapshot copies nested recurrence evidence; observer is optional',()=>{
 const xs=samples(8,slow),stream=new RhythmStream(0,undefined,undefined,mode);
 for(const s of xs)stream.push(s);
 const a=stream.finishAt(xs.at(-1).timestampMs);
 assert.ok(a.candidateEvents.length>0);
 const old=a.candidateEvents[0].recurrence.islandCount;
 a.candidateEvents[0].recurrence.islandCount=999;
 assert.equal(stream.snapshot().candidateEvents[0].recurrence.islandCount,old);
});
