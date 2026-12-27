import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {readActiveDuelId} from '../src/lib/activeDuelStorage.ts'
import {inspectDuelRecovery, inspectFinishRecovery, inspectPendingFinish, inspectDuelStart, hasFinishClockConflict, parsePendingFinish, rememberPendingFinish, readPendingDuelId, hasPendingDuelFinish, readPendingFinish,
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

test('old hint, saved finish and server UUID match without rewriting either storage version',t=>{
  const {data,storage}=fixture(t)
  const hint='runnit:active-duel:v1:'+userId
  const server='abcfed01-0000-4000-8000-000000000003'
  const mixed='aBcFeD01-0000-4000-8000-000000000003'
  const changes=[]
  storage.setItem=(key,value)=>{changes.push(['write',key]);data.set(key,value)}
  storage.removeItem=key=>{changes.push(['remove',key]);data.delete(key)}
  for(const targetDistanceM of [50,60,75,100]){
    const key=targetDistanceM===60?v2:v1
    const saved={...finish,duelId:server.toUpperCase(),targetDistanceM}
    const bytes=JSON.stringify(saved,null,2)
    data.set(hint,mixed)
    data.set(key,bytes)
    pruneRaceRecoveryStorage()
    assert.equal(readActiveDuelId(userId),server)
    assert.equal(readPendingDuelId(userId),server)
    for(const wanted of [server,mixed,saved.duelId]){
      const restored=readPendingFinish(userId,wanted)
      assert.deepEqual(restored,{...saved,duelId:server,metrics:undefined})
      assert.deepEqual(parsePendingFinish(saved,userId,wanted),restored)
      assert.equal(rememberPendingFinish(restored),true)
    }
    assert.equal(rememberPendingFinish({...saved,duelId:server,timeMs:8000}),false)
    assert.equal(readPendingFinish(userId,[server]),null)
    assert.equal(readPendingFinish([userId],server),null)
    assert.equal(parsePendingFinish({...saved,duelId:[server]},userId,server),null)
    assert.equal(parsePendingFinish(saved,userId,server,finish.startedAt+4*3600000+1),null)
    forgetPendingFinish(userId,next)
    forgetPendingFinish(other,server)
    assert.deepEqual([...data],[[hint,mixed],[key,bytes]])
    assert.deepEqual(changes,[])
    forgetPendingFinish(userId,server)
    assert.deepEqual(changes.splice(0),[['remove',key]])
    assert.deepEqual([...data],[[hint,mixed]])
  }
})

test('a case-insensitive dismissal cannot remove a replacement or a foreign receipt',t=>{
  const {data,storage}=fixture(t)
  const server='abc00001-0000-4000-8000-000000000003'
  const saved={...finish,duelId:server.toUpperCase()}
  const foreign=JSON.stringify({...saved,userId:other})
  data.set(v2,foreign)
  forgetPendingFinish(userId,server)
  assert.equal(data.get(v2),foreign)
  data.set(v2,JSON.stringify(saved))
  const replacement=JSON.stringify({...finish,duelId:next})
  const get=storage.getItem
  let reads=0
  storage.getItem=k=>{
    if(k===v2 && ++reads===2)data.set(k,replacement)
    return get(k)
  }
  forgetPendingFinish(userId,server)
  assert.equal(data.get(v2),replacement)
})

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
  const extract=(start,end)=>stripTypeScriptTypes(map.slice(map.indexOf('const '+start+' ='),map.indexOf('const '+end+' =')))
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
  await retry.retryFinishedTime(duelId,()=>true)
  assert.deepEqual(events,[['secured',null],['submit',finish,{...finish,metrics:undefined}]])
})

test('a pre-start check keeps readable evidence when the other slot fails and never writes',t=>{
  const {data,storage}=fixture(t)
  const changes=[]
  storage.setItem=(...args)=>changes.push(args)
  storage.removeItem=(...args)=>changes.push(args)
  let broken
  storage.getItem=key=>{
    if(key===broken)throw Error('storage unavailable')
    return data.get(key)??null
  }
  assert.equal(inspectPendingFinish('bad-id'),'unavailable')
  for(const [key,failed] of [[v1,v2],[v2,v1]]){
    data.clear()
    broken=failed
    assert.equal(inspectPendingFinish(userId),'unavailable')
    assert.equal(inspectDuelStart(userId),'unavailable')
    assert.equal(inspectPendingFinish(other),'free')
    data.set(key,JSON.stringify({...finish,startedAt:Date.now()+90000}))
    assert.equal(inspectPendingFinish(userId),'clock')
    assert.equal(inspectDuelStart(userId),'occupied')
    data.set(key,JSON.stringify(finish))
    assert.equal(inspectPendingFinish(userId),'pending')
    assert.equal(inspectDuelStart(userId),'occupied')
  }
  t.mock.method(Date,'now',()=>NaN)
  assert.equal(inspectPendingFinish(other),'unavailable')
  assert.deepEqual(changes,[])
})

