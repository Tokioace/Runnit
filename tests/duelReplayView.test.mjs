import test from 'node:test'
import assert from 'node:assert/strict'
import {getEventListeners} from 'node:events'
import {historyWithdrawal,openDuelReplayView,pendingReplayWithdrawals} from '../src/lib/duelReplayView.ts'

const answer=state=>({state,mine:null,peer:null})
const tick=()=>new Promise(resolve=>setImmediate(resolve))
function fixture(t){
  t.mock.timers.enable({apis:['setTimeout']})
  const others=[]
  t.after(()=>{view.dispose();for(const other of others)other.dispose()})
  const globals={
    window:new EventTarget(),
    document:Object.assign(new EventTarget(),{visibilityState:'visible'}),
    navigator:{onLine:true}
  }
  for(const [key,value] of Object.entries(globals)){
    const prior=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(()=>prior?Object.defineProperty(globalThis,key,prior):delete globalThis[key])
  }
  const login=new AbortController()
  const f={calls:[],states:[],login,ttl:60000}
  const attach=(client=f,session=login.signal,duel='race')=>openDuelReplayView(session,duel,async(op,signal)=>{
    client.calls.push(op)
    if(client[op])return client[op](signal)
    if(op==='look_support')return answer('closed')
    if(op==='take')return {...answer('ready'),peer:{timeMs:8200},remainingMs:f.ttl}
    return answer(op==='revoke'?'closed':'ready')
  },next=>{client.current=next;client.states.push(next.phase)})
  f.another=(session,duel)=>{
    const other={calls:[],states:[]}
    Object.assign(other,attach(other,session,duel))
    others.push(other)
    return other
  }
  let view=attach()
  f.issue=action=>view.issue(action)
  f.event=name=>window.dispatchEvent(new Event(name))
  f.replace=()=>{view.dispose();view=attach()}
  return f
}

for(const first of ['pageshow','resume']){
  test('Capacitor and page suspensions each need their own return, first '+first,async t=>{
    const f=fixture(t)
    f.look_support=async()=>answer('available')
    f.take_look=async()=>({...answer('ready'),peer:{timeMs:8200},rivalLook:{hair:3},remainingMs:f.ttl})
    f.issue('status')
    await tick()
    assert.ok(f.current.peer&&f.current.rivalLook)
    const scene=event=>document.dispatchEvent(new Event(event))
    scene('pause')
    assert.deepEqual(f.current,{phase:'paused',peer:undefined,canRevoke:false})
    f.event('pagehide')
    f.event('online')
    scene('visibilitychange')
    if(first==='pageshow')f.event(first)
    else scene(first)
    t.mock.timers.tick(10000)
    await tick()
    assert.equal(f.current.phase,'paused')
    assert.deepEqual(f.calls,['status','look_support','take_look'])
    f.status=async()=>answer('closed')
    if(first==='pageshow')scene('resume')
    else f.event('pageshow')
    await tick()
    assert.deepEqual(f.calls,['status','look_support','take_look','status'])
    assert.equal(f.current.phase,'closed')
    assert.ok(!f.current.rivalLook&&!f.current.peer)
  })
}

test('resume alone clears the old pair before requesting a fresh status and two new lanes',async t=>{
  const f=fixture(t)
  f.issue('status')
  await tick()
  assert.equal(f.current.peer.timeMs,8200)
  const pending=Promise.withResolvers()
  f.status=()=>pending.promise
  f.take=async()=>({...answer('ready'),peer:{timeMs:8210},remainingMs:f.ttl})
  document.dispatchEvent(new Event('resume'))
  assert.equal(f.current.peer,undefined)
  assert.equal(f.current.phase,'checking')
  assert.equal(f.states.at(-2),'paused')
  assert.deepEqual(f.calls,['status','look_support','take','status'])
  pending.resolve(answer('ready'))
  await tick()
  assert.equal(f.calls.at(-1),'take')
  assert.equal(f.current.peer.timeMs,8210)
  f.login.abort()
  for(const name of ['pause','resume'])assert.equal(getEventListeners(document,name).length,0)
})

test('an iOS return retires a delayed take and preserves the manual retry after failure',async t=>{
  const f=fixture(t)
  const late=Promise.withResolvers()
  let download
  f.take=signal=>{download=signal;return late.promise}
  f.issue('status')
  await tick()
  f.status=async()=>{throw Error('offline')}
  document.dispatchEvent(new Event('resume'))
  assert.ok(download.aborted)
  late.resolve({...answer('ready'),peer:{timeMs:8200},remainingMs:f.ttl})
  await tick()
  assert.equal(f.current.phase,'error')
  document.dispatchEvent(new Event('pause'))
  document.dispatchEvent(new Event('resume'))
  await tick()
  assert.deepEqual(f.current,{phase:'error',peer:undefined,canRevoke:true})
  assert.deepEqual(f.calls,['status','look_support','take','status'])
})

