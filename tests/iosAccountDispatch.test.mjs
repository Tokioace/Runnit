import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {accountDispatch,withAccountSimulator} from '../scripts/build-ios-account-simulator.mjs'

const sha='d'.repeat(40)
const env={GITHUB_SHA:sha,GITHUB_EVENT_NAME:'workflow_dispatch',RUNNIT_NATIVE_BACKEND_MODE:'offline',
  RUNNIT_BUILD_SIMULATOR:'true',RUNNIT_UPLOAD_TESTFLIGHT:'false',RUNNIT_BUILD_TESTFLIGHT:'false',
  RUNNIT_NATIVE_INTERNAL_BETA:'false',RUNNIT_TEST_BACKEND:'false'}

test('only the selected offline simulator may build the account test',()=>{
  accountDispatch(env,sha)
  assert.throws(()=>accountDispatch(env,'e'.repeat(40)))
  for(const [name,value] of Object.entries(env)){
    for(const override of [undefined,value==='true'?'false':'true'])
      assert.throws(()=>accountDispatch({...env,[name]:override},sha),name)
  }
  const workflow=readFileSync(new URL('../.github/workflows/ios-preview.yml',import.meta.url),'utf8')
  const steps=workflow.split('\n      - ').filter(s=>s.includes('run: node scripts/build-ios-account-simulator.mjs'))
  assert.equal(steps.length,1)
  assert.match(steps[0],/if: github.event_name == 'workflow_dispatch' && inputs.build_simulator && !inputs.test_backend && !inputs.internal_beta && !inputs.build_testflight && !inputs.upload_testflight/)
  assert.doesNotMatch(steps[0],/secrets\./)
  assert.doesNotMatch(workflow.slice(workflow.indexOf('\n  testflight_archive:')),/RUNNIT_SMOKE_ACCOUNT|build-ios-account-simulator/)
})

test('the offline overlay blocks remote traffic, keeps native storage, and restores sources after failure',t=>{
  const root=mkdtempSync(join(tmpdir(),'runnit-sim-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  mkdirSync(join(root,'src/lib'),{recursive:true})
  const files=['index.html','src/lib/supabaseClient.ts','src/main.tsx']
  const originals=files.map(f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'))
  files.forEach((name,i)=>writeFileSync(join(root,name),originals[i]))
  const read=()=>files.map(f=>readFileSync(join(root,f),'utf8'))
  for(const fail of [false,true]){
    const build=()=>withAccountSimulator(root,()=>{
      const [html,client,entry]=read()
      assert.ok(html.indexOf('Content-Security-Policy')<html.indexOf('<script'))
      assert.match(html,/default-src 'none'; connect-src 'self' capacitor:\/\/localhost;/)
      assert.doesNotMatch(html,/https?:|wss?:|unsafe-eval/)
      assert.match(client,/^\/\/\/ <reference types="vite\/client"/)
      assert.match(client,/global: \{ fetch:offlineFetch, headers:/)
      assert.ok(client.includes("import { offlineFetch } from '../../scripts/ios-candidate-transport'"))
      assert.match(client,/storage: nativeAuthStorageForWindow\(\)/)
      assert.match(entry,/startAccountSmoke\(\)/)
      assert.throws(()=>withAccountSimulator(root,()=>{}),/Unexpected account simulator source/)
      if(fail)throw Error('synthetic build failure')
    })
    if(fail)assert.throws(build,/synthetic build failure/)
    else build()
    assert.deepEqual(read(),originals)
  }
  writeFileSync(join(root,files[2]),'modified')
  assert.throws(()=>withAccountSimulator(root,()=>{}),/Unexpected account simulator source/)
  assert.deepEqual(read().slice(0,2),originals.slice(0,2))
})