for(const [distance,key] of [[50,v1],[60,v2],[60,v1],[100,v1]])test('clock rollback protects '+distance+' m in '+key.split(":")[2]+' until the same finish is plausible again',t=>{
  const {data}=fixture(t)
  const end=1800000000000
  const original={...finish,targetDistanceM:distance,startedAt:end-86400000,measurementStartedAt:end-finish.timeMs}
  if(distance===50){
    original.startedAt=original.measurementStartedAt
    delete original.measurementStartedAt
  }
  const encoded=JSON.stringify(original)
  data.set(key,encoded)
  let now=end-120000
  t.mock.method(Date,'now',()=>now)
  pruneRaceRecoveryStorage()
  assert.equal(readPendingDuelId(userId),null)
  assert.equal(readPendingFinish(userId,duelId),null)
  assert.equal(hasFinishClockConflict(userId),true)
  assert.equal(hasFinishClockConflict(other),false)
  assert.equal(inspectPendingFinish(userId),'clock')
  assert.equal(inspectPendingFinish(other),'free')
  assert.equal(inspectDuelStart(userId),'occupied')
  assert.equal(hasPendingDuelFinish(userId),true)
  assert.equal(rememberPendingFinish({...finish,targetDistanceM:key===v1?50:60,duelId:next,startedAt:now-10000}),false)
  forgetPendingFinish(userId,duelId)
  assert.deepEqual([...data],[[key,encoded]])
  now=end-2001
  assert.equal(readPendingFinish(userId,duelId),null)
  now=end-2000
  assert.equal(inspectPendingFinish(userId),'pending')
  assert.equal(hasFinishClockConflict(userId),false)
  assert.equal(readPendingDuelId(userId),duelId)
  const recovered=readPendingFinish(userId,duelId)
  assert.equal(recovered.timeMs,original.timeMs)
  assert.equal(recovered.startedAt,original.startedAt)
  assert.equal(recovered.targetDistanceM,distance)
  pruneRaceRecoveryStorage()
  assert.equal(data.has(distance===60?v2:v1),true)
  forgetPendingFinish(userId,duelId)
  assert.equal(inspectDuelStart(userId),'free')
  assert.equal(inspectPendingFinish(userId),'free')
  assert.equal(data.size,0)
})

test('clock hold excludes malformed, wrong-slot, foreign and unbounded times and never hides a valid sibling',t=>{
  const {data}=fixture(t)
  const now=1800000000000
  t.mock.method(Date,'now',()=>now)
  for(const value of [{...finish,timeMs:-1},{...finish,userId:other},{...finish,targetDistanceM:50},
    {...finish,measurementStartedAt:now+4*3600000},{...finish,duelId:'unknown'}]){
    data.set(v2,JSON.stringify({...value,startedAt:now}))
    pruneRaceRecoveryStorage()
    assert.equal(hasFinishClockConflict(userId),false)
    assert.equal(data.size,0)
  }
  data.set(v2,JSON.stringify({...finish,startedAt:now}))
  data.set(v1,JSON.stringify({...finish,targetDistanceM:100,duelId:next,startedAt:now-15000}))
  assert.equal(readPendingDuelId(userId),next)
  assert.equal(readPendingFinish(userId,next).timeMs,finish.timeMs)
  assert.equal(hasFinishClockConflict(userId),true)
  forgetPendingFinish(userId,next)
  assert.equal(data.size,1)
  assert.equal(inspectDuelStart(userId),'occupied')
})

