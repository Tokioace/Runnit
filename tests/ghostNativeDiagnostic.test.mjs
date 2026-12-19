import test from 'node:test';
import assert from 'node:assert/strict';
import {ghostNativeDiagnostic} from '../src/lib/ghostNativeDiagnostic.ts';
const report={runId:'private',status:'completed',elapsedMs:10000,sprint:{targetM:50,distanceM:51,accepted:4,invalid:false,finishMs:9000},experimentalFusion:{accepted:4,failed:false,crossingSeconds:8.9,crossingUncertaintySeconds:.08,crossingQuality:'lowUncertainty'},experimentalFairPlay:'review'};
test('only matching completed diagnostic retains crossing and no run ID',()=>{
 const result=ghostNativeDiagnostic(report,50,true);
 assert.equal(result.experimentalFusion.crossingSeconds,8.9);
 assert.equal(result.diagnostic_only,true);
 assert.equal('runId' in result,false);
 assert.equal(ghostNativeDiagnostic(report,75,true),null);
});
test('aborted, incomplete or invalid sprint cannot export finish evidence',()=>{
 for(const [r,finished] of [[report,false],[{...report,status:'running'},true],[{...report,sprint:{...report.sprint,invalid:true}},true],[{...report,sprint:{...report.sprint,finishMs:null}},true]]){
 const result=ghostNativeDiagnostic(r,50,finished);
 assert.equal(result.native_finish_available,false);
 assert.equal(result.sprint.finishMs,null);
 assert.equal(result.experimentalFusion.crossingSeconds,undefined);
 assert.equal(result.experimentalFairPlay,undefined);
 }
});
test('crossing beyond observed duration is discarded',()=>{
 const result=ghostNativeDiagnostic({...report,experimentalFusion:{...report.experimentalFusion,crossingSeconds:12}},50,true);
 assert.equal(result.experimentalFusion.crossingSeconds,undefined);
});

test('finish disagreement is review only, never verified or cheating',()=>{
 for(const [elapsed,status,delta] of [[9000,'within_provisional_tolerance',0],[10000,'within_provisional_tolerance',1000],[10001,'review',1001],[7999,'review',1001]]){
 const result=ghostNativeDiagnostic(report,50,true,elapsed);
 assert.deepEqual(result.timing_comparison,{status,absolute_delta_ms:delta,tolerance_ms:1000,calibrated:false});
 }
});
test('missing or invalid timing evidence remains insufficient',()=>{
 for(const elapsed of [undefined,NaN,Infinity,0,-1,30001]){
 assert.equal(ghostNativeDiagnostic(report,50,true,elapsed).timing_comparison.status,'insufficient');
 }
 assert.equal(ghostNativeDiagnostic(report,50,false,9000).timing_comparison.absolute_delta_ms,null);
});

for(const target of [50,60,100]){
 test(`native diagnostic distance matrix: ${target}m`,()=>{
  const valid={...report,sprint:{...report.sprint,targetM:target,distanceM:target}};
  assert.equal(ghostNativeDiagnostic(valid,target,true,9000).native_finish_available,true);
  for(const other of [50,60,75,100].filter(x=>x!==target)) assert.equal(ghostNativeDiagnostic(valid,other,true),null);
  for(const patch of [{distanceM:target-.01},{distanceM:Infinity},{accepted:1},{accepted:2.5},{finishMs:10101},{finishMs:30001}]){
   const result=ghostNativeDiagnostic({...valid,sprint:{...valid.sprint,...patch}},target,true,9000);
   assert.equal(result.native_finish_available,false);
   assert.equal(result.sprint.finishMs,null);
   assert.equal(result.experimentalFairPlay,undefined);
   assert.equal(result.timing_comparison.status,'insufficient');
  }
 });
}
test('unsupported distance cannot export native diagnostic',()=>{
 assert.equal(ghostNativeDiagnostic({...report,sprint:{...report.sprint,targetM:65,distanceM:65}},65,true),null);
});

test('ghost export distinguishes native probe preparation from actual sprint duration',()=>{
 const valid={...report,sprint:{...report.sprint,finishMs:6000,startOffsetMs:4000}};
 const fusion={...valid.experimentalFusion,crossingSeconds:6};
 const result=ghostNativeDiagnostic({...valid,experimentalFusion:fusion},50,true,6000);
 assert.equal(result.native_finish_available,true);
 assert.equal(result.timing_comparison.absolute_delta_ms,0);
 assert.equal(result.experimentalFusion.crossingSeconds,6);
 assert.equal(ghostNativeDiagnostic({...valid,experimentalFusion:{...fusion,crossingSeconds:6.101}},50,true,6000).experimentalFusion.crossingSeconds,undefined);
 const impossible=ghostNativeDiagnostic({...valid,sprint:{...valid.sprint,finishMs:6101}},50,true,6000);
 assert.equal(impossible.native_finish_available,false);
 assert.equal(impossible.timing_comparison.status,'insufficient');
});

