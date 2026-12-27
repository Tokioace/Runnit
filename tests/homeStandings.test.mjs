import { pendingConsentWrite, withConsentWrite } from '../src/lib/rankingPrivacy.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHomeStandingsLoader, createAccountRankingsLoader, rankedOpponent } from '../src/db/homeStandings.ts'

const leader={user_id:'one',username:'First',races_count:1,wins_count:1,rank_position:1,metric_value:8100}
const second={...leader,user_id:'two',username:'Second',rank_position:2,metric_value:8300}
function setup(reply,loader=createHomeStandingsLoader){
  const calls=[]
  const load=loader({
    rpc(name,args){
      calls.push({name,args})
      return {abortSignal:async signal=>{
        assert.equal(signal.aborted,false)
        return reply
      }}
    }
  })
  return {calls,load,signal:new AbortController().signal}
}

test('guest and account home use only the public three-place ranking and never pass a viewer to the RPC',async()=>{
  for(const distance of [50,60,100]){
    const {calls,load,signal}=setup({data:[second,leader],error:null})
    const guest=await load(undefined,distance,signal)
    assert.deepEqual(guest.scores,[
      {id:'one',name:'First',rank:1,ms:8100},
      {id:'two',name:'Second',rank:2,ms:8300}
    ])
    assert.equal(guest.mine,undefined)
    assert.deepEqual((await load('two',distance,signal)).mine,guest.scores[1])
    assert.equal((await load('absent',distance,signal)).mine,undefined)
    assert.equal(calls.length,3)
    for(const call of calls)assert.deepEqual(call,{
      name:'list_beta_runnit_records',args:{p_metric:'times',p_distance_m:distance,p_limit:3}
    })
  }
})

test('guest ranking distinguishes an empty season from unavailable or malformed public data',async()=>{
  const {load,signal}=setup({data:[],error:null})
  assert.deepEqual((await load(undefined,100,signal)).scores,[])
  for(const response of [
    {data:[],error:{message:'unavailable'}},
    {data:null,error:null},
    {data:[leader,leader]},
    {data:[second]},
    {data:[{...leader,wins_count:2}]},
    {data:[{...leader,metric_value:-1}]},
    {data:[{...leader,metric_value:8.1}]}
  ])await assert.rejects(setup(response).load(undefined,100,signal))
})

test('retired visits and unsupported sprint selections cannot start a home ranking request',async()=>{
  const {calls,load,signal}=setup({data:[],error:null})
  await assert.rejects(load(undefined,60,AbortSignal.abort()))
  await assert.rejects(load(undefined,75,signal))
  assert.deepEqual(calls,[])
})

test('public account ranking uses the same server placements as Home, up to 100 runners',async()=>{
  const data=Array.from({length:100},(_,i)=>({...leader,user_id:'id'+i,rank_position:i+1,metric_value:8100+Math.floor(i/2)}))
  for(const distance of [50,60,100]){
    const {calls,load,signal}=setup({data:data.slice().reverse()},createAccountRankingsLoader)
    const board=await load('id99',distance,signal)
    assert.equal(board.scores.length,100)
    assert.equal(board.mine,board.scores[99])
    assert.equal(board.mine.rank,100)
    assert.equal(board.mine.ms,8149)
    assert.equal(board.scores[98].ms,8149)
    assert.equal((await load(undefined,distance,signal)).mine,undefined)
    assert.equal((await load('id100',distance,signal)).mine,undefined)
    assert.equal(calls.length,3)
    for(const call of calls)assert.deepEqual(call,{
      name:'list_beta_runnit_records',args:{p_metric:'times',p_distance_m:distance,p_limit:100}
    })
  }
  const {load,signal}=setup({data},createAccountRankingsLoader)
  await assert.rejects(load('id99',75,signal))
  await assert.rejects(load('id99',60,AbortSignal.abort()))
  for(const rows of [
    [...data,{...leader,user_id:'id100',rank_position:101}],
    [second],[leader,leader],[leader,{...second,metric_value:8000}],
    [{...leader,metric_value:8100.5}],[{...leader,metric_value:null}]
  ])await assert.rejects(setup({data:rows},createAccountRankingsLoader).load(undefined,60,signal))
})

test('comparison requires both listed times from the same response and does not replace stale selections',async()=>{
  const {load,signal}=setup({data:[leader,second,{...second,user_id:'three',rank_position:3,metric_value:8301}]},createAccountRankingsLoader)
  const board=await load('two',60,signal)
  assert.equal(rankedOpponent(board),board.scores[2])
  assert.equal(rankedOpponent(board,'one'),board.scores[0])
  assert.equal(rankedOpponent(board,'two'),undefined)
  assert.equal(rankedOpponent(board,'missing'),undefined)
  assert.equal(rankedOpponent(await load(undefined,60,signal),'one'),undefined)
  assert.equal(rankedOpponent(await load('absent',60,signal)),undefined)
  assert.equal(rankedOpponent({...board,mine:(await load('two',50,signal)).mine},'one'),undefined)
})

