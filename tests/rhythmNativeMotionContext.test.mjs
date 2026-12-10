import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeMotionContext} from '../scripts/rhythm-native-motion-context.mjs';
import {replayGhostRhythm} from '../scripts/replay-rhythm-diagnostics.mjs';
const sample=(t,ax=3,ay=0,az=4,g=[0,0,-9.81],r=[0,0,2])=>({t_ms:t,attitude_t_ms:t,ax,ay,az,gravity_mps2:g,rotation_rate_rad_s:r});
const trace={duration_ms:1000,truncated:false,missing_orientation_samples:0,motion:[sample(0),sample(200),sample(400),sample(600,0,0,0,[0,0,-9.81],[0,0,0]),sample(800,0,0,0,[0,0,-9.81],[0,0,0]),sample(1000,0,0,0,[0,0,-9.81],[0,0,0])]};
const replay={timeOrigin:'native_arm',status:'observed-prefix',finishedAtOffsetMs:1000,sampleCount:6,motionWindows:[{startOffsetMs:0,endOffsetMs:200},{startOffsetMs:200,endOffsetMs:400}]};
test('native features use same-clock disjoint membership and explicit units',()=>{
 const r=nativeMotionContext(trace,replay);
 assert.equal(r.status,'observed-prefix');
 assert.deepEqual(r.insideRhythmWindows,{samples:3,accelerationRmsMps2:5,verticalRmsMps2:4,horizontalRmsMps2:3,rotationRmsRadS:2,verticalEnergyFraction:16/25});
 assert.deepEqual(r.outsideRhythmWindows,{samples:3,accelerationRmsMps2:0,verticalRmsMps2:0,horizontalRmsMps2:0,rotationRmsRadS:0,verticalEnergyFraction:null});
});
test('rotating all device vectors preserves gravity-relative features',()=>{
 const rotate=([x,y,z])=>[z,x,y];
 const rotated={...trace,motion:trace.motion.map(s=>{const [ax,ay,az]=rotate([s.ax,s.ay,s.az]);return {...s,ax,ay,az,gravity_mps2:rotate(s.gravity_mps2),rotation_rate_rad_s:rotate(s.rotation_rate_rad_s)};})};
 assert.deepEqual(nativeMotionContext(rotated,replay),nativeMotionContext(trace,replay));
});
test('missing or inconsistent evidence is unavailable, not zero motion',()=>{
 for(const [t,r] of [[trace,{...replay,timeOrigin:'web_go'}],[trace,{...replay,finishedAtOffsetMs:900}],[trace,{...replay,sampleCount:5}],[{...trace,truncated:true},replay],[{...trace,missing_orientation_samples:1},replay],[{...trace,motion:[sample(0,3,0,4,[0,0,0]),...trace.motion.slice(1)]},replay],[trace,{...replay,motionWindows:[{startOffsetMs:0,endOffsetMs:400},{startOffsetMs:300,endOffsetMs:500}]}]]) assert.equal(nativeMotionContext(t,r).status,'unavailable');
 const partial=nativeMotionContext(trace,{...replay,status:'partial',motionWindows:[]});
 assert.equal(partial.status,'partial');assert.equal(partial.insideRhythmWindows.samples,0);assert.equal(partial.insideRhythmWindows.rotationRmsRadS,null);assert.equal(partial.outsideRhythmWindows.samples,6);
});
test('private CLI context is opt-in and does not change any replay result',()=>{
 const report={schema:'runnit-ghost-diagnostic-v1',raw_location_included:false,
  run_state:'stopped',elapsed_ms:null,motion_samples:0,motion_gaps:0,steps_count:0,interrupted:false,
  diagnostics:{motionTraceTruncated:false},motion:[],native_diagnostic_pending:false,native_orientation_trace:null};
 const mode='adaptive-transition-v1',baseline=replayGhostRhythm(report,mode);
 const {nativeMotionContext:context,...rest}=replayGhostRhythm(report,mode,true);
 assert.equal(baseline.nativeMotionContext,undefined);
 assert.equal(context.status,'unavailable');
 assert.deepEqual(rest,baseline);
});
