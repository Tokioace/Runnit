import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
test('realtime DELETE retires regional markers exactly once',()=>{
 const start=source.indexOf("if (payload.eventType === 'DELETE' || row.status !== 'open') {");
 const end=source.indexOf('// A second browser/device',start);
 assert.ok(start>=0&&end>start);
 const section=source.slice(start,end);
 assert.equal((section.match(/setRegionalRuns\(/g)||[]).length,1);
 assert.match(section,/knownNonOpenRunIdsRef\.current\.add\(row\.id\)/);
 assert.match(section,/setOpenRuns\(previous => previous\.filter\(run => run\.id !== row\.id\)\)/);
 assert.match(section,/setHostedOpenDuels\(previous => previous\.filter\(run => run\.id !== row\.id\)\)/);
});
