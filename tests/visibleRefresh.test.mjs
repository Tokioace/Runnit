import test from 'node:test';
import assert from 'node:assert/strict';
import {subscribeVisibleRefresh} from '../src/lib/visibleRefresh.ts';
import {createFinishRefresh} from '../src/lib/finishRefresh.ts';

function fixture(refresh) {
 const listeners=new Map();
 const target=prefix=>({
  addEventListener:(name,fn)=>{assert.ok(!listeners.has(prefix+name));listeners.set(prefix+name,fn);},
  removeEventListener:(name,fn)=>{assert.equal(listeners.get(prefix+name),fn);listeners.delete(prefix+name);},
 });
 const window=target('w:'),document={...target('d:'),visibilityState:'visible'};
 let time=100;
 const close=subscribeVisibleRefresh(refresh,window,document,()=>time);
 return {listeners,document,close,advance:ms=>{time+=ms;},emit:name=>listeners.get(name)()};
}

test('focus and visible event bursts cause one refresh in either order',()=>{
 for(const first of ['w:focus','d:visibilitychange']){
  let calls=0;
  const f=fixture(()=>calls++);
  f.emit(first);f.advance(25);
  f.emit(first==='w:focus'?'d:visibilitychange':'w:focus');
  f.emit(first);
  assert.equal(calls,1);
  f.advance(250);f.emit('w:focus');assert.equal(calls,2);
  f.close();assert.equal(f.listeners.size,0);
 }
});

test('hidden transitions reset the burst; hidden events never read; reconnect bypasses coalescing',()=>{
 let calls=0;
 const f=fixture(()=>calls++);
 f.emit('w:focus');assert.equal(calls,1);
 f.document.visibilityState='hidden';
 f.emit('d:visibilitychange');f.emit('w:focus');f.emit('w:online');assert.equal(calls,1);
 f.document.visibilityState='visible';
 f.emit('w:focus');f.emit('d:visibilitychange');assert.equal(calls,2);
 f.emit('w:online');assert.equal(calls,3);
 f.close();
});

test('retired subscriptions reject late events and a replacement account starts fresh',()=>{
 let a=0,b=0;
 const old=fixture(()=>a++);
 old.emit('w:focus');
 const late=[...old.listeners.values()];
 old.close();old.close();
 const next=fixture(()=>b++);
 for(const fn of late)fn();
 next.emit('w:focus');next.emit('d:visibilitychange');
 assert.equal(a,1);assert.equal(b,1);
 next.close();
});

test('a resume burst does not schedule an extra history batch, but reconnect and explicit retry still can',async()=>{
 let reads=0;
 const pending=[];
 const queue=createFinishRefresh(()=>{reads++;return new Promise(resolve=>pending.push(resolve));},()=>assert.fail('read error'));
 const f=fixture(()=>{void queue.refresh(true);});
 f.emit('w:focus');f.advance(10);f.emit('d:visibilitychange');
 assert.equal(reads,1);
 pending.shift()();
 await Promise.resolve();await Promise.resolve();
 assert.equal(reads,1);
 f.advance(250);f.emit('w:focus');f.emit('d:visibilitychange');
 assert.equal(reads,2);
 f.emit('w:online');
 await queue.refresh(true);
 pending.shift()();
 await Promise.resolve();
 assert.equal(reads,3);
 pending.shift()();
 await Promise.resolve();await Promise.resolve();
 assert.equal(reads,3);
 f.close();queue.close();
});
