import {test} from 'node:test'
import assert from 'node:assert/strict'
import {reloginAccount,checkRegularEntry} from '../scripts/qa-ios-relogin.mjs'

test('951 re-login fixture enforces a fresh session and separates 60 m from archive history',async()=>{
  const id='00000000-0000-4000-8000-000000000953'
  const original=JSON.stringify({user:{id},access_token:'test.'+Buffer.from(JSON.stringify({session_id:'old'})).toString('base64url')+'.test'})
  const account=await reloginAccount(original)
  const headers={apikey:'preview-not-a-real-key','x-client-info':'runnit/sprint-60-v1'}
  const request=(path,body)=>({url:()=>'https://runnit-preview.invalid'+path,headers:()=>headers,method:()=>body?'POST':'GET',
    postDataJSON:()=>body,postData:()=>body?JSON.stringify(body):null})
  const q=new URLSearchParams({select:'id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted,max_accel_mps2',
    order:'created_at.desc,id.desc',limit:'150',user_id:'eq.'+id})
  const profile=()=>account.respond(request('/rest/v1/ghost_run_sessions?'+q))
  await assert.rejects(profile)
  const login=()=>account.respond(request('/auth/v1/token?grant_type=password',{email:'aeropilot@example.invalid',password:'Only-Fixture-42'}))
  const {json}=await login()
  await assert.rejects(login)
  assert.ok(account.stored(JSON.stringify(json))&&!account.stored(original))
  headers.authorization='Bearer '+JSON.parse(original).access_token
  await assert.rejects(profile)
  headers.authorization='Bearer '+json.access_token
  q.set('user_id','eq.other')
  await assert.rejects(profile)
  q.set('user_id','eq.'+id)
  assert.deepEqual((await profile()).json.map(r=>[r.target_distance_m,r.elapsed_ms]),[[60,8120],[75,12340]])
  const consent=await account.respond(request('/rest/v1/users?id=eq.'+id+'&select=id,leaderboard_opt_in'))
  assert.deepEqual(JSON.parse(consent.body),[{id,leaderboard_opt_in:false}])
  assert.deepEqual(account.counts(),{profiles:1,consents:1})
})

test('regular re-login rehearsal requires the sole configured offline endpoint',()=>{
  const domain='https://runnit-preview.invalid'
  const config=url=>'VITE_SUPABASE_URL:"'+url+'"'
  checkRegularEntry(config(domain))
  for(const sample of [domain,config(domain+'.other.invalid'),config('https://other.invalid/?to='+domain),
      config(domain)+';'+config(domain),config(domain)+';runnit-ios-offline-account-v1']){
    assert.throws(()=>checkRegularEntry(sample))
  }
})