test('returning online before pageshow cannot fetch or reveal a cached opponent',async t=>{
  const f=fixture(t)
  assert.deepEqual(f.calls,[])
  f.issue('status')
  await tick()
  assert.ok(f.current.peer)
  f.event('pagehide')
  assert.equal(f.current.peer,undefined)
  f.event('online')
  document.dispatchEvent(new Event('visibilitychange'))
  t.mock.timers.tick(10000)
  await tick()
  assert.deepEqual(f.calls,['status','look_support','take'])
  assert.equal(f.current.phase,'paused')
  f.event('pageshow')
  await tick()
  assert.deepEqual(f.calls,['status','look_support','take','status','take'])
  assert.ok(f.current.peer)
})

test('a late read cannot revive an offline or closed view',async t=>{
  const f=fixture(t)
  const late=Promise.withResolvers()
  f.take=()=>late.promise
  f.issue('status')
  await tick()
  f.event('offline')
  late.resolve({...answer('ready'),peer:{timeMs:1},remainingMs:100})
  await tick()
  assert.equal(f.current.phase,'paused')
  assert.equal(f.current.peer,undefined)
  f.issue('close')
  f.event('online')
  await tick()
  assert.equal(f.current.phase,'idle')
  assert.deepEqual(f.calls,['status','look_support','take'])
})

test('polling and pending responses cannot extend the server display limit',async t=>{
  const f=fixture(t)
  f.ttl=11000
  f.issue('status')
  await tick()
  t.mock.timers.tick(5000)
  await tick()
  const poll=Promise.withResolvers()
  let signal
  f.status=s=>{signal=s;return poll.promise}
  t.mock.timers.tick(5000)
  await tick()
  t.mock.timers.tick(999)
  assert.ok(f.current.peer)
  t.mock.timers.tick(1)
  assert.equal(f.current.phase,'closed')
  assert.ok(signal.aborted)
  poll.resolve(answer('ready'))
  await tick()
  assert.equal(f.current.peer,undefined)
  assert.deepEqual(f.calls,['status','look_support','take','status','status'])
})

test('acknowledged consent can still be withdrawn after a failed download',async t=>{
  const f=fixture(t)
  f.take=()=>Promise.reject(new Error('offline'))
  f.issue('status')
  await tick()
  assert.equal(f.current.phase,'error')
  assert.ok(f.current.canRevoke)
  f.issue('revoke')
  await tick()
  assert.deepEqual(f.calls,['status','look_support','take','revoke'])
  assert.equal(f.current.phase,'closed')
})

test('a withdrawal tapped before the offline event blocks redisplay until confirmed',async t=>{
  const f=fixture(t)
  f.issue('status')
  await tick()
  assert.ok(f.current.peer)
  // The connection flag can change before the browser delivers the event
  // that removes the withdrawal button.
  navigator.onLine=false
  f.issue('revoke')
  assert.equal(f.current.peer,undefined)
  f.event('offline')
  navigator.onLine=true
  f.event('online')
  await tick()
  assert.equal(f.current.phase,'uncertain')
  assert.equal(f.current.peer,undefined)
  assert.ok(f.current.canRevoke)
  assert.deepEqual(f.calls,['status','look_support','take','status'])
  f.issue('revoke')
  await tick()
  assert.equal(f.current.phase,'closed')
  assert.deepEqual(f.calls,['status','look_support','take','status','revoke'])
})

test('withdrawal survives page exit and an uncertain response cannot restore the peer',async t=>{
  const f=fixture(t)
  f.issue('status')
  await tick()
  const mutation=Promise.withResolvers()
  let signal
  f.revoke=s=>{signal=s;return mutation.promise}
  f.issue('revoke')
  assert.equal(f.current.peer,undefined)
  f.event('pagehide')
  f.issue('close')
  f.replace()
  assert.equal(signal.aborted,false)
  mutation.reject(new Error('unknown'))
  await tick()
  f.issue('status')
  await tick()
  assert.equal(f.current.phase,'uncertain')
  assert.ok(f.current.canRevoke)
  assert.equal(f.current.peer,undefined)
  assert.deepEqual(f.calls,['status','look_support','take','revoke','status'])
  f.revoke=undefined
  f.issue('revoke')
  await tick()
  assert.equal(f.current.phase,'closed')
})

test('session retirement cancels even a withdrawal and discards late replies',async t=>{
  const f=fixture(t)
  f.issue('status')
  await tick()
  const mutation=Promise.withResolvers()
  let signal
  f.revoke=s=>{signal=s;return mutation.promise}
  f.issue('revoke')
  f.login.abort()
  assert.ok(signal.aborted)
  mutation.resolve(answer('closed'))
  await tick()
  f.event('pageshow')
  assert.equal(f.current.phase,'idle')
  assert.equal(f.current.peer,undefined)
  assert.deepEqual(f.calls,['status','look_support','take','revoke'])
})

