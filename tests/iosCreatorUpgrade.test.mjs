import assert from 'node:assert/strict'
import test from 'node:test'
import {registerHooks} from 'node:module'
import {initialLook,switchModel} from '../src/street/motion/settings.ts'

// Only load the readback logic and real Creator settings. Never create an SDK
// client, native bridge or browser session for these fault injection cases.
const script=new URL('../scripts/ios-account-run.ts',import.meta.url)
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL===script.href&&specifier.startsWith('../src/lib/')){
      return {shortCircuit:true,url:'data:text/javascript,export const isBundledIosLocation=0,createNativeAuthStorage=0,nativeHapticsAvailable=0,supabase=0,runPreviewSmoke=0,waitForEntry=0,checkDeniedLocation=0,verifyUpgrade951=0'}
    }
    return next(specifier,context)
  }
})
const {readCreatorEvidence}=await import(script).finally(()=>hooks.deregister())

const owner='00000000-0000-4000-8000-000000000953'
const scope=(id,key)=>'runnit:street:v1:'+JSON.stringify([id,key])
const runner=scope(owner,'runner'),cache=scope(owner,'runnerArt')
const personal={...initialLook,accessory:1}
const changed=switchModel(initialLook,1)
const artwork=look=>({look,body:'data:image/webp;base64,AAAA',portrait:'data:image/png;base64,BBBB',head:'data:image/webp;base64,CCCC'})

function fixture(t){
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const values=new Map([[runner,JSON.stringify(personal)],[cache,JSON.stringify(artwork(personal))]])
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>values.get(key)??null}})
  t.after(()=>{
    if(original)Object.defineProperty(globalThis,'localStorage',original)
    else delete globalThis.localStorage
  })
  return values
}

test('offline 951 restart requires the complete owner look and its three matching images',t=>{
  const values=fixture(t)
  const reject=()=>assert.throws(()=>readCreatorEvidence(personal),/^Error: Offline account evidence unavailable$/)
  assert.deepEqual(readCreatorEvidence(personal),artwork(personal))
  for(const key of [runner,cache]){
    const value=values.get(key)
    values.delete(key)
    reject()
    values.set(key,'broken')
    reject()
    values.set(key,value)
  }
  for(const field of Object.keys(personal)){
    const different={...personal,[field]:personal[field]===0?1:0}
    values.set(runner,JSON.stringify(different))
    reject()
    values.set(runner,JSON.stringify(personal))
    values.set(cache,JSON.stringify(artwork(different)))
    reject()
    values.set(cache,JSON.stringify(artwork(personal)))
  }
  for(const camera of ['body','portrait','head'])for(const bad of [undefined,'/street/debut.webp','data:image/svg+xml;base64,AAAA']){
    values.set(cache,JSON.stringify({...artwork(personal),[camera]:bad}))
    reject()
  }
  values.set(runner,JSON.stringify(changed))
  values.set(cache,JSON.stringify(artwork(changed)))
  reject()
  assert.deepEqual(readCreatorEvidence(changed),artwork(changed))
})

test('offline Creator smoke rejects a look or portrait copied to a guest or another fixture account',t=>{
  const values=fixture(t)
  for(const id of [null,'00000000-0000-4000-8000-000000000951','00000000-0000-4000-8000-000000000952']){
    for(const field of ['runner','runnerArt']){
      values.set(scope(id,field),values.get(scope(owner,field)))
      assert.throws(()=>readCreatorEvidence(personal),/Offline account evidence unavailable/)
      values.delete(scope(id,field))
    }
  }
  assert.deepEqual(readCreatorEvidence(personal),artwork(personal))
})
