import test from 'node:test'
import assert from 'node:assert/strict'
import {AuthClient} from '@supabase/supabase-js'
import {nativeAuthStorageForWindow} from '../src/lib/nativeAuthStorage.ts'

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
