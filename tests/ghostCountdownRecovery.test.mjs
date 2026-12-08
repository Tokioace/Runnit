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
 assert.match(block,/if \(!clock \|\| gpsFieldClockChanged\(clock.wall, clock.mono, errorAtMs, performance.now\(\)\)\) \{\s*failGpsPreparation\(/);
 const recovery=block.slice(block.indexOf('latestPreparationFixMs.current ='));
 assert.match(recovery,/Math.max\(latestPreparationFixMs.current \?\? -Infinity, errorAtMs\)/);
 assert.doesNotMatch(recovery,/stopGps|failGpsPreparation|setCurrentPhase/);
 assert.match(source,/if \(!isFreshStartFix\(anchor, startMs\)\)/);
});

test('countdown GPS outage excludes delayed pre-outage fixes on the validated clock',async()=>{
 const {gpsFieldClockChanged}=await import('../src/lib/gpsField.ts');
 const {ghostFixOrder,inspectGhostGpsFix}=await import('../src/lib/ghostGpsReadiness.ts');
 const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const start=source.indexOf('if (canRecoverGhostCountdownGpsError(');
 const end=source.indexOf("if (phaseRef.current === 'running')",start);
 assert.ok(start>=0&&end>start);
 const recover=new Function('canRecoverGhostCountdownGpsError','phaseRef','err','Date','performance','countdownClockRef','gpsFieldClockChanged','failGpsPreparation','latestPreparationFixMs','readyRef','startFixesRef','setFixIssue','setFixTimestampMs','setAccuracyM','setNotice','text',source.slice(start,end));
 const wall=1700000000000, mono=1000;
 for(const code of [2,3]){
  for(const drift of [-1001,-1000,0,1000,1001]){
   const now=wall+5000+drift;
   const fix=t=>({timestampMs:t,latitude:48,longitude:9,accuracyM:4});
   const watermark={current:wall+1000},ready={current:fix(wall+1000)},fixes={current:[ready.current]};
   const failures=[],notices=[];
   recover(canRecoverGhostCountdownGpsError,{current:'countdown'},{code},{now:()=>now},{now:()=>mono+5000},
    {current:{wall,mono}},gpsFieldClockChanged,m=>failures.push(m),watermark,ready,fixes,()=>{},()=>{},()=>{},m=>notices.push(m),'GPS');
   if(Math.abs(drift)>1000){
    assert.equal(failures.length,1);
    assert.equal(watermark.current,wall+1000);
    assert.equal(notices.length,0);
   }else{
    assert.equal(failures.length,0);
    assert.equal(watermark.current,now);
    assert.equal(ready.current,null);
    assert.deepEqual(fixes.current,[]);
    assert.equal(notices.length,1);
    for(const t of [now-1,now])assert.equal(ghostFixOrder(watermark.current,fix(t),now+100).ignore,true);
    const fresh=fix(now+1);
    assert.equal(ghostFixOrder(watermark.current,fresh,now+100).ignore,false);
    assert.equal(inspectGhostGpsFix(fresh,now+100).issue,'ready');
   }
  }
 }
 const duel=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 assert.match(duel,/measurementRef.current = resumeDuelGpsMeasurement\(measurementRef.current, errorAtMs\)/);
});