test('a misplaced 50 m entry cannot block the next valid 60 m save before startup cleanup',t=>{
  const {data}=fixture(t)
  const now=Date.now()
  for(const startedAt of [now-20000,now+110000]){
    data.set(v2,JSON.stringify({...finish,duelId:next,targetDistanceM:50,startedAt}))
    assert.equal(inspectDuelStart(userId),'free')
    assert.equal(rememberPendingFinish({...finish,startedAt:now-20000}),true)
    assert.equal(readPendingDuelId(userId),duelId)
  }
})

test('a clock rollback during the exact lookup prevents switching to a new ready match',async t=>{
  const {canReleaseUnconfirmedDuelHint}=await import('../src/lib/duelRecoveryHint.ts')
  const {data:store}=fixture(t)
  const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8')
  const start=map.indexOf('const { data: latest, error: statusError } = await withRequestDeadline')
  const end=map.indexOf('// Never infer termination',start)
  assert.ok(start>0&&end>start)
  const now=Date.now()
  let clock=now
  t.mock.method(Date,'now',()=>clock)
  const saved=JSON.stringify({...finish,startedAt:now-20000})
  store.set(v2,saved)
  const changes=[]
  const scope={
    authUser:{id:userId},activeId:duelId,current:()=>true,direct:false,recoveryController:new AbortController(),
    activeDuelIdRef:{current:duelId},unconfirmedRecoveryHintRef:{current:duelId},
    latestFinishPayloadRef:{current:null},endedDuelIdsRef:{current:new Set()},completedDuelIdsRef:{current:new Set()},
    data:{id:next,target_distance_m:50,status:'matched',host_user_id:userId,challenger_user_id:other,
      host_ready:true,challenger_ready:true,start_at:new Date(now+10000).toISOString()},
    canReleaseUnconfirmedDuelHint,readPendingFinish,duelStartLatch:{current:{accept:()=>true}},
    reserveStoredDuel:()=>inspectFinishRecovery(userId).hold,
    withRequestDeadline:async()=>{clock=now-120000;return {data:null,error:null}},
    forgetActiveDuelId:()=>changes.push('cleared'),applyMatchedDuel:()=>changes.push('replaced')
  }
  assert.equal(readPendingDuelId(userId),duelId)
  await new Function(...Object.keys(scope),'return (async()=>{'+map.slice(start,end)+'})()')(...Object.values(scope))
  assert.deepEqual(changes,[])
  assert.equal(scope.activeDuelIdRef.current,duelId)
  assert.equal(scope.unconfirmedRecoveryHintRef.current,duelId)
  assert.equal(store.get(v2),saved)
  clock=now
  assert.equal(readPendingDuelId(userId),duelId)
})

test('manual status check distinguishes an unreadable, suspended, replaced or removed 60 m finish',async t=>{
  const {data,storage}=fixture(t)
  const get=storage.getItem
  const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8')
  const start=map.indexOf('const check = checkRecoveryRef.current;')
  const end=map.indexOf('}}>{checkingFinish',start)
  assert.ok(start>0 && end>start)
  const now=Date.now()
  let clock=now
  t.mock.method(Date,'now',()=>clock)
  for(const outcome of ['unreadable','clock','replace','remove','unchanged','retired']){
    storage.getItem=get
    clock=now
    const saved=JSON.stringify({...finish,startedAt:now-20000})
    data.set(v2,saved)
    const notices=[],ids=[],holds=[]
    const finishAccountRef={current:userId}
    const check=async()=>{
      if(outcome==='unreadable')storage.getItem=key=>{
        if(key===v2)throw Error('locked')
        return get(key)
      }
      if(outcome==='clock')clock-=120000
      if(outcome==='replace')data.set(v2,JSON.stringify({...finish,duelId:next,startedAt:now-15000}))
      if(outcome==='remove')data.delete(v2)
      if(outcome==='retired')finishAccountRef.current=null
    }
    const ctx={
      checkRecoveryRef:{current:check},checkingFinish:false,finishAccountRef,authUser:{id:userId},
      activeDuelIdRef:{current:duelId},unconfirmedRecoveryHintRef:{current:duelId},recoveredFinishId:duelId,
      setCheckingFinish:()=>{},setRaceNotice:value=>{if(value)notices.push(value)},
      setRecoveredFinishId:id=>ids.push(id),setFinishHold:value=>holds.push(value),
      inspectDuelRecovery,reserveStoredDuel:()=>ids.push(readPendingDuelId(userId))
    }
    await new Function(...Object.keys(ctx),'return (async()=>{'+map.slice(start,end)+'})()')(...Object.values(ctx))
    if(outcome==='remove')assert.match(notices[0],/Keine lokale Zielzeit/)
    else if(outcome==='unchanged')assert.match(notices[0],/Rennstatus noch offen/)
    else assert.deepEqual(notices,[],outcome)
    assert.deepEqual(ids,outcome==='replace'?[next]:outcome==='remove'?[null]:[],outcome)
    assert.deepEqual(holds,outcome==='clock'?['clock']:outcome==='unreadable'?['unavailable']:[],outcome)
    if(outcome==='unreadable'||outcome==='clock'){
      storage.getItem=get
      assert.equal(data.get(v2),saved)
      storage.getItem=get
    clock=now
      assert.equal(readPendingDuelId(userId),duelId)
    }
  }
})

