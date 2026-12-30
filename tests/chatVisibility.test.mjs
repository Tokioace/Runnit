import test from 'node:test'
import assert from 'node:assert/strict'
import {watchChatText} from '../src/lib/chatVisibility.ts'

// Drive individual frames and document transitions without a real login.
function view(t,viewport){
  const login=new AbortController(),controller=new AbortController()
  let now=0,index=0,focus=true
  const frames=new Map(),reads=[]
  const page=Object.assign(new EventTarget(),{visualViewport:viewport})
  const doc=Object.assign(new EventTarget(),{visibilityState:'visible',hasFocus:()=>focus})
  let mutation
  const globals={
    window:page,document:doc,navigator:{onLine:true},performance:{now:()=>now},
    requestAnimationFrame(fn){frames.set(++index,fn);return index},
    cancelAnimationFrame(id){frames.delete(id)},
    MutationObserver:class{
      constructor(fn){mutation=fn}
      observe(){}
      disconnect(){mutation=undefined}
    }
  }
  t.after(()=>controller.abort())
  for(const [key,value] of Object.entries(globals)){
    const old=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key])
  }
  const texts=[1,2].map(id=>({
    id,isConnected:true,covered:false,ownerDocument:doc,
    getClientRects:()=>[{top:0,left:id*10,width:8,height:2},{top:2,left:id*10,width:6,height:2}],
    contains(hit){return hit===this}
  }))
  doc.elementFromPoint=(x,y)=>texts.find(text=>text.id===Math.floor(x/10) && (y<2||!text.covered))
  const list={querySelectorAll:()=>texts,contains:el=>texts.includes(el)}
  watchChatText(list,[{id:2},{id:1}],login.signal,controller,
    post=>!reads.includes(post.id),posts=>reads.push(...posts.map(p=>p.id)))
  return {login,controller,texts,reads,frames,page,doc,mutate:()=>mutation?.(),
    focused(value){focus=value;page.dispatchEvent(new Event(value?'focus':'blur'))},
    at(time){
      now=time
      const next=[...frames.values()]
      frames.clear()
      for(const check of next)check()
    }}
}

test('zoom or a keyboard can hide a hit-tested line until the visual viewport moves back',t=>{
  const viewport=Object.assign(new EventTarget(),{offsetLeft:0,offsetTop:0,width:30,height:2})
  const v=view(t,viewport)
  // Both last-line centres are at y=3 in the layout. elementFromPoint
  // still hits those centres despite the smaller mobile viewport.
  v.at(0)
  v.at(1450)
  assert.deepEqual(v.reads,[])
  assert.equal(v.frames.size,0)
  viewport.height=5
  viewport.dispatchEvent(new Event('resize'))
  v.at(1500)
  v.at(2680)
  viewport.offsetLeft=16
  viewport.dispatchEvent(new Event('scroll'))
  v.at(2700)
  assert.deepEqual(v.reads,[2])
  viewport.offsetTop=6
  viewport.offsetLeft=0
  viewport.dispatchEvent(new Event('scroll'))
  v.at(2800)
  v.at(4050)
  assert.deepEqual(v.reads,[2])
  viewport.offsetTop=0
  viewport.dispatchEvent(new Event('scroll'))
  v.at(4100)
  v.at(5299)
  assert.deepEqual(v.reads,[2])
  v.at(5300)
  assert.deepEqual(v.reads,[2,1])
})

test('each last line needs its own 1200 ms even when an overlay changes without scrolling',t=>{
  const v=view(t)
  v.at(0)
  v.texts[1].covered=true
  v.at(600)
  v.at(1199)
  assert.deepEqual(v.reads,[])
  v.at(1200)
  assert.deepEqual(v.reads,[1])
  assert.equal(v.frames.size,0)
  v.texts[1].covered=false
  v.mutate()
  v.at(1320)
  v.at(2519)
  assert.deepEqual(v.reads,[1])
  v.at(2520)
  assert.deepEqual(v.reads,[1,2])
  assert.equal(v.frames.size,0)
})

test('focus loss between frames restarts the delay, detached text is not evidence',t=>{
  const v=view(t)
  v.at(0)
  v.at(1199)
  v.focused(false)
  v.focused(true)
  v.at(1280)
  v.texts[0].isConnected=false
  v.at(2479)
  assert.deepEqual(v.reads,[])
  v.at(2480)
  assert.deepEqual(v.reads,[2])
})

for(const reason of ['pause','resume','offline','pagehide','logout','unmount']){
  test('an interrupted conversation cancels both observation and its transport on '+reason,t=>{
    const v=view(t)
    v.at(0)
    v.at(1199)
    if(reason==='logout')v.login.abort()
    else if(reason==='unmount')v.controller.abort()
    else (['pause','resume'].includes(reason)?v.doc:v.page).dispatchEvent(new Event(reason))
    assert.ok(v.controller.signal.aborted)
    v.focused(true)
    v.mutate()
    v.page.dispatchEvent(new Event('scroll'))
    assert.equal(v.frames.size,0)
    v.at(5000)
    assert.deepEqual(v.reads,[])
  })
}
