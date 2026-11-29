import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
test('regional map closes its queue and aborts retired reads', () => {
 const block = source.split('const regionalReadController = new AbortController();')[1].split('}, [authUser?.id, wideMapView]);')[0];
 assert.match(block, /\.limit\(500\)\.abortSignal\(regionalReadController.signal\)/);
 assert.match(block, /if \(!active \|\| error\) return/);
 assert.match(block, /active = false;\s*regionalQueue.close\(\);\s*regionalReadController.abort\(\);/);
 assert.match(block, /window.clearInterval\(id\)/);
});
