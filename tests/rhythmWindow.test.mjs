import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRhythmWindow, RHYTHM_WINDOW_MS, RHYTHM_MAX_SAMPLES } from '../src/lib/rhythmWindow.ts';

// Artificial signals only. Reference tuples generated from the original Python
// V8 runnit_rhythm_replay.analyze (NumPy/SciPy); no device data in this fixture.
// Tuple: base Hz, selected Hz, harmonic, channel, concentration, end seconds.
const reference={
  periodic:[1.494,1.494,false,3,0.481,5.933],
  multi:[1.494,3.003,true,2,0.470,5.967],
  plane:[1.494,1.494,false,1,0.482,5.967],
  harmonic:[1.494,3.003,true,3,0.228,5.967],
  fast:[3.003,3.003,false,3,0.482,5.967],
};
const trace=kind=>Array.from({length:360},(_,i)=>{
  const t=i/60,p=2*Math.PI*1.5*t;let x,y=0,z=0;
  if(kind==='still')x=0.05*Math.sin(p);
  else if(kind==='impulse')x=Math.abs(t-6)<0.05?12:0.05;
  else if(kind==='multi'){x=6*Math.sin(p);y=3*Math.cos(p);z=2*Math.sin(2*p);}
  else if(kind==='plane'){x=5*Math.sin(p);y=5*Math.cos(p);}
  else if(kind==='harmonic')x=7*Math.sin(p);
  else if(kind==='fast')x=6+5*Math.sin(2*Math.PI*3*t);
  else x=6+5*Math.sin(p);
  return {timestampMs:Math.round(t*1000),ax:x,ay:y,az:z,accelerationMagnitudeMps2:Math.hypot(x,y,z)};
});
const approx=(a,b,tol=0.001)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
for(const [kind,want] of Object.entries(reference)){
  test('V8 reference spectral tuple: '+kind,()=>{
    const result=analyzeRhythmWindow(trace(kind));
    assert.equal(result.length,1);
    const v=result[0];
    approx(v.baseHz,want[0]);approx(v.frequencyHz,want[1]);
    assert.equal(v.harmonicSelected,want[2]);assert.equal(v.channel,want[3]);
    approx(v.concentration,want[4]);approx(v.endMs/1000,want[5]);
    assert.equal(v.startMs,0);
    assert.ok(v.signal.every(Number.isFinite));
  });
}
test('stationary and single short impulse do not form bouts',()=>{
  for(const kind of ['still','impulse'])assert.deepEqual(analyzeRhythmWindow(trace(kind)),[]);
  assert.deepEqual(analyzeRhythmWindow(trace('periodic').slice(0,100)),[]);
  assert.deepEqual(analyzeRhythmWindow([]),[]);
});
test('fixed coordinate rotations preserve spectral and selected-signal output',()=>{
  for(const kind of ['multi','plane','harmonic','periodic']){
    const xs=trace(kind);
    // Orthogonal rotation about Z, followed by a signed axis permutation.
    const rotated=xs.map(s=>({...s,ax:(s.ax+s.ay)/Math.SQRT2,ay:s.az,az:(s.ax-s.ay)/Math.SQRT2}));
    const [a]=analyzeRhythmWindow(xs),[b]=analyzeRhythmWindow(rotated);
    assert.equal(a.frequencyHz,b.frequencyHz);assert.equal(a.baseHz,b.baseHz);
    assert.equal(a.channel,b.channel);assert.equal(a.harmonicSelected,b.harmonicSelected);
    approx(a.concentration,b.concentration,1e-8);
    assert.equal(a.signal.length,b.signal.length);
    a.signal.forEach((v,i)=>approx(v,b.signal[i],1e-8));
  }
});
test('gap partitions cannot be merged or interpolated, epoch shift does not alter spectrum',()=>{
  const xs=trace('periodic');
  const gap=xs.filter(s=>s.timestampMs<=2600||s.timestampMs>=3000);
  const bouts=analyzeRhythmWindow(gap);
  assert.equal(bouts.length,2);
  assert.ok(bouts[0].endMs<=2600&&bouts[1].startMs>=3000);
  const epoch=1700000000000;
  const [a]=analyzeRhythmWindow(xs),[b]=analyzeRhythmWindow(xs.map(s=>({...s,timestampMs:s.timestampMs+epoch})));
  assert.equal(b.startMs,epoch+a.startMs);approx(b.endMs-epoch,a.endMs,0.001);
  assert.deepEqual(b.signal,a.signal);assert.equal(b.frequencyHz,a.frequencyHz);
});
test('reject invalid, unordered, missing-axis and unbounded input; never mutate samples',()=>{
  const xs=trace('periodic');
  for(const broken of [
    [{...xs[0],ax:undefined}], [{...xs[0],ay:NaN}], [{...xs[0],az:Infinity}],
    [{...xs[0],ax:1e200}], [{...xs[0],accelerationMagnitudeMps2:-1}],
    [{...xs[0],timestampMs:-1}], [xs[1],xs[0]], [xs[0],xs[0]],
    [xs[0],{...xs[1],timestampMs:RHYTHM_WINDOW_MS+1}],
    Array.from({length:RHYTHM_MAX_SAMPLES+1},(_,i)=>({...xs[0],timestampMs:i})),
  ])assert.throws(()=>analyzeRhythmWindow(broken),RangeError);
  const snapshot=JSON.stringify(xs);
  xs.forEach(Object.freeze);Object.freeze(xs);
  analyzeRhythmWindow(xs);
  assert.equal(JSON.stringify(xs),snapshot);
});
