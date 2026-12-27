import test from 'node:test'
import assert from 'node:assert/strict'
import {createClient} from '@supabase/supabase-js'

const marker='runnit/sprint-60-v1'
let bootId=0
async function newDocument(t,guarded=true){
  globalThis.__RUNNIT_LEGACY_951__=guarded
  t.after(()=>{delete globalThis.__RUNNIT_LEGACY_951__})
  return import('../src/lib/legacySprint60.ts?boot='+ ++bootId)
}
const admission=app=>[50,60,75,100].map(app.legacySprint60)

test('only the mixed-server build needs the startup probe',async t=>{
  const app=await newDocument(t,false)
  await app.resolveSprintContract({rpc(){assert.fail('unexpected request')}})
  assert.deepEqual(admission(app),[false,false,false,false])
})

test('the same build discovers an upgraded server on reload and never caches a successful probe',async t=>{
  const calls=[]
  let available=false
  const sdk=createClient('https://runnit-preview.invalid','preview-not-a-real-key',{
    auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false},
    global:{headers:{'X-Client-Info':marker},fetch:async(url,init)=>{
      calls.push([init.method,new URL(url).pathname,new Headers(init.headers).get('x-client-info'),JSON.parse(init.body)])
      return available?Response.json(marker):Response.json({code:'PGRST202'},{status:404})
    }},
  })
  for(const enabled of [false,true,false]){
    available=enabled
    const app=await newDocument(t)
    assert.equal(app.legacySprint60(60),true)
    await Promise.all([app.resolveSprintContract(sdk),app.resolveSprintContract(sdk)])
    await app.resolveSprintContract(sdk)
    assert.deepEqual(admission(app),[false,!enabled,false,false])
  }
  assert.deepEqual(calls,Array(3).fill(['POST','/rest/v1/rpc/runnit_sprint_capability',marker,{}]))
})

test('network errors, stale versions and incomplete replies cannot enable competitive writes',async t=>{
  for(const reply of [null,{}, {status:404,error:null,data:marker}, {status:200,error:{code:'42501'},data:marker},
    ...[true,null,marker+' ',[marker],{data:marker},'runnit/sprint-60-v2'].map(data=>({status:200,error:null,data}))]){
    const app=await newDocument(t)
    await app.resolveSprintContract({rpc:()=>({abortSignal:async()=>{
      if(!reply)throw Error('offline')
      return reply
    }})})
    assert.deepEqual(admission(app),[false,true,false,false])
  }
})

test('a late response cannot switch distance admission during a run',async t=>{
  const app=await newDocument(t)
  t.mock.timers.enable({apis:['setTimeout']})
  let request
  const late=Promise.withResolvers()
  const probe=app.resolveSprintContract({rpc:()=>({abortSignal:signal=>{request=signal;return late.promise}})})
  t.mock.timers.tick(2000)
  await probe
  assert.equal(request.aborted,true)
  late.resolve({status:200,error:null,data:marker})
  await Promise.resolve()
  assert.equal(app.legacySprint60(60),true)
})

test('an in-place 60 m retry is scoped to the live rankings screen and original session',async t=>{
  for(const leave of ['none','session','route','wrong','unreachable']){
    const app=await newDocument(t)
    const response=Promise.withResolvers()
    const scope=new AbortController()
    let calls=0,onBoard=true
    const sdk={rpc:name=>({abortSignal:signal=>{
      calls++
      assert.equal(name,'runnit_sprint_capability')
      assert.ok(!signal.aborted)
      return response.promise
    }})}
    const retry=()=>app.recheckSprintContract(sdk,scope.signal,()=>onBoard)
    const pending=retry()
    assert.deepEqual(admission(app),[false,true,false,false])
    if(leave==='session')scope.abort()
    if(leave==='route')onBoard=false
    if(leave==='unreachable')response.reject(Error('offline'))
    else response.resolve({status:200,error:null,data:leave==='wrong'?marker+' ':marker})
    assert.equal(await pending,leave==='none')
    assert.deepEqual(admission(app),[false,leave!=='none',false,false])
    if(['none','session','route'].includes(leave)){
      assert.equal(await retry(),false)
      assert.equal(calls,1)
    }
  }
})

test('a late 60 m response cannot survive a failed rankings retry or disable a subsequent confirmation',async t=>{
  const app=await newDocument(t)
  t.mock.timers.enable({apis:['setTimeout']})
  const slow=Promise.withResolvers()
  const retry=reply=>app.recheckSprintContract({rpc:()=>({abortSignal:()=>reply})},new AbortController().signal,()=>true)
  const pending=retry(slow.promise)
  t.mock.timers.tick(2000)
  assert.equal(await pending,false)
  assert.equal(app.legacySprint60(60),true)
  assert.equal(await retry({status:200,data:marker,error:null}),true)
  slow.resolve({status:404,data:null,error:{}})
  await Promise.resolve()
  assert.equal(app.legacySprint60(60),false)
})
