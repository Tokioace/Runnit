import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setImmediate} from 'node:timers/promises'
import ts from 'typescript'
import * as visible from '../src/lib/visibleRefresh.ts'
import {dismissChat,isChatDismissed,newChatPreview} from '../src/lib/chatEntry.ts'
import {preferenceKey} from '../src/street/motion/settings.ts'

// Drive the production effect with delayed responses and no live account.
const source=readFileSync(new URL('../src/hooks/useRivalInbox.ts',import.meta.url),'utf8')
const load=new Function('exports','require','window','document','navigator',ts.transpileModule(source,{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},
}).outputText)
function mount(t,mode='summary'){
  t.mock.timers.enable({apis:['setTimeout']})
  const window=Object.assign(new EventTarget(),{setTimeout})
  const document=Object.assign(new EventTarget(),{visibilityState:'visible'})
  const login=new AbortController()
  const state={pref:'on',calls:[],network:{onLine:true},session:login.signal},exports={}
  const imports={
    react:{useState:()=>[undefined,next=>{state.inbox=next?.data}],useEffect:start=>t.after(start())},
    '../street/motion/settings':{preferenceKey,readPref:()=>state.pref},
    '../lib/visibleRefresh.ts':visible,'../lib/supabaseClient.ts':{},
    '../db/rivalInbox.ts':{rivalInbox:(_,scope,mode,activity)=>{
      const task=Promise.withResolvers()
      state.calls.push({...task,mode,activity,...scope})
      return task.promise
    }},
  }
  load(exports,key=>imports[key],window,document,state.network)
  exports.useRivalInbox('owner',state.session,mode,mode==='list'?[]:true)
  state.logout=()=>login.abort()
  state.scene=event=>document.dispatchEvent(new Event(event))
  state.page=event=>window.dispatchEvent(new Event(event))
  state.reconnect=()=>{
    state.network.onLine=true
    window.dispatchEvent(new Event('online'))
  }
  state.storage=key=>window.dispatchEvent(Object.assign(new Event('storage'),{key}))
  state.change=()=>window.dispatchEvent(new Event('change'))
  return state
}

for(const phase of ['before','during'])test('reconnect revives a dismissed orb after losing connectivity '+phase+' a poll',async t=>{
  const state=mount(t),{session,calls}=state
  const initial={unread:1,preview:'Sprint?',latestUs:100}
  calls[0].resolve(initial)
  await setImmediate()
  newChatPreview(session,state.inbox)
  dismissChat(session)
  // The connectivity flag can change before an offline event reaches the view.
  if(phase==='before')state.network.onLine=false
  t.mock.timers.tick(30000)
  if(phase==='during'){
    state.network.onLine=false
    calls[1].resolve(initial)
    await setImmediate()
  }
  const count=calls.length
  state.reconnect()
  state.reconnect()
  assert.equal(calls.length,count+1)
  assert.equal(state.inbox,undefined)
  assert.equal(isChatDismissed(session),true)
  calls.at(-1).resolve({...initial,latestUs:101})
  await setImmediate()
  assert.equal(newChatPreview(session,state.inbox),true)
  assert.equal(isChatDismissed(session),false)
  assert.ok(calls.every(call=>call.mode==='preview' && call.activity && call.session===session))
  t.mock.timers.tick(30000)
  assert.equal(calls.length,count+2)
})

test('a lobby with one sender polls only counts, never previews or receipts, even after pause and Back',async t=>{
  const state=mount(t,'list')
  const {calls,session}=state
  const data={requests:0,plans:0,unread:2,threads:[{peer_id:'a',version:'1',unread:2,plan:false}]}
  calls[0].resolve({...data,preview:'Private'})
  await setImmediate()
  assert.equal(state.inbox.preview,undefined)
  assert.deepEqual(state.inbox.threads,data.threads)
  t.mock.timers.tick(30000)
  state.scene('pause')
  assert.equal(state.inbox,undefined)
  assert.ok(calls[1].signal.aborted)
  state.reconnect()
  assert.equal(calls.length,2)
  state.scene('resume')
  calls[2].resolve(data)
  calls[1].resolve({...data,unread:7})
  await setImmediate()
  assert.equal(state.inbox,data)
  state.page('pagehide')
  assert.equal(state.inbox,undefined)
  state.page('pageshow')
  assert.equal(calls.length,4)
  state.logout()
  assert.ok(calls[3].signal.aborted)
  calls[3].resolve(data)
  await setImmediate()
  state.reconnect()
  t.mock.timers.tick(60000)
  assert.equal(state.inbox,undefined)
  assert.equal(calls.length,4)
  assert.ok(calls.every(call=>call.mode==='list' && call.activity===false &&
    call.userId==='owner' && call.session===session))
})

test('switching off previews on the same settings screen clears visible text immediately',async t=>{
  const state=mount(t)
  state.calls[0].resolve({unread:1,preview:'Private'})
  await setImmediate()
  state.change()
  assert.equal(state.inbox.preview,'Private')
  state.pref='off'
  state.change()
  assert.equal(state.inbox,undefined)
  assert.equal(state.calls[1].mode,'summary')
})

test('a late preview cannot appear after opt-out and the next poll only requests totals',async t=>{
  const state=mount(t)
  assert.equal(state.calls[0].mode,'preview')
  state.pref='off'
  state.calls[0].resolve({unread:2,preview:'Private'})
  await setImmediate()
  assert.equal(state.inbox.unread,2)
  assert.equal(state.inbox.preview,undefined)
  t.mock.timers.tick(30000)
  assert.equal(state.calls[1].mode,'summary')
})

test('another tab revoking consent clears visible text and cancels outstanding previews',async t=>{
  const state=mount(t)
  state.calls[0].resolve({unread:1,preview:'Private'})
  await setImmediate()
  state.storage(preferenceKey('different','chatPreview'))
  assert.equal(state.inbox.preview,'Private')
  t.mock.timers.tick(30000)
  state.pref=null
  state.storage(preferenceKey('owner','chatPreview'))
  assert.equal(state.inbox,undefined)
  assert.equal(state.calls[1].signal.aborted,true)
  assert.equal(state.calls[2].mode,'summary')
  state.calls[2].resolve({unread:2})
  state.calls[1].resolve({unread:1,preview:'Private'})
  await setImmediate()
  assert.deepEqual(state.inbox,{unread:2})
})
