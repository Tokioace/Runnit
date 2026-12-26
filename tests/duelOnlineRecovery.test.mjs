import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('duel recovery requests a visible reconnect refresh and removes its listener', () => {
  const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
  const start = source.indexOf('const queue = createDuelRecoveryQueue(');
  const end = source.indexOf('// No Realtime subscription', start);
  assert.ok(start >= 0 && end > start);
  const recovery = source.slice(start, end);
  assert.match(recovery, /const stopVisibleRefresh = subscribeVisibleRefresh\(whenVisible, window, document, \{ pageRestore: true \}\)/);
  assert.match(recovery, /active = false;\s*queue\.close\(\);[\s\S]*?stopVisibleRefresh\(\);/);
  assert.match(recovery, /const whenVisible = \(\) => \{\s*if \(document\.visibilityState === 'visible'\) \{\s*queue\.request\(\)/);
  assert.match(recovery, /active = false;\s*queue\.close\(\)/);
});

test('visible websocket resubscription requests the existing scoped match recovery queue', () => {
  const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
  const recovery = source.slice(source.indexOf('// Mobile Safari may suspend Realtime'), source.indexOf('// No Realtime subscription'));
  const realtime = source.slice(source.indexOf('// No Realtime subscription'), source.indexOf('// The server is the authority for expiration'));
  assert.match(recovery, /requestMatchRecoveryRef.current = queue.request;/);
  assert.match(recovery, /if \(requestMatchRecoveryRef.current === queue.request\) \{\s*requestMatchRecoveryRef.current = null;/);
  assert.match(realtime, /\.subscribe\(status => \{\s*if \(!lifetime.isActive\(\) \|\| finishAccountRef.current !== authUser.id\) return;[\s\S]*?if \(status === 'SUBSCRIBED' && document.visibilityState === 'visible'\) \{\s*requestMatchRecoveryRef.current\?\.\(\);\s*\}/);
  // Direct matches, both active terminal events and resubscriptions each request recovery.
  assert.match(realtime,/row.status === 'abandoned'[\s\S]*?if \(activeDuelIdRef.current === row.id\) requestMatchRecoveryRef.current\?\.\(\);/)
  assert.equal((realtime.match(/requestMatchRecoveryRef.current\?\.\(\)/g) ?? []).length, 4);
});

test('a direct private match requests a scoped read only for its own participants',()=>{
 const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8')
 const from=map.indexOf("if (payload.eventType === 'INSERT' && row.status === 'matched'")
 const to=map.indexOf("if (payload.eventType === 'UPDATE' && row.status === 'matched'",from)
 assert.ok(from>=0 && to>from)
 const handle=new Function('payload','row','authUser','requestMatchRecoveryRef','reserveStoredDuel','previewRevisionRef','setPreviewMatchClear',map.slice(from,to))
 for(const eventType of ['INSERT','UPDATE'])for(const status of ['matched','open','completed']){
  for(const id of ['host','peer','outside']){
   let reads=0,reservations=0
   const revision={current:0},clear=[]
   handle({eventType},{status,host_user_id:'host',challenger_user_id:'peer'},{id},{current:()=>reads++},()=>reservations++,revision,value=>clear.push(value))
   assert.equal(revision.current,reads)
   assert.deepEqual(clear,reads?[null]:[])
   assert.equal(reservations,Number(eventType==='UPDATE' && status!=='open' && id!=='outside'))
   assert.equal(reads,Number(eventType==='INSERT' && status==='matched' && id!=='outside'))
  }
 }
})

test('completion checks an active race but still admits results from a second device',()=>{
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8')
 const start=source.indexOf("if (payload.eventType === 'UPDATE' && row.status === 'completed')")
 const end=source.indexOf('setOpenRuns((prev)',start)
 assert.ok(start>=0 && end>start)
 const handle=new Function('payload','row','activeDuelIdRef','requestMatchRecoveryRef','showCompletedDuel',source.slice(start,end))
 for(const active of [null,'race','other'])for(const eventType of ['UPDATE','INSERT','DELETE']){
  const calls=[]
  handle({eventType},{id:'race',status:'completed'},{current:active},{current:()=>calls.push('check')},()=>calls.push('show'))
  assert.deepEqual(calls,eventType!=='UPDATE'||active==='other'?[]:[active?'check':'show'])
 }
})
