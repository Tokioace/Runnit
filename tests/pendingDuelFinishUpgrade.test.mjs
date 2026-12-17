import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {rememberPendingFinish, readPendingDuelId, hasPendingDuelFinish, readPendingFinish,
  forgetPendingFinish, pruneRaceRecoveryStorage} from '../src/lib/pendingDuelFinish.ts'

const userId='00000000-0000-4000-8000-000000000001'
const other='00000000-0000-4000-8000-000000000002'
const duelId='00000000-0000-4000-8000-000000000003'
const next='00000000-0000-4000-8000-000000000004'
const v1='runnit:pending-finish:v1:'+userId, v2='runnit:pending-finish:v2:'+userId
const finish={userId,duelId,targetDistanceM:60,timeMs:9001,startedAt:Date.now()-30000}
const archived={...finish,duelId:next,targetDistanceM:75,timeMs:12582,startedAt:finish.startedAt-20000}

function fixture(t) {
  const data=new Map()
  const storage={
    get length(){return data.size},
    key:i=>[...data.keys()][i]??null,
    getItem:key=>data.get(key)??null,
    setItem:(key,value)=>data.set(key,value),
    removeItem:key=>data.delete(key),
  }
  const previous=globalThis.window
  globalThis.window={localStorage:storage}
  t.after(()=>{if(previous===undefined)delete globalThis.window;else globalThis.window=previous})
  return {data,storage}
}

test('60 m is outside the 951 sweep while 50/75/100 m remain readable in the original slot',t=>{
  const {data}=fixture(t)
  for(const targetDistanceM of [50,75,100]){
    data.clear()
    assert.equal(rememberPendingFinish({...archived,targetDistanceM}),true)
    const original=data.get(v1)
    assert.equal(JSON.parse(original).targetDistanceM,targetDistanceM)
    assert.equal(rememberPendingFinish(finish),true)
    assert.equal(JSON.parse(data.get(v2)).targetDistanceM,60)
    pruneRaceRecoveryStorage()
    assert.equal(data.get(v1),original)
    assert.equal(readPendingDuelId(userId),duelId)
    assert.equal(readPendingFinish(userId,next).targetDistanceM,targetDistanceM)
    assert.equal(readPendingFinish(other,duelId),null)
    forgetPendingFinish(other,duelId)
    forgetPendingFinish(userId,next)
    assert.equal(readPendingFinish(userId,duelId).timeMs,9001)
    assert.equal(hasPendingDuelFinish(userId),true)
    forgetPendingFinish(userId,duelId)
    assert.equal(hasPendingDuelFinish(userId),false)
  }
})

test('a pre-upgrade 60 m pending finish is copied once without raw samples or new storage for unrelated accounts',t=>{
  const {data}=fixture(t)
  const original=JSON.stringify({...finish,metrics:{distanceM:61.4,latitude:13,metricsJson:{motionRaw:[2]}}})
  data.set(v1,original)
  assert.equal(readPendingDuelId(userId),duelId)
  assert.deepEqual([...data],[[v1,original]])
  pruneRaceRecoveryStorage()
  const copied=data.get(v2)
  assert.deepEqual([...data.keys()],[v2])
  assert.doesNotMatch(copied,/latitude|motionRaw/)
  assert.equal(readPendingFinish(userId,duelId).metrics.distanceM,61.4)
  pruneRaceRecoveryStorage()
  assert.equal(data.get(v2),copied)
})

test('two 60 m entries cannot overwrite each other during migration, and local time governs discovery and expiry',t=>{
  const {data}=fixture(t)
  const local=finish.startedAt
  data.set(v1,JSON.stringify({...finish,startedAt:local-24*3600000,measurementStartedAt:local}))
  const second=JSON.stringify({...finish,duelId:next,startedAt:local+24*3600000,measurementStartedAt:local-20000})
  data.set(v2,second)
  pruneRaceRecoveryStorage()
  assert.equal(data.get(v2),second)
  assert.equal(readPendingDuelId(userId),duelId)
  assert.equal(readPendingFinish(userId,next).timeMs,9001)
  assert.equal(rememberPendingFinish(archived),false)
  assert.equal(data.size,2)
  pruneRaceRecoveryStorage(local+4*3600000)
  assert.equal(data.size,1)
  assert.equal(JSON.parse(data.get(v2)).duelId,duelId)
  pruneRaceRecoveryStorage(local+4*3600000+1)
  assert.equal(data.size,0)
})

