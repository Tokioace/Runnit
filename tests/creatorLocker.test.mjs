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
  let index,applied
  function jsx(type,props){
    if(type==='button')buttons.set(props['aria-label']??props.children,props.onClick)
  }
  const modules={
    '../settings':settings,'react/jsx-runtime':{jsx,jsxs:jsx},react:{
      useLayoutEffect(){},useRef:()=>({current:null}),
      useState(initial){
        const i=index++
        if(i===state.length)state.push(initial)
        return [state[i],value=>{state[i]=value}]
      }
    }
  }
  runInNewContext(code,{exports,require:name=>modules[name]??{}})
  function click(name){
    index=0
    buttons.clear()
    exports.default({userId:'owner',look:current,cover(){},thumbnail(){},apply:look=>{applied=look}})
    assert.ok(buttons.has(name),name)
    buttons.get(name)()
  }
  return {click,device,storage,applied:()=>applied}
}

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
