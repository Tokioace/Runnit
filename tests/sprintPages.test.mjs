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
      const rows=Array.from({length:Math.min(args.p_limit??100,total-start)},(_,i)=>{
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

test('10,000 places at 200 ms per page fit the shared deadline with at most three concurrent reads',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  let active=0,peak=0,finished=false
  const {load,calls}=fixture(10000,async()=>{
    peak=Math.max(peak,++active)
    await new Promise(resolve=>setTimeout(resolve,200))
    active--
  })
  const pending=load('runner-9983',60,abort().signal,abort().signal).then(board=>{
    finished=true
    return board
  })
  assert.deepEqual(calls.map(c=>c.p_offset),[0])
  // The first page establishes total and revision. 33 batches follow.
  for(let n=0;n<34;n++){
    assert.equal(finished,false)
    t.mock.timers.tick(200)
    await new Promise(resolve=>setImmediate(resolve))
  }
  assert.equal(finished,true)
  const board=await pending
  assert.equal(peak,3)
  assert.equal(active,0)
  assert.equal(board.scores.length,10000)
  assert.equal(board.mine,board.scores[9982])
  assert.deepEqual(calls.map(c=>c.p_offset),Array.from({length:100},(_,i)=>i*100))
})

test('a verified larger window loads 10,000 places at 500 ms per call in five rounds',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const {load,calls}=fixture(10000,async data=>{
    data.max_page_size=1000
    await new Promise(resolve=>setTimeout(resolve,500))
  })
  const result=load('runner-9983',60,abort().signal)
  assert.equal(calls.length,1)
  assert.ok(!('p_limit' in calls[0]))
  for(const count of [4,7,10,11,11]){
    t.mock.timers.tick(500)
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(calls.length,count)
  }
  const board=await result
  assert.equal(board.mine.rank,9983)
  assert.equal(board.scores[9999].rank,10000)
  assert.deepEqual(calls.slice(1).map(c=>[c.p_offset,c.p_limit]),
    Array.from({length:10},(_,i)=>[100+1000*i,1000]))
})

test('an unrecognised page size stays at 100 and a truncated or revised wider page fails closed',async()=>{
  for(const advertised of [0,null,'1000',1000000]){
    const {load,calls}=fixture(301,data=>{data.max_page_size=advertised})
    assert.equal((await load('runner-300',60,abort().signal)).scores.length,301)
    assert.ok(calls.every(c=>!('p_limit' in c)))
  }
  for(const corrupt of [data=>data.rows.pop(),data=>data.revision='b'.repeat(32),
    data=>data.rows[0].rank_position=1,data=>data.rows[0].look=slots]){
    const {load,calls}=fixture(5100,(data,start)=>{
      data.max_page_size=1000
      if(start===1100)corrupt(data)
    })
    await assert.rejects(load('runner-300',60,abort().signal))
    assert.deepEqual(calls.map(c=>c.p_offset),[0,100,1100,2100])
  }
})

test('out-of-order responses are assembled by offset and checked across every page boundary',async()=>{
  for(const failure of ['none','order','duplicate']){
    const release=Promise.withResolvers()
    const {load,calls}=fixture(505,async(data,start)=>{
      if(start===100)await release.promise
      if(start===200 && failure==='order')data.rows[0].metric_value=8100
      if(start===300 && failure==='duplicate')data.rows[0].user_id='runner-101'
    })
    const pending=load('runner-505',60,abort().signal)
    await new Promise(resolve=>setImmediate(resolve))
    assert.deepEqual(calls.map(c=>c.p_offset),[0,100,200,300])
    release.resolve()
    if(failure!=='none'){
      await assert.rejects(pending)
      assert.equal(calls.length,4)
      continue
    }
    const board=await pending
    assert.deepEqual(board.scores.map(s=>s.rank),Array.from({length:505},(_,i)=>i+1))
    assert.equal(board.mine,board.scores[504])
    assert.deepEqual(calls.map(c=>c.p_offset),[0,100,200,300,400,500])
  }
})

test('a malformed first page cannot launch any parallel requests',async()=>{
  const {load,calls}=fixture(10000,data=>{data.rows[99].look=slots})
  await assert.rejects(load('runner-1',60,abort().signal))
  assert.deepEqual(calls.map(c=>c.p_offset),[0])
})

test('a revised page, transport error, retirement or the original deadline aborts all peers without returning a partial ranking',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  for(const failure of ['revision','transport','session','screen','timeout']){
    const request=abort(),session=abort(),late=Promise.withResolvers(),signals=[]
    const {load,calls}=fixture(10000,async(data,start,signal)=>{
      if(start===0)return
      signals.push(signal)
      if(failure==='revision' && start===200){data.revision='b'.repeat(32);return}
      if(failure==='transport' && start===200)throw Error('offline')
      await late.promise
    })
    const result=assert.rejects(load('runner-1',60,request.signal,session.signal),
      failure==='revision'?/geändert/:failure==='transport'?/offline/:failure==='timeout'?/deadline/:/aborted/)
    if(failure==='screen' || failure==='session'){
      const owner=failure==='session'?session:request
      await new Promise(resolve=>setImmediate(resolve))
      owner.abort()
    }else if(failure==='timeout'){
      await new Promise(resolve=>setImmediate(resolve))
      t.mock.timers.tick(15000)
    }
    await result
    assert.equal(signals.length,3)
    assert.ok(signals.every(signal=>signal.aborted))
    late.resolve()
    await new Promise(resolve=>setImmediate(resolve))
    assert.deepEqual(calls.map(c=>c.p_offset),[0,100,200,300])
    assert.equal(getEventListeners(session.signal,'abort').length,0)
    assert.equal(getEventListeners(request.signal,'abort').length,0)
  }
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

test('the account loader forwards regional filters and never asks a global-only server for local places',async t=>{
  const regions=[{p_scope:'city',p_country:'DE',p_city:'osm:N:1'},{p_scope:'country',p_country:'DE',p_city:null}]
  const {load,calls}=fixture(281)
  const read=(loader,region)=>loader('runner-280',50,abort().signal,abort().signal,region)
  for(const region of regions)assert.equal((await read(load,region)).mine.rank,280)
  assert.deepEqual(calls,regions.flatMap(region=>[0,100,200].map(p_offset=>({...region,p_offset,p_distance_m:50}))))

  const previous=Object.getOwnPropertyDescriptor(globalThis,'__RUNNIT_LEGACY_951__')
  t.after(()=>previous?Object.defineProperty(globalThis,'__RUNNIT_LEGACY_951__',previous):delete globalThis.__RUNNIT_LEGACY_951__)
  const rpc=t.mock.fn()
  for(const [legacy,extended] of [[false,false],[true,true]]){
    globalThis.__RUNNIT_LEGACY_951__=legacy
    const unsupported=createAccountRankingsLoader({rpc},extended)
    for(const region of regions)await assert.rejects(read(unsupported,region),/Regionale Rangliste/)
  }
  assert.equal(rpc.mock.callCount(),0)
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