test('missing replay service keeps the local run private and permits an explicit status recheck',async t=>{
  const f=fixture(t)
  f.status=async()=>answer('unavailable')
  f.issue('status')
  await tick()
  assert.deepEqual(f.current,{phase:'unavailable',peer:undefined,canRevoke:false})
  f.issue('share')
  f.event('pagehide')
  f.event('pageshow')
  t.mock.timers.tick(10000)
  await tick()
  assert.deepEqual(f.calls,['status'])
  assert.equal(f.current.phase,'unavailable')
  f.status=async()=>answer('available')
  f.issue('status')
  await tick()
  assert.equal(f.current.phase,'available')
  assert.deepEqual(f.calls,['status','status','look_support'])
})

test('losing replay status clears peer data and cannot confirm an uncertain withdrawal',async t=>{
  const f=fixture(t)
  f.issue('status')
  await tick()
  assert.ok(f.current.peer)
  f.status=async()=>answer('unavailable')
  t.mock.timers.tick(5000)
  await tick()
  assert.deepEqual(f.current,{phase:'error',peer:undefined,canRevoke:true})
  f.revoke=async()=>{throw Error('response lost')}
  f.issue('revoke')
  await tick()
  assert.deepEqual(f.current,{phase:'uncertain',peer:undefined,canRevoke:true})
  f.replace()
  f.issue('status')
  await tick()
  assert.equal(f.current.phase,'uncertain')
  assert.equal(f.calls.filter(action=>action==='take').length,1)
  assert.equal(f.calls.filter(action=>action==='revoke').length,1)
})

test('a closed status without a sprint header cannot confirm a lost withdrawal',async t=>{
  const f=fixture(t)
  f.issue('status')
  await tick()
  assert.ok(f.current.peer)
  f.revoke=async()=>{throw Error('lost')}
  f.status=async()=>answer('closed')
  f.issue('revoke')
  await tick()
  assert.deepEqual(f.current,{phase:'uncertain',peer:undefined,canRevoke:true})
  assert.deepEqual(f.calls,['status','look_support','take','revoke'])
  f.replace()
  f.issue('status')
  await tick()
  assert.deepEqual(f.current,{phase:'uncertain',peer:undefined,canRevoke:true})
  f.replace()
  f.status=async()=>answer('ready')
  f.issue('status')
  await tick()
  assert.equal(f.current.phase,'uncertain')
  assert.equal(f.calls.filter(op=>op==='take').length,1)
  f.revoke=undefined
  f.issue('revoke')
  await tick()
  assert.deepEqual(f.current,{phase:'closed',peer:undefined,canRevoke:false})
  f.replace()
  f.issue('status')
  await tick()
  assert.equal(f.current.phase,'closed')
  assert.equal(f.calls.filter(op=>op==='take').length,1)
})

test('waiting consent survives a remount and a missing status endpoint',async t=>{
  const f=fixture(t)
  f.status=async()=>answer('waiting')
  f.issue('status')
  await tick()
  f.replace()
  f.status=async()=>answer('unavailable')
  f.issue('status')
  await tick()
  assert.deepEqual(f.current,{phase:'error',peer:undefined,canRevoke:true})
  f.issue('revoke')
  await tick()
  assert.deepEqual(f.calls,['status','look_support','status','revoke'])
})

test('a status read overtaking a lost share cannot invite another submission',async t=>{
  const f=fixture(t)
  f.status=async()=>answer('available')
  f.share=async()=>{throw Error('lost')}
  f.issue('status')
  await tick()
  f.issue('share')
  await tick()
  assert.deepEqual(f.current,{phase:'error',peer:undefined,canRevoke:true})
  f.replace()
  f.issue('status')
  await tick()
  f.issue('share')
  await tick()
  assert.deepEqual(f.calls,['status','look_support','share','status','status'])
  f.status=async()=>answer('waiting')
  f.issue('status')
  await tick()
  assert.deepEqual(f.current,{phase:'waiting',peer:undefined,canRevoke:true})
})

test('a read-only closure hides the peer but retains consent controls for this login only',async t=>{
  const f=fixture(t)
  f.issue('status')
  await tick()
  f.status=async()=>answer('closed')
  t.mock.timers.tick(5000)
  await tick()
  assert.deepEqual(f.current,{phase:'closed',peer:undefined,canRevoke:true})
  f.replace()
  f.status=async()=>answer('available')
  f.issue('status')
  await tick()
  assert.deepEqual(f.current,{phase:'error',peer:undefined,canRevoke:true})
  f.login.abort()
  const next=new AbortController()
  let current
  const other=openDuelReplayView(next.signal,'race',f.status,value=>{current=value})
  try{
    other.issue('status')
    await tick()
    assert.deepEqual(current,{phase:'available',peer:undefined,canRevoke:false,canShareLook:true})
  }finally{other.dispose()}
})