test('a locked hint does not hide an exact finish or restrict another account',t=>{
  const {data,storage}=fixture(t)
  const key='runnit:active-duel:v1:'+userId
  const get=storage.getItem
  data.set(key,next)
  storage.getItem=name=>{
    if(name===key)throw Error('locked')
    return get(name)
  }
  assert.equal(inspectDuelRecovery(other).blocksOffer,false)
  for(const distance of [50,60,100]){
    const slot=distance===60?v2:v1
    const saved=JSON.stringify({...finish,targetDistanceM:distance})
    data.set(slot,saved)
    assert.deepEqual(inspectDuelRecovery(userId),{pending:duelId,hint:null,hold:null,blocksOffer:true})
    assert.equal(data.get(slot),saved)
    assert.equal(data.get(key),next)
    data.delete(slot)
  }
  assert.equal(inspectDuelRecovery(userId).hold,'unavailable')
  storage.getItem=get
  assert.deepEqual(inspectDuelRecovery(userId),{pending:null,hint:next,hold:null,blocksOffer:false})
})

test('a locked active duel alone blocks discovery until the original hint can be read',t=>{
  const {data,storage}=fixture(t)
  const key='runnit:active-duel:v1:'+userId
  const get=storage.getItem
  const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8')
  const start=map.indexOf('const reserveStoredDuel = React.useCallback(() => {')
  const end=map.indexOf('}, [authUser?.id]);',start)
  const holds=[],ids=[]
  const ctx={
    street:false,authUser:{id:userId},finishAccountRef:{current:userId},
    activeDuelIdRef:{current:null},unconfirmedRecoveryHintRef:{current:null},
    endedDuelIdsRef:{current:new Set()},inspectDuelRecovery,
    setFinishHold:value=>holds.push(value),setRecoveredFinishId:id=>ids.push(id)
  }
  const reserve=new Function(...Object.keys(ctx),map.slice(map.indexOf('{',start)+1,end)).bind(null,...Object.values(ctx))
  data.set(key,duelId)
  storage.getItem=name=>{
    if(name===key)throw Error('locked')
    return get(name)
  }
  assert.equal(reserve(),'unavailable')
  assert.equal(ctx.activeDuelIdRef.current,null)
  assert.deepEqual(ids,[])
  ctx.activeDuelIdRef.current=ctx.unconfirmedRecoveryHintRef.current=duelId
  assert.equal(reserve(),'unavailable')
  assert.equal(ctx.activeDuelIdRef.current,duelId)
  ctx.activeDuelIdRef.current=ctx.unconfirmedRecoveryHintRef.current=null
  storage.getItem=get
  reserve()
  assert.equal(ctx.activeDuelIdRef.current,duelId)
  assert.equal(ctx.unconfirmedRecoveryHintRef.current,duelId)
  assert.deepEqual(ids,[null])
  assert.deepEqual(holds,['unavailable','unavailable',null])
  assert.deepEqual([...data],[[key,duelId]])
})

