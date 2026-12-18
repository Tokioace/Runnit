import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import test from 'node:test'
import {watchReplayChecks} from '../scripts/qa-account-duel.mjs'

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
