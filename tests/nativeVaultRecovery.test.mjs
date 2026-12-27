import test from 'node:test'
import assert from 'node:assert/strict'
import {AuthClient} from '@supabase/supabase-js'
import {nativeAuthStorageForWindow} from '../src/lib/nativeAuthStorage.ts'

test('a lost Keychain reply releases the SDK lock and a late empty reply cannot undo the retry',async t=>{
  const key='sb-project-auth-token'
  const session=JSON.stringify({user:{id:'returning'},access_token:'synthetic',refresh_token:'synthetic',
    expires_at:Math.floor(Date.now()/1000)+3600})
  const original=globalThis.window
  const pending=Promise.withResolvers(),entered=Promise.withResolvers()
  let stall=false,reads=0
  const unexpected=[]
  t.after(()=>{
    pending.resolve({value:null})
    if(original===undefined)delete globalThis.window
    else globalThis.window=original
  })
  globalThis.window={location:{href:'capacitor://localhost/profile'},Capacitor:{async nativePromise(plugin,method,options){
    if(plugin==='RunnitSessionVault'&&method==='readSession'&&options.key===key+'-code-verifier')return {value:null}
    if(plugin!=='RunnitSessionVault'||method!=='readSession'||options.key!==key){
      unexpected.push(method)
      throw Error('Unexpected vault mutation')
    }
    reads++
    if(stall){
      stall=false
      entered.resolve()
      return pending.promise
    }
    return {value:session}
  }}}
  const auth=new AuthClient({url:'https://project.invalid/auth/v1',storage:nativeAuthStorageForWindow(),
    storageKey:key,persistSession:true,autoRefreshToken:false,detectSessionInUrl:false,
    fetch:async()=>{unexpected.push('request');throw Error('Network disabled')}})
  t.after(()=>auth.stopAutoRefresh())
  const owner=async()=>assert.equal((await auth.getSession()).data.session?.user.id,'returning')
  await owner()
  const before=reads
  t.mock.timers.enable({apis:['setTimeout']})
  stall=true
  const read=auth.getSession().then(()=>'resolved',err=>err.message)
  await entered.promise
  t.mock.timers.tick(8000)
  const outcome=await Promise.race([read,new Promise(resolve=>setImmediate(()=>resolve('still locked')))])
  assert.equal(outcome,'Native session storage unavailable')
  await owner()
  assert.equal(reads,before+2)
  pending.resolve({value:null})
  await new Promise(resolve=>setImmediate(resolve))
  await owner()
  assert.deepEqual(unexpected,[])
})

for(const mode of ['reject','incomplete']){
  test('a transient first vault read must preserve the previous login: '+mode,async t=>{
    // Supabase reports the injected read failure even when recovery succeeds.
    const logged=[]
    t.mock.method(console,'error',(...args)=>{logged.push(args.map(String).join(' '))})
    const key='sb-project-auth-token'
    const session=JSON.stringify({user:{id:'fixture'},access_token:'synthetic',refresh_token:'synthetic',
      expires_at:Math.floor(Date.now()/1000)+3600})
    const vault=new Map([[key,session],[key+'-code-verifier','proof']])
    const mutations=[]
    let first=true
    const original=globalThis.window
    t.after(()=>{if(original===undefined)delete globalThis.window;else globalThis.window=original})
    globalThis.window={location:{href:'capacitor://localhost/'},Capacitor:{async nativePromise(plugin,method,options){
      if(method==='readSession'){
        if(first&&options.key===key){
          first=false
          if(mode==='reject')throw Error('Synthetic device lock')
          return {value:'{"user":{}}'}
        }
        return {value:vault.get(options.key)??null}
      }
      mutations.push(method)
      if(method==='removeSession')vault.delete(options.key)
    }}}
    const auth=new AuthClient({url:'https://project.invalid/auth/v1',storage:nativeAuthStorageForWindow(),
      storageKey:key,persistSession:true,autoRefreshToken:false,detectSessionInUrl:false,
      fetch:async()=>{throw Error('Unexpected request')}})
    // An unavailable read may reject. The next explicit attempt must still recover.
    const result=await auth.getSession().catch(()=>auth.getSession())
    assert.doesNotMatch(logged.join(' '),/Synthetic device lock|fixture|refresh_token|user"/)
    assert.deepEqual(mutations,[])
    assert.equal(vault.get(key),session)
    assert.equal(vault.get(key+'-code-verifier'),'proof')
    assert.equal(result.data.session?.user.id,'fixture')
  })
}