for(const boundary of ['authorization','confirmation','lost reply']){
  test('an interrupted finish wins over a competing join during '+boundary,async t=>{
    const {data,storage}=fixture(t)
    const get=storage.getItem
    const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8')
    const block=map.slice(map.indexOf('const handleJoinRun ='),map.indexOf('// Both views use the exact same secure callbacks'))
      .replace('(run: OpenRun)','(run)')
    const reserveStart=map.indexOf('const reserveStoredDuel = React.useCallback(() => {')
    const reserveEnd=map.indexOf('}, [authUser?.id]);',reserveStart)
    const reservation=map.slice(map.indexOf('{',reserveStart)+1,reserveEnd)
    const guard=map.slice(map.indexOf('const awaitingFinish ='),map.indexOf('const hasConfirmedOrJoiningDuel ='))
    for(const targetDistanceM of [50,60,100])for(const mode of ['saved','clock','locked','hint']){
      const key=mode==='hint'?'runnit:active-duel:v1:'+userId:targetDistanceM===60?v2:v1
      data.clear()
      storage.getItem=get
      const ticket=mode==='hint'?duelId:JSON.stringify({...finish,targetDistanceM,startedAt:Date.now()+(mode==='clock'?60000:-30000)})
      const distance=mode==='hint'?targetDistanceM:60
      const choice={id:next,hostUserId:other,targetDistanceM:distance,distanceMeters:distance}
      const access=Promise.withResolvers(),reply=Promise.withResolvers()
      const writes=[],matches=[],reads=[],holds=[],reserved=[]
      const scope={
        authUser:{id:userId},street:false,finishAccountRef:{current:userId},race:{status:'idle'},
        requireRaceAccount:()=>true,currentUser:{},legacySprint60:()=>false,isSprintDistance:()=>true,
        knownNonOpenRunIdsRef:{current:new Set()},endedDuelIdsRef:{current:new Set()},completedDuelIdsRef:{current:new Set()},
        checkingOffer:{current:null},joiningRunRef:{current:null},hostingRunPendingRef:{current:false},
        activeDuelIdRef:{current:null},unconfirmedRecoveryHintRef:{current:null},
        inspectDuelRecovery,latestFinishPayloadRef:{current:null},
        setFinishHold:value=>holds.push(value),setRecoveredFinishId:value=>reserved.push(value),
        requestDuelAccess:()=>access.promise,requestMatchRecoveryRef:{current:()=>reads.push('status')},
        supabase:{},joinDuel:(_,id)=>{writes.push(id);return reply.promise},
        applyMatchedDuel:row=>matches.push(row),setRaceNotice(){},setDiscoveryRefreshTick(){},
        classifyDuelJoinError:()=> 'unknown'
      }
      const reserve=new Function(...Object.keys(scope),reservation)
      const join=new Function(...Object.keys(scope),'reserveStoredDuel',guard+block+'return handleJoinRun;')(
        ...Object.values(scope),reserve.bind(null,...Object.values(scope)))
      const pending=join(choice)
      if(boundary!=='authorization'){
        access.resolve({})
        await Promise.resolve()
        assert.deepEqual(writes,[next])
      }
      data.set(key,ticket)
      if(mode==='locked'||mode==='hint')storage.getItem=name=>{
        if(name===key)throw Error('locked')
        return get(name)
      }
      access.resolve({})
      if(boundary==='lost reply')reply.reject(Error('offline'))
      else reply.resolve({id:next,status:'matched',host_user_id:other,challenger_user_id:userId,target_distance_m:distance})
      await pending
      assert.deepEqual(writes,boundary==='authorization'?[]:[next])
      assert.deepEqual(matches,[])
      assert.deepEqual(holds,[mode==='locked'||mode==='hint'?'unavailable':mode==='clock'?'clock':null])
      assert.deepEqual(reserved,mode==='saved'?[duelId]:[])
      assert.deepEqual(reads,['status'])
      assert.equal(scope.joiningRunRef.current,null)
      assert.equal(scope.checkingOffer.current,null)
      assert.deepEqual([...data],[[key,ticket]])
    }
  })
}

