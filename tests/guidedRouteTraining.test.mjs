import test from 'node:test'
import assert from 'node:assert/strict'
import {createGuidedRouteTraining} from '../src/lib/guidedRouteTraining.ts'
import {createAccountRouteTraining} from '../src/lib/accountRouteTraining.ts'

const points=[[0,0],[.001,0]]
const clock=ms=>({wallMs:1_800_000_000_000+ms,monoMs:100+ms,visible:true})
const sample=(ms,m=0,accuracyM=3)=>({longitude:m/111195,latitude:0,accuracyM,timestampMs:clock(ms).wallMs})
const admission=()=>({...clock(0),confirmed:true,sessionSignal:new AbortController().signal})
const begin=()=>createGuidedRouteTraining(points,admission())
function armed(){
  const run=begin()
  run.fix(sample(10),clock(10))
  run.enter(clock(20))
  assert.equal(run.launch(clock(30)).stage,'arming')
  return run
}

test('ordinary admission checks apply before displaying any map position',()=>{
  for(const path of [null,[],[[0,0],[0,.0001]],[[0,0],[0,NaN]]])
    assert.throws(()=>createGuidedRouteTraining(path,admission()))
  for(const patch of [{confirmed:false},{visible:false},{wallMs:NaN},{monoMs:-1},{sessionSignal:AbortSignal.abort()}])
    assert.throws(()=>createGuidedRouteTraining(points,{...admission(),...patch}))
})

test('only explicit entry then launch near A admits an observation taken after the tap',()=>{
  const run=begin()
  assert.equal(run.snapshot().phase,'waiting')
  assert.equal(run.enter(clock(0)).stage,'map')
  const far=run.fix(sample(1,32.6,5),clock(1))
  assert.deepEqual(far.approach,{distanceM:33,bearingDeg:270,radiusM:8})
  assert.equal(run.enter(clock(2)).near,false)
  assert.equal(run.fix(sample(3,18.1,15),clock(3)).near,false)
  const atA=run.fix(sample(5,17.9,15),clock(5))
  assert.equal(atA.near,true)
  assert.equal(atA.stage,'map')
  assert.equal(run.launch(clock(10)).stage,'map')
  assert.equal(run.enter(clock(12)).stage,'lobby')
  assert.equal(run.fix(sample(13),clock(14)).stage,'lobby')
  assert.equal(run.launch(clock(30)).stage,'arming')
  for(const t of [13,12,25,25])assert.equal(run.fix(sample(t),clock(31)).stage,'arming')
  const first=run.fix(sample(30),clock(40))
  assert.equal(first.phase,'running')
  assert.equal(first.elapsedMs,0)
  assert.equal(first.fixAgeMs,10)
  for(const field of ['sample','stage','near','approach'])assert.equal(first[field],undefined)
})

test('only the next distinct observation can start, and backing out cancels the tap',()=>{
  const run=begin()
  run.fix(sample(10),clock(10))
  run.enter(clock(10))
  run.launch(clock(10))
  assert.equal(run.fix(sample(10),clock(11)).stage,'arming')
  assert.equal(run.back(clock(12)).stage,'map')
  assert.equal(run.fix(sample(13),clock(13)).stage,'map')
  assert.equal(run.enter(clock(14)).stage,'lobby')
  assert.equal(run.back(clock(15)).stage,'map')
  assert.equal(run.launch(clock(16)).stage,'map')
})

test('invalid, weak or distant fixes break readiness and cannot be undone by stale callbacks',()=>{
  const approach=begin()
  assert.equal(approach.fix(sample(-1),clock(0)).sample,undefined)
  assert.equal(approach.fix(sample(1),clock(3002)).sample,undefined)
  const distant=sample(50,9)
  for(const change of [distant,sample(50,0,15.1),sample(50,0,0),sample(50,0,NaN),
    {...sample(50),latitude:86},{...sample(50),longitude:Infinity},sample(5000)]){
    const run=armed()
    const next=run.fix(change,clock(50))
    assert.equal(next.stage,'map')
    assert.equal(next.near,false)
    if(change!==distant)assert.equal(next.sample,undefined)
    if(change.timestampMs===clock(50).wallMs)assert.equal(run.fix(sample(49),clock(51)).near,false)
    assert.equal(run.fix(sample(52),clock(52)).stage,'map')
    assert.equal(run.launch(clock(53)).stage,'map')
  }
})

