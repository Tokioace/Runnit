import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createOfferWatch} from '../src/street/duelFeed.ts'

const offer=id=>({id,status:'open',host_user_id:'runner-'+id,challenger_user_id:null})
test('offer watch keeps tracking displaced IDs and only retires the confirmed hidden marker',()=>{
  const watch=createOfferWatch('me')
  const rows=Array.from({length:501},(_,n)=>offer(String(n)))
  const changes=[]
  const apply=(rows,retired=[])=>watch.apply({rows,retired},event=>changes.push(event))
  apply(rows.slice(1))
  assert.equal(changes.length,500)
  changes.length=0
  apply(rows.slice(0,500))
  assert.equal(changes.length,1)
  assert.equal(changes[0].new.id,'0')
  assert.equal(watch.query().open.length,500)
  apply(rows.slice(0,500))
  assert.ok(watch.query().open.includes('500'))
  apply(rows.slice(0,500),['500','unknown'])
  assert.deepEqual(changes.filter(e=>e.old).map(e=>e.old),[{id:'500'}])
  assert.ok(!watch.query().open.includes('500'))
})
test('a participant follows just one active ID through its final update',()=>{
  const watch=createOfferWatch('me')
  const own={...offer('a'),host_user_id:'me'}
  const changes=[]
  for(const status of ['open','matched','matched','completed']){
    watch.apply({rows:[{...own,status}],retired:[]},e=>changes.push(e.new.status))
    assert.deepEqual(watch.query(),{watch:status==='completed'?undefined:own.id,open:[]})
  }
  assert.deepEqual(changes,['open','matched','completed'])
})