test('partial storage reads cannot replace a reserved finish with an older duel or release it',t=>{
  const {data,storage}=fixture(t)
  const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8')
  const start=map.indexOf('const reserveStoredDuel = React.useCallback(() => {')
  const end=map.indexOf('}, [authUser?.id]);',start)
  assert.ok(start>0 && end>start)
  const original=storage.getItem
  for(const [newer,older] of [[v2,v1],[v1,v2]]){
    const targetDistanceM=newer===v2?60:50
    const saved=JSON.stringify({...finish,targetDistanceM})
    data.set(newer,saved)
    data.set(older,JSON.stringify({...finish,duelId:next,targetDistanceM:older===v2?60:100,startedAt:finish.startedAt-9000}))
    const changes=[],holds=[]
    const ctx={
      street:false,authUser:{id:userId},finishAccountRef:{current:userId},
      activeDuelIdRef:{current:duelId},unconfirmedRecoveryHintRef:{current:duelId},
      endedDuelIdsRef:{current:new Set()},inspectDuelRecovery,
      setFinishHold:value=>holds.push(value),setRecoveredFinishId:value=>changes.push(value)
    }
    const reserve=new Function(...Object.keys(ctx),map.slice(map.indexOf('{',start)+1,end))
    storage.getItem=key=>{
      if(key===newer)throw Error('locked')
      return original(key)
    }
    assert.equal(reserve(...Object.values(ctx)),'unavailable')
    assert.deepEqual(changes,[])
    assert.equal(ctx.activeDuelIdRef.current,duelId)
    assert.equal(ctx.unconfirmedRecoveryHintRef.current,duelId)
    storage.getItem=original
    reserve(...Object.values(ctx))
    assert.deepEqual(holds,['unavailable',null])
    assert.deepEqual(changes,[duelId])
    assert.equal(data.get(newer),saved)
  }
})

test('route admission leaves both finish formats intact through a temporary wall clock jump',t=>{
  const {data,storage}=fixture(t)
  const now=Date.now()
  let at=now
  t.mock.method(Date,'now',()=>at)
  const changes=[]
  storage.setItem=(key,value)=>{changes.push(key);data.set(key,value)}
  storage.removeItem=key=>{changes.push(key);data.delete(key)}
  for(const targetDistanceM of [50,60,100]){
    data.clear()
    const key=targetDistanceM===60?v2:v1
    const saved=JSON.stringify({...finish,targetDistanceM,startedAt:now-30000})
    data.set(key,saved)
    for(const delta of [0,5*3600000,-5*3600000,0]){
      at=now+delta
      // The four-hour admission window still applies. Only the dedicated
      // recovery sweep or an exact read may prune obsolete records.
      assert.equal(hasPendingDuelFinish(userId),delta===0)
      assert.equal(data.get(key),saved)
      assert.deepEqual(changes,[])
    }
    assert.equal(readPendingDuelId(userId),duelId)
  }
})

test('route GPS checks distinguish lost storage, suspended time, pending finish and changed duel',t=>{
  const {data,storage}=fixture(t)
  const screen=readFileSync(new URL('../src/screens/AccountRouteTraining.tsx',import.meta.url),'utf8')
  const start=screen.indexOf('function valid() {')
  const end=screen.indexOf('async function identity()',start)
  assert.ok(start>0&&end>start)
  const reset=[],attempt=new AbortController()
  let locked,hint=null,checks=0
  const get=storage.getItem
  storage.getItem=key=>{
    if(key===locked)throw Error('locked')
    return get(key)
  }
  const scope={
    signal:attempt.signal,sessionSignal:new AbortController().signal,current:{current:attempt},attempt,
    document:{visibilityState:'visible'},assertCurrent:()=>{},userId,initialHint:null,
    inspectActiveDuelId:()=>hint,inspectPendingFinish,reset:why=>reset.push(why),
    duelError:'duel',storageError:'storage',clockError:'clock',slot:{valid:()=>{checks++;return true}},
  }
  const valid=new Function(...Object.keys(scope),screen.slice(start,end)+'return valid;')(...Object.values(scope))
  assert.equal(valid(),true)
  for(const [key,targetDistanceM] of [[v1,50],[v2,60],[v1,100]]){
    const original=JSON.stringify({...finish,targetDistanceM})
    data.set(key,original)
    locked=key
    assert.equal(valid(),false)
    assert.equal(reset.pop(),'storage')
    locked=undefined
    assert.equal(valid(),false)
    assert.equal(reset.pop(),'duel')
    assert.equal(data.get(key),original)
    data.set(key,JSON.stringify({...finish,targetDistanceM,startedAt:Date.now()+60000}))
    assert.equal(valid(),false)
    assert.equal(reset.pop(),'clock')
    data.delete(key)
  }
  hint=next
  assert.equal(valid(),false)
  assert.equal(reset.pop(),'duel')
  hint=null
  assert.equal(valid(),true)
  assert.equal(checks,2)
  attempt.abort()
  assert.equal(valid(),false)
  assert.equal(checks,2)
  assert.deepEqual(reset,[])
})
