import test from 'node:test'
import assert from 'node:assert/strict'
import {createClient} from '@supabase/supabase-js'
import {createAuthSessionLifetime} from '../src/lib/authSessionLifetime.ts'
import {duelWriteAccess} from '../src/lib/duelWriteAccess.ts'
import {submitDuelResult} from '../src/db/submitDuelResult.ts'

const host='00000000-0000-4000-8000-000000000071'
const guest='00000000-0000-4000-8000-000000000072'
const race='00000000-0000-4000-8000-000000000060'
const login='10000000-0000-4000-8000-000000000071'
const next='10000000-0000-4000-8000-000000000072'
function session(sub,session_id,iat=1){
  const claims=Buffer.from(JSON.stringify({sub,session_id,iat})).toString('base64url')
  return {access_token:'fixture.'+claims+'.offline',expires_at:Math.floor(Date.now()/1000)+600,user:{id:sub}}
}

function transport(fetch){
  return createClient('https://runnit-preview.invalid','preview-not-a-real-key',{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch,headers:{'X-Client-Info':'runnit/sprint-60-v1'}}
  })
}

test('a finish is bound to a valid login, including refresh but excluding a second login by the same runner',()=>{
  const lifetime=createAuthSessionLifetime()
  const owner=session(host,login),signal=lifetime.update(owner)
  for(const invalid of [undefined,null,session(guest,next),session(host,next),
    {...owner,expires_at:0},{...owner,expires_at:undefined},{...owner,access_token:'invalid'}]){
    assert.equal(duelWriteAccess(signal,host,invalid),undefined)
  }
  assert.equal(duelWriteAccess(signal,guest,owner),undefined)
  assert.equal(duelWriteAccess(new AbortController().signal,host,owner),undefined)
  const refreshed=session(host,login,2)
  assert.equal(lifetime.update(refreshed),signal)
  assert.equal(duelWriteAccess(signal,host,refreshed).token,refreshed.access_token)
  const rotated=lifetime.update(session(host,next))
  assert.notEqual(rotated,signal)
  assert.equal(duelWriteAccess(signal,host,owner),undefined)
  lifetime.close()
})

test('the SDK cannot replace the validated finish owner during asynchronous request dispatch',async()=>{
  for(const distance of [50,60,100]){
    const owner=session(host,login),other=session(guest,next)
    const lifetime=createAuthSessionLifetime()
    const signal=lifetime.update(owner)
    let reads=0
    const sent=[]
    const client=transport(async(url,init)=>{
      const headers=new Headers(init.headers)
      sent.push({path:new URL(url).pathname,token:headers.get('authorization'),
        capability:headers.get('x-client-info'),body:JSON.parse(init.body)})
      return new Response('{}',{status:200,headers:{'Content-Type':'application/json'}})
    })
    client.auth.getSession=async()=>({data:{session:++reads===1?owner:other},error:null})
    const {data}=await client.auth.getSession()
    const access=duelWriteAccess(signal,host,data.session)
    const {error}=await submitDuelResult(client,race,9001,{distanceM:distance},access)
    assert.equal(error,null)
    assert.equal(reads,2,'SDK performed its independent late auth read')
    assert.equal(sent.length,1)
    assert.equal(sent[0].path,'/rest/v1/rpc/submit_duel_result')
    assert.equal(sent[0].capability,'runnit/sprint-60-v1')
    assert.equal(sent[0].token,'Bearer '+owner.access_token)
    assert.equal(sent[0].body.p_time_ms,9001)
    assert.equal(sent[0].body.p_distance_m,distance)
    assert.doesNotMatch(JSON.stringify(sent[0].body),/fixture|access_token|session_id/)
    // The request header is per operation. It must not affect the next read.
    await client.rpc('get_duel_results',{p_duel_id:race})
    assert.equal(sent[1].token,'Bearer '+other.access_token)
    lifetime.close()
  }
})

test('a retired login cancels a finish awaiting confirmation and cannot dispatch it twice',async()=>{
  const lifetime=createAuthSessionLifetime()
  const owner=session(host,login)
  const access=duelWriteAccess(lifetime.update(owner),host,owner)
  const started=Promise.withResolvers(),late=Promise.withResolvers()
  let calls=0
  const client=transport(async(_url,init)=>{
    calls++
    started.resolve(init.signal)
    return late.promise
  })
  client.auth.getSession=async()=>({data:{session:owner},error:null})
  const pending=submitDuelResult(client,race,9001,{distanceM:60},access)
  const request=await started.promise
  lifetime.update(session(guest,next))
  assert.equal(request.aborted,true)
  late.resolve(new Response('{}',{status:200}))
  await assert.rejects(pending,/aborted/)
  await assert.rejects(submitDuelResult(client,race,9001,{distanceM:60},access),/aborted/)
  assert.equal(calls,1)
  lifetime.close()
})

test('missing authorization cannot fall back to an implicit SDK login',async()=>{
  const signal=new AbortController().signal
  const client={rpc:()=>assert.fail('started an unbound finish')}
  for(const access of [undefined,{signal},{signal,token:''},{signal,preview:false},{preview:true}]){
    await assert.rejects(submitDuelResult(client,race,9001,undefined,access),/Missing duel session/)
  }
})