test('closing a pending share cannot lose the option to withdraw a late commit',async t=>{
  const f=fixture(t)
  const share=Promise.withResolvers()
  f.share=()=>share.promise
  f.status=async()=>answer('available')
  f.issue('status')
  await tick()
  f.issue('share')
  f.replace()
  f.issue('status')
  await tick()
  assert.deepEqual(f.current,{phase:'error',peer:undefined,canRevoke:true})
  f.issue('revoke')
  await tick()
  share.resolve(answer('ready'))
  await tick()
  assert.deepEqual(f.current,{phase:'closed',peer:undefined,canRevoke:false})
  assert.deepEqual(f.calls,['status','look_support','share','status','revoke'])
})

test('legacy or unavailable Look negotiation still permits only the original trace exchange',async t=>{
  const f=fixture(t)
  f.status=async()=>answer('available')
  for(const failure of [false,true]){
    f.look_support=async()=>{
      if(failure)throw Error('missing')
      return answer('closed')
    }
    f.issue('status')
    await tick()
    assert.deepEqual(f.current,{phase:'available',peer:undefined,canRevoke:false})
    f.issue('share_look')
    await tick()
    assert.deepEqual(f.calls,['status','look_support'])
    if(!failure){
      f.issue('close')
      f.calls.length=0
    }
  }
  f.issue('share')
  await tick()
  assert.deepEqual(f.calls,['status','look_support','share','take'])
  assert.equal(f.current.phase,'ready')
  assert.equal(f.current.rivalLook,undefined)
})

for(const action of ['share','share_look']){
  test('the rival independently selects a Look and it expires with the paired run after '+action,async t=>{
    const f=fixture(t)
    const {teamLook}=await import('../src/street/motion/settings.ts')
    const rivalLook=teamLook(1,false,2)
    f.status=async()=>answer('available')
    f.look_support=async()=>answer('available')
    f.take_look=async()=>({...answer('ready'),peer:{timeMs:8200},remainingMs:8000,rivalLook})
    f.issue('share_look')
    assert.deepEqual(f.calls,[])
    f.issue('status')
    await tick()
    assert.equal(f.current.canShareLook,true)
    f.issue(action)
    await tick()
    assert.deepEqual(f.calls,['status','look_support',action,'take_look'])
    assert.deepEqual(f.current.rivalLook,rivalLook)
    f.status=async()=>answer('ready')
    t.mock.timers.tick(5000)
    await tick()
    assert.deepEqual(f.current.rivalLook,rivalLook)
    t.mock.timers.tick(3000)
    assert.equal(f.current.phase,'closed')
    assert.equal(f.current.rivalLook,undefined)
    assert.equal(f.current.peer,undefined)
    assert.deepEqual(f.calls,['status','look_support',action,'take_look','status'])
  })
}

test('a Look probe cannot outlive the login or revive an abandoned view',async t=>{
  const f=fixture(t)
  const held=Promise.withResolvers()
  f.look_support=()=>held.promise
  f.issue('status')
  await tick()
  assert.deepEqual(f.calls,['status','look_support'])
  f.login.abort()
  held.resolve(answer('available'))
  await tick()
  assert.equal(f.current.phase,'idle')
  assert.deepEqual(f.calls,['status','look_support'])
})

test('unknown Look upload never retries with or without a Look and withdrawal stays available',async t=>{
  const f=fixture(t)
  f.status=async()=>answer('available')
  f.look_support=async()=>answer('available')
  f.share_look=async()=>{throw Error('lost')}
  f.issue('status')
  await tick()
  f.issue('share_look')
  await tick()
  assert.deepEqual(f.current,{phase:'error',peer:undefined,canRevoke:true})
  f.issue('share')
  f.issue('share_look')
  f.issue('revoke')
  await tick()
  assert.deepEqual(f.calls,['status','look_support','share_look','status','revoke'])
  assert.equal(f.current.phase,'closed')
})

