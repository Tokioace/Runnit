import test from 'node:test';
import assert from 'node:assert/strict';
import { filterRhythmSignal, selectRhythmPeakIndices, analyzeRhythmPeaks } from '../src/lib/rhythmPeaks.ts';

// SciPy 1.17.0 butter(3, [0.7*hz,1.3*hz], fs=60, btype='bandpass',
// output='sos'), sosfiltfilt, find_peaks(distance=int(60/hz*.65),
// prominence=std(z)*.5), synthetic signals only.
const fixtures=[
  [55,[16,89,164,239,312],[0.36767681970613725,0.4642791629789842,1.3667026248810101,1.388854760191709,0.6921692785873047,0.3106462007858005,-0.07280580324731226]],
  [102,[9,48,88,129,169,209,249,289,329],[0.16413248564567995,0.39374899877666814,0.9458217270598949,-0.17752838400136683,-0.048630013687246954,-0.05368367055022982,0.02478109375423998]],
  [205,[5,24,44,64,84,104,124,144,164,184,204,224,244,264,284,304,324,344],[0.05751423470173367,0.6050624091013486,-1.8222037906458226,0.03550347558476641,0.08162027468529287,0.7930793239227042,-0.014126307728039744]],
  [327,[3,15,28,40,53,65,78,90,103,115,128,140,153,165,178,190,203,215,228,241,253,266,278,291,303,316,328,341,353],[-0.06315001550708121,0.79206628689174,1.9070427248031576,-0.6238763410174701,1.717688180603626,-0.028310450580979363,-0.21365767995344012]],
];
const approx=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
for(const [bin,peaks,expected] of fixtures)test('SciPy filtered signal and peaks at bin '+bin,()=>{
  const hz=bin*60/4096;
  const input=Array.from({length:360},(_,i)=>{
    const t=i/60;
    return 2*Math.sin(2*Math.PI*hz*t+0.3)+0.4*Math.sin(2*Math.PI*hz*2*t)+0.2*Math.cos(2*Math.PI*7*t)+0.01*t;
  });
  const frozen=Object.freeze(input);
  const result=filterRhythmSignal(frozen,hz);
  assert.equal(result.length,360);
  [0,1,15,99,179,300,359].forEach((i,j)=>approx(result[i],expected[j]));
  assert.deepEqual(selectRhythmPeakIndices(result,hz),peaks);
});

// End-to-end expected candidate times from the original Python V8 analyze().
const multi=[83,417,750,1083,1417,1750,2083,2417,2750,3083,3417,3750,4083,4417,4750,5083,5417,5750];
const reference={
  periodic:[167,833,1500,2167,2833,3500,4167,4833,5500],
  multi,
  plane:[633,1317,1983,2650,3317,3983,4650,5333],
  harmonic:[133,500,833,1167,1500,1833,2167,2500,2833,3167,3500,3833,4167,4500,4833,5167,5500,5850],
  fast:multi,
};
const trace=kind=>Array.from({length:360},(_,i)=>{
  const t=i/60,p=2*Math.PI*1.5*t;let x,y=0,z=0;
  if(kind==='still')x=0.05*Math.sin(p);
  else if(kind==='multi'){x=6*Math.sin(p);y=3*Math.cos(p);z=2*Math.sin(2*p);}
  else if(kind==='plane'){x=5*Math.sin(p);y=5*Math.cos(p);}
  else if(kind==='harmonic')x=7*Math.sin(p);
  else if(kind==='fast')x=6+5*Math.sin(2*Math.PI*3*t);
  else x=6+5*Math.sin(p);
  return {timestampMs:Math.round(t*1000),ax:x,ay:y,az:z,accelerationMagnitudeMps2:Math.hypot(x,y,z)};
});
for(const [kind,want] of Object.entries(reference))test('Python V8 candidate times: '+kind,()=>{
  const xs=trace(kind);
  const result=analyzeRhythmPeaks(xs);
  assert.equal(result.length,1);
  assert.deepEqual(result[0].candidateTimesMs.map(Math.round),want);
  assert.equal(Object.hasOwn(result[0],'signal'),false);
  assert.ok(result[0].candidateTimesMs.every(t=>t>=result[0].startMs&&t<=result[0].endMs));
  const rotated=xs.map(s=>({...s,ax:(s.ax+s.ay)/Math.SQRT2,ay:s.az,az:(s.ax-s.ay)/Math.SQRT2}));
  assert.deepEqual(analyzeRhythmPeaks(rotated)[0].candidateTimesMs.map(Math.round),want);
});
test('flat, edge-only and invalid signals cannot fabricate peaks',()=>{
  const constant=Array(150).fill(5);
  assert.ok(filterRhythmSignal(constant,2).every(v=>Math.abs(v)<1e-10));
  assert.deepEqual(selectRhythmPeakIndices(constant,2),[]);
  assert.deepEqual(selectRhythmPeakIndices([9,0,0,0,9],4.8),[]);
  assert.deepEqual(analyzeRhythmPeaks(trace('still')),[]);
  for(const hz of [NaN,0,5,Infinity]){
    assert.throws(()=>filterRhythmSignal(constant,hz),RangeError);
    assert.throws(()=>selectRhythmPeakIndices(constant,hz),RangeError);
  }
  for(const input of [[1],Array(361).fill(1),[...constant,NaN]])assert.throws(()=>filterRhythmSignal(input,2),RangeError);
  assert.throws(()=>selectRhythmPeakIndices([...constant,Infinity],2),RangeError);
});
test('distance selection, flat peak midpoint, prominence and gaps are respected',()=>{
  const x=Array(100).fill(0);
  x[10]=4;x[15]=8;x[40]=6;x[41]=6;x[42]=6;x[75]=0.1;
  assert.deepEqual(selectRhythmPeakIndices(x,3),[15,41]);
  const xs=trace('periodic').filter(s=>s.timestampMs<=2600||s.timestampMs>=3000);
  const bouts=analyzeRhythmPeaks(xs);
  assert.equal(bouts.length,2);
  assert.ok(bouts[0].candidateTimesMs.every(t=>t<=2600));
  assert.ok(bouts[1].candidateTimesMs.every(t=>t>=3000));
});
