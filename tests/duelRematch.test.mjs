import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import ts from 'typescript'
import { isSprintDistance } from '../src/lib/sprintDistance.ts'
import { subscribeContactRefresh } from '../src/lib/contactRefresh.ts'

// Drive one mounted result. The contact endpoint deliberately permits
// responses after cancellation so stale drafts cannot pass unnoticed.
const source=readFileSync(new URL('../src/hooks/useDuelRematch.ts',import.meta.url),'utf8')
const load=new Function('exports','require','window','document','navigator',
  ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)
const accepted={id:'peer',state:'accepted',version:'v1'}
function mount(t,online=true,checking=false){
  const window=new EventTarget(),document=Object.assign(new EventTarget(),{visibilityState:'visible'})
  const navigator={onLine:online},session=new AbortController(),requests=[],exports={}
  const dialog=Object.assign(new EventTarget(),{open:checking})
  window.navigator=navigator
  document.querySelector=selector=>selector==='dialog.runnit-session-check[open]'&&dialog.open?dialog:null
  let draft
  const imports={
    react:{useState:()=>[draft,next=>{draft=next}],useEffect:run=>t.after(run())},
    '../lib/sprintDistance':{isSprintDistance},
    '../lib/contactRefresh':{subscribeContactRefresh},
    '../db/rivalContacts':{rivalContacts:(_,scope)=>{
      const task=Promise.withResolvers()
      requests.push({...scope,...task})
      return task.promise
    }},
  }
  load(exports,name=>imports[name],window,document,navigator)
  exports.useDuelRematch({},'owner',session.signal,'peer',60)
  return {requests,session,draft:()=>draft,checking(value){
    dialog.open=value
    if(!value)dialog.dispatchEvent(new Event('close'))
  },emit(name){
    if(name==='pause'||name==='resume')return document.dispatchEvent(new Event(name))
    if(name==='offline'||name==='online')navigator.onLine=name==='online'
    window.dispatchEvent(new Event(name))
  },visible(show){
    document.visibilityState=show?'visible':'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
  }}
}

test('a lone scene return hides the old rematch while rechecking a blocked rival',async t=>{
  const {requests,draft,emit}=mount(t)
  requests[0].resolve([accepted])
  await setImmediate()
  assert.equal(draft().peer,accepted)
  emit('resume')
  assert.equal(draft(),undefined)
  assert.equal(requests.length,2)
  requests[1].resolve([{...accepted,state:'blocked'}])
  await setImmediate()
  assert.equal(draft(),undefined)
})

for(const first of ['resume','pageshow','login']){
  test('rematch waits for the scene, page and login after '+first+' returns first',async t=>{
    const {requests,draft,emit,checking,visible}=mount(t)
    requests[0].resolve([accepted])
    await setImmediate()
    assert.equal(draft().peer,accepted)
    emit('pause')
    assert.equal(draft(),undefined)
    emit('pagehide')
    checking(true)
    if(first==='resume')emit('resume')
    if(first==='login')checking(false)
    emit('pageshow')
    visible(true)
    emit('online')
    assert.equal(requests.length,1)
    if(first==='pageshow')checking(false)
    if(first!=='resume')emit('resume')
    else checking(false)
    assert.equal(requests.length,2)
    requests[1].resolve([{...accepted,state:'blocked'}])
    await setImmediate()
    assert.equal(draft(),undefined)
  })
}

test('a rematch waits for the restored login and discards an earlier acceptance',async t=>{
  const {requests,draft,emit,checking,visible}=mount(t)
  requests[0].resolve([accepted])
  await setImmediate()
  assert.equal(draft().peer,accepted)
  emit('pagehide')
  checking(true)
  emit('pageshow')
  visible(true)
  emit('online')
  emit('focus')
  assert.equal(draft(),undefined)
  assert.equal(requests.length,1)
  checking(false)
  emit('focus')
  assert.equal(requests.length,2)
  requests[1].resolve([{...accepted,state:'blocked'}])
  await setImmediate()
  assert.equal(draft(),undefined)
})

test('a finish mounted during a login change cannot look up the old opponent',t=>{
  const {requests,session,checking,emit}=mount(t,true,true)
  session.abort()
  checking(false)
  emit('focus')
  emit('online')
  assert.equal(requests.length,0)
})

test('rematch retries a failed read once on reconnect and drops a revoked contact',async t=>{
  const {requests,draft,emit,visible}=mount(t,false)
  assert.equal(requests.length,0)
  emit('online')
  requests[0].reject(new Error('connection lost'))
  await setImmediate()
  assert.equal(draft(),undefined)
  emit('online')
  visible(true)
  assert.equal(requests.length,2)
  requests[1].resolve([accepted])
  await setImmediate()
  assert.equal(draft().peer,accepted)
  emit('online')
  assert.equal(requests.length,2)
  emit('offline')
  assert.equal(draft(),undefined)
  visible(false)
  emit('online')
  assert.equal(requests.length,2)
  visible(true)
  requests[2].resolve([{...accepted,state:'blocked'}])
  await setImmediate()
  emit('pageshow')
  assert.equal(requests.length,3)
  assert.equal(draft(),undefined)
})

test('cached page waits for pageshow and ignores stale contact responses across logout',async t=>{
  const {requests,draft,emit,visible,session}=mount(t)
  emit('pagehide')
  assert.ok(requests[0].signal.aborted)
  emit('online')
  visible(true)
  assert.equal(requests.length,1)
  emit('pageshow')
  requests[0].resolve([accepted])
  await setImmediate()
  emit('online')
  assert.equal(requests.length,2)
  assert.equal(draft(),undefined)
  session.abort()
  assert.ok(requests[1].signal.aborted)
  requests[1].resolve([accepted])
  await setImmediate()
  emit('pageshow')
  assert.equal(requests.length,2)
  assert.equal(draft(),undefined)
})
