import assert from 'node:assert/strict'
import {test} from 'node:test'
import fs,{mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync,renameSync,symlinkSync,linkSync} from 'node:fs'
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
  const {root,files,originals}=simulatorSources(t)
  const read=()=>files.map(f=>readFileSync(f,'utf8'))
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
  writeFileSync(files[2],'modified')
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
  const training='id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted'
  const projections=Array.from(read('src/hooks/useRunnerHistory.ts').matchAll(/from\('ghost_run_sessions'\)\s*\.select\('([^']+)'\)/g),m=>m[1])
  assert.deepEqual(projections,[training+',max_accel_mps2',training])
  const history=new URL('https://runnit-preview.invalid/rest/v1/ghost_run_sessions')
  const fetchHistory=(select,extra={})=>{
    history.search=new URLSearchParams({select,user_id:'eq.00000000-0000-4000-8000-000000000953',
      order:'created_at.desc,id.desc',limit:'150',target_distance_m:'in.(50,60,100)',...extra})
    return client.offlineFetch(history,{headers:{apikey:key,authorization:'Bearer '+access_token,
      'X-Client-Info':'runnit/sprint-60-v1'}})
  }
  for(const select of projections){
    const runs=await (await fetchHistory(select)).json()
    assert.deepEqual(runs.map(r=>[r.target_distance_m,r.elapsed_ms,r.motion_gaps,r.interrupted]),[
      [60,8120,0,false],[75,12340,0,false]
    ])
    for(const row of runs){
      assert.deepEqual(Object.keys(row),select.split(','))
      assert.equal(row.max_accel_mps2,select===training?undefined:2)
    }
  }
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
  for(const select of [training+',*',training.replace('motion_gaps,interrupted','interrupted,motion_gaps'),
    training.replace('motion_gaps,interrupted','max_accel_mps2')]){
    await assert.rejects(fetchHistory(select))
  }
  for(const extra of [{limit:'200'},{target_distance_m:'in.(50,60,75,100)'},{run_state:'eq.finished'}]){
    await assert.rejects(fetchHistory(training,extra))
  }
  writeFileSync(join(root,'scripts',fixture),read('scripts/'+fixture)+'\n')
  assert.throws(()=>withAccountSimulator(root,()=>{}),/Unexpected account simulator source/)
})

function simulatorSources(t){
  const dir=mkdtempSync(join(tmpdir(),'runnit-links-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const root=join(dir,'source')
  mkdirSync(join(root,'src/lib'),{recursive:true})
  mkdirSync(join(root,'scripts'))
  const names=['index.html','src/lib/supabaseClient.ts','src/main.tsx','scripts/ios-offline-account.ts']
  const files=names.map(name=>join(root,name))
  const originals=names.map(name=>readFileSync(new URL('../'+name,import.meta.url),'utf8'))
  files.forEach((file,i)=>writeFileSync(file,originals[i]))
  return {root,files,originals,last:files.at(-1),outside:join(dir,'outside')}
}

for(const [kind,link] of [['symlink',symlinkSync],['hardlink',linkSync]]){
  test('the simulator rejects a '+kind+' in the final source before building',t=>{
    const {root,files,originals,last,outside}=simulatorSources(t)
    renameSync(last,outside)
    link(outside,last)
    assert.throws(()=>withAccountSimulator(root,()=>assert.fail('unexpected build')),/Expected regular source|ELOOP/)
    assert.deepEqual(files.map(file=>readFileSync(file,'utf8')),originals)
    assert.equal(readFileSync(outside,'utf8'),originals.at(-1))
  })
}

test('failed build restores the original source without following a replacement symlink',t=>{
  const {root,files,originals,last,outside}=simulatorSources(t)
  const moved=last+'.moved'
  writeFileSync(outside,'untouched')
  assert.throws(()=>withAccountSimulator(root,()=>{
    assert.notEqual(readFileSync(last,'utf8'),originals.at(-1))
    renameSync(last,moved)
    symlinkSync(outside,last)
    throw Error('synthetic build failure')
  }),/synthetic build failure/)
  assert.equal(readFileSync(outside,'utf8'),'untouched')
  assert.deepEqual([...files.slice(0,-1),moved].map(file=>readFileSync(file,'utf8')),originals)
})

test('a partial simulator write is rolled back even before build starts',t=>{
  const {root,files,originals}=simulatorSources(t)
  const {writeSync}=fs
  let calls=0
  t.mock.method(fs,'writeSync',(fd,bytes,offset,count,pos)=>{
    if(calls++===0)return writeSync(fd,bytes,offset,17,pos)
    if(calls===2){
      assert.equal(offset,17)
      assert.equal(pos,17)
      throw Error('synthetic partial write')
    }
    return writeSync(fd,bytes,offset,count,pos)
  })
  assert.throws(()=>withAccountSimulator(root,()=>assert.fail('unexpected build')),/synthetic partial write/)
  assert.deepEqual(files.map(f=>readFileSync(f,'utf8')),originals)
})

test('a failed restore preserves the build error and cleans up the remaining files',t=>{
  const {root,files,originals}=simulatorSources(t)
  const build=Error('synthetic build failure'),restore=Error('synthetic restore failure')
  assert.throws(()=>withAccountSimulator(root,()=>{
    t.mock.method(fs,'writeSync',()=>{throw restore},{times:1})
    throw build
  }),error=>error instanceof AggregateError && error.errors[0]===build && error.errors[1]===restore)
  assert.deepEqual(files.slice(1).map(f=>readFileSync(f,'utf8')),originals.slice(1))
})