test('retiring a ranking rejects a late response even when transport ignores abort',async()=>{
  let finish
  const deferred=new Promise(resolve=>{finish=resolve})
  const controller=new AbortController()
  const {load}=setup(deferred,createAccountRankingsLoader)
  const request=load('one',50,controller.signal)
  controller.abort()
  finish({data:[leader]})
  await assert.rejects(request,/aborted/)
})

test('a pending opt-out delays both boards only for the current session, even across navigation',async()=>{
  for(const loader of [createHomeStandingsLoader,createAccountRankingsLoader]){
    const {calls,load,signal}=setup({data:[leader]},loader)
    const session=new AbortController().signal
    const leaving=new AbortController()
    const {resolve,promise}=Promise.withResolvers()
    const saving=withConsentWrite(session,()=>promise)
    const first=load('one',50,leaving.signal,session)
    const next=load('one',60,signal,session)
    leaving.abort()
    assert.equal(calls.length,0)
    await load('two',100,signal,new AbortController().signal)
    assert.equal(calls.length,1)
    resolve()
    await saving
    await assert.rejects(first,/aborted/)
    await next
    assert.deepEqual(calls.map(c=>c.args.p_distance_m),[100,60])
    assert.equal(pendingConsentWrite(session),undefined)
  }
})

test('an uncertain change releases readers without sharing a result or allowing competing writes',async()=>{
  const session=new AbortController()
  const {reject,promise}=Promise.withResolvers()
  const saving=withConsentWrite(session.signal,()=>promise)
  const pending=pendingConsentWrite(session.signal)
  assert.ok(pending)
  await assert.rejects(withConsentWrite(session.signal,()=>assert.fail()),/unavailable/)
  reject(Error('timeout'))
  await assert.rejects(saving,/timeout/)
  assert.equal(await pending,undefined)
  assert.equal(pendingConsentWrite(session.signal),undefined)
  assert.equal(await withConsentWrite(session.signal,async()=>true),true)
  session.abort()
  await assert.rejects(withConsentWrite(session.signal,()=>assert.fail()),/unavailable/)
})

test('951 Home never picks a single podium runner from a tie split by historical totals',async t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'__RUNNIT_LEGACY_951__')
  t.after(()=>{
    if(previous)Object.defineProperty(globalThis,'__RUNNIT_LEGACY_951__',previous)
    else delete globalThis.__RUNNIT_LEGACY_951__
  })
  globalThis.__RUNNIT_LEGACY_951__=true
  const rows=times=>times.map((metric_value,i)=>({...leader,metric_value,rank_position:i+1,
    username:'Runner '+i,user_id:'id'+i,races_count:90-i,wins_count:0}))
  for(const distance of [50,100]){
    for(const times of [[7100,7200,7300,7300],[7100,7200,7200,7200],[7100,7100,7100,7100]]){
      const data=rows(times)
      const visible=times.indexOf(times[3])
      const {calls,load,signal}=setup({data:data.toReversed()})
      const board=await load('id3',distance,signal)
      assert.equal(calls[0].args.p_limit,4)
      assert.equal(board.sharedTimeMs,times[3])
      assert.deepEqual(board.scores.map(s=>s.rank),Array.from({length:visible},(_,i)=>i+1))
      assert.equal(board.mine,undefined)
      assert.equal(rankedOpponent(board),undefined)
      const swapped=data.map((row,i)=>i<2?row:{...data[5-i],rank_position:i+1})
      assert.deepEqual(await setup({data:swapped}).load('id3',distance,signal),board)
    }
    const {load,signal}=setup({data:rows([7100,7200,7300,7301])})
    const board=await load('id3',distance,signal)
    assert.equal(board.sharedTimeMs,undefined)
    assert.equal(board.scores.length,3)
    assert.equal(board.mine,undefined)
    assert.equal((await load('id2',distance,signal)).mine.rank,3)
    for(const times of [[7100,7200,7300,7299],[7100,7200,7300,7300.5],[7100,7200,7300,7300,7300]])
      await assert.rejects(setup({data:rows(times)}).load(undefined,distance,signal))
  }
})

test('a mixed legacy ordering cannot choose between opponents with the same time',t=>{
  globalThis.__RUNNIT_LEGACY_951__=true
  t.after(()=>{delete globalThis.__RUNNIT_LEGACY_951__})
  const first={id:'a',ms:7100},second={id:'b',ms:7100}
  for(const ms of [7100,7101]){
    const mine={id:'me',ms}
    for(const scores of [[first,second,mine],[second,first,mine]]){
      const board={mine,scores}
      assert.equal(rankedOpponent(board),undefined)
      assert.equal(rankedOpponent(board,first.id),first)
      assert.equal(rankedOpponent(board,second.id),second)
    }
  }
})
