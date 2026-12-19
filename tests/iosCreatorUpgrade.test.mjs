import assert from 'node:assert/strict'
import test from 'node:test'
import {registerHooks} from 'node:module'
import {getLook,initialLook,switchModel,teamLook,teamModel} from '../src/street/motion/settings.ts'

// Only load the readback logic and real Creator settings. Never create an SDK
// client, native bridge or browser session for these fault injection cases.
const script=new URL('../scripts/ios-account-run.ts',import.meta.url)
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL===script.href&&specifier.startsWith('../src/lib/')){
      return {shortCircuit:true,url:'data:text/javascript,export const isBundledIosLocation=0,createNativeAuthStorage=0,nativeHapticsAvailable=0,supabase=0,ensureAccountClient=0,accountAuthTransport=0,createAuthSessionLifetime=0,runPreviewSmoke=0,waitForEntry=0,checkDeniedLocation=0,verifyUpgrade951=0'}
    }
    return next(specifier,context)
  }
})
const {readCreatorEvidence}=await import(script).finally(()=>hooks.deregister())

const owner='00000000-0000-4000-8000-000000000953'
const scope=(id,key)=>'runnit:street:v1:'+JSON.stringify([id,key])
const runner=scope(owner,'runner'),cache=scope(owner,'runnerArt')
const personal=teamLook(0,true)
const changed=teamLook(1,false)
const artwork=look=>({look,rig:'rcb2',materials:2,body:'data:image/webp;base64,AAAA',portrait:'data:image/png;base64,BBBB',head:'data:image/webp;base64,CCCC'})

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

test('a fresh 951 owner can remove the visor and switch team models without losing the choice',t=>{
  const values=fixture(t)
  values.clear()
  const fresh=getLook(owner)
  assert.deepEqual(fresh,teamLook(0,false))
  assert.equal(values.size,0)
  assert.deepEqual({...fresh,accessory:1},personal)
  values.set(runner,JSON.stringify(personal))
  values.set(cache,JSON.stringify(artwork(personal)))
  const restored=getLook(owner)
  assert.deepEqual(restored,personal)
  assert.equal(teamModel(restored),0)
  const withoutVisor=switchModel(restored,1)
  assert.deepEqual(withoutVisor,{...changed,accessory:1})
  assert.equal(teamModel(withoutVisor),1)
  assert.deepEqual(switchModel(withoutVisor,0),personal)
  assert.deepEqual(switchModel({...restored,accessory:0},1),changed)
  assert.deepEqual(readCreatorEvidence(personal),artwork(personal))
})

test('legacy modular looks remain readable but cannot substitute for either team kit',t=>{
  const values=fixture(t)
  for(const [prior,expected] of [[{...initialLook,accessory:1},personal],[switchModel(initialLook,1),changed]]){
    values.set(runner,JSON.stringify(prior))
    values.set(cache,JSON.stringify(artwork(prior)))
    assert.deepEqual(getLook(owner),prior)
    assert.deepEqual(readCreatorEvidence(prior),artwork(prior))
    assert.throws(()=>readCreatorEvidence(expected),/Offline account evidence unavailable/)
  }
})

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

test('a fresh Creator save must prove the current body and material versions even when all settings match',t=>{
  const values=fixture(t)
  for(const stale of [{rig:undefined},{rig:'rcb1'},{materials:undefined},{materials:1},{materials:'2'}]){
    values.set(cache,JSON.stringify({...artwork(personal),...stale}))
    assert.throws(()=>readCreatorEvidence(personal),/Offline account evidence unavailable/)
    assert.deepEqual(getLook(owner),personal)
  }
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