test('native arm interval is local uncalibrated evidence and does not change finish comparison',()=>{
 const timing={earliest_offset_ms:12,latest_offset_ms:48};
 const baseline=ghostNativeDiagnostic(report,50,true,9000);
 const result=ghostNativeDiagnostic(report,50,true,9000,timing);
 assert.deepEqual(result.native_arm_timing,timing);
 assert.deepEqual(result.timing_comparison,baseline.timing_comparison);
 for(const invalid of [{earliest_offset_ms:-1,latest_offset_ms:48},{earliest_offset_ms:50,latest_offset_ms:48},{earliest_offset_ms:0,latest_offset_ms:Infinity}]){
  assert.deepEqual(ghostNativeDiagnostic(report,50,true,9000,invalid),baseline);
 }
});

test('start-adjusted GPS and fusion comparisons use signed intervals, not a midpoint',()=>{
 for(const target of [50,60,100]){
  const valid={...report,sprint:{...report.sprint,targetM:target,distanceM:target}};
  const result=ghostNativeDiagnostic(valid,target,true,9100,{earliest_offset_ms:50,latest_offset_ms:150});
  assert.deepEqual(result.start_adjusted_comparison,{
   native_gps:{min_delta_ms:-50,max_delta_ms:50,status:'within_provisional_tolerance'},
   native_fusion:{min_delta_ms:-150,max_delta_ms:-50,status:'within_provisional_tolerance'},
   tolerance_ms:1000,calibrated:false
  });
  assert.equal(result.timing_comparison.absolute_delta_ms,100);
  assert.equal(result.sprint.finishMs,9000);
  assert.equal(result.experimentalFusion.crossingSeconds,8.9);
 }
});
test('start-adjusted comparison distinguishes certain review from ambiguous threshold overlap',()=>{
 const timing={earliest_offset_ms:50,latest_offset_ms:150};
 for(const [webMs,min,max,status] of [
  [8150,900,1000,'within_provisional_tolerance'],
  [8100,950,1050,'indeterminate'],
  [8049,1001,1101,'review'],
  [10050,-1000,-900,'within_provisional_tolerance'],
  [10100,-1050,-950,'indeterminate'],
  [10151,-1101,-1001,'review'],
  [9050,0,100,'within_provisional_tolerance']
 ]){
  assert.deepEqual(ghostNativeDiagnostic(report,50,true,webMs,timing).start_adjusted_comparison.native_gps,
   {min_delta_ms:min,max_delta_ms:max,status});
 }
});
test('missing or invalid evidence cannot produce a start-adjusted finish comparison',()=>{
 const timing={earliest_offset_ms:50,latest_offset_ms:150};
 for(const invalid of [null,undefined,{earliest_offset_ms:150,latest_offset_ms:50},{earliest_offset_ms:NaN,latest_offset_ms:150}]){
  assert.equal(ghostNativeDiagnostic(report,50,true,9000,invalid).start_adjusted_comparison,undefined);
 }
 for(const invalid of [undefined,0,NaN,Infinity,30001]){
  assert.equal(ghostNativeDiagnostic(report,50,true,invalid,timing).start_adjusted_comparison,undefined);
 }
 assert.equal(ghostNativeDiagnostic(report,50,false,9000,timing).start_adjusted_comparison,undefined);
 const result=ghostNativeDiagnostic({...report,experimentalFusion:{...report.experimentalFusion,failed:true}},50,true,9000,timing);
 assert.equal(result.start_adjusted_comparison.native_fusion,null);
 assert.deepEqual(result.start_adjusted_comparison.native_gps,{min_delta_ms:50,max_delta_ms:150,status:'within_provisional_tolerance'});
 assert.equal(ghostNativeDiagnostic({...report,experimentalFusion:undefined},50,true,9000,timing).start_adjusted_comparison.native_fusion,null);
});

test('native GPS outage leaves an independently finished Web run without native finish evidence',()=>{
 const interrupted={...report,status:'sensor-error',sprint:{...report.sprint,invalid:true,finishMs:null},
   experimentalFusion:{accepted:4,failed:true,crossingQuality:'invalid'}};
 const result=ghostNativeDiagnostic(interrupted,50,true,9000);
 assert.equal(result.native_finish_available,false);
 assert.equal(result.sprint.finishMs,null);
 assert.equal(result.experimentalFairPlay,undefined);
 assert.equal(result.timing_comparison.status,'insufficient');
});

test('retired target cannot contribute a matching native finish or fusion report',()=>{
  const retired={...report,sprint:{...report.sprint,targetM:75,distanceM:75}};
  assert.equal(ghostNativeDiagnostic(retired,75,true,9000),null);
});
