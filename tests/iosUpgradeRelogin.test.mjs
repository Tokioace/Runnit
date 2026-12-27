import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createClient} from '@supabase/supabase-js'
import {createAccountAuthTransport} from '../src/lib/accountAuthTransport.ts'
import {createNativeAuthStorage} from '../src/lib/nativeAuthStorage.ts'
import {reloginAccount,checkRegularEntry} from '../scripts/qa-ios-relogin.mjs'
import {accountSprintProfile} from '../src/lib/accountSprintProfile.ts'
import {accountHistory} from '../src/lib/accountHistory.ts'
import {calculateStatsOverview} from '../src/lib/statsDashboard.ts'

test('951 re-login fixture enforces a fresh session and keeps raw 951 data out of active history, profile and stats',async t=>{
  const id='00000000-0000-4000-8000-000000000953'
  const {getOfflineSession}=await import('../scripts/ios-offline-account.ts?predecessor')
  const prior=getOfflineSession()
  const claims=token=>JSON.parse(Buffer.from(token.split('.')[1],'base64url'))
  const original=JSON.stringify({...prior,user:{id},expires_at:claims(prior.access_token).exp,token_type:'bearer'})
  const account=await reloginAccount(original)
  const headers={apikey:'preview-not-a-real-key','x-client-info':'runnit/sprint-60-v1'}
  const request=(path,body)=>({url:()=>'https://runnit-preview.invalid'+path,headers:()=>headers,method:()=>body?'POST':'GET',
    postDataJSON:()=>body,postData:()=>body?JSON.stringify(body):null})
  const training='id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted'
  const performance=training+',max_accel_mps2'
  const q=new URLSearchParams({select:performance,
    order:'created_at.desc,id.desc',limit:'150',target_distance_m:'in.(50,60,100)',user_id:'eq.'+id})
  const profile=()=>account.respond(request('/rest/v1/ghost_run_sessions?'+q))
  const goalPath='/rest/v1/runner_stats_preferences?select=user_id,weekly_distance_goal_m&user_id=eq.'+id
  const goal=()=>account.respond(request(goalPath))
  await assert.rejects(profile)
  await assert.rejects(goal)
  const login=()=>account.respond(request('/auth/v1/token?grant_type=password',{email:'aeropilot@example.invalid',password:'Only-Fixture-42'}))
  const {json}=await login()
  await assert.rejects(login)
  assert.ok(account.stored(JSON.stringify(json))&&!account.stored(original))
  headers.authorization='Bearer '+JSON.parse(original).access_token
  await assert.rejects(profile)
  await assert.rejects(goal)
  headers.authorization='Bearer '+json.access_token
  q.set('user_id','eq.other')
  await assert.rejects(profile)
  q.set('user_id','eq.'+id)
  q.set('target_distance_m','in.(50,60,75,100)')
  await assert.rejects(profile)
  q.set('target_distance_m','in.(50,60,100)')
  for(const select of [training+',*',training.replace('motion_gaps,interrupted','interrupted,motion_gaps'),
    training.replace('motion_gaps,interrupted','max_accel_mps2')]){
    q.set('select',select)
    await assert.rejects(profile)
  }
  q.set('select',training)
  const {json:times}=await profile()
  q.set('select',performance)
  const {json:runs}=await profile()
  assert.deepEqual(runs.map(r=>[r.target_distance_m,r.elapsed_ms]),[[60,8120],[75,12340]])
  for(const run of runs){
    assert.deepEqual(Object.keys(run),performance.split(','))
    assert.equal(run.max_accel_mps2,2)
  }
  assert.deepEqual(times,runs.map(row=>Object.fromEntries(training.split(',').map(name=>[name,row[name]]))))
  const asOf=new Date('2026-09-12T12:00:00Z')
  assert.deepEqual(accountHistory([],times,asOf.getTime()).map(r=>[r.distance,r.ms]),[[60,8120]])
  assert.deepEqual(accountSprintProfile([],runs,asOf.getTime()),accountSprintProfile([],[runs[0]],asOf.getTime()))
  const stats=calculateStatsOverview([],runs,asOf)
  assert.deepEqual(stats,calculateStatsOverview([],[runs[0]],asOf))
  assert.deepEqual(stats.ghostBestTimes,{50:null,60:8120,100:null})
  assert.deepEqual(stats.bestTimes,{50:null,60:null,100:null})
  assert.deepEqual([stats.soloTrainings,stats.trainingDays,stats.totalRecordedDistanceM],[1,1,60])
  for(const path of [goalPath.replace(id,'other'),goalPath.replace('user_id,weekly_distance_goal_m','*'),
    goalPath+'&user_id=eq.other',goalPath+'&limit=1']){
    await assert.rejects(account.respond(request(path)))
  }
  await assert.rejects(account.respond(request(goalPath,{user_id:id,weekly_distance_goal_m:5000})))
  assert.deepEqual((await goal()).json,[{user_id:id,weekly_distance_goal_m:3000}])
  const consent=await account.respond(request('/rest/v1/users?id=eq.'+id+'&select=id,leaderboard_opt_in'))
  assert.deepEqual(JSON.parse(consent.body),[{id,leaderboard_opt_in:false}])
  assert.deepEqual(account.counts(),{profiles:2,consents:1,goals:1})

  for(const scenario of ['refreshed once','recovered after HTTP 500','denied'])await t.test('expired session '+scenario,async t=>{
    const rejected=scenario==='denied',interrupted=scenario==='recovered after HTTP 500'
    const paused=account.afterPause(rejected,interrupted?[{status:500,json:{message:'Temporary outage'}}]:[])
    const key='sb-runnit-preview-auth-token'
    const vault=new Map([[key,original]])
    const calls=[]
    t.mock.method(Date,'now',()=>paused.clock.getTime())
    if(rejected)t.mock.method(console,'error',()=>{}) // The SDK reports the simulated 400.
    let failNextRead=false
    const storage=createNativeAuthStorage({nativePromise:async(plugin,method,{key:k,value})=>{
      assert.equal(plugin,'RunnitSessionVault')
      if(method==='readSession' && k===key && failNextRead){
        failNextRead=false
        throw Error('Simulated Keychain unavailable on resume')
      }
      if(method==='readSession')return {value:vault.get(k)??null}
      if(method==='writeSession' && k===key && paused.stored(value))vault.set(k,value)
      else if(method==='removeSession' && paused.canRemove())vault.delete(k)
      else throw Error('Unexpected vault mutation')
    }})
    const fetch=async(url,init)=>{
      const req=new Request(url,init)
      calls.push(req.method)
      const body=await req.text()
      try{
        const reply=paused.respond({url:()=>req.url,headers:()=>Object.fromEntries(req.headers),
          method:()=>req.method,postDataJSON:()=>JSON.parse(body)})
        return Response.json(reply.json,{status:reply.status??200})
      }catch{
        calls.push('unexpected')
        return Response.json({message:'unexpected'},{status:403})
      }
    }
    for(let start=0;start<2;start++){
      const sdk=createClient('https://runnit-preview.invalid',headers.apikey,{
        global:{fetch:createAccountAuthTransport(fetch,'https://runnit-preview.invalid').fetch,
          headers:{'X-Client-Info':headers['x-client-info']}},
        auth:{storage,autoRefreshToken:true,persistSession:true,detectSessionInUrl:false},
      })
      try{
        const {data:{session}}=await sdk.auth.getSession()
        if(rejected){
          assert.ok(!session && !vault.has(key))
        }else{
          assert.ok(paused.stored(vault.get(key)) && paused.stored(JSON.stringify(session)))
          assert.ok(session.access_token!==prior.access_token && session.refresh_token!==prior.refresh_token)
          assert.ok(claims(session.access_token).session_id===claims(prior.access_token).session_id)
          if(start===1)await t.test('one failed vault read leaves the same refreshed login usable',async()=>{
            const saved=vault.get(key)
            const before=calls.length
            failNextRead=true
            await assert.rejects(sdk.auth.getSession(),/Native session storage unavailable/)
            assert.equal(failNextRead,false)
            assert.ok(vault.get(key)===saved)
            const retry=await sdk.auth.getSession()
            assert.equal(retry.error,null)
            assert.ok(paused.stored(JSON.stringify(retry.data.session)))
            assert.ok(vault.get(key)===saved)
            assert.equal(calls.length,before)
          })
          const result=await sdk.from('ghost_run_sessions').select(start===0?training:performance).eq('user_id',id).in('target_distance_m',[50,60,100])
            .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(150)
          assert.deepEqual(result.data,start===0?times:runs)
        }
      }finally{await sdk.auth.stopAutoRefresh()}
    }
    assert.deepEqual(calls,rejected?['POST']:interrupted?['POST','POST','GET','GET']:['POST','GET','GET'])
    assert.deepEqual(paused.counts(),{refreshes:1,profiles:rejected?0:2,duels:0,interruptions:Number(interrupted)})
    headers.authorization='Bearer '+prior.access_token
    assert.throws(()=>paused.respond(request('/rest/v1/ghost_run_sessions?'+q)))
    headers.authorization='Bearer '+headers.apikey
    const refresh=token=>paused.respond(request('/auth/v1/token?grant_type=refresh_token',{refresh_token:token}))
    assert.throws(()=>refresh(json.refresh_token))
    assert.throws(()=>refresh(prior.refresh_token))
    const publicBoard={p_metric:'times',p_distance_m:100,p_limit:3}
    const board=(body=publicBoard)=>paused.respond(request('/rest/v1/rpc/list_beta_runnit_records',body))
    assert.throws(()=>board())
    if(rejected)assert.throws(()=>paused.endSession())
    else{
      paused.endSession()
      headers.authorization='Bearer '+JSON.parse(vault.get(key)).access_token
      assert.throws(()=>board())
      assert.throws(()=>paused.respond(request('/rest/v1/ghost_run_sessions?'+q)))
      headers.authorization='Bearer '+headers.apikey
      assert.throws(()=>board({...publicBoard,user_id:id}))
      assert.throws(()=>board({...publicBoard,p_limit:100}))
      assert.equal(paused.guestBoardRead(),false)
      assert.deepEqual(board().json,[])
      assert.equal(paused.guestBoardRead(),true)
      assert.throws(()=>board())
    }
  })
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
