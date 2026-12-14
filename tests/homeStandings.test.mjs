import test from 'node:test'
import assert from 'node:assert/strict'
import { createHomeStandingsLoader } from '../src/db/homeStandings.ts'

const leader={user_id:'one',username:'First',races_count:1,wins_count:1,rank_position:1,metric_value:8100}
const second={...leader,user_id:'two',username:'Second',rank_position:2,metric_value:8300}
function setup(reply){
  const calls=[]
  const load=createHomeStandingsLoader({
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
