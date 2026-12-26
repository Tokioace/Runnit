import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import test from 'node:test'
import {nearestPassTicks,observeReplayFrames,reportDuelFailure,watchReplayChecks} from '../scripts/qa-account-duel.mjs'

test('duel inspection keeps only the latest checks, including pending calls, without URLs or payloads',()=>{
  const page=new EventEmitter()
  const checks=watchReplayChecks(page)
  function send(path){
    const req={url:()=>'https://sensitive.test/'+path+'?private=1',body:'private'}
    page.emit('request',req)
    return req
  }
  for(let i=0;i<300;i++)page.emit('requestfinished',send('auth/v1/user'))
  const status=send('rest/v1/rpc/duel_replay')
  const user=send('auth/v1/user')
  send('rest/v1/rpc/duel_replay')
  page.emit('response',{request:()=>status,status:()=>502})
  page.emit('requestfailed',user)
  page.emit('requestfinished',status)
  send('unrelated')
  const rows=checks.read()
  assert.equal(rows.length,8)
  assert.deepEqual(rows.slice(-3).map(r=>[r.kind,r.state,r.status]),[
    ['consent','finished',502],['login','failed',undefined],['consent','pending',undefined]
  ])
  for(const row of rows)assert.ok(row.ageMs>=row.durationMs&&row.durationMs>=0)
  assert.doesNotMatch(JSON.stringify(rows),/sensitive|private|https|auth|rpc/)
  checks.stop()
  assert.deepEqual(page.eventNames(),[])
})

test('browser diagnostics keep bounded relative times and no script or frame metadata',t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'PerformanceObserver')
  t.after(()=>original?Object.defineProperty(globalThis,'PerformanceObserver',original):delete globalThis.PerformanceObserver)
  let receive,closed=0
  const entry={name:'private-url',scripts:['private-token'],entryType:'longtask',startTime:970,duration:60}
  class Observer{
    static supportedEntryTypes=['longtask','long-animation-frame']
    constructor(cb){receive=cb}
    observe({entryTypes}){assert.deepEqual(entryTypes,Observer.supportedEntryTypes)}
    takeRecords(){return [{...entry,entryType:'long-animation-frame',renderStart:1005}]}
    disconnect(){closed++}
  }
  Object.defineProperty(globalThis,'PerformanceObserver',{value:Observer,configurable:true})
  t.mock.method(performance,'now',()=>1200)
  const stop=observeReplayFrames()
  receive({getEntries:()=>Array(90).fill(entry)})
  const result=stop()
  assert.equal(closed,1)
  assert.deepEqual(result.tasks,Array(8).fill({ageMs:230,durationMs:60}))
  assert.deepEqual(result.frames,[{ageMs:230,durationMs:60,renderMs:25}])
  Observer.supportedEntryTypes=[]
  assert.deepEqual(observeReplayFrames()(),{tasks:null,frames:null})
})

test('a failed diagnostic capture cannot replace or swallow the original duel failure',async()=>{
  for(const stuck of [false,true]){
    const original=new Error('finish check')
    const context={distance:100,side:'host',lastCapture:'card',rendering:false}
    const events=[]
    const capture=async(name,timeout)=>{
      events.push([name,timeout])
      if(stuck)throw new Error('capture timeout')
    }
    await assert.rejects(reportDuelFailure(original,context,capture,(...args)=>events.push(args)),
      error=>error===original)
    assert.deepEqual(events,[['Duel check failed',context,original],['failure',3000],
      ...(stuck?[['Duel diagnostic screenshot unavailable']]:[])])
  }
})

test('the replay cut uses the nearest millisecond on both sides of a half-tick',()=>{
  const ticks=ms=>nearestPassTicks(t=>(t-ms)*.0045,5250,7600)
  assert.deepEqual(ticks(6241.5),[6241,6242])
  assert.deepEqual(ticks(6241.499999),[6241])
  assert.deepEqual(ticks(6241.500001),[6242])
  assert.deepEqual(ticks(6242),[6242])
  assert.throws(()=>nearestPassTicks(()=>0,5250,7600))
  assert.throws(()=>nearestPassTicks(t=>6241.5-t,5250,7600))
})
