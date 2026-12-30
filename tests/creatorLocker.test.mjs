import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'
import * as settings from '../src/street/motion/settings.ts'
import {decodePodiumLook,encodePodiumLook} from '../src/db/sprintPages.ts'

// Run the actual dialog callbacks. Storage can change between opening the
// locker, choosing a slot and confirming removal in a second window.
const source=readFileSync(new URL('../src/street/motion/studio/Looks.tsx',import.meta.url),'utf8')
const code=ts.transpileModule(source,{fileName:'Looks.tsx',compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX
}}).outputText
const current={...settings.teamLook(0,false),face:8,hair:8}
const other={...settings.teamLook(1,false),face:6,hair:9}
const key=settings.preferenceKey('owner','locker-1')

function locker(t){
  const storage=new Map(),buttons=new Map(),state=[],exports={}
  const device={
    getItem:k=>storage.get(k)??null,
    setItem:(k,value)=>storage.set(k,value)
  }
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:device})
  t.after(()=>original?Object.defineProperty(globalThis,'localStorage',original):delete globalThis.localStorage)
  let index,applied,preview
  const runner=Symbol('slot runner')
  function jsx(type,props){
    if(type==='button')buttons.set(props['aria-label']??props.children,props.onClick)
    if((type==='img'&&props.src.startsWith('data:'))||type===runner)preview=props
  }
  const modules={
    '../settings':settings,'../Runner':{default:runner},'react/jsx-runtime':{jsx,jsxs:jsx},react:{
      useLayoutEffect(){},useRef:()=>({current:null}),
      useState(initial){
        const i=index++
        if(i===state.length)state.push(initial)
        return [state[i],value=>{state[i]=typeof value==='function'?value(state[i]):value}]
      }
    }
  }
  runInNewContext(code,{exports,require:name=>modules[name]??{}})
  function render(){
    index=0
    preview=undefined
    buttons.clear()
    exports.default({userId:'owner',look:current,cover(){},thumbnail(){},apply:look=>{applied=look}})
    return preview
  }
  function click(name){
    render()
    assert.ok(buttons.has(name),name)
    buttons.get(name)()
  }
  return {click,device,storage,applied:()=>applied,render}
}

test('a truncated locker thumbnail falls back to the slot’s exact face and hair without changing a replacement',t=>{
  const {storage,click,render,applied}=locker(t)
  // Three bytes pass the data URL check but cannot decode as WebP.
  const raw=JSON.stringify({look:other,art:'data:image/webp;base64,AAAA',...settings.runnerArtVersion})
  storage.set(key,raw)
  click('Meine Looks')
  const old=render()
  assert.equal(old.src,'data:image/webp;base64,AAAA')
  old.onError?.()
  const fallback=render()
  assert.deepEqual(fallback.look,other)
  assert.equal(fallback.frame,'body')
  assert.equal(storage.get(key),raw)
  click('Look 1 anprobieren')
  assert.deepEqual(applied(),other)
  const next={look:{...current,face:2,hair:1},art:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',...settings.runnerArtVersion}
  storage.set(key,JSON.stringify(next))
  click('Meine Looks')
  old.onError()
  assert.equal(render().src,next.art)
  click('Look 1 anprobieren')
  assert.deepEqual(applied(),next.look)
})

for(const action of ['save','remove','apply'])test('a stale locker rejects a changed slot on '+action,t=>{
  const {storage,click,applied}=locker(t)
  if(action!=='save')storage.set(key,JSON.stringify({look:settings.initialLook}))
  click('Meine Looks')
  if(action==='remove')click('Look 1 entfernen')
  const updated=JSON.stringify({look:other})
  storage.set(key,updated)
  click(action==='remove'?'Ja':action==='apply'?'Look 1 anprobieren':'Look 1 ablegen')
  assert.equal(storage.get(key),updated)
  assert.equal(applied(),undefined)
  click('Look 1 anprobieren')
  assert.deepEqual(applied(),other)
})

test('a failed locker read cannot authorize writing to an occupied slot',t=>{
  const {storage,device,click,applied}=locker(t)
  const updated=JSON.stringify({look:other})
  const read=device.getItem
  click('Meine Looks')
  storage.set(key,updated)
  device.getItem=()=>{throw Error('Storage unavailable')}
  click('Look 1 ablegen')
  assert.equal(storage.get(key),updated)
  device.getItem=read
  click('Look 1 neu laden')
  click('Look 1 anprobieren')
  assert.deepEqual(applied(),other)
})

for(const changed of [false,true])test('a quota retry requires an empty slot, changed='+changed,t=>{
  const {storage,device,click}=locker(t)
  const updated=JSON.stringify({look:other})
  click('Meine Looks')
  const write=device.setItem
  device.setItem=()=>{
    device.setItem=write
    if(changed)storage.set(key,updated)
    throw Error('Quota exceeded')
  }
  click('Look 1 ablegen')
  assert.equal(storage.get(key),changed?updated:JSON.stringify({look:current}))
})

test('saving, clearing and reusing a slot preserves all current and legacy identity IDs',t=>{
  const {storage,click,applied}=locker(t)
  click('Meine Looks')
  click('Look 1 ablegen')
  assert.deepEqual(JSON.parse(storage.get(key)).look,current)
  click('Look 1 entfernen')
  click('Ja')
  assert.equal(storage.get(key),'')
  for(const model of [0,1])for(const face of settings.choices.face.keys())for(const hair of settings.choices.hair.keys()){
    const look={...other,model,face,hair}
    storage.set(key,JSON.stringify({look}))
    click('Meine Looks')
    click('Look 1 anprobieren')
    assert.deepEqual(applied(),look)
    assert.deepEqual(decodePodiumLook(encodePodiumLook(applied())),look)
  }
})
