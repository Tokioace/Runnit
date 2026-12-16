import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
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
  mkdirSync(join(root,'scripts'))
  const files=['index.html','src/lib/supabaseClient.ts','src/main.tsx','scripts/ios-offline-account.ts']
  const originals=files.map(f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'))
  files.forEach((name,i)=>writeFileSync(join(root,name),originals[i]))
  const read=()=>files.map(f=>readFileSync(join(root,f),'utf8'))
  for(const fail of [false,true]){
    const build=()=>withAccountSimulator(root,()=>{
      const [html,client,entry,fixture]=read()
      assert.match(fixture,/signedIn && pathname==='\/rest\/v1\/rpc\/list_beta_runnit_records'/)
      assert.match(fixture,/NeonRush/)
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

test('full 60 m rankings and fresh owner consent require separate authenticated candidate reads',async t=>{
  const root=mkdtempSync(join(tmpdir(),'runnit-rankings-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  mkdirSync(join(root,'src/lib'),{recursive:true})
  mkdirSync(join(root,'scripts'))
  const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8')
  for(const file of ['index.html','src/lib/supabaseClient.ts','src/main.tsx','scripts/ios-offline-account.ts'])
    writeFileSync(join(root,file),read(file))
  const fixture='ios-offline-account.ts'
  const candidate='ios-candidate-transport.ts'
  const load=file=>import(pathToFileURL(join(root,file)).href)
  withAccountSimulator(root,()=>{
    writeFileSync(join(root,fixture),readFileSync(join(root,'scripts',fixture)))
    writeFileSync(join(root,candidate),read('scripts/'+candidate))
  })
  const {getOfflineSession}=await load(fixture)
  const {access_token}=getOfflineSession()
  const key='preview-not-a-real-key'
  const request=(client,limit,distance=60,bearer=access_token)=>client.offlineFetch(
    'https://runnit-preview.invalid/rest/v1/rpc/list_beta_runnit_records',{
      method:'POST',headers:{apikey:key,authorization:'Bearer '+bearer,
        'X-Client-Info':'runnit/sprint-60-v1','Content-Type':'application/json'},
      body:JSON.stringify({p_limit:limit,p_metric:'times',p_distance_m:distance})
    })
  const client=await load(candidate)
  const select=read('src/hooks/useRunnerHistory.ts').match(/from\('ghost_run_sessions'\)\s*\.select\('([^']+)'\)/)[1]
  const history=new URL('https://runnit-preview.invalid/rest/v1/ghost_run_sessions')
  history.search=new URLSearchParams({select,user_id:'eq.00000000-0000-4000-8000-000000000953',
    order:'created_at.desc,id.desc',limit:'150'})
  const response=await client.offlineFetch(history,{headers:{apikey:key,authorization:'Bearer '+access_token,
    'X-Client-Info':'runnit/sprint-60-v1'}})
  const [training]=await response.json()
  assert.deepEqual([training.target_distance_m,training.motion_gaps,training.interrupted],[75,0,false])
  assert.equal(client.hasFullBoard(),false)
  const preview=await (await request(client,3)).json()
  assert.equal(preview[0].username,'NeonRush')
  assert.equal(client.hasFullBoard(),false)
  assert.deepEqual(await (await request(client,100)).json(),preview)
  client.assertOfflineAccount()
  assert.equal(client.hasFullBoard(),true)
  assert.equal(client.rankingConsentReads(),0)
  const owner='00000000-0000-4000-8000-000000000953'
  const consent=({bearer=access_token,id=owner,signal,method='GET'}={})=>{
    const url=new URL('https://runnit-preview.invalid/rest/v1/users')
    url.search=new URLSearchParams({select:'id,leaderboard_opt_in',id:'eq.'+id})
    return client.offlineFetch(url,{method,signal,headers:{apikey:key,authorization:'Bearer '+bearer,
      'X-Client-Info':'runnit/sprint-60-v1'}})
  }
  for(const count of [1,2]){
    assert.deepEqual(await (await consent()).json(),[{id:owner,leaderboard_opt_in:false}])
    assert.equal(client.rankingConsentReads(),count)
  }
  await assert.rejects(consent({signal:AbortSignal.abort()}),{name:'AbortError'})
  assert.equal(client.rankingConsentReads(),2)
  client.assertOfflineAccount()
  for(const invalid of [{bearer:key},{id:'00000000-0000-4000-8000-000000000951'},{method:'PATCH'}]){
    await assert.rejects(consent(invalid))
    assert.equal(client.rankingConsentReads(),2)
    assert.throws(client.assertOfflineAccount)
  }
  for(const [limit,distance,bearer] of [[100,60,key],[100,75],[100,50],[99,60]]){
    const isolated=await import(pathToFileURL(join(root,candidate)).href+'?case='+limit+'-'+distance)
    await assert.rejects(request(isolated,limit,distance,bearer))
    assert.equal(isolated.hasFullBoard(),false)
    assert.throws(isolated.assertOfflineAccount)
  }
  writeFileSync(join(root,'scripts',fixture),read('scripts/'+fixture)+'\n')
  assert.throws(()=>withAccountSimulator(root,()=>{}),/Unexpected account simulator source/)
})
