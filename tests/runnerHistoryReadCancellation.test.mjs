import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/hooks/useRunnerHistory.ts',import.meta.url),'utf8');
test('all six history query paths including legacy Ghost fallback share the effect cancellation signal',()=>{
 assert.equal(source.split('.abortSignal(controller.signal)').length-1,6);
 const fallback=source.slice(source.indexOf('const ghostResponse = isMissingGhostAccelerationRead'),source.indexOf('if (ghostResponse.error)'));
 assert.match(fallback,/\.eq\('user_id', userId\)\.order\('created_at', \{ ascending: false \}\)\.limit\(150\)\.abortSignal\(controller.signal\)/);
 assert.match(fallback,/: initialGhostResponse;\s*if \(!active\) return;/);
 assert.match(source,/active = false;\s*queue.close\(\);\s*controller.abort\(\);/);
 assert.ok(source.includes("if (!active) throw new Error('Retired history request')"));
});
