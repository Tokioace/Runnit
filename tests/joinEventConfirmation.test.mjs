import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
test('join acknowledgement matches selected host and distance',()=>{
 const guard=source.match(/if \(confirmed.host_user_id !== run.hostUserId \|\| confirmed.target_distance_m !== \(run.targetDistanceM \?\? run.distanceMeters\)\) \{[\s\S]*?\}/);
 assert.ok(guard);
 const check=new Function('confirmed','run',guard[0]);
 const run={hostUserId:'host',distanceMeters:50,targetDistanceM:75};
 assert.doesNotThrow(()=>check({host_user_id:'host',target_distance_m:75},run));
 assert.throws(()=>check({host_user_id:'other',target_distance_m:75},run));
 assert.throws(()=>check({host_user_id:'host',target_distance_m:50},run));
 assert.doesNotThrow(()=>check({host_user_id:'host',target_distance_m:50},{hostUserId:'host',distanceMeters:50}));
 assert.ok(source.indexOf(guard[0])<source.indexOf('applyMatchedDuel(confirmed);',source.indexOf(guard[0])));
});
