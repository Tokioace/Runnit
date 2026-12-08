import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMeasurementLifetime} from '../src/lib/measurementLifetime.ts';
const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');

test('a pending permission continuation cannot start GPS or clear a replacement preparation',async()=>{
 const screen=createMeasurementLifetime(),preparation=createMeasurementLifetime();
 screen.open();preparation.open();
 const screenLive=screen.capture(),first=preparation.capture();
 let resolve,started=0,busy=true;
 const pending=(async()=>{
  try {
   await new Promise(r=>{resolve=r;});
   if(!screenLive()||!first())return;
   started++;
  }finally{if(screenLive()&&first())busy=false;}
 })();
 preparation.close();preparation.open();
 resolve();await pending;
 assert.equal(started,0);
 assert.equal(busy,true);
 assert.equal(preparation.capture()(),true);
});
test('preparation checks its own foreground lifetime before starting the watch',()=>{
 const a=source.indexOf('const prepare ='),b=source.indexOf('// iOS may keep',a);
 assert.ok(a>=0&&b>a);
 const body=source.slice(a,b);
 assert.match(body,/preparationLifetime.current.open\(\);\s*const isPreparing = preparationLifetime.current.capture\(\);/);
 assert.match(body,/const isLive = \(\) => isScreenLive\(\) && isPreparing\(\) && document.visibilityState === 'visible';/);
 assert.match(body,/\.limit\(1\)\.abortSignal\(signal\)\);\s*if \(!measurementAccountCurrent\(isLive, assertAccount\)\) return;/);
 assert.match(body,/finally \{ if \(isLive\(\)\) preparingRef.current = false; \}/);
 assert.match(source,/if \(!gpsLifetime.current.isActive\(\) \|\| document.visibilityState !== 'visible'\) return;/);
});
test('background and pagehide retire preparation and clear the watch before returning to idle',()=>{
 const a=source.indexOf('const retirePreparation ='),b=source.indexOf('const hidden =',a);
 assert.ok(a>=0&&b>a);
 assert.match(source.slice(a,b),/preparationLifetime.current.close\(\);\s*preparingRef.current = false;\s*stopGps\(\);\s*readyRef.current = null;/);
 assert.match(source.slice(a,b),/setCurrentPhase\('idle'\);/);
 for(const name of ['hidden','pageHide']){
  const start=source.indexOf('const '+name+' =',b),end=source.indexOf('};',start);
  assert.ok(start>=0&&end>start);
  const block=source.slice(start,end);
  assert.match(block,/else if \(preparingRef.current \|\| phaseRef.current === 'acquiring' \|\| phaseRef.current === 'ready'\) \{\s*retirePreparation\(/);
  assert.match(block,/else if \(phaseRef.current === 'countdown'\) \{[\s\S]*?retirePreparation\(/);
 }
 const stopStart=source.indexOf('const stopGps =');
 const stopEnd=source.indexOf('const refreshSaved =',stopStart);
 assert.ok(stopStart>=0&&stopEnd>stopStart);
 const stop=source.slice(stopStart,stopEnd);
 assert.match(stop,/gpsLifetime.current.close\(\);[^\n]*\n\s*latestPreparationFixMs.current = null;\s*startFixesRef.current = \[\];\s*const id = watchRef.current;\s*watchRef.current = null;[\s\S]*?clearWatch\(id\)/);
});

test('retired Ghost background handlers cannot interrupt replacement preparation or running measurements',()=>{
 const start=source.indexOf('  useLayoutEffect(() => {\n    let active = true;\n    const retirePreparation');
 const end=source.indexOf('  useLayoutEffect(() => {\n    lifetime.current.open();',start);
 assert.ok(start>=0&&end>start);
 const block=source.slice(start,end).replace('(message: string)','(message)');
 const setup=new Function('useLayoutEffect','lifetime','preparationLifetime','preparingRef','stopGps','readyRef','setFixTimestampMs','setFixIssue','setAccuracyM','setCurrentPhase','setNotice','document','window','phaseRef','interruptedRef','setInterrupted','stopRun','countdownAtRef','countdownClockRef','setCountdownAt',block);
 for(const phase of ['idle','acquiring','ready','countdown','running','finished']){
  for(const event of ['visibilitychange','pagehide']){
   const life=createMeasurementLifetime(),preparation=createMeasurementLifetime();
   life.open();preparation.open();
   const currentPhase={current:phase},preparing={current:phase==='idle'},interrupted={current:false};
   const anchor={current:{timestampMs:1000}},countdown={current:1234},clock={current:{wall:1000,mono:100}};
   const changes=[],listeners=new Map();
   const add=(name,fn)=>listeners.set(name,fn);
   const remove=(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);};
   const doc={visibilityState:'hidden',addEventListener:add,removeEventListener:remove};
   const win={addEventListener:add,removeEventListener:remove};
   const mount=()=>{
    let cleanup;
    setup(fn=>{cleanup=fn();},{current:life},{current:preparation},preparing,
      ()=>changes.push('stopGps'),anchor,()=>changes.push('timestamp'),()=>changes.push('issue'),()=>changes.push('accuracy'),
      value=>{currentPhase.current=value;changes.push(value);},()=>changes.push('notice'),doc,win,currentPhase,interrupted,
      value=>changes.push(['interrupted',value]),value=>{currentPhase.current=value;changes.push(value);},countdown,clock,()=>changes.push('countdown'));
    return cleanup;
   };
   const cleanup=mount(),retired=listeners.get(event);
   assert.equal(typeof retired,'function');
   cleanup();assert.equal(listeners.size,0);
   life.close();life.open();
   const cleanupNext=mount(),current=listeners.get(event);
   retired();
   assert.deepEqual(changes,[]);
   assert.equal(currentPhase.current,phase);
   assert.equal(anchor.current.timestampMs,1000);
   assert.equal(countdown.current,1234);
   assert.equal(interrupted.current,false);
   assert.equal(preparation.isActive(),true);
   if(event==='visibilitychange'){
    doc.visibilityState='visible';current();assert.deepEqual(changes,[]);doc.visibilityState='hidden';
   }
   current();
   if(phase==='running'){
    assert.equal(interrupted.current,true);
    assert.deepEqual(changes,[['interrupted',true],'stopped']);
   }else if(phase==='finished'){
    assert.deepEqual(changes,[]);
   }else{
    assert.equal(currentPhase.current,'idle');
    assert.equal(preparation.isActive(),false);
    assert.equal(preparing.current,false);
    assert.equal(anchor.current,null);
    assert.ok(changes.includes('stopGps'));
    if(phase==='countdown'){assert.equal(countdown.current,null);assert.equal(clock.current,null);}
   }
   changes.length=0;
   life.close();current();assert.deepEqual(changes,[]);
   cleanupNext();assert.equal(listeners.size,0);
  }
 }
});
