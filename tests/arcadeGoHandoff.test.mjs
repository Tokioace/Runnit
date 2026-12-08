import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduleArcadeStartSfx} from '../src/lib/arcadeRaceAudio.ts';
test('GO handoff preserves only the bounded tones in the chosen clock domain; abort and audio drift stop all',()=>{
 const originalWindow=globalThis.window, originalNow=Date.now;
 const originalPerformance=Object.getOwnPropertyDescriptor(globalThis,'performance');
 let now=10000,mono=0,ctx;
 class FakeAudio {
  state='running';currentTime=0;destination={};nodes=[];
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
 }finally{
  Date.now=originalNow;
  if(originalPerformance)Object.defineProperty(globalThis,'performance',originalPerformance);
  else delete globalThis.performance;
  if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;
 }
});
