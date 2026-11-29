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
