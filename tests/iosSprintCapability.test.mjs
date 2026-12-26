import {createAuthSessionLifetime} from '../src/lib/authSessionLifetime.ts'
import {duelWriteAccess} from '../src/lib/duelWriteAccess.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import {getOfflineSession} from '../scripts/ios-offline-account.ts'
import {assertOfflineAccount,offlineFetch} from '../scripts/ios-candidate-transport.ts'
import {createHomeStandingsLoader} from '../src/db/homeStandings.ts'
import {joinDuel} from '../src/db/joinDuel.ts'
import {readyForDuel} from '../src/db/readyForDuel.ts'
import {submitDuelResult} from '../src/db/submitDuelResult.ts'
import {getDuelResults} from '../src/db/getDuelResults.ts'

const host='https://runnit-preview.invalid'
const key='preview-not-a-real-key'
const vaultKey='sb-runnit-preview-auth-token'
const capability='runnit/sprint-60-v1'
const lib=new URL('../src/lib/',import.meta.url).href

// Run the actual singleton with the pinned SDK. Supply only the two public
// build settings and resolve the extensionless imports as Vite would.
async function client(){
  const hooks=registerHooks({
    resolve(name,context,next){
      if(context.parentURL===lib+'supabaseClient.ts' && ['./authRedirect','./nativeAuthStorage'].includes(name))name+='.ts'
      return next(name,context)
    },
    load(url,context,next){
      if(url!==lib+'supabaseClient.ts')return next(url,context)
      const source=readFileSync(new URL(url),'utf8')
        .replaceAll('import.meta.env.VITE_SUPABASE_URL',JSON.stringify(host))
        .replaceAll('import.meta.env.VITE_SUPABASE_ANON_KEY',JSON.stringify(key))
      return {format:'module-typescript',source,shortCircuit:true}
    }
  })
  try {
    const {createDuel}=await import('../src/db/createDuel.ts')
    const module=await import('../src/lib/supabaseClient.ts')
    const {supabase}=module
    return {createDuel,sdk:supabase,module}
  }
  finally {hooks.deregister()}
}

