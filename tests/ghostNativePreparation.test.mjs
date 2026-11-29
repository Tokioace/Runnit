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

test('GO arms prepared run once and rejects retired response',async()=>{
 let resolve;let calls=0;const stopped=[];
 const owner=createGhostNativePreparation({start:async()=>({runId:'a'}),arm:(id,target)=>{calls++;assert.equal(id,'a');assert.equal(target,75);return new Promise(r=>{resolve=r});},stop:async id=>{stopped.push(id);}});
 await owner.prepare();
 const armed=owner.arm(75);
 assert.equal(await owner.arm(75),null);
 owner.close();
 resolve({runId:'a',status:'running',sprint:{targetM:75,invalid:false,finishMs:null}});
 assert.equal(await armed,null);
 assert.equal(owner.current(),null);
 assert.equal(calls,1);
 assert.deepEqual(stopped,['a']);
});
test('GO never waits for a pending native start',async()=>{
 let resolve;let calls=0;const stopped=[];
 const owner=createGhostNativePreparation({start:()=>new Promise(r=>{resolve=r}),arm:async()=>{calls++;},stop:async id=>{stopped.push(id);}});
 const pending=owner.prepare();await Promise.resolve();
 assert.equal(await owner.arm(50),null);
 resolve({runId:'late'});
 assert.equal(await pending,null);
 assert.equal(calls,0);
 assert.deepEqual(stopped,['late']);
});
