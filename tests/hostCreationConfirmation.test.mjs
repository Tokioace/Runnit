import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
test('host creation rejects foreign owner or mismatched distance before publication',()=>{
 const guard=source.match(/if \(data.host_user_id !== authUser.id \|\| data.target_distance_m !== distanceMeters\) \{[\s\S]*?\}/);
 assert.ok(guard);
 const check=new Function('data','authUser','distanceMeters',guard[0]);
 assert.doesNotThrow(()=>check({host_user_id:'a',target_distance_m:50},{id:'a'},50));
 assert.throws(()=>check({host_user_id:'b',target_distance_m:50},{id:'a'},50));
 assert.throws(()=>check({host_user_id:'a',target_distance_m:75},{id:'a'},50));
 assert.ok(source.indexOf(guard[0])<source.indexOf('const created: OpenRun'));
});
