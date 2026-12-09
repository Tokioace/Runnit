import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openEventMsLeft } from '../src/lib/duelExpiry.ts';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

function harness(){
 const source=read('src/lib/visibleDisplayClock.ts');
 const js=source.replace('export function startVisibleDisplayClock(tick: () => boolean, intervalMs: number): () => void','function startVisibleDisplayClock(tick, intervalMs)').replace('let interval: number | null','let interval');
 const timers=new Map(), listeners=new Map();
 let seq=0;
 const document={hidden:false,addEventListener:(k,f)=>listeners.set(k,f),removeEventListener:(k,f)=>{if(listeners.get(k)===f)listeners.delete(k);}};
 const window={setInterval:(fn,ms)=>{timers.set(++seq,{fn,ms});return seq;},clearInterval:id=>timers.delete(id)};
 const start=new Function('window','document',js+'\nreturn startVisibleDisplayClock;')(window,document);
 return {start,timers,listeners,document,visibility:hidden=>{document.hidden=hidden;listeners.get('visibilitychange')?.();}};
}

test('display clock suspends, resumes immediately, and retires queued callbacks',()=>{
 const h=harness();let count=0;
 const close=h.start(()=>{count++;return count<4;},1000);
 assert.equal(count,1);assert.equal(h.timers.size,1);assert.equal(h.listeners.size,1);
 const first=[...h.timers.values()][0];assert.equal(first.ms,1000);
 h.visibility(false);assert.equal(count,1);assert.equal(h.timers.size,1);
 h.visibility(true);assert.equal(h.timers.size,0);first.fn();assert.equal(count,1);
 h.visibility(false);assert.equal(count,2);assert.equal(h.timers.size,1);first.fn();assert.equal(count,2);
 const second=[...h.timers.values()][0];second.fn();assert.equal(count,3);second.fn();assert.equal(count,4);
 assert.equal(h.timers.size,0);assert.equal(h.listeners.size,0);second.fn();close();assert.equal(count,4);
 h.visibility(true);const hiddenClose=h.start(()=>{count++;return true;},80);
 assert.equal(count,4);assert.equal(h.timers.size,0);assert.equal(h.listeners.size,1);
 h.visibility(false);assert.equal(count,5);const third=[...h.timers.values()][0];assert.equal(third.ms,80);
 hiddenClose();third.fn();assert.equal(count,5);assert.equal(h.timers.size,0);assert.equal(h.listeners.size,0);
});

test('open-event display uses current deadline and notifies once without a terminal interval',()=>{
 const src=read('src/components/map/OpenEventCountdown.tsx');
 const from=src.indexOf('  useEffect(() => {'),to=src.indexOf('  const remainingMs',from);
 assert.ok(from>=0&&to>from);
 const effect=src.slice(from,to);
 const launch=new Function('useEffect','expiresAt','latestExpiry','onExpireRef','notifiedExpiry','startVisibleDisplayClock','setNowMs','openEventMsLeft','Date',effect);
 const h=harness(),expiresAt='2026-12-09T12:00:00Z', latestExpiry={current:expiresAt},notifiedExpiry={current:null};
 let now=Date.parse(expiresAt)-2000, notices=0, displayed=0;
 const onExpireRef={current:()=>notices++};
 const mount=deadline=>{let cleanup;launch(fn=>{cleanup=fn();},deadline,latestExpiry,onExpireRef,notifiedExpiry,h.start,v=>{displayed=v;},openEventMsLeft,{now:()=>now});return cleanup;};
 let cleanup=mount(expiresAt);assert.equal(displayed,now);assert.equal(h.timers.size,1);
 h.visibility(true);now+=3000;assert.equal(notices,0);h.visibility(false);
 assert.equal(displayed,now);assert.equal(notices,1);assert.equal(h.timers.size,0);assert.equal(h.listeners.size,0);
 cleanup();cleanup=mount(expiresAt);assert.equal(notices,1);assert.equal(h.timers.size,0);cleanup();
 const newer='2026-12-09T12:01:00Z';latestExpiry.current=newer;cleanup=mount(newer);
 assert.equal(h.timers.size,1);const stale=[...h.timers.values()][0];latestExpiry.current='2026-12-09T12:02:00Z';now=Date.parse(newer);stale.fn();
 assert.equal(notices,1);assert.equal(h.timers.size,0);cleanup();
 assert.match(src,/openEventClockLabel\(expiresAt, nowMs\)/);
 const lab=read('src/screens/SprintArenaLabScreen.tsx');
 assert.match(lab,/if \(startEpochMs === null \|\| race.finished\) return;/);
 assert.match(lab,/startVisibleDisplayClock\(\(\) => \{\s*setNowMs\(Date.now\(\)\);\s*return true;\s*\}, 80\)/);
 assert.match(lab,/Math.max\(0, nowMs - startEpochMs\)/);
});
