import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setImmediate} from 'node:timers/promises'
import ts from 'typescript'
import * as visible from '../src/lib/visibleRefresh.ts'
import {preferenceKey} from '../src/street/motion/settings.ts'

// Drive the production effect with delayed responses and no live account.
const source=readFileSync(new URL('../src/hooks/useRivalInbox.ts',import.meta.url),'utf8')
const load=new Function('exports','require','window','document','navigator',ts.transpileModule(source,{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},
}).outputText)
function mount(t){
  t.mock.timers.enable({apis:['setTimeout']})
  const window=Object.assign(new EventTarget(),{setTimeout})
  const document=Object.assign(new EventTarget(),{visibilityState:'visible'})
  const state={pref:'on',calls:[]},exports={}
  const imports={
    react:{useState:()=>[undefined,next=>{state.inbox=next?.data}],useEffect:start=>t.after(start())},
    '../street/motion/settings':{preferenceKey,readPref:()=>state.pref},
    '../lib/visibleRefresh.ts':visible,'../lib/supabaseClient.ts':{},
    '../db/rivalInbox.ts':{rivalInbox:(_,scope,mode)=>{
      const task=Promise.withResolvers()
      state.calls.push({...task,mode,signal:scope.signal})
      return task.promise
    }},
  }
  load(exports,key=>imports[key],window,document,{onLine:true})
  exports.useRivalInbox('owner',new AbortController().signal,'summary',true)
  state.storage=key=>window.dispatchEvent(Object.assign(new Event('storage'),{key}))
  state.change=()=>window.dispatchEvent(new Event('change'))
  return state
}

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