for(const action of ['share','share_look']){
  test('a second open view cannot replace consent or an unresolved withdrawal with '+action,async t=>{
    const dispose=[]
    t.after(()=>dispose.forEach(close=>close()))
    const f=fixture(t)
    f.status=f.look_support=async()=>answer('available')
    f.share_look=async()=>answer('waiting')
    f.revoke=async()=>{throw Error('unknown')}
    const stale=()=>{
      const state={calls:[]}
      const view=openDuelReplayView(f.login.signal,'race',async op=>{
        state.calls.push(op)
        return answer(op==='status'||op==='look_support'?'available':'ready')
      },next=>{state.current=next})
      dispose.push(view.dispose)
      view.issue('status')
      return {...view,state}
    }
    f.issue('status')
    const before=stale(),after=stale()
    await tick()
    for(const view of [before,after])assert.equal(view.state.current.canShareLook,true)
    f.issue('share_look')
    await tick()
    assert.equal(f.current.phase,'waiting')
    before.issue(action)
    await tick()
    assert.deepEqual(before.state.current,{phase:'error',peer:undefined,canRevoke:true})
    f.issue('revoke')
    await tick()
    assert.equal(f.current.phase,'uncertain')
    after.issue(action)
    await tick()
    assert.deepEqual(after.state.current,{phase:'uncertain',peer:undefined,canRevoke:true})
    for(const view of [before,after])assert.deepEqual(view.state.calls,['status','look_support'])
    f.status=async()=>answer('ready')
    f.issue('status')
    await tick()
    assert.equal(f.current.phase,'uncertain')
    assert.deepEqual(f.calls,['status','look_support','share_look','revoke','status'])
  })
}

test('one withdrawal clears every matching lane before sending and survives closing its initiator',async t=>{
  const f=fixture(t)
  const second=f.another(),otherRace=f.another(f.login.signal,'other')
  const otherLogin=f.another(new AbortController().signal)
  const players=[f,second,otherRace,otherLogin]
  const {teamLook}=await import('../src/street/motion/settings.ts')
  const rivalLook=teamLook(1,false,2)
  for(const client of players){
    client.look_support=async()=>answer('available')
    client.take_look=async()=>({...answer('ready'),peer:{timeMs:8200},remainingMs:10000,rivalLook})
    client.issue('status')
  }
  await tick()
  for(const client of players)assert.equal(client.current.rivalLook,rivalLook)
  const write=Promise.withResolvers()
  let beforeSend
  f.revoke=()=>{
    beforeSend=[f.current,second.current]
    return write.promise
  }
  f.issue('revoke')
  for(const view of beforeSend)assert.deepEqual(view,{phase:'revoking',canRevoke:false,peer:undefined})
  second.issue('revoke')
  f.issue('close')
  f.replace()
  f.issue('status')
  assert.equal(f.current.phase,'revoking')
  write.resolve(answer('closed'))
  await tick()
  t.mock.timers.tick(5000)
  await tick()
  for(const client of [f,second]){
    assert.deepEqual(client.current,{phase:'closed',canRevoke:false,peer:undefined})
    assert.deepEqual(client.calls,['status','look_support','take_look',...(client===f?['revoke']:[])])
  }
  for(const client of [otherRace,otherLogin]){
    assert.equal(client.current.rivalLook,rivalLook)
    assert.equal(client.current.phase,'ready')
    assert.deepEqual(client.calls,['status','look_support','take_look','status'])
  }
})

for(const stage of ['status','look_support','take_look','share_look']){
  test('a concurrent '+stage+' cannot undo withdrawal or trigger a retry after a lost reply',async t=>{
    const f=fixture(t)
    const second=f.another()
    const held=Promise.withResolvers()
    let signal
    second.status=async()=>answer(stage==='share_look'?'available':'ready')
    second.look_support=async()=>answer('available')
    second[stage]=s=>{signal=s;return held.promise}
    second.issue('status')
    await tick()
    if(stage==='share_look')second.issue('share_look')
    f.issue('status')
    await tick()
    assert.equal(f.current.phase,'ready')
    assert.equal(signal.aborted,false)
    const calls=second.calls.slice()
    f.revoke=async()=>{throw Error('lost')}
    f.issue('revoke')
    assert.equal(signal.aborted,true)
    assert.equal(second.current.phase,'revoking')
    if(stage==='share_look')held.reject(Error('late failure'))
    else held.resolve({...answer('ready'),peer:{timeMs:8200},remainingMs:5000,rivalLook:{model:1}})
    await tick()
    t.mock.timers.tick(10000)
    await tick()
    for(const client of [f,second]){
      assert.deepEqual(client.current,{phase:'uncertain',canRevoke:true,peer:undefined})
    }
    assert.deepEqual(second.calls,calls)
    second.issue('revoke')
    assert.equal(f.current.phase,'revoking')
    await tick()
    assert.deepEqual(second.calls,[...calls,'revoke'])
    assert.deepEqual(f.calls,['status','look_support','take','revoke'])
    for(const client of [f,second])assert.equal(client.current.phase,'closed')
  })
}

