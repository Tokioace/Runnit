import test from 'node:test';
import assert from 'node:assert/strict';
import {createGhostNativePreparation} from '../src/lib/ghostNativePreparation.ts';
test('retired native start is stopped and never published',async()=>{
 let resolve;
 const stopped=[];
 const owner=createGhostNativePreparation({start:()=>new Promise(r=>{resolve=r}),stop:async id=>{stopped.push(id);}});
 const first=owner.prepare();
 await Promise.resolve();
 owner.close();
 assert.equal(await owner.prepare(),null);
 resolve({runId:'old'});
 assert.equal(await first,null);
 assert.equal(owner.current(),null);
 assert.deepEqual(stopped,['old']);
});
test('active native preparation is reused and closed once',async()=>{
 let starts=0; const stopped=[];
 const owner=createGhostNativePreparation({start:async()=>{starts++;return {runId:'new'};},stop:async id=>{stopped.push(id);}});
 assert.equal((await owner.prepare()).runId,'new');
 assert.equal((await owner.prepare()).runId,'new');
 owner.close();owner.close();
 await Promise.resolve();
 assert.equal(starts,1);
 assert.deepEqual(stopped,['new']);
 assert.equal(owner.current(),null);
});
test('permission and bridge failure do not create active ownership',async()=>{
 const owner=createGhostNativePreparation({start:async()=> 'permission-requested',stop:async()=>{throw Error('unexpected');}});
 assert.equal(await owner.prepare(),null);
 assert.equal(owner.current(),null);
 const failed=createGhostNativePreparation({start:async()=>{throw Error('bridge');},stop:async()=>{}});
 assert.equal(await failed.prepare(),null);
});
