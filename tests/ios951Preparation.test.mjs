import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createHash, webcrypto } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { parsePendingFinish } from '../src/lib/pendingDuelFinish.ts';

const read=name=>readFileSync(new URL('../scripts/'+name,import.meta.url),'utf8');
const script=read('prepare-ios-951-simulator.sh');
const instrument=read('instrument-ios-951.py');

test('951 preparation pins an isolated source and uses its original native inputs and integrity checks',()=>{
  assert.match(script,/readonly commit=42b5e79ab4439a0a3bd2f7c7eb74814665fe76c5\n/);
  assert.match(script,/rev-parse --verify HEAD\)" == "\$commit"/);
  assert.match(script,/status --porcelain=v1 --untracked-files=all/);
  assert.match(script,/archive "\$commit" -- src public native\/ios-preview scripts index.html/);
  assert.match(script,/env -i .*RUNNIT_NATIVE_BACKEND_MODE=offline/);
  let offset=0;
  for(const part of ['instrument-ios-951.py" "$work"','node scripts/build-native-preview-web.mjs',
    'instrument-ios-951.py" "$work" --verify-built-web',"'sb-runnit-preview-auth-token'","'runnit-ios-offline-account-v1'",
    'www/upgrade-951-source.json','cp "$work/native/ios-preview/$file" .','cp "$work/scripts/$file" .',
    'bash build-ios-preview.sh --prepare-only','python3 verify-ios-project.py --verify\n',
    '-configuration Debug','-sdk iphonesimulator','CURRENT_PROJECT_VERSION=951','CODE_SIGN_IDENTITY="-"',
    'DEVELOPMENT_TEAM="" build','python3 verify-ios-project.py --verify-built-app',
    'codesign --verify "$app"','== app.runnit.ios','== 1.0','== 951']){
    const next=script.indexOf(part,offset);
    assert.ok(next>=offset,'Expected '+part);
    offset=next+part.length;
  }
  assert.doesNotMatch(script,/exportArchive|Apple Distribution|PROVISIONING_PROFILE|simctl |\biphoneos\b|ASC_PRIVATE_KEY/);
  assert.match(instrument,/sha256\(path.read_bytes\(\)\).hexdigest\(\) != digest/);
  for(const [path,digest] of [['smoke','ORIGINAL'],['client','CLIENT'],['index','HTML']])
    assert.ok(instrument.includes('checked('+path+', '+digest+')'));
  const hash=createHash('sha256').update(read('ios-offline-account.ts')).digest('hex');
  assert.ok(instrument.includes('TRANSPORT = "'+hash+'"'));
  assert.ok(instrument.includes('checked(Path(__file__).with_name(fixture.name), TRANSPORT)'));
  assert.ok(instrument.includes('with fixture.open("x")'));
  assert.match(instrument,/global: \{ fetch: offlineFetch \}/);
  assert.match(instrument,/connect-src .*ORIGIN/);
  assert.match(instrument,/html.index\(CSP\) < html.find\("<script"\)/);
  assert.match(instrument,/source.replace\(MARKER, SEED \+ MARKER\)/);
  assert.doesNotMatch(instrument,/console\.|(?:localStorage|sessionStorage)\.setItem|\.setItem\(authKey|fetch\(|\.swift/);
});

// Exercise the inserted body even on a shallow CI checkout without historical
// git objects. No built app, service or simulator is required for these checks.
const body=instrument.match(/^SEED = """\n([\s\S]*?)\n"""$/m)[1].replaceAll('import.meta.env.','env.');
const key='sb-runnit-upgrade951-auth-token',userId='00000000-0000-4000-8000-000000000951';
const authKey='sb-runnit-preview-auth-token',owner='00000000-0000-4000-8000-000000000953';
const active='runnit:active-duel:v1:'+userId,pending='runnit:pending-finish:v1:'+userId,volume='runnit:sfx-volume';
const now=1800000000000;
let next=0;
async function fixture(){
  const local=new Map(),session=new Map(),vault=new Map();
  const mock=await import('../scripts/ios-offline-account.ts?predecessor='+ ++next);
  let signedIn=false;
  const context={
    env:{VITE_SUPABASE_URL:'https://runnit-preview.invalid',VITE_SUPABASE_ANON_KEY:'preview-not-a-real-key',VITE_IOS_PREVIEW_SMOKE:'true'},
    window:{location:{href:'capacitor://localhost/'}},
    document:{visibilityState:'visible',querySelector:selector=>
      selector==='nav [aria-label="Angemeldet"]'&&signedIn?{}:null},
    crypto:webcrypto,Date:{now:()=>now},setTimeout:resolve=>resolve(),
    getOfflineSession:mock.getOfflineSession,assertOfflineAccount:mock.assertOfflineAccount,transport:mock.offlineFetch,
    storage:{getItem:async k=>vault.get(k)??null,setItem:async(k,v)=>vault.set(k,v),removeItem:async k=>vault.delete(k)},
    localStorage:{getItem:k=>local.get(k)??null},
    sessionStorage:{getItem:k=>session.get(k)??null},
    rememberActiveDuelId:(id,duel)=>local.set('runnit:active-duel:v1:'+id,duel),
    rememberPendingFinish:value=>{local.set('runnit:pending-finish:v1:'+value.userId,JSON.stringify(value));return true;},
    setEffectsVolume:n=>local.set(volume,String(n)),
    readActiveDuelId:id=>local.get('runnit:active-duel:v1:'+id),
    readPendingFinish:(id,duel)=>parsePendingFinish(JSON.parse(local.get('runnit:pending-finish:v1:'+id)),id,duel,now),
  };
  const client=createClient(context.env.VITE_SUPABASE_URL,context.env.VITE_SUPABASE_ANON_KEY,{
    global:{fetch:(...args)=>context.transport(...args)},
    auth:{storage:context.storage,persistSession:true,autoRefreshToken:false,detectSessionInUrl:false},
  });
  await client.auth.getSession();
  client.auth.onAuthStateChange((event,current)=>{
    if(event==='SIGNED_IN'&&current?.user.id===owner)signedIn=true;
  });
  context.supabase=client;
  return {local,session,vault,context,run:()=>runInNewContext('(async()=>{'+body+'})()',context)};
}

test('a fresh 951 fixture correlates one random vault challenge with a readable personal 75 m recovery',async()=>{
  const a=await fixture(),b=await fixture();
  b.context.window.location.href='capacitor://localhost';
  for(const f of [a,b]){
    await f.run();
    assert.deepEqual([...f.vault.keys()],[key,authKey]);
    const account=JSON.parse(f.vault.get(authKey));
    assert.equal(account.user.id,owner);
    assert.equal(account.user.user_metadata.display_name,'AeroPilot');
    assert.equal(f.session.size,0);
    assert.deepEqual([...f.local.keys()].sort(),[active,pending,volume].sort());
    const duelId=f.local.get(active),startedAt=now-30000;
    assert.match(duelId,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    assert.deepEqual(JSON.parse(f.vault.get(key)),{schema:'runnit-951-upgrade-v1',userId,duelId,startedAt});
    assert.deepEqual(JSON.parse(f.local.get(pending)),{userId,duelId,startedAt,timeMs:12900,targetDistanceM:75});
    assert.equal(f.local.get(volume),'0.37');
    const before=[...f.local,...f.vault];
    await assert.rejects(f.run());
    assert.deepEqual([...f.local,...f.vault],before);
  }
  assert.notEqual(a.local.get(active),b.local.get(active));
});

test('951 cannot overwrite a single existing entry or seed outside the offline welcome screen',async()=>{
  for(const alter of [
    f=>f.vault.set(key,'old'),f=>f.vault.set(authKey,'old'),f=>f.session.set(authKey,'old'),
    ...[key,active,pending,volume,authKey].map(k=>f=>f.local.set(k,'old')),
    f=>f.context.env.VITE_SUPABASE_URL='https://other.invalid',
    f=>f.context.env.VITE_SUPABASE_ANON_KEY='other',f=>f.context.env.VITE_IOS_PREVIEW_SMOKE='false',
    f=>f.context.window.location.href+='home',f=>f.context.document.visibilityState='hidden'
  ]){
    const f=await fixture();
    alter(f);
    const before=[...f.local,...f.vault];
    await assert.rejects(f.run());
    assert.deepEqual([...f.local,...f.vault],before);
  }
});

test('951 cannot finish its smoke after a lost write or an incorrect readback',async()=>{
  for(const alter of [
    c=>c.rememberPendingFinish=()=>false,c=>c.setEffectsVolume=()=>{},c=>c.storage.setItem=async()=>{},
    c=>c.readActiveDuelId=()=>null,c=>c.readPendingFinish=()=>null
  ]){
    const f=await fixture();
    alter(f.context);
    await assert.rejects(f.run());
  }
});

test('951 rejects lost SDK proof, an absent auth listener, storage leaks and altered archive rows',async()=>{
  for(const alter of [
    f=>f.context.document.querySelector=()=>null,
    f=>f.context.supabase.auth.setSession=async()=>({error:true}),
    f=>f.context.supabase.auth.getUser=async()=>({data:{user:{id:userId}}}),
    f=>f.context.assertOfflineAccount=()=>{if(f.vault.has(authKey))throw Error('Unexpected request');},
    f=>f.context.storage.setItem=async(k,v)=>{if(k!==authKey)f.vault.set(k,v);},
    f=>f.context.storage.setItem=async(k,v)=>{f.vault.set(k,v);if(k===authKey)f.local.set(k,v);},
    f=>f.context.storage.setItem=async(k,v)=>{f.vault.set(k,v);if(k===authKey)f.session.set(k,v);},
    f=>f.context.storage.setItem=async(k,v)=>{f.vault.set(k,v);if(k===key)f.vault.set(authKey,'late');},
    ...[{id:'other'},{user_id:userId},{target_distance_m:60},{elapsed_ms:12900},{run_state:'pending'},
        {observed_distance_m:60}].map(change=>f=>{
      const send=f.context.transport;
      f.context.transport=async(input,init)=>{
        const response=await send(input,init);
        if(!String(input).includes('/ghost_run_sessions?'))return response;
        const [row]=await response.json();
        return Response.json([{...row,...change}]);
      };
    }),
  ]){
    const f=await fixture();
    alter(f);
    await assert.rejects(f.run());
  }
});

test('951 waits briefly for a cold WebView to reach the foreground before seeding',async()=>{
  const f=await fixture();
  f.context.document.visibilityState='hidden';
  let ticks=0;
  f.context.setTimeout=(resolve,delay)=>{
    if(delay===100){
      assert.equal(f.local.size+f.vault.size,0);
      if(++ticks===90)f.context.document.visibilityState='visible';
    }
    resolve();
  };
  await f.run();
  assert.equal(ticks,90);
  assert.equal(f.vault.size,2);
});

test('cold 951 diagnostics contain only fixed stages and never complete on a timeout',()=>{
  const source=instrument.match(/^DIAGNOSTIC = """\n([\s\S]*?)\n"""$/m)[1];
  assert.match(source,/isBundledIosLocation/);
  assert.match(source,/runnit-preview\.invalid/);
  assert.doesNotMatch(source,/localStorage|sessionStorage|nativePromise|\.innerHTML|\b(error|nonce|payload|proof|key|userId)\b/);
  assert.match(source,/textContent='951 TEST \/ '\+phase/);
  const smoke=read('smoke-ios-preview.sh');
  assert.match(smoke,/if \[\[ "\$stage" == legacy \]\]; then limit=180; fi/);
  assert.match(smoke,/i<limit[\s\S]*No React\/bridge\/vault smoke marker[\s\S]*exit 1/);
});
