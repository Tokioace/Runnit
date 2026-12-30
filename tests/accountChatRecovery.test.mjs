import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import ts from 'typescript'
import * as jsx from 'react/jsx-runtime'
import * as contact from '../src/lib/contactRefresh.ts'
import * as visible from '../src/lib/visibleRefresh.ts'
import * as messages from '../src/db/rivalMessages.ts'

// Exercise the actual chat handlers with a local hook scheduler and a
// transport that deliberately delivers replies even after cancellation.
const source=readFileSync(new URL('../src/screens/AccountChat.tsx',import.meta.url),'utf8')
const load=new Function('exports','require','window','document',ts.transpileModule(source,{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},
}).outputText)
const peer={id:'peer',state:'accepted',version:'revision',name:'Private'}
const empty={messages:[],more:false}

function mount(t,online=true){
  const sounds=[]
  let poll
  const window=Object.assign(new EventTarget(),{navigator:{onLine:online},
    setInterval(run){return poll=run},clearInterval(run){if(poll===run)poll=undefined}})
  const document=Object.assign(new EventTarget(),{visibilityState:'visible'})
  const auth=new AbortController(),requests=[],checks=[],reports=[],slots=[],exports={}
  let index=0
  const ref=current=>slots[index++]??={current}
  const hooks={
    useRef:ref,useLayoutEffect(){},
    useState(initial){
      const slot=ref(initial)
      return [slot.current,value=>{slot.current=value}]
    },
    useCallback(run){return ref(run).current},
    useEffect(run,deps){
      const slot=ref()
      if(!slot.deps || deps.some((item,i)=>item!==slot.deps[i])){
        slot.cleanup?.()
        slot.deps=deps
        slot.cleanup=run()
      }
    },
  }
  t.after(()=>slots.forEach(slot=>slot.cleanup?.()))
  const imports={
    react:hooks,'react/jsx-runtime':jsx,'../lib/contactRefresh':contact,'../lib/visibleRefresh':visible,
    '../street/motion/bubbleSound':{playBubbleSound(kind,signal){
      assert.equal(signal,auth.signal)
      sounds.push(kind)
    }},
    '../street/social/RankingUI':{Screen:'main'},'lucide-react':{LockKeyhole:'i',Send:'i',Flag:'i'},
    'react-router-dom':{Link:'a'},'../lib/supabaseClient':{},
    '../db/rivalReporting':{
      rivalReportingAvailable:async(_,scope)=>{checks.push(scope);return true},
      reportRivalMessage:(_,scope,target,message,reason)=>{
        const task=Promise.withResolvers()
        reports.push({...task,scope,target,message,reason})
        return task.promise
      },
    },
    '../db/rivalMessages':{...messages,rivalMessages:(_,scope,target,command)=>{
      const task=Promise.withResolvers()
      requests.push({...task,scope,target,command})
      return task.promise
    }},
  }
  load(exports,name=>imports[name],window,document)
  function render(){
    index=0
    return exports.default({userId:'owner',session:auth.signal,peer})
  }
  function find(type,node=render()){
    if(node?.type===type)return node.props
    for(const child of [node?.props?.children].flat()){
      if(!child)continue
      const found=find(type,child)
      if(found)return found
    }
  }
  render()
  return {requests,checks,reports,find,auth,sounds,poll:()=>poll(),ChatLog:exports.ChatLog,ReportForm:exports.ReportForm,emit(name){
    if(name==='offline'||name==='online')window.navigator.onLine=name==='online'
    window.dispatchEvent(new Event(name))
  }}
}