test('closed views stay closed and a retired login releases all withdrawal listeners',async t=>{
  const f=fixture(t)
  const closed=f.another(),retired=f.another()
  for(const client of [f,closed,retired])client.issue('status')
  await tick()
  closed.issue('close')
  retired.dispose()
  const states=retired.states.slice()
  const write=Promise.withResolvers()
  f.revoke=()=>write.promise
  f.issue('revoke')
  f.login.abort()
  assert.equal(getEventListeners(f.login.signal,'abort').length,0)
  assert.equal(getEventListeners(window,'online').length,0)
  assert.equal(getEventListeners(document,'visibilitychange').length,0)
  write.resolve(answer('closed'))
  await tick()
  assert.equal(f.current.phase,'idle')
  assert.equal(closed.current.phase,'idle')
  assert.ok(!closed.states.includes('revoking'))
  assert.deepEqual(retired.states,states)
})

test('a failed Look poll stays manual across overlapping background and network events',async t=>{
  const f=fixture(t)
  f.look_support=async()=>answer('available')
  let look={hair:1}
  f.take_look=async()=>({...answer('ready'),peer:{timeMs:8200},rivalLook:look,remainingMs:f.ttl})
  f.issue('status')
  await tick()
  assert.equal(f.current.rivalLook,look)
  f.status=async()=>{throw Error('502')}
  t.mock.timers.tick(5000)
  await tick()
  const failed={phase:'error',peer:undefined,canRevoke:true}
  assert.deepEqual(f.current,failed)
  f.status=undefined
  look={hair:3}
  for(const reason of ['pagehide','offline','hidden','combined']){
    const change=visibility=>{
      document.visibilityState=visibility
      document.dispatchEvent(new Event('visibilitychange'))
    }
    if(reason==='hidden'||reason==='combined')change('hidden')
    if(reason==='pagehide'||reason==='combined')f.event('pagehide')
    if(reason==='offline'||reason==='combined'){
      navigator.onLine=false
      f.event('offline')
    }
    assert.equal(f.current.phase,'paused')
    if(!navigator.onLine){navigator.onLine=true;f.event('online')}
    if(document.visibilityState==='hidden')change('visible')
    if(reason==='pagehide'||reason==='combined')f.event('pageshow')
    t.mock.timers.tick(10000)
    await tick()
    assert.deepEqual(f.calls,['status','look_support','take_look','status'])
    assert.deepEqual(f.current,failed)
  }
  f.issue('status')
  await tick()
  assert.deepEqual(f.calls.slice(4),['status','take_look'])
  assert.equal(f.current.rivalLook,look)
  assert.equal(f.current.phase,'ready')
  f.event('offline')
  f.event('online')
  await tick()
  assert.deepEqual(f.calls.slice(6),['status','take_look'])
})

test('a withdrawal from another view takes priority over a suspended failed check',async t=>{
  const f=fixture(t)
  const other=f.another()
  f.issue('status')
  other.issue('status')
  await tick()
  f.status=async()=>{throw Error('502')}
  t.mock.timers.tick(5000)
  await tick()
  assert.equal(f.current.phase,'error')
  f.event('offline')
  const pending=Promise.withResolvers()
  other.revoke=()=>pending.promise
  other.issue('revoke')
  f.event('online')
  await tick()
  assert.equal(f.current.phase,'revoking')
  pending.resolve(answer('closed'))
  await tick()
  assert.equal(f.current.phase,'closed')
  assert.deepEqual(f.calls,['status','look_support','take','status'])
})

test('closing an offline error retires its prompt before a fresh comparison',async t=>{
  const f=fixture(t)
  f.status=async()=>{throw Error('502')}
  f.issue('status')
  await tick()
  assert.equal(f.current.phase,'error')
  navigator.onLine=false
  f.event('offline')
  f.issue('close')
  f.issue('status')
  assert.equal(f.current.phase,'paused')
  f.status=undefined
  navigator.onLine=true
  f.event('online')
  await tick()
  assert.deepEqual(f.calls,['status','status','look_support','take'])
  assert.equal(f.current.phase,'ready')
})

test('history never reads a trace and can withdraw after the finish view has gone',async t=>{
  const f=fixture(t)
  const replies=[],other=[],events=[]
  const pending=Promise.withResolvers()
  const send=signal=>{replies.push(signal);return pending.promise}
  const attach=()=>historyWithdrawal(f.login.signal,'race',send,state=>events.push(state))
  const a=attach()
  const b=historyWithdrawal(f.login.signal,'other',send,state=>other.push(state))
  t.after(b.dispose)
  assert.deepEqual([...replies,...events,...f.calls],[])
  a.confirm()
  a.confirm()
  a.dispose()
  a.confirm()
  const c=attach()
  t.after(c.dispose)
  c.confirm()
  assert.deepEqual(replies,[f.login.signal])
  assert.deepEqual(events,['revoking','revoking'])
  pending.resolve(answer('closed'))
  await tick()
  assert.deepEqual(events,['revoking','revoking','closed'])
  c.confirm()
  f.issue('status')
  await tick()
  assert.equal(f.current.phase,'closed')
  assert.deepEqual(replies,[f.login.signal])
  assert.deepEqual([...other,...f.calls],[])
})

