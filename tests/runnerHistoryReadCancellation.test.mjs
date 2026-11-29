import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/hooks/useRunnerHistory.ts',import.meta.url),'utf8');
test('all five history query paths share the effect cancellation signal',()=>{
 assert.equal(source.split('.abortSignal(controller.signal)').length-1,5);
 assert.match(source,/active = false;\s*queue.close\(\);\s*controller.abort\(\);/);
 assert.ok(source.includes("if (!active) throw new Error('Retired history request')"));
});
