import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduleArcadeStartSfx} from '../src/lib/arcadeRaceAudio.ts';
import {createCountdownAudioSession} from '../src/lib/countdownAudioSession.ts';
test('GO handoff preserves only the bounded tones in the chosen clock domain; abort and audio drift stop all',async()=>{
 const originalWindow=globalThis.window, originalNow=Date.now;
 const originalPerformance=Object.getOwnPropertyDescriptor(globalThis,'performance');
 let now=10000,mono=0,ctx;
 class FakeAudio {
  state='running';currentTime=0;destination={};nodes=[];listeners=new Set();
  addEventListener(name,fn){assert.equal(name,'statechange');this.listeners.add(fn);}
  removeEventListener(name,fn){assert.equal(name,'statechange');this.listeners.delete(fn);}
  changeState(state){this.state=state;for(const fn of [...this.listeners])fn();}
  constructor(){ctx=this;}
  createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){return this;}};}
  createOscillator(){
   const node={frequency:{setValueAtTime(){},exponentialRampToValueAtTime(){}},
    stops:[],connect(gain){return gain;},start(at){this.at=at;},stop(at){this.stops.push(at);}};
   this.nodes.push(node);return node;
  }
 }
 try{
  globalThis.window={AudioContext:FakeAudio};Date.now=()=>now;
  const stop=scheduleArcadeStartSfx(13000);
  assert.equal(ctx.nodes.length,5);
  now=13000;ctx.currentTime=3;
  stop(true);
  assert.deepEqual(ctx.nodes.map(n=>n.stops.length),[2,2,2,1,1]);
  ctx.nodes=[];now=20000;ctx.currentTime=10;
  const abort=scheduleArcadeStartSfx(23000);now=21000;ctx.currentTime=11;abort();
  assert.deepEqual(ctx.nodes.map(n=>n.stops.length),[2,2,2,2,2]);
  ctx.nodes=[];now=30000;ctx.currentTime=20;
  const delayed=scheduleArcadeStartSfx(33000);now=33000;ctx.currentTime=20.5;delayed(true);
  assert.deepEqual(ctx.nodes.map(n=>n.stops.length),[2,2,2,2,2]);
  ctx.nodes=[];now=40000;ctx.currentTime=30;
  const suspended=scheduleArcadeStartSfx(43000);now=43000;ctx.currentTime=33;ctx.state='suspended';suspended(true);
  assert.deepEqual(ctx.nodes.map(n=>n.stops.length),[2,2,2,2,2]);
  // Both production countdown modes pass their existing monotonic deadline.
  Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>mono}});
  for(const [wallCorrection,delay,audioDelay,preserve,expected] of [
   [-1000,0,0,true,true],[1000,0,0,true,true],[-250,50,50,true,true],
   [250,700,700,true,true],[0,701,701,true,false],[0,-1,0,true,false],
   [0,0,-79,true,true],[0,0,-81,true,false],[0,0,151,true,false],
   [0,0,0,false,false]
  ]){
   ctx.nodes=[];ctx.state='running';ctx.currentTime=50;mono=10000;now=100000;
   const finish=scheduleArcadeStartSfx(103000,13000);
   assert.equal(ctx.nodes.length,5);
   assert.equal(ctx.nodes[3].at,53);
   mono=13000+delay;now=103000+delay+wallCorrection;
   ctx.currentTime=53+audioDelay/1000;
   finish(preserve);
   assert.deepEqual(ctx.nodes.map(n=>n.stops.length),expected?[2,2,2,1,1]:[2,2,2,2,2]);
  }
  ctx.nodes=[];ctx.state='running';mono=NaN;
  assert.equal(scheduleArcadeStartSfx(103000,13000),null);
  assert.equal(ctx.nodes.length,0);
  // A fast audio clock may have played the 5-second beep already.
  ctx.nodes=[];ctx.state='running';ctx.currentTime=20;mono=3000;
  const aligned=createCountdownAudioSession(retry=>scheduleArcadeStartSfx(103000,13000,retry),async()=>true);
  aligned.start();const planned=ctx.nodes.length;
  mono=8000;ctx.currentTime=25.2;aligned.checkClock(true);
  assert.equal(ctx.nodes.length-planned,6,'only 4,3,2,1 and the two GO oscillators');
  assert.equal(ctx.nodes[planned].at,26.2);
  assert.ok(ctx.nodes.slice(0,planned).every(n=>n.stops.length===2));
  aligned.close();
  // Late resolution inside the initial 80 ms grace must not revive GO.
  ctx.nodes=[];ctx.state='suspended';mono=11500;
  const late=createCountdownAudioSession(retry=>scheduleArcadeStartSfx(103000,13000,retry),async()=>true);
  late.start();const activation=late.activate();
  mono=13020;ctx.state='running';await activation;
  assert.equal(late.isArmed(),false);assert.equal(ctx.nodes.length,0);
  late.close();
  // Both modes use this same scheduler/session; interrupt a live countdown,
  // then unlock again with the original deadline, not the frozen audio clock.
  for(const interrupted of ['suspended','interrupted','closed']){
   ctx.nodes=[];ctx.state='running';ctx.currentTime=70;mono=10000;
   const session=createCountdownAudioSession(()=>scheduleArcadeStartSfx(103000,13000),async()=>true);
   session.start();const old=ctx.nodes.slice();assert.equal(old.length,5);
   assert.equal(ctx.listeners.size,1);
   mono=11500;ctx.currentTime=70.5;ctx.changeState(interrupted);
   assert.equal(ctx.listeners.size,0);
   assert.ok(old.every(n=>n.stops.length===2));
   const retiredContext=ctx;
   if(interrupted!=='closed')ctx.changeState('running');
   await session.activate();
   const replaced=interrupted==='closed';
   assert.equal(ctx!==retiredContext,replaced);
   const fresh=ctx.nodes.slice(replaced?0:old.length);assert.equal(fresh.length,3);
   assert.equal(fresh[0].at,replaced ? 0.5 : 71);assert.equal(fresh[1].at,replaced?1.5:72);
   assert.equal(ctx.listeners.size,1);
   await session.activate();assert.equal(ctx.nodes.length,replaced?3:8);
   session.close();assert.equal(ctx.listeners.size,0);
   assert.ok(fresh.every(n=>n.stops.length===2));
   assert.ok(old.every(n=>n.stops.length===2));
  }
 }finally{
  Date.now=originalNow;
  if(originalPerformance)Object.defineProperty(globalThis,'performance',originalPerformance);
  else delete globalThis.performance;
  if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;
 }
});