test('history immediately retires a live pair and keeps a lost withdrawal uncertain until explicit retry',async t=>{
  const f=fixture(t)
  f.issue('status')
  await tick()
  assert.ok(f.current.peer)
  const states=[]
  let writes=0
  const send=async()=>{
    assert.equal(f.current.peer,undefined)
    assert.equal(f.current.phase,'revoking')
    if(++writes===1)throw Error('Lost reply')
    return answer('closed')
  }
  const a=historyWithdrawal(f.login.signal,'race',send,state=>states.push(state))
  a.confirm()
  assert.equal(f.current.peer,undefined)
  await tick()
  a.dispose()
  const b=historyWithdrawal(f.login.signal,'race',send,state=>states.push(state))
  t.after(b.dispose)
  f.event('online')
  t.mock.timers.tick(15000)
  await tick()
  assert.deepEqual(states,['revoking','uncertain','uncertain'])
  assert.deepEqual(f.calls,['status','look_support','take'])
  assert.equal(writes,1)
  b.confirm()
  await tick()
  assert.equal(writes,2)
  assert.equal(states.at(-1),'closed')
  assert.equal(f.current.phase,'closed')
})

test('offline and retired history controls cannot send or transfer a withdrawal to another login',async t=>{
  const f=fixture(t)
  const events=[]
  const send=()=>assert.fail('unexpected write')
  const history=historyWithdrawal(f.login.signal,'race',send,state=>events.push(state))
  navigator.onLine=false
  history.confirm()
  assert.deepEqual(events,['uncertain'])
  navigator.onLine=true
  f.login.abort()
  history.confirm()
  assert.equal(getEventListeners(f.login.signal,'abort').length,0)
  const other=new AbortController()
  const second=historyWithdrawal(other.signal,'race',send,state=>events.push(state))
  second.dispose()
  second.confirm()
  assert.deepEqual(events,['uncertain'])
  assert.equal(getEventListeners(other.signal,'abort').length,0)
})

test('a missing history cannot strand a share and its hint contains no trace, time or profile',async t=>{
  const f=fixture(t)
  const login=f.login.signal
  const send=async op=>answer(op==='share'?'waiting':op==='revoke'?'closed':'available')
  const view=openDuelReplayView(login,'unlisted',send,()=>{},60)
  view.issue('status')
  await tick()
  assert.deepEqual(pendingReplayWithdrawals(login),[])
  view.issue('share')
  view.dispose()
  const [hint]=pendingReplayWithdrawals(login)
  assert.deepEqual(hint,{duelId:'unlisted',distance:60,at:hint.at})
  assert.ok(Number.isFinite(hint.at))
  assert.deepEqual(pendingReplayWithdrawals(new AbortController().signal),[])
  const action=historyWithdrawal(login,hint.duelId,()=>send('revoke'),()=>{})
  action.confirm()
  await tick()
  action.dispose()
  assert.deepEqual(pendingReplayWithdrawals(login),[])
})

test('a history-only withdrawal survives a lost reply and a missing list without another write',async t=>{
  const f=fixture(t)
  const login=f.login.signal
  const calls=[],states=[]
  const pending=Promise.withResolvers()
  const attach=()=>historyWithdrawal(login,'reopened',signal=>{
    calls.push(signal)
    return calls.length===1?pending.promise:Promise.resolve(answer('closed'))
  },state=>states.push(state),60)
  const first=attach()
  assert.deepEqual(pendingReplayWithdrawals(login),[])
  first.confirm()
  first.dispose()
  const [hint]=pendingReplayWithdrawals(login)
  assert.ok(hint)
  assert.deepEqual(hint,{duelId:'reopened',distance:60,at:hint.at})
  assert.ok(Number.isFinite(hint.at))
  pending.reject(Error('reply lost'))
  await tick()
  assert.deepEqual(pendingReplayWithdrawals(login),[hint])
  assert.deepEqual(pendingReplayWithdrawals(new AbortController().signal),[])
  const retry=attach()
  assert.deepEqual(states,['revoking','uncertain'])
  assert.deepEqual(calls,[login])
  retry.confirm()
  await tick()
  assert.deepEqual(calls,[login,login])
  assert.equal(states.at(-1),'closed')
  assert.deepEqual(pendingReplayWithdrawals(login),[])
  retry.dispose()
  retry.confirm()
  assert.deepEqual(pendingReplayWithdrawals(login),[])
})

