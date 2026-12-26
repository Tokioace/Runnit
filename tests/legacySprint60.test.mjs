import {readFileSync} from "node:fs"
import test from 'node:test'
import assert from 'node:assert/strict'
import { legacySprintBuild } from '../scripts/synthetic-test-target.mjs'
import { previewEnvironment } from '../scripts/build-native-preview-web.mjs'
import { legacySprint60 } from '../src/lib/legacySprint60.ts'

const beta='https://jyimbfnrqszduomisvfj.supabase.co'
const other='https://abcdefghijklmnopqrst.supabase.co'
const rehearsal={RUNNIT_QA_951_CONTRACT:'true'}
const offline=previewEnvironment({})

test('the known 951 project is identified by its normalized hostname',()=>{
  for(const url of [beta,beta+'/',beta.toUpperCase()+':443/',beta+'./',beta.toUpperCase()+'.:443/']){
    assert.equal(legacySprintBuild({},{VITE_SUPABASE_URL:url}),true,url)
  }
})

test('unrelated projects and lookalike URLs keep the ordinary sprint contract',()=>{
  for(const url of [undefined,'',other,'https://fcbffqcmvgdojsdfwgyt.supabase.co',
    beta+'.example.invalid',beta+'@example.invalid','https://mirror.'+new URL(beta).hostname,
    other+'/?next='+beta]){
    assert.equal(legacySprintBuild({},{VITE_SUPABASE_URL:url}),false,url)
  }
})

test('only an explicit build flag selects 951 for the offline account preview',()=>{
  for(const flag of [undefined,'false','1','TRUE']){
    assert.equal(legacySprintBuild({RUNNIT_QA_951_CONTRACT:flag},offline),false)
  }
  for(const mode of [undefined,'offline']){
    const system={...rehearsal,RUNNIT_NATIVE_BACKEND_MODE:mode}
    assert.equal(legacySprintBuild(system,previewEnvironment(system)),true)
  }
})

test('951 rehearsal rejects remote URLs, substituted credentials and connected builds',()=>{
  for(const url of [undefined,other,beta,offline.VITE_SUPABASE_URL+'.example.invalid']){
    assert.throws(()=>legacySprintBuild(rehearsal,{...offline,VITE_SUPABASE_URL:url}),/isolated offline preview/)
  }
  for(const key of [undefined,'sb_publishable_synthetic_example_12345']){
    assert.throws(()=>legacySprintBuild(rehearsal,{...offline,VITE_SUPABASE_ANON_KEY:key}),/isolated offline preview/)
  }
  for(const mode of ['test','internal-beta']){
    assert.throws(()=>legacySprintBuild({...rehearsal,RUNNIT_NATIVE_BACKEND_MODE:mode},offline),/isolated offline preview/)
  }
})

test('external beta cannot enable offline rehearsal or override the configured host',()=>{
  const external={RUNNIT_EXTERNAL_BETA:'true',RUNNIT_EXTERNAL_BETA_ISOLATION_CONFIRMED:'true'}
  assert.throws(()=>legacySprintBuild({...external,...rehearsal},offline),/isolated offline preview/)
  assert.equal(legacySprintBuild({...rehearsal,RUNNIT_EXTERNAL_BETA:'false'},offline),true)
  assert.equal(legacySprintBuild(external,{VITE_SUPABASE_URL:other}),false)
  assert.equal(legacySprintBuild(external,{VITE_SUPABASE_URL:beta}),true)
})

test('the compile-time switch affects exactly 60 m and defaults off without Vite',t=>{
  const distances=[50,60,75,100]
  assert.deepEqual(distances.map(legacySprint60),[false,false,false,false])
  t.after(()=>{delete globalThis.__RUNNIT_LEGACY_951__})
  for(const enabled of [true,false]){
    globalThis.__RUNNIT_LEGACY_951__=enabled
    assert.deepEqual(distances.map(legacySprint60),[false,enabled,false,false])
  }
})
const ghost=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8')

test('the 951 account never receives a 60 m finish or interruption, independent of the normal account preference',async()=>{
  const start = ghost.indexOf('const saveSummary = useCallback(async (item: DiagnosticSummary, retry = false) => {')
  const end = ghost.indexOf('if (!ownsGhostSaveReport',start)
  assert.ok(start>0 && end>start)
  const admission=new Function('preview','legacySprint60','item','saveEnabledRef','user','savedRef','lifetime',
    ghost.slice(ghost.indexOf('=> {',start)+4,end)+'return true;')
  for(const preview of [true,false])for(const enabled of [true,false])for(const meters of [50,60,100]){
    for(const run_state of ['finished','stopped']){
      const pref={current:enabled}
      const accepted=admission(preview,n=>n===60,{target_distance_m:meters,run_state},pref,{id:'runner'},{current:false},{current:{isActive:()=>true}})
      assert.equal(Boolean(accepted),enabled&&(preview||meters!==60))
      assert.equal(pref.current,enabled)
    }
  }
})

test('local training needs its own opt-in, a complete trace, the original report and an active account',()=>{
  const start=ghost.indexOf('if (!recorded || !user?.id || terminalReportRef.current')
  const end=ghost.indexOf('}, [recorded, saveStatus,',start)
  assert.ok(start>0 && end>start)
  const summary={},recorded={timeMs:7319},user={id:'runner'},target=60
  for(const localOnly of [false,true])for(const keepLocal of [false,true])for(const confirmed of [false,true]){
    for(const retired of [false,true])for(const stale of [false,true])for(const missing of [false,true]){
      const writes=[],messages=[]
      const scope={localOnly,keepLocal,recorded:missing?null:recorded,user,target,summary,scope:'account',
        saveStatus:confirmed?'saved':'idle',saveIdRef:{current:confirmed?'run':null},terminalReportRef:{current:{summary:stale?{}:summary}},
        lifetime:{current:{capture:()=>()=>!retired}},beginAccountMutation:()=>()=>{},
        measurementAccountCurrent:live=>live(),keepSprintGhost:(...args)=>{writes.push(args);return true},
        setStorageFailed:failed=>assert.equal(failed,false),setSavedMessage:message=>messages.push(message)}
      new Function(...Object.keys(scope),ghost.slice(start,end))(...Object.values(scope))
      const expected=!retired&&!stale&&!missing&&(localOnly?keepLocal:confirmed)
      assert.deepEqual(writes,expected?[[user.id,target,recorded,'account']]:[])
      assert.equal(messages.length,expected&&localOnly?1:0)
    }
  }
  assert.match(ghost.slice(ghost.indexOf('const reset ='),ghost.indexOf('const guardFinishExit')),/setKeepLocal\(false\)/)
})
