import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {canRecoverGhostCountdownGpsError} from '../src/lib/ghostCountdown.ts';
test('only transient countdown GPS errors can recover',()=>{
 for(const phase of ['idle','acquiring','ready','countdown','running','finished','stopped','error']){
  for(const code of [1,2,3,4,NaN]){
   assert.equal(canRecoverGhostCountdownGpsError(phase,code),phase==='countdown'&&(code===2||code===3));
  }
 }
});
test('countdown recovery invalidates anchor without stopping GPS and GO still requires freshness',()=>{
 const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const block=source.slice(source.indexOf('if (canRecoverGhostCountdownGpsError('),source.indexOf("if (phaseRef.current === 'running')",source.indexOf('if (canRecoverGhostCountdownGpsError(')));
 assert.match(block,/readyRef.current = null/);
 assert.match(block,/startFixesRef.current = \[\]/);
 assert.match(block,/return;/);
 assert.doesNotMatch(block,/stopGps|failGpsPreparation|setCurrentPhase/);
 assert.match(source,/if \(!isFreshStartFix\(anchor, startMs\)\)/);
});