test('quota, denied access, and silent failed writes leave the only copy recoverable',t=>{
  const {data,storage}=fixture(t)
  const original=JSON.stringify(finish)
  const get=storage.getItem
  for(const mode of ['unreadable','quota','ignored']){
    data.set(v1,original)
    storage.getItem=key=>{if(mode==='unreadable'&&key===v2)throw Error('denied');return get(key)}
    storage.setItem=()=>{if(mode==='quota')throw Error('full')}
    pruneRaceRecoveryStorage()
    assert.equal(rememberPendingFinish(archived),false)
    assert.equal(data.get(v1),original)
    assert.equal(readPendingFinish(userId,duelId).timeMs,9001)
    assert.equal(readPendingDuelId(userId),duelId)
  }
  data.clear()
  assert.equal(rememberPendingFinish(finish),false)
  storage.getItem=key=>{if(key===v1)throw Error('denied');return get(key)}
  assert.equal(hasPendingDuelFinish(userId),true)
  data.set(v2,original)
  assert.equal(readPendingFinish(userId,duelId).timeMs,9001)
  forgetPendingFinish(userId,duelId)
  assert.equal(data.size,0)
})

test('a replacement during migration survives readback and cleanup, and v2 rejects unsupported records',t=>{
  const {data,storage}=fixture(t)
  const newer=JSON.stringify({...archived,measurementStartedAt:finish.startedAt+1000})
  data.set(v1,JSON.stringify(finish))
  storage.setItem=(key,value)=>{data.set(key,value);data.set(v1,newer)}
  pruneRaceRecoveryStorage()
  assert.equal(data.get(v1),newer)
  assert.equal(readPendingDuelId(userId),next)
  assert.equal(readPendingFinish(userId,duelId).timeMs,9001)
  forgetPendingFinish(userId,duelId)
  assert.equal(data.get(v1),newer)
  for(const bad of ['{',JSON.stringify(archived),JSON.stringify({...finish,userId:other})]){
    data.set(v2,bad)
    pruneRaceRecoveryStorage()
    assert.deepEqual([...data],[[v1,newer]])
  }
})

test('an explicit local save after a failed 60 m write cannot send or replace another pending result',async t=>{
  const {data,storage}=fixture(t)
  const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8')
  const extract=(start,end)=>map.slice(map.indexOf('const '+start+' ='),map.indexOf('const '+end+' ='))
    .replace('(duelId: string)','(duelId)')
  const actions=new Function('unsavedFinishId','latestFinishPayloadRef','finishAccountRef','activeDuelIdRef',
    'endedDuelIdsRef','completedDuelIdsRef','rememberPendingFinish','setUnsavedFinishId','sendFinishedTime',
    extract('retryLocalFinish','sendFinishedTime')+extract('retryFinishedTime','confirmAbortMatchedDuel')+
    'return {retryLocalFinish,retryFinishedTime}')
  const owner={current:userId},active={current:duelId},ended={current:new Set()},completed={current:new Set()}
  const latest={current:finish},events=[]
  const retry=actions(duelId,latest,owner,active,ended,completed,rememberPendingFinish,
    id=>events.push(['secured',id]),async payload=>events.push(['submit',payload,readPendingFinish(userId,duelId)]))
  const set=storage.setItem
  storage.setItem=()=>{throw Error('quota')}
  assert.equal(rememberPendingFinish(finish),false)
  retry.retryLocalFinish(duelId)
  storage.setItem=set
  retry.retryLocalFinish(next)
  owner.current=null
  retry.retryLocalFinish(duelId)
  owner.current=userId
  active.current=next
  retry.retryLocalFinish(duelId)
  active.current=duelId
  for(const ref of [ended,completed]){
    ref.current.add(duelId)
    retry.retryLocalFinish(duelId)
    ref.current.clear()
  }
  assert.deepEqual(events,[])
  assert.equal(data.size,0)
  for(const conflict of [{...finish,duelId:next},{...finish,timeMs:9100}]){
    data.set(v2,JSON.stringify(conflict))
    retry.retryLocalFinish(duelId)
    assert.equal(data.get(v2),JSON.stringify(conflict))
    assert.deepEqual(events,[])
  }
  data.clear()
  retry.retryLocalFinish(duelId)
  assert.deepEqual(events,[['secured',null]])
  assert.equal(readPendingFinish(userId,duelId).timeMs,finish.timeMs)
  // The server retry also attempts local recovery first, using the same
  // measurement. No implicit retry follows an ambiguous local write.
  data.clear()
  events.length=0
  await retry.retryFinishedTime(duelId)
  assert.deepEqual(events,[['secured',null],['submit',finish,{...finish,metrics:undefined}]])
})
