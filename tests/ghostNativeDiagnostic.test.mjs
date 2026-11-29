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
