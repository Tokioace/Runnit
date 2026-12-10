import test from 'node:test';
import assert from 'node:assert/strict';
import { isProperAttitudeMatrix, referenceMotion } from '../scripts/rhythm-reference-orientation.mjs';
import { replayGhostRhythm } from '../scripts/replay-rhythm-diagnostics.mjs';

const identity=[1,0,0,0,1,0,0,0,1];
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} vs ${b}`);
const mul=(a,b)=>Array.from({length:9},(_,i)=>{
 const r=Math.floor(i/3)*3,c=i%3;
 return a[r]*b[c]+a[r+1]*b[c+3]+a[r+2]*b[c+6];
});
function rotation(x,y,z){
 const a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),e=Math.cos(z),f=Math.sin(z);
 return mul(mul([e,-f,0,f,e,0,0,0,1],[c,0,d,0,1,0,-d,0,c]),[1,0,0,0,a,-b,0,b,a]);
}
const rows=()=>Array.from({length:480},(_,i)=>{
 const t=i/60,ax=6+5*Math.sin(2*Math.PI*1.5*t),ay=0.3*Math.sin(2*Math.PI*1.5*t+0.4),az=0.2*Math.cos(2*Math.PI*1.5*t);
 const t_ms=Math.round(t*1000);
 return {t_ms,ax,ay,az,magnitude:Math.hypot(ax,ay,az),attitude_t_ms:t_ms,attitude_matrix:[...identity],
   gravity_mps2:[0,0,9.81],rotation_rate_rad_s:[0,0,0]};
});
const trace=motion=>({schema:'runnit-native-orientation-v1',attitude_frame:'reference-to-device-v1',
 time_origin:'native_arm',diagnostic_only:true,reference_frame:'xArbitraryZVertical',
 duration_ms:motion.at(-1)?.t_ms??0,retained_samples:motion.length,missing_orientation_samples:0,truncated:false,motion});
const report=motion=>({schema:'runnit-ghost-diagnostic-v1',raw_location_included:false,
 run_state:'stopped',elapsed_ms:null,motion:[],motion_samples:0,motion_gaps:0,steps_count:0,interrupted:false,
 diagnostics:{motionTraceTruncated:false},target_distance_m:50,native_diagnostic_pending:false,native_orientation_trace:trace(motion),
 native_diagnostic:{diagnostic_only:true,status:'completed',elapsedMs:(motion.at(-1)?.t_ms??0)+3000,
   sprint:{targetM:50,invalid:false,startOffsetMs:3000}}});
test('proper rotation gate rejects scale, shear, reflection, sparse and nonfinite matrices',()=>{
 assert.equal(isProperAttitudeMatrix(identity),true);
 assert.equal(isProperAttitudeMatrix(rotation(.2,.8,-1.7)),true);
 assert.equal(isProperAttitudeMatrix([1.0001,0,0,0,1,0,0,0,1]),true);
 for(const m of [[-1,0,0,0,1,0,0,0,1],[1.01,0,0,0,1,0,0,0,1],
  [1,.02,0,0,1,0,0,0,1],[1,0,0,0,1,0,0,0,NaN],[1,0,0,0,1,0,0,0,'1'],
  Array(9),[],null])assert.equal(isProperAttitudeMatrix(m),false);
});
test('transpose maps reference-to-device matrix back, including vertical and preserved magnitude',()=>{
 const s={...rows()[0],ax:2,ay:-1,az:3,magnitude:4,attitude_matrix:[0,-1,0,1,0,0,0,0,1]};
 const before=JSON.stringify(s),[r]=referenceMotion(trace([s]));
 assert.deepEqual([r.ax,r.ay,r.az],[-1,-2,3]);
 assert.equal(r.magnitude,4);assert.equal(r.t_ms,s.t_ms);
 assert.equal(JSON.stringify(s),before);
});
test('V11 recovers original vectors under gradual, abrupt and periodic synthetic rotations',()=>{
 const baseline=rows();
 for(const mode of ['gradual','abrupt','periodic']){
  const rotated=baseline.map(s=>{
   const t=s.t_ms/1000;
   const angles=mode==='gradual'?[1.5*Math.sin(.8*t),1.3*Math.sin(1.3*t),.5*t]:
    mode==='abrupt'?[Math.PI/2*(Math.floor(t/2)%2),Math.PI/4*(Math.floor(t/3)%2),Math.PI*(Math.floor(t/4)%2)]:
    [1.1*Math.sin(2*Math.PI*1.5*t),.8*Math.cos(2*Math.PI*.8*t),.5*Math.sin(2*Math.PI*2*t)];
   const m=rotation(...angles),{ax:x,ay:y,az:z}=s;
   return {...s,ax:m[0]*x+m[1]*y+m[2]*z,ay:m[3]*x+m[4]*y+m[5]*z,
    az:m[6]*x+m[7]*y+m[8]*z,attitude_matrix:m};
  });
  const corrected=referenceMotion(trace(rotated));
  assert.equal(corrected.length,baseline.length);
  for(let i=0;i<baseline.length;i++){
    for(const k of ['ax','ay','az'])close(corrected[i][k],baseline[i][k]);
    assert.equal(corrected[i].magnitude,baseline[i].magnitude);
    assert.equal(corrected[i].t_ms,baseline[i].t_ms);
  }
  const a=replayGhostRhythm(report(baseline)),b=replayGhostRhythm(report(rotated));
  assert.equal(b.attitudeStatus,'diagnostic-only');
  assert.equal(b.nativeCorrected.candidateCount,a.native.candidateCount);
  assert.deepEqual(b.nativeCorrected.candidateEvents,a.native.candidateEvents);
  assert.equal(b.nativeCorrected.sampleCount,b.native.sampleCount);
  assert.equal(b.nativeCorrected.finishedAtOffsetMs,b.native.finishedAtOffsetMs);
  assert.equal(b.nativeCorrected.timeOrigin,'native_arm');
  assert.doesNotMatch(JSON.stringify(b),/"(?:ax|ay|az|magnitude|attitude_matrix|gravity_mps2|rotation_rate_rad_s)"/);
 }
});
test('invalid attitude does not erase raw replay or invent identity',()=>{
 const m=rows();m[30]={...m[30],attitude_matrix:[-1,0,0,0,1,0,0,0,1]};
 const out=replayGhostRhythm(report(m));
 assert.ok(out.native.candidateCount>0);
 assert.equal(out.attitudeStatus,'invalid-attitude');
 assert.equal(out.nativeCorrected.status,'unavailable');
 assert.equal(out.nativeCorrected.reason,'invalid-attitude');
 assert.equal(referenceMotion(trace([{...m[0],attitude_t_ms:1}])),null);
 assert.equal(referenceMotion(trace([{...m[0],attitude_matrix:null}])),null);
 assert.equal(referenceMotion({...trace(m),attitude_frame:'device-to-reference'}),null);
 assert.equal(referenceMotion(trace([])),null);
});
test('missing or truncated traces keep corrected evidence unavailable',()=>{
 const d=report(rows());
 d.native_orientation_trace.truncated=true;
 let r=replayGhostRhythm(d);
 assert.equal(r.nativeCorrected.reason,'truncated-trace');
 assert.equal(r.attitudeStatus,'unavailable');
 d.native_orientation_trace.truncated=false;d.native_orientation_trace.motion.pop();
 d.native_orientation_trace.missing_orientation_samples=1;
 r=replayGhostRhythm(d);
 assert.equal(r.nativeCorrected.reason,'missing-native-samples');
 d.native_orientation_trace=null;d.native_diagnostic_pending=true;
 assert.equal(replayGhostRhythm(d).nativeCorrected.reason,'pending');
});
