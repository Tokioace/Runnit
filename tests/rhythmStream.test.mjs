import test from 'node:test';
import assert from 'node:assert/strict';
import { RhythmStream, RHYTHM_CONFIRMATION_DELAY_MS, RHYTHM_UPDATE_MS, RHYTHM_STREAM_VERSION } from '../src/lib/rhythmStream.ts';
import { RHYTHM_MAX_SAMPLES, RHYTHM_WINDOW_MS } from '../src/lib/rhythmWindow.ts';

const trace=(seconds=12,kind='periodic',gap=null)=>Array.from({length:Math.round(60*seconds)},(_,i)=>{
  const t=i/60;
  const phase=2*Math.PI*(kind==='change'&&t>=6?9+3*(t-6):1.5*t);
  const a=kind==='still'?0.05*Math.sin(phase):kind==='impulse'?(Math.abs(t-6)<0.05?12:0.05):6+5*Math.sin(phase);
  return {timestampMs:Math.round(t*1000),ax:a,ay:0,az:0,accelerationMagnitudeMps2:Math.abs(a),steps:999};
}).filter(s=>!gap||s.timestampMs<=gap[0]||s.timestampMs>=gap[1]);
const run=(xs,start=0)=>{
  const s=new RhythmStream(start);
  xs.forEach(x=>assert.equal(s.push({...x,timestampMs:start+x.timestampMs}),true));
  return s.finishAt(start+(xs.at(-1)?.timestampMs??0));
};
const approx=(a,b)=>assert.ok(Math.abs(a-b)<=1,`${a} vs ${b}`);

