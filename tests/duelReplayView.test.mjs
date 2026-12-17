import test from 'node:test'
import assert from 'node:assert/strict'
import {openDuelReplayView} from '../src/lib/duelReplayView.ts'

const answer=state=>({state,mine:null,peer:null})
const tick=()=>new Promise(resolve=>setImmediate(resolve))
function fixture(t){
  t.mock.timers.enable({apis:['setTimeout']})
  t.after(()=>view.dispose())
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
  const attach=()=>openDuelReplayView(login.signal,'race',async(op,signal)=>{
    f.calls.push(op)
    if(f[op])return f[op](signal)
    if(op==='look_support')return answer('closed')
    if(op==='take')return {...answer('ready'),peer:{timeMs:8200},remainingMs:f.ttl}
    return answer(op==='revoke'?'closed':'ready')
  },next=>{f.current=next;f.states.push(next.phase)})
  let view=attach()
  f.issue=action=>view.issue(action)
  f.event=name=>window.dispatchEvent(new Event(name))
  f.replace=()=>{view.dispose();view=attach()}
  return f
}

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
  t.mock.timers.tick(10000)
  await tick()
  assert.deepEqual(f.calls,['status'])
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
