import test from 'node:test'
import assert from 'node:assert/strict'
import {getEventListeners} from 'node:events'
import {recordPages} from '../src/db/sprintPages.ts'

const country={p_scope:'country',p_country:'DE',p_city:null}
const make=(metric,edit=()=>{},count=281)=>{
  const calls=[]
  const client={rpc(name,args){
    const offset=args.p_offset
    calls.push(offset)
    assert.equal(name,'list_runnit_record_page')
    assert.deepEqual(args,{...country,p_metric:metric,p_offset:offset})
    return {abortSignal:async signal=>{
      const rows=Array.from({length:Math.min(count-offset,100)},(_,index)=>{
        const rank=offset+index+1
        const score=count-rank
        return {rank_position:rank,user_id:'id-'+rank,username:'Runner '+rank,races_count:score+3,wins_count:score,
          metric_value:({wins:score,streak:score,duels:score+3,speed:1+score/100,acceleration:.1+score/200})[metric]}
      })
      const data={total:count,rows,revision:'1'.repeat(32)}
      await edit(data,offset,signal)
      return {data,error:null}
    }}
  }}
  return {calls,read:(session)=>recordPages(client,metric,new AbortController().signal,country,session)}
}

test('complete record rankings include the runner immediately ahead of place 280 for all five metrics',async()=>{
  for(const metric of ['wins','streak','duels','speed','acceleration']){
    const {calls,read}=make(metric)
    const session=new AbortController()
    const rows=await read(session.signal)
    assert.deepEqual(calls,[0,100,200])
    assert.equal(rows.length,281)
    assert.deepEqual(rows.slice(278).map(r=>r.user_id),['id-279','id-280','id-281'])
    assert.equal(rows[279].rank_position,280)
    assert.ok(rows[278].value>rows[279].value)
    assert.equal(getEventListeners(session.signal,'abort').length,0)
    assert.deepEqual(await make(metric,undefined,0).read(),[])
  }
})

test('incomplete or inconsistent records and unauthorized look fields never become a leaderboard',async()=>{
  for(const [metric,change] of [
    ['wins',d=>d.revision='2'.repeat(32)],
    ['wins',d=>d.rows.pop()],
    ['wins',d=>d.total++],
    ['wins',d=>d.rows[0].user_id='id-2'],
    ['wins',d=>d.rows[0].rank_position=100],
    ['wins',d=>d.rows[0].metric_value--],
    ['duels',d=>d.rows[5].metric_value++],
    ['streak',d=>d.rows[5].metric_value+=.5],
    ['streak',d=>d.rows[5].metric_value++],
    ['speed',d=>d.rows[0].metric_value=4],
    ['speed',d=>d.rows[0].metric_value=16],
    ['acceleration',d=>d.rows[1].metric_value=61],
    ['acceleration',d=>d.rows[0].metric_value=null],
    ['speed',d=>d.rows[0].look=[1]],
  ]){
    const {read,calls}=make(metric,(d,o)=>{if(o===100)change(d)})
    await assert.rejects(read(),/unvollständig|Invalid leaderboard row/)
    assert.deepEqual(calls,[0,100])
  }
})

test('record pages retire in-flight work on logout and accept ties in server order',async()=>{
  const abort=new AbortController()
  let stopped=false
  const {read}=make('duels',(d,o,s)=>{
    if(o!==100)return
    s.addEventListener('abort',()=>{stopped=true})
    abort.abort()
  })
  await assert.rejects(read(abort.signal))
  assert.equal(stopped,true)
  const {read:tied}=make('wins',d=>d.rows.forEach(row=>row.wins_count=row.metric_value=0),1000)
  assert.equal((await tied())[999].user_id,'id-1000')
})