test('a new incoming message on reconnect chimes once in the open chat, even with identical text',async t=>{
  const {requests,emit,find,sounds,poll,ChatLog}=mount(t)
  const message=(id,sender_id=peer.id)=>({id,sender_id,client_id:'nonce-'+id,text:'Sprint?'})
  const deliver=async rows=>{
    requests.at(-1).resolve({messages:rows,more:false})
    await setImmediate()
    assert.deepEqual(find(ChatLog).messages,rows)
  }
  await setImmediate()
  await deliver([message(1)])
  assert.deepEqual(sounds,[])
  emit('offline')
  emit('online')
  await setImmediate()
  await deliver([message(2),message(1)])
  assert.deepEqual(sounds,['incoming'])
  poll()
  await deliver([message(2),message(1)])
  poll()
  await deliver([message(3,'owner'),message(2),message(1)])
  assert.deepEqual(sounds,['incoming'])
  poll()
  await deliver([message(4),message(3,'owner'),message(2),message(1)])
  assert.deepEqual(sounds,['incoming','incoming'])
})

test('cached chat stays retired through focus and reconnect until pageshow, then rechecks access',async t=>{
  const {requests,checks,emit,find,auth}=mount(t)
  await setImmediate()
  emit('pagehide')
  assert.ok(requests[0].scope.signal.aborted)
  emit('focus')
  emit('online')
  requests[0].resolve(empty)
  await setImmediate()
  assert.equal(checks.length,1)
  assert.equal(requests.length,1)
  assert.equal(find('form'),undefined)
  emit('pageshow')
  await setImmediate()
  assert.equal(checks.length,2)
  assert.equal(requests.length,2)
  auth.abort()
  assert.ok(requests[1].scope.signal.aborted)
  requests[1].resolve(empty)
  emit('online')
  await setImmediate()
  assert.equal(requests.length,2)
  assert.equal(find('form'),undefined)
})

test('offline startup and interrupted sends recover by reading once without replaying a write',async t=>{
  const {requests,checks,emit,find}=mount(t,false)
  await setImmediate()
  assert.equal(checks.length,0)
  assert.match(find('p').children,/Offline/)
  emit('online')
  await setImmediate()
  requests[0].resolve(empty)
  await setImmediate()
  find('input').onChange({target:{value:'Heute?'}})
  find('form').onSubmit({preventDefault(){}})
  const write=requests[1]
  assert.equal(write.command.text,'Heute?')
  emit('offline')
  assert.ok(write.scope.signal.aborted)
  assert.equal(find('form'),undefined)
  assert.match(find('p').children,/Versand nicht bestätigt/)
  emit('online')
  emit('focus')
  await setImmediate()
  assert.equal(checks.length,2)
  assert.equal(requests.length,3)
  assert.equal(requests[2].command,undefined)
  const receipt={messages:[{sender_id:'owner',client_id:write.command.clientId,text:'Heute?',id:1}],more:false}
  write.resolve(receipt)
  await setImmediate()
  assert.equal(find('form'),undefined)
  requests[2].resolve(receipt)
  await setImmediate()
  assert.equal(find('input').value,'')
  assert.equal(requests.length,3)
})

test('a report interrupted offline requires an explicit retry and a fresh access check',async t=>{
  const {requests,checks,reports,emit,find,ChatLog,ReportForm}=mount(t)
  await setImmediate()
  const message={sender_id:peer.id,client_id:'nonce',text:'Private message',id:1}
  requests[0].resolve({messages:[message],more:false})
  await setImmediate()
  find(ChatLog).report(message)
  find(ReportForm).submit('spam')
  emit('offline')
  assert.ok(reports[0].scope.signal.aborted)
  assert.equal(find('button').disabled,true)
  emit('online')
  reports[0].resolve(true)
  await setImmediate()
  assert.equal(reports.length,1)
  assert.equal(requests.length,1)
  assert.equal(find('button').disabled,false)
  find('button').onClick()
  await setImmediate()
  assert.equal(checks.length,2)
  assert.equal(reports.length,2)
  assert.deepEqual(reports[1].message,{sender_id:peer.id,client_id:'nonce'})
  assert.equal(reports[1].reason,'spam')
  reports[1].resolve(true)
  await setImmediate()
  assert.match(find('p').children,/Meldung eingegangen/)
})