test('temporary withdrawal hints expire and are never created for retired sprints',async t=>{
  const f=fixture(t)
  const login=f.login.signal
  for(const distance of [75,100]){
    const view=openDuelReplayView(login,'d'+distance,async op=>answer(op==='status'?'waiting':'closed'),()=>{},distance)
    view.issue('status')
    await tick()
    view.dispose()
  }
  const hints=pendingReplayWithdrawals(login)
  assert.deepEqual(hints.map(h=>h.distance),[100])
  assert.deepEqual(pendingReplayWithdrawals(login,hints[0].at+600001),[])
  f.login.abort()
  assert.deepEqual(pendingReplayWithdrawals(login),[])
})

test('a hung status removes both the rival and their Look until a manual fresh take',async t=>{
  const f=fixture(t)
  f.look_support=async()=>answer('available')
  f.take_look=async()=>({...answer('ready'),peer:{timeMs:8200},rivalLook:{hair:1},remainingMs:f.ttl})
  f.issue('status')
  await tick()
  assert.ok(f.current.rivalLook)
  const held=Promise.withResolvers()
  let pending
  f.status=signal=>{pending=signal;return held.promise}
  t.mock.timers.tick(5000)
  await tick()
  t.mock.timers.tick(7999)
  assert.ok(f.current.peer)
  t.mock.timers.tick(1)
  await tick()
  assert.deepEqual(f.current,{phase:'error',peer:undefined,canRevoke:true})
  assert.ok(pending.aborted)
  held.resolve(answer('ready'))
  f.event('online')
  t.mock.timers.tick(15000)
  await tick()
  assert.equal(f.current.phase,'error')
  assert.equal(f.calls.length,4)
  f.status=undefined
  f.issue('status')
  await tick()
  assert.deepEqual(f.calls.slice(4),['status','take_look'])
  assert.ok(f.current.rivalLook)
})

test('a late status microtask cannot renew display before delayed timer delivery',async t=>{
  const f=fixture(t)
  let now=0
  t.mock.method(performance,'now',()=>now)
  f.issue('status')
  await tick()
  const held=Promise.withResolvers()
  f.status=()=>held.promise
  now=5000
  t.mock.timers.tick(5000)
  now=13001
  held.resolve(answer('ready'))
  await tick()
  assert.deepEqual(f.current,{phase:'error',peer:undefined,canRevoke:true})
})

for(const [reason,ttl,wallStep,monoStep,phase] of [
  ['server expiry during sleep',7000,4000,0,'closed'],
  ['stale consent during sleep',60000,8001,0,'error'],
  ['wall clock rollback',60000,-10,50,'closed'],
  ['monotonic clock rollback',60000,50,-10,'closed'],
])test('a late poll removes the replay and Look after '+reason,async t=>{
  const f=fixture(t)
  let wall=Date.now(),mono=50
  t.mock.method(Date,'now',()=>wall)
  t.mock.method(performance,'now',()=>mono)
  f.look_support=async()=>answer('available')
  f.take_look=async()=>({...answer('ready'),peer:{timeMs:8200},rivalLook:{hair:1},remainingMs:ttl})
  f.issue('status')
  await tick()
  assert.ok(f.current.rivalLook)
  const held=Promise.withResolvers()
  f.status=()=>held.promise
  wall+=5000
  mono+=5000
  t.mock.timers.tick(5000)
  wall+=wallStep
  mono+=monoStep
  held.resolve(answer('ready'))
  await tick()
  assert.deepEqual(f.current,{phase,peer:undefined,canRevoke:true})
  t.mock.timers.tick(30000)
  await tick()
  assert.equal(f.calls.length,4)
})

test('a dropped connection before the offline event clears the pair during a status read',async t=>{
  const f=fixture(t)
  f.issue('status')
  await tick()
  const held=Promise.withResolvers()
  f.status=()=>held.promise
  t.mock.timers.tick(5000)
  navigator.onLine=false
  held.resolve(answer('ready'))
  await tick()
  assert.equal(f.current.phase,'paused')
  assert.equal(f.current.peer,undefined)
  navigator.onLine=true
  f.status=undefined
  f.event('online')
  await tick()
  assert.deepEqual(f.calls.slice(4),['status','take'])
  assert.ok(f.current.peer)
})

test('a delayed timer cannot keep a shorter server grant alive across a status response',async t=>{
  const f=fixture(t)
  let now=50
  t.mock.method(performance,'now',()=>now)
  f.ttl=7000
  f.issue('status')
  await tick()
  const held=Promise.withResolvers()
  f.status=()=>held.promise
  now+=5000
  t.mock.timers.tick(5000)
  now+=2000
  held.resolve(answer('ready'))
  await tick()
  assert.equal(f.current.phase,'closed')
  assert.equal(f.current.peer,undefined)
  t.mock.timers.tick(30000)
  await tick()
  assert.equal(f.current.phase,'closed')
  assert.equal(f.calls.length,4)
})