test('GPS age and outages revoke readiness, including on the next tap or delayed delivery',()=>{
  const run=armed()
  assert.equal(run.tick(clock(3010)).stage,'arming')
  const expired=run.tick(clock(3011))
  assert.equal(expired.stage,'map')
  assert.equal(expired.sample,undefined)
  assert.equal(expired.fixAgeMs,3001)
  assert.equal(armed().fix(sample(4000),clock(4000)).stage,'map')
  const lobby=begin()
  lobby.fix(sample(0),clock(0))
  lobby.enter(clock(1))
  assert.equal(lobby.launch(clock(3001)).stage,'map')
  const interrupted=armed()
  assert.equal(interrupted.interrupt(clock(60)).sample,undefined)
  for(const t of [30,59,60])assert.equal(interrupted.fix(sample(t),clock(61)).near,false)
  assert.equal(interrupted.fix(sample(62),clock(63)).stage,'map')
  assert.equal(interrupted.launch(clock(64)).stage,'map')
  const started=armed()
  started.fix(sample(31),clock(31))
  assert.equal(started.interrupt(clock(32)).phase,'stopped')
})

test('walking to A gets fifteen minutes at most and only usable fixes renew the 45 second window',()=>{
  const run=begin()
  for(let t=0;t<900000;t+=3000){
    const next=run.fix(sample(t,25),clock(t))
    assert.equal(next.stage,'map')
    assert.equal(next.elapsedMs,null)
    assert.equal(next.distanceM,0)
  }
  assert.match(run.fix(sample(900000),clock(900000)).notice,/15 Minuten/)
  assert.equal(run.snapshot().phase,'stopped')
  const stalled=begin()
  stalled.fix(sample(3000,30),clock(3000))
  stalled.fix(sample(3000,30),clock(20000))
  stalled.fix(sample(45000,30,44),clock(45000))
  assert.equal(stalled.tick(clock(47999)).phase,'waiting')
  assert.equal(stalled.fix(sample(48000),clock(48000)).phase,'stopped')
  assert.equal(begin().tick(clock(45000)).phase,'stopped')
})

test('a late launch delegates exactly the same observations and finish as a fresh private engine',()=>{
  const run=begin()
  for(let t=0;t<=60000;t+=2000)run.fix(sample(t,60-t/1000),clock(t))
  run.enter(clock(60100))
  run.launch(clock(60200))
  const reference=createAccountRouteTraining(points,{...admission(),...clock(60200)})
  for(let i=0;i<30;i++){
    const time=61000+i*1000
    const args=[sample(time,i*5),clock(time+250)]
    assert.deepEqual(run.fix(...args),reference.fix(...args))
  }
  assert.equal(run.snapshot().phase,'finished')
  assert.equal(run.snapshot().eligibility,'not-eligible')
  assert.equal(run.stop().phase,'finished')
})

test('a started run retains the original strict watchdog, slot retirement and session safeguards',()=>{
  const run=armed()
  run.fix(sample(50),clock(50))
  assert.equal(run.tick(clock(3050)).phase,'running')
  assert.equal(run.fix(sample(3051),clock(3051)).phase,'stopped')
  const cancelled=armed()
  const stopped=cancelled.stop()
  assert.equal(stopped.phase,'stopped')
  assert.equal(cancelled.fix(sample(60),clock(60)),stopped)
  const owner=new AbortController()
  const retired=createGuidedRouteTraining(points,{...admission(),sessionSignal:owner.signal})
  retired.fix(sample(1),clock(1))
  retired.enter(clock(2))
  retired.launch(clock(3))
  assert.equal(retired.fix(sample(4),clock(4)).phase,'running')
  owner.abort()
  assert.match(retired.snapshot().notice,/Sitzung/)
  assert.equal(retired.snapshot().elapsedMs,null)
})

test('only the current immutable waiting sample is exposed, never after stop, session loss or clock errors',()=>{
  const controller=new AbortController()
  const path=structuredClone(points)
  const run=createGuidedRouteTraining(path,{...admission(),sessionSignal:controller.signal})
  path[0][0]=42
  const input={...sample(1),debug:'not retained'}
  const atA=run.fix(input,clock(1))
  input.longitude=100
  assert.equal(atA.near,true)
  assert.ok(Object.isFrozen(atA) && Object.isFrozen(atA.sample))
  assert.deepEqual(atA.sample,sample(1))
  controller.abort()
  assert.equal(run.snapshot().sample,undefined)
  assert.equal(run.fix(sample(2),clock(2)).phase,'stopped')
  assert.equal(armed().stop('permission').sample,undefined)
  for(const patch of [{visible:false},{monoMs:101},{wallMs:NaN},{monoMs:Infinity},{wallMs:clock(301).wallMs}]){
    const training=armed()
    const stopped=training.fix(sample(50),{...clock(50),...patch})
    assert.equal(stopped.phase,'stopped')
    assert.equal(stopped.sample,undefined)
    assert.equal(training.enter(clock(70)),stopped)
  }
})