// Original Python V8 RhythmStream artificial 12-second fixtures.
// NumPy arange and JS relative interpolation can differ by one rounded ms.
const fixtures={
  periodic:{peaks:[167,833,1500,2167,2833,3500,4167,4833,5500,6167,6833,7500,8167,8833,9500,10166,10833,11500],count:18,evals:20,gaps:0,windows:19,max:361,available:[3000,3500,4000,5000,5500,6000,7000,7500,8000,9000,9500,10000,11000,11500,11983,11983,11983,11983]},
  change:{peaks:[167,833,1500,2167,2833,3500,4167,4833,5483,6067,6417,6750,7083,7417,7750,8083,8417,8750,9083,9416,9750,10083,10416,10750,11083,11416,11750],count:27,evals:20,gaps:0,windows:19,max:361,available:[3000,3500,4000,5000,5500,6000,7000,7500,8000,9000,9000,9500,10000,10000,10500,11000,11000,11500,11983,11983,11983,11983,11983,11983,11983,11983,11983]},
  gap:{peaks:[167,833,1500,2167,2833,3500,4167,7500,8167,8833,9500,10167,10833,11500],count:14,evals:13,gaps:1,windows:11,max:301,available:[3000,3500,4000,5000,5000,5000,5000,10000,11000,11500,11983,11983,11983,11983]},
};
for(const [kind,want] of Object.entries(fixtures))test('Python V8 stream parity: '+kind,()=>{
  const xs=kind==='gap'?trace(12,'periodic',[5000,7000]):trace(12,kind);
  const r=run(xs);
  assert.equal(r.version,RHYTHM_STREAM_VERSION);
  assert.equal(r.candidateEvents.length,want.count);
  assert.equal(r.evaluations,want.evals);assert.equal(r.gapCount,want.gaps);
  assert.equal(r.motionWindows.length,want.windows);assert.equal(r.maxBufferSamples,want.max);
  r.candidateEvents.forEach((e,i)=>{
    approx(e.offsetMs,want.peaks[i]);
    assert.equal(e.availableAtOffsetMs,want.available[i]);
    assert.ok(e.offsetMs<=e.availableAtOffsetMs);
    if(i>0)assert.ok(e.offsetMs>r.candidateEvents[i-1].offsetMs);
  });
  assert.equal(r.sampleCount,xs.length);
  assert.equal(r.finishedAtOffsetMs,xs.at(-1).timestampMs);
  if(kind==='gap'){
    assert.ok(r.candidateEvents.every(e=>e.offsetMs<=5000||e.offsetMs>=7000));
    assert.ok(r.motionWindows.every(w=>w.endOffsetMs<=5000||w.startOffsetMs>=7000));
  }
  if(kind==='change'){
    const early=r.candidateEvents.filter(e=>e.offsetMs<4000).map(e=>e.frequencyHz);
    const late=r.candidateEvents.filter(e=>e.offsetMs>9000).map(e=>e.frequencyHz);
    assert.ok(Math.max(...early)<Math.min(...late));
  }
});
test('confirmed prefix stays immutable; delay schedule uses past samples only',()=>{
  const s=new RhythmStream(0),xs=trace();
  xs.slice(0,360).forEach(x=>s.push(x));
  const before=s.snapshot();
  assert.ok(before.candidateEvents.length>0);
  assert.ok(before.candidateEvents.every(e=>e.availableAtOffsetMs-e.offsetMs>=RHYTHM_CONFIRMATION_DELAY_MS));
  xs.slice(360).forEach(x=>s.push(x));
  const final=s.finishAt(xs.at(-1).timestampMs);
  assert.deepEqual(final.candidateEvents.slice(0,before.candidateEvents.length),before.candidateEvents);
  assert.deepEqual(final.motionWindows.slice(0,before.motionWindows.length),before.motionWindows);
  assert.equal(s.confirmedCandidateCount,final.candidateEvents.length);
  assert.equal(RHYTHM_UPDATE_MS,500);
  assert.deepEqual(s.finishAt(xs.at(-1).timestampMs),final);
  assert.equal(s.push({...xs[0],timestampMs:13000}),false);
  assert.equal(s.resumeAfter(13000),false);
  assert.throws(()=>s.finishAt(13000),RangeError);
});
test('explicit short interruption discards queued samples and never bridges',()=>{
  const s=new RhythmStream(0),xs=trace();
  xs.filter(x=>x.timestampMs<=5000).forEach(x=>s.push(x));
  assert.equal(s.resumeAfter(5010),true);
  const before=s.snapshot();
  assert.equal(s.resumeAfter(5050),true);
  assert.equal(s.push({...xs[0],timestampMs:5040}),false);
  assert.equal(s.push({...xs[0],timestampMs:5050}),false);
  assert.equal(s.resumeAfter(5000),false);
  assert.deepEqual(s.snapshot(),before);
  xs.filter(x=>x.timestampMs>5050).forEach(x=>s.push(x));
  const r=s.finishAt(xs.at(-1).timestampMs);
  assert.equal(r.gapCount,1);
  assert.ok(r.motionWindows.every(w=>w.endOffsetMs<=5000||w.startOffsetMs>=5067));
  assert.deepEqual(r.candidateEvents.slice(0,before.candidateEvents.length),before.candidateEvents);
});
test('finish uses only acquired prefix and rejects retrospectively consumed later input',()=>{
  const xs=trace(),prefix=xs.filter(x=>x.timestampMs<=8123);
  const s=new RhythmStream(0);
  prefix.forEach(x=>s.push(x));
  const r=s.finishAt(8123);
  assert.equal(r.finishedAtOffsetMs,8123);
  assert.equal(r.observationOffsetMs,prefix.at(-1).timestampMs);
  assert.ok(r.candidateEvents.every(e=>e.offsetMs<=r.observationOffsetMs&&e.availableAtOffsetMs<=r.observationOffsetMs));
  const later=new RhythmStream(0);xs.forEach(x=>later.push(x));
  const old=later.snapshot();
  assert.throws(()=>later.finishAt(8123),RangeError);
  assert.deepEqual(later.snapshot(),old);
  const empty=new RhythmStream(10).finishAt(20);
  assert.deepEqual(empty.candidateEvents,[]);
  assert.equal(empty.observationOffsetMs,null);
});
test('stationary, isolated impulse and short segment are not rhythm evidence',()=>{
  for(const kind of ['still','impulse'])assert.deepEqual(run(trace(12,kind)).candidateEvents,[]);
  assert.deepEqual(run(trace(1)).candidateEvents,[]);
});
test('GO offset invariance, no dependency on legacy steps, detached data',()=>{
  const xs=trace();
  assert.deepEqual(run(xs,1700000000000),run(xs.map(x=>({...x,steps:0}))));
  const s=new RhythmStream(0);
  const first={...xs[0]};
  s.push(first);first.ax=999;
  xs.slice(1).forEach(x=>s.push(x));
  const r=s.finishAt(xs.at(-1).timestampMs);
  assert.deepEqual(r,run(xs));
  const view=s.snapshot();view.candidateEvents[0].offsetMs=999;view.motionWindows.length=0;
  assert.deepEqual(s.snapshot(),r);
  assert.ok(!JSON.stringify(r).includes('accelerationMagnitudeMps2'));
});
test('invalid input and sample-rate overflow do not silently drop retained observations',()=>{
  const s=new RhythmStream(100),x={...trace()[0],timestampMs:100};
  assert.throws(()=>new RhythmStream(NaN),RangeError);
  assert.equal(s.push({...x,timestampMs:99}),false);
  assert.equal(s.push(x),true);
  const before=s.snapshot();
  for(const bad of [x,{...x,timestampMs:Infinity},{...x,timestampMs:101,ax:NaN},{...x,timestampMs:101,ay:undefined},{...x,timestampMs:101,accelerationMagnitudeMps2:-1}])assert.equal(s.push(bad),false);
  assert.deepEqual(s.snapshot(),before);
  const dense=new RhythmStream(0);
  for(let i=0;i<RHYTHM_MAX_SAMPLES;i++)assert.equal(dense.push({...x,timestampMs:i/100}),true);
  const full=dense.snapshot();
  assert.throws(()=>dense.push({...x,timestampMs:12}),RangeError);
  assert.deepEqual(dense.snapshot(),full);
  assert.equal(full.maxBufferSamples,RHYTHM_MAX_SAMPLES);
  const long=run(trace(60));
  assert.ok(long.maxBufferSamples<=361);
  assert.ok(long.evaluations<=Math.ceil(60000/RHYTHM_UPDATE_MS));
  assert.equal(RHYTHM_WINDOW_MS,6000);
});
