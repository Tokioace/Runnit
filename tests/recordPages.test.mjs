import {recordSpeedPrecision} from '../src/lib/recordSpeed.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {getEventListeners} from 'node:events'
import {recordPages} from '../src/db/sprintPages.ts'
import {recordMovement,rankingMovement,movementLabel} from '../src/lib/rankingMovement.ts'

const country={p_scope:'country',p_country:'DE',p_city:null}
const make=(metric,edit=()=>{},count=281,wide=false)=>{
  const calls=[]
  const client={rpc(name,args){
    const offset=args.p_offset
    calls.push(offset)
    assert.equal(name,'list_runnit_record_page')
    assert.deepEqual(args,{...country,p_metric:metric,p_offset:offset,...(wide && offset?{p_limit:1000}:{})})
    return {abortSignal:async signal=>{
      const rows=Array.from({length:Math.min(count-offset,args.p_limit??100)},(_,index)=>{
        const rank=offset+index+1
        const score=count-rank
        return {rank_position:rank,user_id:'id-'+rank,username:'Runner '+rank,races_count:score+3,wins_count:score,
          metric_value:({wins:score,streak:score,duels:score+3,speed:1+score/100,acceleration:.1+score/200})[metric]}
      })
      const data={total:count,rows,revision:'1'.repeat(32),...(wide?{max_page_size:1000}:{})}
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

test('expanded cross-distance records retain the scope and the last place without releasing outfits',async()=>{
  for(const metric of ['wins','streak','duels','speed','acceleration']){
    const {calls,read}=make(metric,undefined,1201,true)
    const rows=await read()
    assert.deepEqual(calls,[0,100,1100])
    assert.equal(rows[1200].rank_position,1201)
    assert.ok(rows.every(row=>!('look' in row)))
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


test('record movement compares server places within one category, region and login only',()=>{
  const auth=new AbortController()
  const berlin={p_scope:'city',p_country:'DE',p_city:'osm:R:62422'}
  const hamburg={...berlin,p_city:'osm:R:62782'}
  const first=[{user_id:'me',rank_position:280},{user_id:'other',rank_position:279}]
  const second=[{user_id:'other',rank_position:280},{user_id:'me',rank_position:279}]
  const read=(rows,group='speed',scope=berlin,viewer='me',full=true)=>
    recordMovement(rows,group,scope,viewer,auth.signal,full)
  assert.equal(read(first).size,0)
  for(const scope of [country,hamburg,null])assert.equal(read(second,'speed',scope).size,0)
  assert.deepEqual([...read(second)],[['other',-1],['me',1]])
  for(const group of ['acceleration','wins','streak','duels','elo','ladder',50,60,100]){
    assert.equal(read(second,group).size,0)
    assert.equal(read(first,group).get('me'),-1)
  }
  assert.equal(read(second).size,0)
  assert.equal(read(first,'speed',berlin,'me',false).size,0)
  assert.equal(read(second,'speed',berlin,'me',false).get('me'),1)
  assert.equal(read(first,'speed',berlin,'second').size,0)
  assert.equal(read(second,'speed',berlin,'me').size,0)
  assert.equal(read([]).size,0)
  assert.equal(read(first).size,0)
  auth.abort()
  assert.equal(read(second).size,0)
  assert.equal(recordMovement(second,'speed',berlin,'me').size,0)
  assert.equal(recordMovement(second,'speed',berlin,undefined,new AbortController().signal).size,0)
})

test('crossing podium and page boundaries never invents changes for new or withdrawn runners',()=>{
  const session=new AbortController().signal
  const read=rows=>recordMovement(rows.map(([user_id,rank_position])=>({user_id,rank_position})),
    'wins',undefined,'me',session,true)
  read([['a',1],['b',3],['me',280]])
  assert.equal(rankingMovement({scores:[{id:'me',rank:4,ms:6000}]},60,'me',session).size,0)
  const deltas=read([['new',1],['me',2],['b',101]])
  assert.deepEqual([...deltas],[['me',278],['b',-98]])
  assert.equal(movementLabel(deltas.get('me')),'278 Plätze gestiegen seit dem letzten Abruf')
  assert.equal(movementLabel(-1),'1 Platz gefallen seit dem letzten Abruf')
  assert.equal(movementLabel(0),'')
  assert.equal(movementLabel(deltas.get('new')),'')
  assert.equal(movementLabel(deltas.get('a')),'')
  assert.equal(read([['a',3]]).size,0)
})

test('Speed boards keep compact tenths unless hundredths separate different displayed results',()=>{
  const digits=(...speeds)=>recordSpeedPrecision(speeds.map(value=>({value})))
  assert.equal(digits(5,5,4.9),1)
  assert.equal(digits(5,5.0001),1)
  assert.equal(digits(5.04,5.02,5),2)
  assert.equal(digits(5.04,5,5.02),2)
  assert.equal(digits(),1)
})
