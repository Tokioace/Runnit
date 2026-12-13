import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createOfferWatch} from '../src/street/duelFeed.ts'

const offer=id=>({id,status:'open',host_user_id:'runner-'+id,challenger_user_id:null})
test('the watch rotates rendered IDs, coalesces changes and ignores foreign rows',()=>{
  const watch=createOfferWatch('me')
  const ids=Array.from({length:501},(_,n)=>String(n))
  const changes=[]
  const apply=(offersKey,retired=[])=>watch.apply({rows:[offer('foreign')],retired,offersKey},e=>changes.push(e))
  assert.deepEqual(watch.query(ids).open,ids.slice(0,500))
  apply('a')
  assert.deepEqual(changes,[])
  changes.length=0
  assert.deepEqual(watch.query(ids).open,['500'])
  apply('a',['500','unknown','1'])
  assert.deepEqual(changes,[{streetDiscovery:true,retired:['500']}])
  changes.length=0
  assert.deepEqual(watch.query(ids).open,ids.slice(0,500))
  apply('a')
  assert.deepEqual(changes,[])
  assert.deepEqual(watch.query(['1','1']).open,['1'])
  apply('b',['1','1'])
  assert.deepEqual(changes,[{streetDiscovery:true,retired:['1']}])
  assert.deepEqual(watch.query().open,[])
  changes.length=0
  apply('c')
  assert.deepEqual(changes,[{streetDiscovery:true,retired:[]}])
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
test('a confirmed lobby can close before the feed sees it, even without location',()=>{
  const watch=createOfferWatch('me')
  const changes=[]
  const apply=row=>watch.apply({rows:[row],retired:[],offersKey:'x'},e=>changes.push(e.new.status))
  assert.deepEqual(watch.query([],'hosted'),{watch:'hosted',open:[]})
  const own={...offer('hosted'),host_user_id:'me',challenger_user_id:'other',status:'abandoned'}
  apply(own)
  apply(own)
  assert.deepEqual(changes,['abandoned'])
  assert.equal(watch.query().watch,undefined)
  apply({...own,id:'new',status:'matched'})
  assert.equal(watch.query([],'hosted').watch,'new')
})