test('the bundled client restores the vault and sends its 60 m capability on reads and duel actions',async t=>{
  const tokens=getOfflineSession()
  const {sub:id,exp}=JSON.parse(Buffer.from(tokens.access_token.split('.')[1],'base64url'))
  const session=JSON.stringify({...tokens,user:{id},expires_at:exp,token_type:'bearer',expires_in:1200})
  const calls=[],vault=[]
  const duel='10000000-0000-4000-8000-000000000960'
  const oldWindow=Object.getOwnPropertyDescriptor(globalThis,'window')
  t.after(()=>{
    if(oldWindow)Object.defineProperty(globalThis,'window',oldWindow)
    else Reflect.deleteProperty(globalThis,'window')
  })
  globalThis.window={location:{href:'capacitor://localhost/'},Capacitor:{
    nativePromise:async(plugin,method,args)=>{
      assert.equal(plugin,'RunnitSessionVault')
      vault.push(method)
      assert.equal(method,'readSession')
      assert.equal(args.key,vaultKey)
      return {value:session}
    }
  }}
  // No request delegates to the network. Header assertions use booleans to
  // avoid printing even synthetic credentials on failure.
  t.mock.method(globalThis,'fetch',async (input,init)=>{
    const request=new Request(input,init)
    const url=new URL(request.url)
    assert.ok(url.origin===host)
    assert.ok(request.headers.get('authorization')==='Bearer '+tokens.access_token)
    assert.ok(request.headers.get('apikey')===key)
    if(url.pathname.startsWith('/rest/v1/')){
      calls.push(url.pathname)
      assert.equal(request.headers.get('x-client-info'),capability)
    }
    if(url.pathname==='/rest/v1/duels' && request.method==='POST'){
      const body=await request.json()
      assert.equal(body.target_distance_m,60)
      assert.equal(body.host_user_id,id)
      assert.equal(body.status,'open')
      return Response.json({id:duel,host_user_id:id,status:'open',target_distance_m:60},{status:201})
    }
    if(url.pathname.startsWith('/rest/v1/rpc/')&&!url.pathname.endsWith('/list_beta_runnit_records')){
      const body=await request.json()
      assert.equal(request.method,'POST')
      assert.equal(body.p_duel_id??body.duel_id,duel)
      if(url.pathname.endsWith('/submit_duel_result')){
        assert.equal(body.p_distance_m,60)
        assert.equal(body.p_time_ms,8123)
      }
      return Response.json({id:duel,status:'matched'})
    }
    return offlineFetch(request)
  })
  const bridge=window.Capacitor
  delete window.Capacitor
  const {module,createDuel}=await client()
  assert.equal(module.supabase,undefined)
  assert.equal(await module.ensureAccountClient(),false)
  assert.equal(vault.length,0)
  assert.equal(calls.length,0)
  const probes=[]
  for(const response of [undefined,'{"user":{}}','null','not json',JSON.stringify({...tokens,expires_at:0})]){
    window.Capacitor={nativePromise:async(plugin,method,args)=>{
      probes.push([plugin,method,args.key])
      if(response===undefined)throw Error('Synthetic device lock')
      return {value:response}
    }}
    const initial=module.ensureAccountClient()
    assert.equal(initial,module.ensureAccountClient())
    assert.equal(await initial,false)
    assert.equal(module.supabase,undefined)
    assert.deepEqual(probes.splice(0),[['RunnitSessionVault','readSession',vaultKey]])
    assert.equal(calls.length,0)
  }
  window.Capacitor=bridge
  assert.equal(await module.ensureAccountClient(),true)
  const sdk=module.supabase
  assert.equal(await module.ensureAccountClient(),true)
  assert.equal(module.supabase,sdk)
  t.after(()=>sdk.auth.stopAutoRefresh())
  assert.equal((await sdk.auth.getSession()).data.session?.user.id,id)
  assert.equal((await sdk.auth.getUser()).data.user?.id,id)
  assert.ok(vault.length>0)
  const signal=new AbortController().signal
  assert.deepEqual(await createHomeStandingsLoader(sdk)(id,60,signal),{scores:[],mine:undefined})
  const archive=await sdk.from('ghost_run_sessions')
    .select('id,user_id,created_at,target_distance_m,run_state,elapsed_ms,steps_count,observed_distance_m')
    .eq('user_id',id).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(6)
  assert.equal(archive.data?.[0]?.target_distance_m,75)
  assert.equal(archive.data[0].elapsed_ms,12340)
  const active=await sdk.from('duels').select('id')
    .or('host_user_id.eq.'+id+',challenger_user_id.eq.'+id).in('status',['open','matched']).limit(1)
  assert.deepEqual(active.data,[])
  const login=createAuthSessionLifetime()
  t.after(()=>login.close())
  const stored=JSON.parse(session)
  const access=duelWriteAccess(login.update(stored),id,stored)
  assert.ok(access)
  const hostParams={hostUserId:id,location:{lat:0,lng:0},distanceKm:0.06}
  const before=calls.length
  for (const targetDistanceM of [75, null, undefined, '60', 0]) {
    await assert.rejects(createDuel(sdk,{...hostParams,targetDistanceM},access),/Unsupported sprint distance/)
  }
  assert.equal(calls.length,before)
  assert.equal((await createDuel(sdk,{...hostParams,targetDistanceM:60},access)).data?.target_distance_m,60)
  // Each operation below has an independent response fixture, not a live pair.
  assert.equal((await joinDuel(sdk,duel,access)).id,duel)
  assert.equal((await readyForDuel(sdk,duel,access)).error,null)
  assert.equal((await submitDuelResult(sdk,duel,8123,{distanceM:60},access)).error,null)
  assert.equal((await getDuelResults(sdk,duel)).error,null)
  assert.deepEqual(calls,['/rest/v1/rpc/list_beta_runnit_records','/rest/v1/ghost_run_sessions',
    '/rest/v1/duels','/rest/v1/duels','/rest/v1/rpc/join_duel','/rest/v1/rpc/ready_for_duel','/rest/v1/rpc/submit_duel_result','/rest/v1/rpc/get_duel_results'])
  assertOfflineAccount()
})

test('the candidate rejects missing, old, partial and duplicate markers even when the SDK recovers',async()=>{
  for (const marker of [null,'supabase-js-web/2',capability+'-next',capability+', '+capability]){
    const transport=await import('../scripts/ios-candidate-transport.ts?variant='+encodeURIComponent(String(marker)))
    const headers={'content-type':'application/json',apikey:key,authorization:'Bearer '+key}
    if(marker!==null)headers['X-Client-Info']=marker
    await assert.rejects(transport.offlineFetch(host+'/rest/v1/rpc/list_beta_runnit_records',{
      method:'POST',headers,body:JSON.stringify({p_distance_m:60,p_metric:'times',p_limit:3})
    }),/Missing sprint capability/)
    assert.throws(transport.assertOfflineAccount,/Missing sprint capability/)
  }
})
