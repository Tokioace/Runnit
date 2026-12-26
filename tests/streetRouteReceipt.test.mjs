import test from 'node:test'
import assert from 'node:assert/strict'
import {matchesRouteReceipt} from '../src/street/live/routeReceipt.ts'

test('route recovery is bound to the exact own finish, never the most recent time',()=>{
  const expected={ticket:'one',owner:'me',route:'loop',distance:1040.125,ms:140001}
  const run={id:'one',user_id:'me',mode:'route',route_id:'loop',distance:1040.125,ms:140001,review:{complete:true}}
  assert.equal(matchesRouteReceipt(run,expected),true)
  for(const delta of [{id:'two'},{user_id:'other'},{route_id:null},{route_id:'copy'},{ms:140002},
    {mode:'solo'},{distance:1040},{review:undefined},{review:{complete:false}},{review:{complete:1}}]){
    assert.equal(matchesRouteReceipt({...run,...delta},expected),false)
  }
  for(const row of [undefined,null,{},'failed'])assert.equal(matchesRouteReceipt(row,expected),false)
})
