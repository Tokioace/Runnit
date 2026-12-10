import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
test('native preparation is optional and starts before countdown clock',()=>{
 const block=source.slice(source.indexOf('const beginCountdown ='),source.indexOf('// While stationary iOS'));
 assert.match(block,/if \(probe\) nativePreparation.current = createGhostNativePreparation\(\{\.\.\.probe, start: \(\) => probe\.start\('passive', true\)\}\)/);
 assert.match(block,/void nativePreparation.current\?\.prepare\(\);\s*const wall = Date.now\(\)/);
 assert.doesNotMatch(block,/await /);
});
test('native preparation retires on GPS shutdown, rejected GO and countdown abort',()=>{
 const stop=source.slice(source.indexOf('const stopGps ='),source.indexOf('const refreshSaved ='));
 assert.match(stop,/const request = preparationRequestRef\.current;\s*preparationRequestRef\.current = null;\s*request\?\.abort\(\);\s*nativePreparation\.current\?\.close\(\);\s*gpsLifetime\.current\.close\(\)/);
 assert.match(source,/if \(!isFreshStartFix\(anchor, startMs\)\) \{\s*nativePreparation.current\?\.close\(\)/);
 assert.match(source,/onAbort=\{async \(\) => \{[\s\S]*?nativePreparation.current\?\.close\(\)/);
});

test('native arm timing uses actual Web GO and survives terminal cleanup in local export',()=>{
 assert.match(source,/void nativePreparation.current\?\.arm\(target, startMono\)/);
 const owner=readFileSync(new URL('../src/lib/ghostNativePreparation.ts',import.meta.url),'utf8');
 const start=owner.indexOf('finish(isCurrent:');
 const end=owner.indexOf('  close(discardOrientation = true) {',start);
 assert.ok(start>=0&&end>start);
 const finish=owner.slice(start,end);
 const timing=finish.indexOf('const timing = armTiming');
 const close=finish.indexOf('this.close(!old)');
 assert.ok(timing>=0&&close>timing);
 assert.match(finish,/armTiming: timing/);
 assert.match(source,/const nativeResult: NativeTerminalResult \| null = owner\?\.finish\(/);
 assert.match(source,/ghostNativeDiagnostic\(nativeTerminal.current\?\.report, summary.target_distance_m, phaseRef.current === 'finished', summary.elapsed_ms, nativeTerminal.current\?\.armTiming\)/);
});

test('native diagnostic poll cannot read a replacement sprint after retirement or effect cleanup', async()=>{
 const {createMeasurementLifetime}=await import('../src/lib/measurementLifetime.ts');
 const block=source.slice(source.indexOf('// Shadow measurement only:'),source.indexOf('  useEffect(() => {',source.indexOf('}, [phase]);',source.indexOf('// Shadow measurement only:'))));
 const setup=new Function('useEffect','phase','nativePreparation','gpsLifetime','phaseRef','document','window',block);
 for(const target of [50,75,100]){
  for(const retire of ['generation','cleanup','owner']){
   const lifetime=createMeasurementLifetime();lifetime.open();
   const reads=[],old={read:()=>reads.push('old-'+target)},next={read:()=>reads.push('new-'+target)};
   const owner={current:old},phase={current:'running'},doc={visibilityState:'visible'},ticks=[],cleared=[];
   const win={setInterval:(fn,ms)=>{assert.equal(ms,200);ticks.push(fn);return ticks.length;},clearInterval:id=>cleared.push(id)};
   let cleanup;
   setup(fn=>{cleanup=fn();},'running',owner,{current:lifetime},phase,doc,win);
   ticks[0]();assert.deepEqual(reads,['old-'+target]);
   doc.visibilityState='hidden';ticks[0]();assert.equal(reads.length,1);
   doc.visibilityState='visible';
   if(retire==='generation'){lifetime.close();lifetime.open();}
   if(retire==='cleanup'){cleanup();assert.deepEqual(cleared,[1]);}
   if(retire==='owner'){owner.current=next;}
   ticks[0]();assert.equal(reads.length,1);
   setup(fn=>{cleanup=fn();},'running',owner,{current:lifetime},phase,doc,win);
   ticks[1]();assert.equal(reads.length,2);
   phase.current='finished';ticks[1]();assert.equal(reads.length,2);
   cleanup();ticks[1]();assert.equal(reads.length,2);
  }
 }
});
