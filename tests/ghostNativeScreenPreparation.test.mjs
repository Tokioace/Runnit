import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
test('native preparation is optional and starts before countdown clock',()=>{
 const block=source.slice(source.indexOf('const beginCountdown ='),source.indexOf('// While stationary iOS'));
 assert.match(block,/if \(probe\) nativePreparation.current = createGhostNativePreparation\(\{\.\.\.probe, start: \(\) => probe\.start\('passive'\)\}\)/);
 assert.match(block,/void nativePreparation.current\?\.prepare\(\);\s*const wall = Date.now\(\)/);
 assert.doesNotMatch(block,/await /);
});
test('native preparation retires on GPS shutdown, rejected GO and countdown abort',()=>{
 assert.match(source,/const stopGps = useCallback\(\(\) => \{\s*nativePreparation.current\?\.close\(\)/);
 assert.match(source,/if \(!isFreshStartFix\(anchor, startMs\)\) \{\s*nativePreparation.current\?\.close\(\)/);
 assert.match(source,/onAbort=\{async \(\) => \{[\s\S]*?nativePreparation.current\?\.close\(\)/);
});

test('native arm timing uses actual Web GO and survives terminal cleanup in local export',()=>{
 assert.match(source,/void nativePreparation.current\?\.arm\(target, startMono\)/);
 const owner=readFileSync(new URL('../src/lib/ghostNativePreparation.ts',import.meta.url),'utf8');
 const finish=owner.slice(owner.indexOf('finish(isCurrent:'),owner.indexOf('  close() {'));
 assert.ok(finish.indexOf('const timing = armTiming') < finish.indexOf('this.close()'));
 assert.match(finish,/armTiming: timing/);
 assert.match(source,/const nativeResult: NativeTerminalResult \| null = owner\?\.finish\(/);
 assert.match(source,/ghostNativeDiagnostic\(nativeTerminal.current\?\.report, summary.target_distance_m, phaseRef.current === 'finished', summary.elapsed_ms, nativeTerminal.current\?\.armTiming\)/);
});
