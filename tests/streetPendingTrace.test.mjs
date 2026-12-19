import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createTraceHandoff, uploadOnce} from '../src/street/live/pendingTrace.ts'

const key={userId:'local-a',duelId:'duel-a',startedAt:1700000000000,targetDistanceM:50,timeMs:7000}
const replay={timeMs:7000,points:Array.from({length:8},(_,i)=>({ms:1000*i,m:Math.round(50*i/7)}))}

test('SPA navigation can recover only the exact finish, stripped of raw sensor fields',()=>{
  const slot=createTraceHandoff(),session=new AbortController()
  const original={...replay,diagnostics:{},points:replay.points.map(p=>({...p,latitude:10,longitude:10}))}
  slot.stage(key,original,session.signal)
  original.points[2].m=0
  assert.deepEqual(slot.read(key),replay)
  for(const changed of [{userId:'local-b'},{duelId:'duel-b'},{startedAt:key.startedAt+1},{targetDistanceM:60}]){
    assert.equal(slot.read({...key,...changed}),undefined)
  }
  slot.discard('local-b',key.duelId)
  assert.deepEqual(slot.read(key),replay)
  session.abort()
  assert.equal(slot.read(key),undefined)
  slot.stage(key,replay,session.signal)
  assert.equal(slot.read(key),undefined)
})

test('incomplete or conflicting measurement cannot replace a missing 1v1 trace',()=>{
  const slot=createTraceHandoff(),session=new AbortController()
  try{
    for(const invalid of [null,{...replay,timeMs:7001},{...replay,points:replay.points.slice(0,7)}]){
      slot.stage(key,invalid,session.signal)
      assert.equal(slot.read(key),undefined)
    }
    slot.stage({...key,timeMs:6900},replay,session.signal)
    assert.equal(slot.read(key),undefined)
    slot.stage(key,replay,session.signal)
    const next={...key,duelId:'duel-b'}
    slot.stage(next,replay,session.signal)
    assert.equal(slot.read(key),undefined)
    slot.discard(key.userId,key.duelId)
    assert.deepEqual(slot.read(next),replay)
    slot.discard(next.userId,next.duelId)
    assert.equal(slot.read(next),undefined)
  }finally{session.abort()}
})

test('five-minute expiry also applies when timers were suspended',t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:key.startedAt})
  const slot=createTraceHandoff(),session=new AbortController()
  slot.stage(key,replay,session.signal)
  t.mock.timers.setTime(key.startedAt+300000)
  assert.equal(slot.read(key),undefined)
  t.mock.timers.tick(1)
  t.mock.timers.setTime(key.startedAt)
  assert.equal(slot.read(key),undefined)
})

test('returning during upload or after lost acknowledgement does not repeat the write',async()=>{
  let count=0,reject
  const send=()=>{
    count++
    return new Promise((_,fail)=>{reject=fail})
  }
  const pending=uploadOnce(replay,false,send)
  assert.equal(uploadOnce(replay,false,send),pending)
  reject(new Error('offline'))
  await assert.rejects(pending,/offline/)
  assert.equal(uploadOnce(replay,false,send),pending)
  assert.equal(count,1)
  const retry=uploadOnce(replay,true,async()=>{count++;return {complete:true}})
  assert.equal(uploadOnce(replay,false,send),retry)
  assert.equal((await retry).complete,true)
  assert.equal(count,2)
})

test('memory hint omits unknown fields and stays scoped to the runner when storage fails',()=>{
  const slot=createTraceHandoff(),session=new AbortController()
  const finish={...key,userId:'11223344-2233-4455-aa55-123456789abc',duelId:'11223344-2233-4455-aa55-123456789def',
    startedAt:Date.now()-8000}
  try{
    slot.stage({...finish,latitude:10,metrics:{metricsJson:{rawSamples:[12]},distanceM:50}},replay,session.signal)
    const hint=slot.hint(finish.userId)
    assert.equal(hint.duelId,finish.duelId)
    assert.equal(hint.timeMs,replay.timeMs)
    assert.equal(hint.metrics.distanceM,50)
    assert.equal(hint.metrics.metricsJson.rawSamples,undefined)
    assert.equal(hint.latitude,undefined)
    assert.equal(slot.hint('other'),undefined)
    session.abort()
    assert.equal(slot.hint(finish.userId),undefined)
  }finally{session.abort()}
})
