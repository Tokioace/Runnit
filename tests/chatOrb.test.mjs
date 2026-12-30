import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as jsx from 'react/jsx-runtime'
import * as positions from '../src/lib/chatPosition.ts'
import * as entry from '../src/lib/chatEntry.ts'
import {preferenceKey} from '../src/street/motion/settings.ts'

test('all account menus can show the orb, while a race or conversation owns its own screen',()=>{
  const visible=url=>{
    const {pathname,searchParams}=new URL(url,'https://test.invalid')
    return positions.chatMenu(pathname,searchParams)
  }
  for(const path of ['/races','/map','/routes?create=1','/runner','/dna','/settings','/profile',
    '/leaderboard','/stats','/rivals','/rivals?tab=contacts','/rivals?tab=crew','/rivals?tab=calendar','/ghost-run'])
    assert.equal(visible(path),true,path)
  // Home and the coach menu share Dashboard's existing inbox instead.
  for(const path of ['/home','/coach','/intro','/demo','/start','/routes?run=one','/rivals?tab=contacts&chat=1'])
    assert.equal(visible(path),false,path)
})

test('dragging is relative to the grab point and constrained on both axes at each size',()=>{
  const start={x:.25,y:.75},area={width:300,height:600}
  assert.deepEqual(positions.moveChat(start,75,-150,area),{x:.5,y:.5})
  assert.deepEqual(positions.moveChat(start,-1000,1000,area),{x:0,y:1})
  assert.deepEqual(positions.moveChat(start,1000,-1000,area),{x:1,y:0})
  assert.deepEqual(positions.moveChat(start,75,-75,{width:600,height:300}),{x:.375,y:.5})
  assert.deepEqual(positions.moveChat(start,0,0,{width:0,height:0}),start)
})

function storage(t){
  const before=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const rows=new Map()
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    setItem:(key,value)=>rows.set(key,value),getItem:key=>rows.get(key)??null,
  }})
  t.after(()=>{
    if(before)Object.defineProperty(globalThis,'localStorage',before)
    else delete globalThis.localStorage
  })
  return rows
}
test('device preference contains only normalized coordinates and is isolated by owner and login',t=>{
  const rows=storage(t),first=new AbortController(),second=new AbortController()
  const key=preferenceKey('owner','chatPosition')
  positions.saveChatPosition('owner',first.signal,{x:.25,y:3,text:'Private',id:1})
  assert.deepEqual(JSON.parse(rows.get(key)),{x:.25,y:1})
  assert.deepEqual(positions.chatPosition('owner',second.signal),{x:.25,y:1})
  assert.equal(positions.chatPosition('other',second.signal),undefined)
  first.abort()
  positions.saveChatPosition('owner',first.signal,{x:0,y:0})
  assert.equal(positions.chatPosition('owner',first.signal),undefined)
  assert.deepEqual(JSON.parse(rows.get(key)),{x:.25,y:1})
  for(const invalid of ['?', '{"x":0}', '{"x":1,"y":-1}', '{"x":"0","y":0}']){
    rows.set(key,invalid)
    assert.equal(positions.chatPosition('owner',second.signal),undefined)
  }
})

// Drive the production pointer handlers without the device or a backend.
const source=readFileSync(new URL('../src/screens/ChatOrb.tsx',import.meta.url),'utf8')
const load=new Function('exports','require','document',ts.transpileModule(source,{compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,
}}).outputText)
function mount(t,inbox){
  storage(t)
  const session=new AbortController(),routes=[],sounds=[],exports={}
  positions.saveChatPosition('owner',session.signal,{x:.25,y:.75})
  const deps={
    react:{useRef:current=>({current}),useState:v=>[typeof v==='function'?v():v,()=>{}],
      useLayoutEffect(){},useEffect(){}},'react/jsx-runtime':jsx,
    'react-router-dom':{useNavigate:()=>route=>routes.push(route)},
    '../lib/chatPosition':positions,'../lib/chatEntry':entry,'../street/motion/Runner':{default:()=>null},
    '../lib/chatTransition':{openBubble:(_el,_session,open)=>open()},
    '../street/motion/bubbleSound':{playBubbleSound:effect=>sounds.push(effect)},
    'lucide-react':{MessageCircleMore:'svg'},
  }
  load(exports,name=>deps[name],{querySelector:()=>null})
  const view=exports.ChatOrb({session:session.signal,userId:'owner',inbox})
  view.ref.current={getBoundingClientRect:()=>({width:300,height:600})}
  const handlers=view.props.children.props
  const portrait=handlers.children[0].props.children[0].props
  assert.ok(portrait.portrait && portrait.imageOnly)
  const touch=(x=0,y=0)=>({clientX:x,clientY:y,isPrimary:true,pointerId:1,button:0,currentTarget:{setPointerCapture(){}}})
  const click=()=>handlers.onClick({stopPropagation(){},preventDefault(){}})
  return {session,handlers,touch,click,routes,sounds}
}

test('dragging, pointer cancellation and stale taps cannot open or acknowledge a conversation',t=>{
  const {handlers,touch,click,session,routes,sounds}=mount(t,{unread:2})
  const peer={id:'a',version:'b',state:'accepted'}
  const take=()=>entry.takeChat(session.signal,[peer],{threads:[{peer_id:'a',version:'b',unread:2}]})
  handlers.onPointerDown(touch())
  handlers.onPointerMove(touch(75,-150))
  handlers.onPointerUp(touch(75,-150))
  click()
  assert.deepEqual(positions.chatPosition('owner',session.signal),{x:.5,y:.5})
  handlers.onPointerDown(touch())
  handlers.onPointerCancel(touch())
  click()
  assert.deepEqual(routes,[])
  assert.deepEqual(sounds,[])
  assert.equal(take(),undefined)
  handlers.onPointerDown(touch())
  handlers.onPointerUp(touch(2,1))
  click()
  assert.deepEqual(routes,['/rivals?tab=contacts&open=inbox'])
  assert.deepEqual(sounds,['tap'])
  assert.equal(take(),peer)
  assert.equal(take(),undefined)
  session.abort()
  click()
  assert.equal(routes.length,1)
})

test('the orb without an inbox response still opens the lobby only',t=>{
  const {click,routes}=mount(t,undefined)
  click()
  assert.deepEqual(routes,['/rivals?tab=contacts'])
})
