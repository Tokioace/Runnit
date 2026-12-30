import test from 'node:test'
import assert from 'node:assert/strict'
import {getEventListeners} from 'node:events'
import {createAccountRankingsLoader} from '../src/db/homeStandings.ts'
import {sprintPages,encodePodiumLook,decodePodiumLook} from '../src/db/sprintPages.ts'
import {rankingMovement} from '../src/lib/rankingMovement.ts'
import {choices} from '../src/street/motion/settings.ts'

const look=Object.fromEntries(Object.entries(choices).map(([k,a])=>[k,a.length-1]))
const slots=encodePodiumLook(look)
const abort=()=>new AbortController()
function fixture(total,edit=()=>{}) {
  const calls=[]
  const client={rpc(name,args) {
    assert.equal(name,'list_runnit_sprint_page')
    calls.push(args)
    const start=args.p_offset
    return {abortSignal:async signal=>{
      assert.equal(signal.aborted,false)
      const rows=Array.from({length:Math.min(100,total-start)},(_,i)=>{
        const n=start+i+1
        return {rank_position:n,user_id:'runner-'+n,username:'Runner '+n,metric_value:8100+13*n,
          races_count:2,wins_count:1,look:n===2?slots:null}
      })
      const data={total,revision:'a'.repeat(32),rows}
      await edit(data,start,signal)
      return {data,error:null}
    }}
  }}
  return {calls,client,load:createAccountRankingsLoader(client,true)}
}

test('the 280th place, direct target and public looks share one verified 291-runner board',async()=>{
  const {load,calls}=fixture(291)
  const {mine,scores,total}=await load('runner-280',60,abort().signal,abort().signal)
  assert.equal(total,291)
  assert.equal(scores.length,total)
  assert.equal(mine,scores[279])
  assert.equal(mine.rank,280)
  assert.equal(mine.ms-scores[278].ms,13)
  assert.deepEqual(scores[1].look,look)
  assert.equal(scores[0].look,undefined)
  assert.deepEqual(calls,[0,100,200].map(p_offset=>({p_offset,p_distance_m:60,p_city:null,p_country:null,p_scope:'global'})))
})

test('after sign-out the public board reloads without the retired account or its place',async()=>{
  const {load,calls}=fixture(281)
  const session=abort()
  const read=viewer=>load(viewer,60,abort().signal,session.signal)
  const signedIn=await read('runner-280')
  assert.equal(signedIn.mine.rank,280)
  session.abort()
  await assert.rejects(read('runner-280'),/Sitzung beendet/)
  const guest=await read(undefined)
  assert.equal(guest.mine,undefined)
  assert.equal(guest.scores[279].id,'runner-280')
  assert.deepEqual(calls.map(c=>c.p_offset),[0,100,200,0,100,200])
  await assert.rejects(load(undefined,60,AbortSignal.abort(),session.signal),/aborted/)
  assert.equal(calls.length,6)
})

test('the page contract rejects changed, incomplete, duplicate, reordered or privately dressed rows',async()=>{
  for(const tamper of [
    d=>d.revision='b'.repeat(32), d=>d.total--, d=>d.rows.pop(), d=>d.rows.reverse(),
    d=>d.rows[3].user_id='runner-1',d=>d.rows[0].metric_value=1,d=>d.rows[0].rank_position='101',
    d=>d.rows[0].look=slots,d=>d.rows[0].races_count=0,d=>d.rows[0].wins_count=3
  ]) {
    const {load}=fixture(211,(data,start)=>{if(start===100)tamper(data)})
    await assert.rejects(load('runner-1',60,abort().signal))
  }
})

test('no account mutation, no new requests after abort, and no made-up place for unlisted runners',async()=>{
  const task=abort(),session=abort()
  const {load,calls}=fixture(201,()=>task.abort())
  await assert.rejects(load('runner-4',60,task.signal))
  session.abort()
  await assert.rejects(load('runner-4',60,abort().signal,session.signal))
  assert.equal(calls.length,1)
  const empty=await fixture(0).load('runner-1',100,abort().signal)
  assert.deepEqual(empty,{scores:[],total:0,mine:undefined})
})

test('scope is carried on every page, changes never cross a region or distance',async()=>{
  const region={p_scope:'city',p_country:'DE',p_city:'osm:N:1'}
  const {client,calls}=fixture(101)
  const board=await sprintPages(client,'runner-1',50,abort().signal,region)
  assert.deepEqual(calls,[0,100].map(p_offset=>({...region,p_offset,p_distance_m:50})))
  const session=abort().signal
  const compare=(s,d,b)=>rankingMovement(b,d,'runner-1',session,false,s)
  compare('city-a',50,board)
  const other={scores:[{...board.mine,rank:2}],total:2}
  assert.equal(compare('city-b',50,other).size,0)
  assert.equal(compare('city-a',60,other).size,0)
  assert.equal(compare('city-a',50,other).get('runner-1'),-1)
})

test('look projection permits exactly twelve Creator indices',()=>{
  assert.equal(decodePodiumLook(null),undefined)
  assert.deepEqual(decodePodiumLook(slots),look)
  for(const invalid of [undefined,{},[],slots.slice(1),[...slots,0],...slots.map((n,i)=>slots.with(i,n+1)),slots.with(1,.5),slots.with(0,-1),slots.with(0,'0')])
    assert.throws(()=>decodePodiumLook(invalid))
})

test('retiring a login cancels page two immediately even if the transport ignores abort', {timeout:3000}, async()=>{
  const task=abort(),old=abort(),next=abort()
  const started=Promise.withResolvers(),reply=Promise.withResolvers()
  const {load,calls}=fixture(291,(_data,start,request)=>{
    if(start===100 && !old.signal.aborted) {
      started.resolve(request)
      return reply.promise
    }
  })
  const reading=load('runner-280',60,task.signal,old.signal)
  const request=await started.promise
  old.abort()
  assert.equal(request.aborted,true)
  await assert.rejects(reading,/aborted/)
  assert.equal(task.signal.aborted,false)
  assert.equal(getEventListeners(task.signal,'abort').length,0)
  assert.equal(getEventListeners(old.signal,'abort').length,0)
  assert.deepEqual(calls.map(c=>c.p_offset),[0,100])

  // The same account can sign back in while the old reply is outstanding.
  const fresh=await load('runner-280',60,task.signal,next.signal)
  assert.equal(fresh.mine.rank,280)
  reply.resolve()
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(calls.map(c=>c.p_offset),[0,100,0,100,200])
  assert.equal(getEventListeners(next.signal,'abort').length,0)
  assert.equal(getEventListeners(task.signal,'abort').length,0)
})

test('regional pages reject an expired login before dispatch and on the final response',async()=>{
  const region={p_scope:'city',p_country:'DE',p_city:'osm:N:1'}
  for(const stop of ['before','session','screen']) {
    const task=abort(),session=abort()
    const {client,calls}=fixture(101,(_data,start)=>{
      if(start===100)(stop==='screen'?task:session).abort()
    })
    if(stop==='before')session.abort()
    await assert.rejects(sprintPages(client,'runner-1',60,task.signal,region,session.signal))
    assert.deepEqual(calls.map(c=>c.p_offset),stop==='before'?[]:[0,100])
    assert.equal(getEventListeners(task.signal,'abort').length,0)
    assert.equal(getEventListeners(session.signal,'abort').length,0)
    assert.equal(session.signal.aborted,stop!=='screen')
  }
})
