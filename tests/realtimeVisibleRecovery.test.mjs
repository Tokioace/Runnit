import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {subscribeVisibleRefresh} from '../src/lib/visibleRefresh.ts';
import {createDuelRecoveryQueue} from '../src/lib/duelRecovery.ts';
import {createFinishRefresh} from '../src/lib/finishRefresh.ts';

const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
const finish=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
function events(){
 const listeners=new Map();
 const target=prefix=>({addEventListener:(name,fn)=>listeners.set(prefix+name,fn),removeEventListener:(name,fn)=>{assert.equal(listeners.get(prefix+name),fn);listeners.delete(prefix+name);}});
 return {listeners,window:target('w:'),document:{...target('d:'),visibilityState:'visible'},emit:name=>listeners.get(name)()};
}
test('local discovery polling only ticks while visible; no new interval',()=>{
 const start=map.indexOf('const id = window.setInterval(() => {\n      if (document.visibilityState');
 const end=map.indexOf('return () => window.clearInterval(id);',start);
 assert.ok(start>=0&&end>start);
 let ticks=0,callback;
 const window={setInterval:(fn,ms)=>{assert.equal(ms,90000);callback=fn;return 1;}};
 const document={visibilityState:'hidden'};
 new Function('window','document','setDiscoveryRefreshTick',map.slice(start,end))(window,document,fn=>{ticks=fn(ticks);});
 callback();assert.equal(ticks,0);
 document.visibilityState='visible';callback();assert.equal(ticks,1);
 document.visibilityState='hidden';callback();assert.equal(ticks,1);
});
test('actual match resume handler coalesces discovery ticks and preserves reconnect and websocket request',async()=>{
 const start=map.indexOf('const whenVisible =',map.indexOf('const queue = createDuelRecoveryQueue'));
 const end=map.indexOf('    queue.request();\n    const stopVisibleRefresh =',start);
 assert.ok(start>=0&&end>start);
 let reads=0,ticks=0;const pending=[];
 const queue=createDuelRecoveryQueue(()=>{reads++;return new Promise(r=>pending.push(r));});
 const e=events();
 const handler=new Function('document','queue','setDiscoveryRefreshTick',map.slice(start,end)+'return whenVisible;')(e.document,queue,fn=>{ticks=fn(ticks);});
 const stop=subscribeVisibleRefresh(handler,e.window,e.document,{now:()=>100,pageRestore:true});
 e.emit('w:focus');e.emit('d:visibilitychange');
 assert.equal(reads,1);assert.equal(ticks,1);
 pending.shift()();await Promise.resolve();await Promise.resolve();
 assert.equal(reads,1);
 e.emit('w:pagehide');e.emit('w:focus');e.emit('w:online');
 assert.equal(stop.canPoll(),false);assert.equal(reads,1);
 e.emit('w:pageshow');e.emit('d:visibilitychange');
 assert.equal(stop.canPoll(),true);assert.equal(reads,2);assert.equal(ticks,2);
 pending.shift()();await Promise.resolve();await Promise.resolve();
 e.emit('w:online');assert.equal(reads,3);assert.equal(ticks,3);
 // Existing websocket resubscribe can request independently.
 queue.request();pending.shift()();await Promise.resolve();await Promise.resolve();
 assert.equal(reads,4);
 const late=[...e.listeners.values()];stop();queue.close();pending.shift()();
 for(const fn of late)fn();
 assert.equal(ticks,3);assert.equal(reads,4);assert.equal(e.listeners.size,0);
});
test('actual result resume handler coalesces follow-ups but reconnect remains independent',async()=>{
 const start=finish.indexOf('const onVisible =');
 const end=finish.indexOf('const stopVisibleRefresh =',start);
 assert.ok(start>=0&&end>start);
 const e=events();let reads=0;const pending=[];
 const queue=createFinishRefresh(()=>{reads++;return new Promise(r=>pending.push(r));},()=>assert.fail('read error'));
 const handler=new Function('document','refresh',finish.slice(start,end)+'return onVisible;')(e.document,queue.refresh);
 const stop=subscribeVisibleRefresh(handler,e.window,e.document,{now:()=>100,pageRestore:true});
 e.emit('d:visibilitychange');e.emit('w:focus');assert.equal(reads,1);
 pending.shift()();await Promise.resolve();await Promise.resolve();
 assert.equal(reads,1);
 e.emit('w:online');assert.equal(reads,2);
 e.document.visibilityState='hidden';e.emit('d:visibilitychange');e.emit('w:focus');e.emit('w:online');
 pending.shift()();await Promise.resolve();await Promise.resolve();assert.equal(reads,2);
 e.document.visibilityState='visible';e.emit('d:visibilitychange');assert.equal(reads,3);
 e.emit('w:pagehide');e.emit('w:pageshow');e.emit('w:focus');
 assert.equal(reads,3,'return must queue behind the pending result');
 pending.shift()();await Promise.resolve();await Promise.resolve();
 assert.equal(reads,4);
 const late=[...e.listeners.values()];stop();queue.close();pending.shift()();for(const fn of late)fn();
 assert.equal(reads,4);assert.equal(e.listeners.size,0);
});
