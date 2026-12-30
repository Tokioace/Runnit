import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {cpSync,copyFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,relative} from 'node:path';
import {archivedRunnerAsset} from '../scripts/bundle-import-report.mjs';
import {reviewedReplayBuild,assertSharedCourseBuild,previewEnvironment,checkTestBackend,verifyPreviewBundle,verifyStreetAssets,validateNativeDispatch} from '../scripts/build-native-preview-web.mjs';
const testEnv={RUNNIT_NATIVE_BACKEND_MODE:'test',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REF:'refs/heads/develop',RUNNIT_NATIVE_TEST_REF:'abcdefghijklmnopqrst',RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY:'sb_publishable_synthetic_test_key_123456',RUNNIT_NATIVE_TEST_DATA_CONFIRMED:'synthetic-only'};
test('default build uses offline preview even if other test variables exist',()=>{
 const out=previewEnvironment({...testEnv,RUNNIT_NATIVE_BACKEND_MODE:'offline'});
 assert.equal(out.VITE_SUPABASE_URL,'https://runnit-preview.invalid');
 assert.equal(out.VITE_SUPABASE_ANON_KEY,'preview-not-a-real-key');
 assert.equal(out.VITE_ACCOUNT_DELETION_REQUESTS_ENABLED,'false');
 assert.equal(out.VITE_LEGAL_PAGES_ENABLED,'false');
});
test('preview builds clear inherited document contents including on the mixed beta',()=>{
 for(const env of [{},testEnv,internalEnv]){
  const config=previewEnvironment({...env,VITE_APPROVED_LEGAL_PAGES_JSON:'synthetic draft',VITE_LEGAL_PAGES_ENABLED:'true'});
  assert.equal(config.VITE_LEGAL_PAGES_ENABLED,'false');
  assert.equal(config.VITE_APPROVED_LEGAL_PAGES_JSON,'');
 }
});
test('only manual develop build with explicit test project and public key connects',()=>{
 const out=previewEnvironment(testEnv);
 assert.equal(out.VITE_SUPABASE_URL,'https://abcdefghijklmnopqrst.supabase.co');
 assert.equal(out.VITE_SUPABASE_ANON_KEY,testEnv.RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY);
 for(const change of [{GITHUB_EVENT_NAME:'pull_request'},{GITHUB_REF:'refs/heads/main'},{RUNNIT_NATIVE_TEST_REF:'fcbffqcmvgdojsdfwgyt'},{RUNNIT_NATIVE_TEST_REF:'jyimbfnrqszduomisvfj'},{RUNNIT_NATIVE_TEST_REF:'https://example.org'},{RUNNIT_NATIVE_TEST_REF:''},{RUNNIT_NATIVE_TEST_DATA_CONFIRMED:''},{RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY:'sb_secret_synthetic_not_a_public_key'},{RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY:'eyJ.legacy.token'},{RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY:'sb_publishable_bad\nkey'},{RUNNIT_NATIVE_BACKEND_MODE:'production'}])
   assert.throws(()=>previewEnvironment({...testEnv,...change}));
});
test('backend preflight is a bounded read-only Auth settings request without redirects',async()=>{
 const config=previewEnvironment(testEnv);
 await checkTestBackend(config,async(url,options)=>{
  assert.equal(url,'https://abcdefghijklmnopqrst.supabase.co/auth/v1/settings');
  assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');
  assert.equal(options.headers.apikey,config.VITE_SUPABASE_ANON_KEY);
  assert.ok(options.signal);return Response.json({external:{email:true}});
 });
 await assert.rejects(checkTestBackend(config,async()=>new Response('private details',{status:401})),{message:'Test backend rejected public credential'});
 await assert.rejects(checkTestBackend(config,async()=>{throw Error('private details');}),{message:'Test backend unreachable'});
});

function bundleFixture(t,config){
 const dir=mkdtempSync(join(tmpdir(),'runnit-preview-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 mkdirSync(join(dir,'assets'));
 writeFileSync(join(dir,'index.html'),'<html></html>');
 const js=join(dir,'assets','index.js');
 writeFileSync(js,JSON.stringify([config.VITE_SUPABASE_URL,config.VITE_SUPABASE_ANON_KEY]));
 return {dir,js};
}
test('actual preview bundle includes expected offline or approved test configuration',t=>{
 for(const config of [previewEnvironment({}),previewEnvironment(testEnv)]){
  const {dir}=bundleFixture(t,config);
  verifyPreviewBundle(dir,config);
 }
});
test('missing or incorrect backend config in JavaScript cannot pass',t=>{
 const config=previewEnvironment({});
 const {dir,js}=bundleFixture(t,config);
 for(const content of [config.VITE_SUPABASE_URL,config.VITE_SUPABASE_ANON_KEY,'unrelated bundle']){
  writeFileSync(js,content);
  assert.throws(()=>verifyPreviewBundle(dir,config),/Expected preview backend configuration/);
 }
 writeFileSync(join(dir,'fake.txt'),JSON.stringify(config));
 assert.throws(()=>verifyPreviewBundle(dir,config),/Expected preview backend configuration/);
});
test('known production reference in any bundled file fails',t=>{
 const config=previewEnvironment({});
 const {dir}=bundleFixture(t,config);
 writeFileSync(join(dir,'assets','extra.bin'),Buffer.from('fcbffqcmvgdojsdfwgyt'));
 assert.throws(()=>verifyPreviewBundle(dir,config),/Production project reference/);
});
test('missing output and linked assets fail closed',t=>{
 const config=previewEnvironment({});
 const {dir,js}=bundleFixture(t,config);
 assert.throws(()=>verifyPreviewBundle(join(dir,'missing'),config));
 symlinkSync(js,join(dir,'linked.js'));
 assert.throws(()=>verifyPreviewBundle(dir,config),/Linked preview asset/);
});


test('direct preflight rejects unapproved targets and credentials before network',async()=>{
 const config=previewEnvironment(testEnv);
 for(const patch of [
  {VITE_SUPABASE_URL:'https://fcbffqcmvgdojsdfwgyt.supabase.co'},
  {VITE_SUPABASE_URL:'https://jyimbfnrqszduomisvfj.supabase.co'},
  {VITE_SUPABASE_URL:'https://example.invalid'},
  {VITE_SUPABASE_URL:config.VITE_SUPABASE_URL+'/extra'},
  {VITE_SUPABASE_ANON_KEY:'sb_secret_never'},
 ]){
  let calls=0;
  await assert.rejects(checkTestBackend({...config,...patch},async()=>{calls++;return Response.json({external:{email:true}});}),/Invalid test backend configuration/);
  assert.equal(calls,0);
 }
});
test('bundle cannot be validated using a non-approved backend configuration',t=>{
 const config={VITE_SUPABASE_URL:'https://example.invalid',VITE_SUPABASE_ANON_KEY:'sb_secret_synthetic'};
 const {dir}=bundleFixture(t,config);
 assert.throws(()=>verifyPreviewBundle(dir,config),/Invalid preview backend configuration/);
});


test('mixed preview output with additional project URL or private key fails closed',t=>{
 const config=previewEnvironment(testEnv);
 const {dir,js}=bundleFixture(t,config);
 const expected=JSON.stringify([config.VITE_SUPABASE_URL,config.VITE_SUPABASE_ANON_KEY]);
 for(const [extra,reason] of [
  ['https://zyxwvutsrqponmlkjihg.supabase.co',/Unexpected Supabase project URL/],
  ['http://abcdefghijklmnopqrst.supabase.co',/Unexpected Supabase project URL/],
  ['sb_secret_'+ 'synthetic_example_123456789',/Private Supabase key/],
  ['sb_publishable_'+ 'another_synthetic_key_123456789',/Unexpected Supabase publishable key/],
 ]){
  writeFileSync(js,expected+'\n'+JSON.stringify(extra));
  assert.throws(()=>verifyPreviewBundle(dir,config),reason);
 }
 writeFileSync(js,expected);
 verifyPreviewBundle(dir,config);
});

test('synthetic native builds never inherit ranking flags or use the mixed-data beta',()=>{
 const ref='jyimbfnrqszduomisvfj';
 const inherited={VITE_BETA_ELO_ENABLED:'true',VITE_BETA_REGIONS_ENABLED:'true'};
 for(const env of [{...testEnv,...inherited,RUNNIT_NATIVE_BACKEND_MODE:'offline',RUNNIT_NATIVE_TEST_REF:ref},{...testEnv,...inherited}]){
  const result=previewEnvironment(env);
  assert.equal(result.VITE_BETA_ELO_ENABLED,'false');
  assert.equal(result.VITE_BETA_REGIONS_ENABLED,'false');
  assert.equal(result.VITE_ACCOUNT_DELETION_REQUESTS_ENABLED,'false');
 }
 assert.throws(()=>previewEnvironment({...testEnv,RUNNIT_NATIVE_TEST_REF:ref}),/approved test project/);
});

test('native bundle refuses mixed beta even with matching config; explicit external beta retains its separate boundary',t=>{
 const config={...previewEnvironment(testEnv),VITE_SUPABASE_URL:'https://jyimbfnrqszduomisvfj.supabase.co'};
 const {dir}=bundleFixture(t,config);
 assert.throws(()=>verifyPreviewBundle(dir,config),/Invalid preview backend configuration/);
 verifyPreviewBundle(dir,config,{externalBeta:true});
 const prod={...config,VITE_SUPABASE_URL:'https://fcbffqcmvgdojsdfwgyt.supabase.co'};
 const production=bundleFixture(t,prod);
 assert.throws(()=>verifyPreviewBundle(production.dir,prod,{externalBeta:true}),/Invalid preview backend configuration/);
 const synthetic=previewEnvironment(testEnv);
 const fixture=bundleFixture(t,synthetic);
 writeFileSync(join(fixture.dir,'assets','extra.bin'),Buffer.from('jyimbfnrqszduomisvfj'));
 assert.throws(()=>verifyPreviewBundle(fixture.dir,synthetic),/Mixed-data beta project reference/);
});

const dispatchSha='a'.repeat(40);
const dispatchEnv={GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REF:'refs/heads/develop',GITHUB_SHA:dispatchSha,GITHUB_RUN_ATTEMPT:'1',
 RUNNIT_BUILD_TESTFLIGHT:'true',RUNNIT_UPLOAD_TESTFLIGHT:'false',RUNNIT_BUILD_SIMULATOR:'false',
 RUNNIT_TEST_BACKEND:'true',RUNNIT_EXPECTED_COMMIT:dispatchSha};
test('synthetic simulator and signed rehearsal remain available without an upload',()=>{
 assert.doesNotThrow(()=>validateNativeDispatch(dispatchEnv,dispatchSha));
 assert.doesNotThrow(()=>validateNativeDispatch({...dispatchEnv,RUNNIT_BUILD_TESTFLIGHT:'false',
  RUNNIT_BUILD_SIMULATOR:'true',RUNNIT_NATIVE_INTERNAL_BETA:'false'},dispatchSha));
});
test('even on the first attempt only the explicit RUNNIT-BETA path can request an upload',()=>{
 const upload={...dispatchEnv,RUNNIT_UPLOAD_TESTFLIGHT:'true'};
 for(const internal of [undefined,'false','true']){
  assert.throws(()=>validateNativeDispatch({...upload,RUNNIT_NATIVE_INTERNAL_BETA:internal},dispatchSha),
   /upload requires RUNNIT-BETA/);
 }
 const candidate={...upload,RUNNIT_TEST_BACKEND:'false'};
 assert.throws(()=>validateNativeDispatch(candidate,dispatchSha),/upload requires RUNNIT-BETA/);
 assert.doesNotThrow(()=>validateNativeDispatch({...candidate,RUNNIT_NATIVE_INTERNAL_BETA:'true'},dispatchSha));
});
test('manual signed archive and optional upload require exact selected and checked out source',()=>{
 const upload={...dispatchEnv,RUNNIT_UPLOAD_TESTFLIGHT:'true',RUNNIT_TEST_BACKEND:'false',RUNNIT_NATIVE_INTERNAL_BETA:'true'};
 for(const env of [dispatchEnv,upload]){
  for(const patch of [{RUNNIT_EXPECTED_COMMIT:''},{RUNNIT_EXPECTED_COMMIT:undefined},{RUNNIT_EXPECTED_COMMIT:'a'.repeat(39)},
   {RUNNIT_EXPECTED_COMMIT:'b'.repeat(40)},{GITHUB_SHA:'b'.repeat(40)},{GITHUB_SHA:'unknown'}])
   assert.throws(()=>validateNativeDispatch({...env,...patch},dispatchSha));
  assert.throws(()=>validateNativeDispatch(env,'b'.repeat(40)),/Checked-out commit differs/);
 }
});
test('incompatible manual inputs fail instead of silently skipping the requested archive or upload',()=>{
 for(const patch of [{RUNNIT_TEST_BACKEND:'false'},{RUNNIT_BUILD_SIMULATOR:'true'},
  {RUNNIT_BUILD_TESTFLIGHT:'false',RUNNIT_UPLOAD_TESTFLIGHT:'true'},
  {GITHUB_REF:'refs/heads/main'},{GITHUB_EVENT_NAME:'push'},{RUNNIT_BUILD_TESTFLIGHT:'yes'},
  {RUNNIT_UPLOAD_TESTFLIGHT:undefined}])
  assert.throws(()=>validateNativeDispatch({...dispatchEnv,...patch},dispatchSha));
});
test('manual offline preparation and simulator retain their optional commit selection',()=>{
 for(const simulator of ['true','false']){
  const offline={...dispatchEnv,RUNNIT_BUILD_TESTFLIGHT:'false',RUNNIT_TEST_BACKEND:'false',
   RUNNIT_BUILD_SIMULATOR:simulator,RUNNIT_EXPECTED_COMMIT:''};
  assert.doesNotThrow(()=>validateNativeDispatch(offline,dispatchSha));
  assert.doesNotThrow(()=>validateNativeDispatch({...offline,RUNNIT_EXPECTED_COMMIT:dispatchSha},dispatchSha));
  assert.throws(()=>validateNativeDispatch({...offline,RUNNIT_EXPECTED_COMMIT:'b'.repeat(40)},dispatchSha));
 }
});

const internalEnv={...dispatchEnv,RUNNIT_TEST_BACKEND:'false',RUNNIT_NATIVE_INTERNAL_BETA:'true',
 RUNNIT_NATIVE_BACKEND_MODE:'internal-beta',RUNNIT_NATIVE_TEST_REF:'jyimbfnrqszduomisvfj',
 RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY:testEnv.RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY};
test('only the pinned internal upload may enable connected rankings after service verification',async()=>{
 const beta={...internalEnv,RUNNIT_NATIVE_PERSONAL_SERVICES:'runnit/personal-v1'};
 const config=previewEnvironment({...beta,RUNNIT_UPLOAD_TESTFLIGHT:'true'});
 assert.equal(config.VITE_RUNNIT_PODIUM_ENABLED,'true');
 assert.equal(config.VITE_BETA_REGIONS_ENABLED,'true');
 assert.equal(previewEnvironment(beta).VITE_RUNNIT_PODIUM_ENABLED,'false');
 assert.throws(()=>previewEnvironment({...beta,RUNNIT_EXTERNAL_BETA:'true',RUNNIT_UPLOAD_TESTFLIGHT:'true'}));
 const check=verdict=>checkTestBackend(config,async url=>{
  if(url.endsWith('/settings'))return Response.json({external:{email:true}});
  if(url.endsWith('runnit_street_capability'))return Response.json('runnit/street-v8');
  if(url.endsWith('runnit_sprint_capability'))return Response.json('runnit/sprint-60-v1');
  assert.ok(url.endsWith('/runnit_personal_capability'));
  return Response.json(verdict);
 },{internalBeta:true,upload:true});
 await check('runnit/personal-v1');
 await assert.rejects(check(null),/Personal services/);
});
test('offline podium preview needs an explicit opt-in to regional rankings',()=>{
 const offline={RUNNIT_NATIVE_BACKEND_MODE:'offline'};
 const podium={VITE_RUNNIT_PODIUM_ENABLED:'true'};
 const regions={VITE_BETA_REGIONS_ENABLED:'true'};
 const defaults=previewEnvironment({});
 assert.equal(defaults.VITE_RUNNIT_PODIUM_ENABLED,'false');
 assert.equal(defaults.VITE_BETA_REGIONS_ENABLED,'false');
 assert.deepEqual(previewEnvironment({...podium,...regions}),defaults);
 assert.deepEqual(previewEnvironment({...offline,...regions}),defaults);
 assert.deepEqual(previewEnvironment({...offline,...podium}),{...defaults,...podium});
 assert.deepEqual(previewEnvironment({...offline,...podium,...regions}),{...defaults,...podium,...regions});
 for(const flag of ['RUNNIT_EXTERNAL_BETA','RUNNIT_NATIVE_INTERNAL_BETA','RUNNIT_TEST_BACKEND',
   'RUNNIT_BUILD_TESTFLIGHT','RUNNIT_UPLOAD_TESTFLIGHT']){
  assert.deepEqual(previewEnvironment({...offline,...podium,...regions,[flag]:'true'}),defaults);
 }
});
test('connected and signed previews override inherited podium and region flags',()=>{
 for(const env of [testEnv,internalEnv,{...internalEnv,RUNNIT_UPLOAD_TESTFLIGHT:'true'}]){
  const config=previewEnvironment({...env,VITE_RUNNIT_PODIUM_ENABLED:'true',VITE_BETA_REGIONS_ENABLED:'true'});
  assert.equal(config.VITE_RUNNIT_PODIUM_ENABLED,'false');
  assert.equal(config.VITE_BETA_REGIONS_ENABLED,'false');
 }
});
test('only the first dispatch attempt can upload, while signing rehearsals can be retried',()=>{
 for(const env of [dispatchEnv,internalEnv]){
  for(const attempt of [undefined,'','0','2','11','01','1.0','true']){
   const rehearsal={...env,GITHUB_RUN_ATTEMPT:attempt};
   assert.doesNotThrow(()=>validateNativeDispatch(rehearsal,dispatchSha));
   const upload={...rehearsal,RUNNIT_UPLOAD_TESTFLIGHT:'true'};
   assert.throws(()=>validateNativeDispatch(upload,dispatchSha),/requires the first attempt/);
   if(env===internalEnv)assert.throws(()=>previewEnvironment(upload),/requires the first attempt/);
  }
 }
});
test('native builds override inherited history and statistics flags in every backend mode',()=>{
 const batch={VITE_HISTORY_PAIR_BATCH_ENABLED:'true'};
 const complete={VITE_COMPLETE_STATISTICS_ENABLED:'true'};
 for(const env of [internalEnv,testEnv,{}]){
  for(const inherited of [{},batch,complete,{...batch,...complete}]){
   const out=previewEnvironment({...env,...inherited});
   assert.equal(out.VITE_HISTORY_PAIR_BATCH_ENABLED,'false');
   assert.equal(out.VITE_COMPLETE_STATISTICS_ENABLED,'false');
  }
 }
});
test('explicit internal signed beta permits only exact mixed-data project and keeps staged flags off',()=>{
 const out=previewEnvironment(internalEnv);
 assert.equal(out.VITE_SUPABASE_URL,'https://jyimbfnrqszduomisvfj.supabase.co');
 for(const k of ['VITE_BETA_ELO_ENABLED','VITE_BETA_REGIONS_ENABLED','VITE_ACCOUNT_DELETION_REQUESTS_ENABLED','VITE_LEGAL_PAGES_ENABLED'])assert.equal(out[k],'false');
 for(const upload of ['true','false'])assert.doesNotThrow(()=>validateNativeDispatch({...internalEnv,RUNNIT_UPLOAD_TESTFLIGHT:upload},dispatchSha));
 for(const patch of [{RUNNIT_NATIVE_INTERNAL_BETA:'false'},{RUNNIT_NATIVE_INTERNAL_BETA:'yes'},
  {RUNNIT_TEST_BACKEND:'true'},{RUNNIT_BUILD_SIMULATOR:'true'},{RUNNIT_BUILD_TESTFLIGHT:'false'},
  {RUNNIT_EXPECTED_COMMIT:''},{GITHUB_REF:'refs/heads/main'},{GITHUB_EVENT_NAME:'push'},
  {RUNNIT_NATIVE_TEST_REF:'fcbffqcmvgdojsdfwgyt'},{RUNNIT_NATIVE_TEST_REF:'abcdefghijklmnopqrst'},
  {RUNNIT_NATIVE_TEST_DATA_CONFIRMED:'synthetic-only'},{RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY:'sb_secret_not_public'}])
  assert.throws(()=>previewEnvironment({...internalEnv,...patch}));
 assert.throws(()=>previewEnvironment({...testEnv,RUNNIT_NATIVE_INTERNAL_BETA:'true'}));
});
test('internal beta preflight and bundle permit only exact mixed-data target, not production',async t=>{
 const config=previewEnvironment(internalEnv);
 let calls=0;
 const request=async(url,options)=>{calls++;assert.equal(url,config.VITE_SUPABASE_URL+'/auth/v1/settings');assert.equal(options.method,'GET');assert.equal(options.redirect,'error');return Response.json({external:{email:true},disable_signup:true});};
 await checkTestBackend(config,request,{internalBeta:true});
 assert.equal(calls,1);
 await assert.rejects(checkTestBackend(config,request));
 const fixture=bundleFixture(t,config);
 verifyPreviewBundle(fixture.dir,config,{internalBeta:true});
 assert.throws(()=>verifyPreviewBundle(fixture.dir,config));
 for(const other of [previewEnvironment(testEnv),previewEnvironment({}),{...config,VITE_SUPABASE_URL:'https://fcbffqcmvgdojsdfwgyt.supabase.co'}]){
  await assert.rejects(checkTestBackend(other,request,{internalBeta:true}));
  const f=bundleFixture(t,other);
  assert.throws(()=>verifyPreviewBundle(f.dir,other,{internalBeta:true}));
 }
 assert.equal(calls,1);
 writeFileSync(join(fixture.dir,'assets','extra.bin'),'fcbffqcmvgdojsdfwgyt');
 assert.throws(()=>verifyPreviewBundle(fixture.dir,config,{internalBeta:true}),/Production project reference/);
});
test('both connected previews require email sign-in and allow invitation-only projects',async()=>{
 for(const env of [testEnv,internalEnv]){
  const config=previewEnvironment(env);
  const check=response=>checkTestBackend(config,async()=>response,{internalBeta:env===internalEnv});
  const allowed={external:{email:true},disable_signup:true};
  await check(Response.json(allowed));
  await assert.rejects(check(Response.json({external:{email:false,google:true},disable_signup:false})),
   {message:'Test backend email sign-in disabled'});
  const redirected=Object.defineProperty(Response.json(allowed),'redirected',{value:true});
  for(const response of [
   redirected,new Response(null,{status:204}),Response.json(allowed,{status:206}),
   new Response(''),new Response('<html>private details</html>'),new Response('{"private details":'),
   {ok:true,status:200,json:async()=>{throw Error('private details');}},
   ...[null,[],{}, {email:true},{external:{google:true}},{external:{email:'true'}},{external:{email:1}}].map(value=>Response.json(value))
  ])await assert.rejects(check(response),{message:'Invalid test backend Auth settings'});
 }
});
test('only offline and explicitly unsigned simulator previews arm the native smoke',()=>{
 assert.equal(previewEnvironment({}).VITE_IOS_PREVIEW_SMOKE,'true');
 assert.equal(previewEnvironment(internalEnv).VITE_IOS_PREVIEW_SMOKE,'false');
 for (const simulator of ['true','false',undefined]) for (const signed of ['true','false',undefined]){
  const env={...testEnv,RUNNIT_BUILD_SIMULATOR:simulator,RUNNIT_BUILD_TESTFLIGHT:signed};
  assert.equal(previewEnvironment(env).VITE_IOS_PREVIEW_SMOKE,
    simulator==='true' && signed==='false' ? 'true':'false');
 }
});

test('device artifacts reject simulator code even in an unreferenced lazy asset',t=>{
 const synthetic=previewEnvironment(testEnv);
 const config=previewEnvironment(internalEnv);
 for(const [settings,options] of [[synthetic,{}],[config,{internalBeta:true}],[config,{externalBeta:true}]]){
  const {dir}=bundleFixture(t,settings);
  verifyPreviewBundle(dir,settings,options);
  for(const marker of ['runnit-ios-offline-account-v1','account-seed','account-verify','account-exit',
    'runnit-951-offline-phase','sb-runnit-preview-smoke-auth-token','synthetic-simulator-smoke-v1',
    'sb-runnit-upgrade951-auth-token','runnit-951-upgrade-v1','previewSmokeComplete','Missing sprint capability on candidate data request']){
   writeFileSync(join(dir,'assets','stale.js'),JSON.stringify(marker));
   assert.throws(()=>verifyPreviewBundle(dir,settings,options),/Simulator code found in device bundle/);
  }
  if(options.internalBeta||options.externalBeta)
   assert.throws(()=>verifyPreviewBundle(dir,{...settings,VITE_IOS_PREVIEW_SMOKE:'true'},options),/Simulator configuration/);
 }
 const offline=previewEnvironment({});
 const {dir}=bundleFixture(t,offline);
 writeFileSync(join(dir,'index.html'),'<script>previewSmokeComplete()</script>');
 verifyPreviewBundle(dir,offline);
 assert.throws(()=>verifyPreviewBundle(dir,offline,{externalBeta:true}),/Simulator configuration/);
 assert.throws(()=>verifyPreviewBundle(dir,{...offline,VITE_IOS_PREVIEW_SMOKE:'false'}),/Simulator code/);
});

test('community course access is limited to offline fixtures and the synthetic project',()=>{
 for(const env of [{},testEnv])assert.equal(previewEnvironment(env).VITE_SHARED_COURSES_TEST,'true')
 assert.equal(previewEnvironment({...internalEnv,VITE_SHARED_COURSES_TEST:'true'}).VITE_SHARED_COURSES_TEST,'false')
});

test('a public flag alone cannot enable community routes against an unverified backend',()=>{
 const offline=previewEnvironment({})
 const connected=previewEnvironment(testEnv)
 const verified={...testEnv,RUNNIT_VERIFIED_COURSE_REF:testEnv.RUNNIT_NATIVE_TEST_REF}
 assert.doesNotThrow(()=>assertSharedCourseBuild({},offline))
 assert.doesNotThrow(()=>assertSharedCourseBuild(verified,connected))
 assert.doesNotThrow(()=>assertSharedCourseBuild(internalEnv,previewEnvironment(internalEnv)))
 for(const [system,config] of [[{},connected],[testEnv,connected],[verified,{...offline,VITE_SUPABASE_ANON_KEY:'other'}],
  [verified,{...previewEnvironment(internalEnv),VITE_SHARED_COURSES_TEST:'true'}],
  [{...verified,GITHUB_REF:'refs/heads/main'},connected],[{...verified,GITHUB_EVENT_NAME:'push'},connected],
  [{...verified,RUNNIT_VERIFIED_COURSE_REF:'other'},connected],
  [{...verified,RUNNIT_EXTERNAL_BETA:'true'},connected],[internalEnv,offline]])
   assert.throws(()=>assertSharedCourseBuild(system,config),/verified synthetic project/)
});

test('disabled course sharing excludes stale route code before signing and in the final upload check',async t=>{
 const {checkSignedBackend}=await import('../scripts/check-ios-backend.mjs');
 const config=previewEnvironment(internalEnv);
 const {dir}=bundleFixture(t,config);
 const unused=join(dir,'assets','old.mjs');
 const options={internalBeta:true};
 let calls=0;
 const network=async()=>{calls++;throw Error('unexpected network');};
 const offline={...previewEnvironment({}),VITE_SHARED_COURSES_TEST:'false'};
 const rehearsal=bundleFixture(t,offline);
 const trial=previewEnvironment(testEnv);
 const synthetic=bundleFixture(t,trial);
 for(const source of [
  'client.rpc(`shared_courses`,args)',
  'button.textContent="Streckencode kopieren"',
  "title='Strecke melden'",
 ]){
  writeFileSync(unused,source);
  writeFileSync(join(rehearsal.dir,'assets','old.js'),source);
  writeFileSync(join(synthetic.dir,'assets','trial.js'),source);
  assert.throws(()=>verifyPreviewBundle(dir,config,options),/Community course/);
  assert.throws(()=>verifyPreviewBundle(dir,{...config,VITE_SHARED_COURSES_TEST:'true'},{externalBeta:true}),/Community course/);
  assert.throws(()=>verifyPreviewBundle(rehearsal.dir,offline),/Community course/);
  await assert.rejects(checkSignedBackend(dir,network),/Community course/);
  verifyPreviewBundle(synthetic.dir,trial);
 }
 assert.equal(calls,0);
 writeFileSync(unused,JSON.stringify(['save_private_course','delete_private_course','route_training_slot','Community-Strecken']));
 verifyPreviewBundle(dir,config,options);
});

test('device package keeps exact Street assets including dynamic voice, runner and replay files',t=>{
 const {dir}=bundleFixture(t,previewEnvironment({}));
 const out=join(dir,'street');
 cpSync('public/street',out,{recursive:true,filter:path=>!archivedRunnerAsset(relative('public/street',path))});
 verifyStreetAssets(dir);
 for(const name of ['kit/accessory-0.webp','kit/f-hair-5.webp','athletes/zoe-head.bin']){
  const stale=join(out,name);
  copyFileSync(join('public/street',name),stale);
  assert.throws(()=>verifyStreetAssets(dir),/inventory differs/);
  rmSync(stale);
 }
 const file=join(out,'athletes','zoe-comic.bin');
 copyFileSync(join(out,'athletes','zak-comic.bin'),file);
 assert.throws(()=>verifyStreetAssets(dir),/mismatched Street asset: athletes\/zoe-comic/);
 copyFileSync('public/street/athletes/zoe-comic.bin',file);
 writeFileSync(join(out,'voice','Zak-route.mp3'),'');
 assert.throws(()=>verifyStreetAssets(dir),/mismatched Street asset: voice/);
 copyFileSync('public/street/voice/Zak-route.mp3',join(out,'voice','Zak-route.mp3'));
 const orphan=join(out,'replay','unused.webp');
 writeFileSync(orphan,'stale');
 assert.throws(()=>verifyStreetAssets(dir),/inventory differs: replay/);
 rmSync(orphan);
 const source=join(dir,'synthetic');
 cpSync(out,join(source,'street'),{recursive:true});
 for(const [root,other] of [[source,dir],[dir,source]]){
  for(const name of ['replay/zak-1.webp','voice']){
   const target=join(root,'street',name),original=join(other,'street',name);
   rmSync(target,{recursive:true});
   symlinkSync(original,target);
   assert.throws(()=>verifyStreetAssets(dir,source),/mismatched Street asset/);
   rmSync(target);
   cpSync(original,target,{recursive:true});
  }
 }
 for(const relative of ['slipstream.mp3','terraces.mp3','voice/arcade-en.mp3','voice/Zak-6.mp3','voice/Zoe-solo.mp3','kit/city-MaiS.webp']){
  for(const root of [source,dir])rmSync(join(root,'street',relative));
  assert.throws(()=>verifyStreetAssets(dir,source),{message:'Missing Street asset: '+relative});
  for(const root of [source,dir])copyFileSync(join('public/street',relative),join(root,'street',relative));
 }
 for(const root of [source,dir])rmSync(join(root,'street','replay','zak-1.webp'));
 assert.throws(()=>verifyStreetAssets(dir,source),/Missing Street asset: replay\/zak-1/);
});

const documentText=JSON.stringify({version:'fixture-1',
 ...Object.fromEntries(['privacy','terms','imprint'].map(title=>[title,{
  title,sections:[{heading:'Heading',body:'Body '+title}]
 }]))});
function reviewEnv(raw=documentText){
 const hash=createHash('sha256').update(raw).digest('hex');
 return {...internalEnv,RUNNIT_NATIVE_REVIEWED_ACCOUNT:'true',RUNNIT_NATIVE_LEGAL_PAGES_JSON:raw,
  RUNNIT_NATIVE_ACCOUNT_REVIEW:[dispatchSha,internalEnv.RUNNIT_NATIVE_TEST_REF,hash].join(':')};
}
function documentChunk(config){
 return JSON.stringify([config.VITE_APPROVED_LEGAL_PAGES_JSON,'/privacy','/terms','/imprint']);
}
const deletionChunk=[
 'form({id:"confirm-account-deletion"})',
 'client.from("account_deletion_requests").select("user_id,requested_at")',
 'client.from("account_deletion_requests").insert({user_id:id})',
];
test('account verification requires the exact reviewed document literal, all routes and deletion controls',t=>{
 const config=previewEnvironment(reviewEnv());
 const {dir}=bundleFixture(t,config);
 const docs=documentChunk(config),controls=deletionChunk.join(';');
 const file=join(dir,'assets','account.mjs');
 const check=()=>verifyPreviewBundle(dir,config,{internalBeta:true});
 const error={message:'Account documents or deletion request differ from build configuration'};
 writeFileSync(join(dir,'decoy.txt'),docs+';'+controls);
 for(const content of ['',docs,controls,'/*'+docs+'*/;'+controls,
   ...['privacy','terms','imprint'].map(key=>docs.replace('Body '+key,'Other')+';'+controls),
   ...['/privacy','/terms','/imprint'].map(path=>docs.replace(path,'/missing')+';'+controls),
   ...deletionChunk.map(part=>docs+';'+controls.replace(part,''))]){
  writeFileSync(file,content);
  assert.throws(check,error);
 }
 writeFileSync(file,docs+';'+controls);
 check();
 const stale=join(dir,'assets','stale.js');
 writeFileSync(stale,docs.replace('fixture-1','other'));
 assert.throws(check,error);
 writeFileSync(stale,'');
 for(const content of [docs,...deletionChunk]){
  writeFileSync(file,content);
  assert.throws(()=>verifyPreviewBundle(dir,previewEnvironment(internalEnv),{internalBeta:true}),error);
 }
 writeFileSync(file,docs);
 verifyPreviewBundle(dir,{...config,VITE_ACCOUNT_DELETION_REQUESTS_ENABLED:'false'},{externalBeta:true});
});

test('account verification reads Vite-escaped documents and compiled deletion calls without executing JS',async t=>{
 const {build}=await import('vite');
 const raw=documentText.replace('Body privacy',JSON.stringify('Übung: "Zitat"\n\\ <strong>Text</strong> `').slice(1,-1));
 const config=previewEnvironment(reviewEnv(raw));
 const {dir}=bundleFixture(t,config);
 // Only compile the account modules. No app build, local .env, public assets or service calls.
 const result=await build({configFile:false,envFile:false,logLevel:'silent',define:{
  'import.meta.env.VITE_LEGAL_PAGES_ENABLED':'"true"',
  'import.meta.env.VITE_APPROVED_LEGAL_PAGES_JSON':JSON.stringify(config.VITE_APPROVED_LEGAL_PAGES_JSON),
 },build:{write:false,copyPublicDir:false,lib:{formats:['es'],entry:{
  pages:'src/components/legal/LegalLinks.tsx',request:'src/components/profile/AccountDeletionPanel.tsx'
 }},rollupOptions:{external:['react','react/jsx-runtime','react-router-dom','../lib/supabaseClient']}}});
 for(const file of [result].flat().flatMap(bundle=>bundle.output))if(file.type==='chunk')
  writeFileSync(join(dir,'assets',file.fileName),file.code);
 verifyPreviewBundle(dir,config,{internalBeta:true});
});
test('account candidate is explicit and binds exact documents, project and checked-out revision',()=>{
 const env=reviewEnv();
 assert.doesNotThrow(()=>validateNativeDispatch(env,dispatchSha));
 const config=previewEnvironment(env);
 assert.equal(config.VITE_LEGAL_PAGES_ENABLED,'true');
 assert.equal(config.VITE_ACCOUNT_DELETION_REQUESTS_ENABLED,'true');
 const pages=JSON.parse(config.VITE_APPROVED_LEGAL_PAGES_JSON);
 assert.deepEqual(Object.keys(pages),['version','privacy','terms','imprint']);
 for(const key of ['privacy','terms','imprint'])assert.deepEqual(pages[key],JSON.parse(documentText)[key]);
 for(const flag of ['VITE_IOS_PREVIEW_SMOKE','VITE_SHARED_COURSES_TEST','VITE_BETA_REGIONS_ENABLED','VITE_BETA_ELO_ENABLED'])
  assert.equal(config[flag],'false');
 const disabled=previewEnvironment({...env,RUNNIT_NATIVE_REVIEWED_ACCOUNT:'false'});
 assert.deepEqual(disabled,previewEnvironment(internalEnv));
 for(const patch of [{RUNNIT_NATIVE_ACCOUNT_REVIEW:undefined},{RUNNIT_NATIVE_REVIEWED_ACCOUNT:'yes'},
   {RUNNIT_NATIVE_ACCOUNT_REVIEW:env.RUNNIT_NATIVE_ACCOUNT_REVIEW.replace(internalEnv.RUNNIT_NATIVE_TEST_REF,'abcdefghijklmnopqrst')},
   {RUNNIT_NATIVE_LEGAL_PAGES_JSON:documentText+' '},{RUNNIT_NATIVE_LEGAL_PAGES_JSON:undefined},
   {GITHUB_SHA:'b'.repeat(40),RUNNIT_EXPECTED_COMMIT:'b'.repeat(40)},
   {GITHUB_REF:'refs/heads/main'},{RUNNIT_EXTERNAL_BETA:'true'},{RUNNIT_TEST_BACKEND:'true'},
   {RUNNIT_NATIVE_INTERNAL_BETA:'false'},{RUNNIT_BUILD_TESTFLIGHT:'false'},
   {RUNNIT_BUILD_SIMULATOR:'true'},{RUNNIT_UPLOAD_TESTFLIGHT:'true',GITHUB_RUN_ATTEMPT:'2'}]){
  assert.throws(()=>previewEnvironment({...env,...patch}));
 }
 for(const mode of ['test','offline'])assert.throws(()=>previewEnvironment({...env,RUNNIT_NATIVE_BACKEND_MODE:mode}));
 assert.throws(()=>validateNativeDispatch(env,'b'.repeat(40)));
});
test('review hash alone cannot enable missing, malformed, draft or oversized legal text',()=>{
 for(const raw of ['{}','not JSON',documentText.replace('fixture-1','QA 1'),
   documentText.replace('Body terms','Kein gültiger Rechtstext.'),
   JSON.stringify({...JSON.parse(documentText),internalNote:'not for bundling'}),documentText.replace('Body terms','[OFFEN]'),
   documentText.replace('Body terms','ü'.repeat(14000)).replace('Body imprint','ü'.repeat(14000))]){
  assert.throws(()=>previewEnvironment(reviewEnv(raw)),/invalid approved account documents/);
 }
});
test('reviewed internal build requires read-only sprint confirmation after the email check',async()=>{
 const config=previewEnvironment(reviewEnv());
 const token='runnit/sprint-60-v1';
 const reply={ok:true,status:200,redirected:false,json:async()=>token};
 let checked=0;
 const probe=async response=>{
  const calls=[];
  const request=async(url,init)=>{
   calls.push(url);
   if(calls.length===1)return {...reply,json:async()=>({external:{email:true}})};
   assert.equal(url,config.VITE_SUPABASE_URL+'/rest/v1/rpc/runnit_sprint_capability');
   assert.equal(init.method,'POST');
   assert.equal(init.body,'{}');
   assert.equal(init.headers['x-client-info'],token);
   assert.equal(init.headers.apikey,config.VITE_SUPABASE_ANON_KEY);
   assert.equal(init.headers.authorization,undefined);
   assert.equal(init.cache,'no-store');
   assert.equal(init.redirect,'error');
   assert.ok(init.signal instanceof AbortSignal);
   checked++;
   return response;
  };
  await checkTestBackend(config,request,{internalBeta:true});
  assert.equal(calls.length,2);
 };
 await probe(reply);
 for(const patch of [{status:204},{ok:false},{redirected:true},{json:async()=>[token]},
   {json:async()=>null},{json:async()=>{throw Error('private response');}}]){
  await assert.rejects(probe({...reply,...patch}),{message:'Current sprint contract unconfirmed on RUNNIT-BETA'});
 }
 assert.equal(checked,7);
});
test('upload without optional account features also requires the exact live sprint contract',async()=>{
 const config=previewEnvironment({...internalEnv,RUNNIT_UPLOAD_TESTFLIGHT:'true'});
 assert.notEqual(config.VITE_ACCOUNT_DELETION_REQUESTS_ENABLED,'true');
 const token='runnit/sprint-60-v1';
 const probe=async response=>{
  const calls=[];
  const request=async(url,init)=>{
   calls.push([url,init.method,init.body]);
   if(calls.length===1)return Response.json({external:{email:true}});
   if(calls.length===3)return Response.json('runnit/street-v8');
   return response;
  };
  await checkTestBackend(config,request,{internalBeta:true,upload:true});
  assert.deepEqual(calls,[[config.VITE_SUPABASE_URL+'/auth/v1/settings','GET',undefined],
   [config.VITE_SUPABASE_URL+'/rest/v1/rpc/runnit_sprint_capability','POST','{}'],
   [config.VITE_SUPABASE_URL+'/rest/v1/rpc/runnit_street_capability','POST','{}']]);
 };
 await probe(Response.json(token));
 for(const response of [new Response('details',{status:404}),Response.json([token]),
   Response.json(null),Response.json('runnit/sprint-60-v0'),new Response('not JSON')]){
  await assert.rejects(probe(response),{message:'Current sprint contract unconfirmed on RUNNIT-BETA'});
 }
 const synthetic=previewEnvironment(testEnv);
 for(const options of [{upload:true},{internalBeta:true,upload:'false'}])
  await assert.rejects(checkTestBackend(synthetic,assert.fail,options),/Invalid TestFlight upload target/);
 const source=readFileSync(new URL('../scripts/build-native-preview-web.mjs',import.meta.url),'utf8');
 assert.match(source,/const upload=process\.env\.RUNNIT_UPLOAD_TESTFLIGHT==='true';/);
 assert.match(source,/await checkTestBackend\(config,fetch,\{\s*internalBeta,upload,replay:upload&&selectedReplay\(process\.env\)/);
});
test('an upload rejects missing Street services even when email and 60 m work',async()=>{
 const config=previewEnvironment({...internalEnv,RUNNIT_UPLOAD_TESTFLIGHT:'true'});
 const version='runnit/street-v8';
 const valid={ok:true,status:200,redirected:false,json:async()=>version};
 for(const patch of [{status:404,ok:false},{status:206},{redirected:true},{json:async()=>null},
   {json:async()=>[version]},{json:async()=>true},{json:async()=>'runnit/street-v0'},{json:async()=>'runnit/street-v1'},
   {json:async()=>'runnit/street-v2'},{json:async()=>'runnit/street-v3'},{json:async()=>'runnit/street-v4'},{json:async()=>'runnit/street-v5'},
   {json:async()=>'runnit/street-v6'},{json:async()=>'runnit/street-v7'},
   {json:async()=>{throw Error('private reply');}},undefined]){
  const calls=[];
  const probe=checkTestBackend(config,async(url,options)=>{
   if(url.endsWith('/auth/v1/settings'))return Response.json({external:{email:true}});
   if(url.endsWith('/runnit_sprint_capability'))return Response.json('runnit/sprint-60-v1');
   calls.push([url,options]);
   return {...valid,...patch};
  },{internalBeta:true,upload:true});
  if(patch)await assert.rejects(probe,{message:'Street services unconfirmed on RUNNIT-BETA'});
  else await probe;
  assert.equal(calls.length,1);
  const [[url,options]]=calls;
  assert.equal(url,config.VITE_SUPABASE_URL+'/rest/v1/rpc/runnit_street_capability');
  assert.equal(options.method,'POST');
  assert.equal(options.body,'{}');
  assert.equal(options.redirect,'error');
  assert.equal(options.cache,'no-store');
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(options.headers,{apikey:config.VITE_SUPABASE_ANON_KEY,'Content-Type':'application/json',
   'x-client-info':'runnit/sprint-60-v1'});
 }
});
test('reviewed content never enters the signing or simulator jobs',()=>{
 const flow=readFileSync(new URL('../.github/workflows/ios-preview.yml',import.meta.url),'utf8');
 assert.match(flow,/reviewed_account:\s*\n\s*description:[^\n]*\n\s*required: true\s*\n\s*type: boolean\s*\n\s*default: false/);
 for(const key of ['RUNNIT_NATIVE_LEGAL_PAGES_JSON','RUNNIT_NATIVE_ACCOUNT_REVIEW']){
  const input='inputs.reviewed_account && secrets.'+key;
  assert.ok(!flow.includes('vars.'+key));
  assert.equal(flow.split(input).length,2);
  assert.ok(flow.indexOf('RUNNIT_NATIVE_REVIEWED_ACCOUNT:')<flow.indexOf(' --validate-dispatch'));
  assert.ok(flow.lastIndexOf(input)>flow.indexOf('Build explicitly authorized internal mixed-data beta'));
  assert.ok(flow.lastIndexOf(input)<flow.indexOf('Prepare clean native shell'));
 }
});

test('shared replays require an independent review for this signed project, commit and account text',()=>{
 const account=reviewEnv();
 const approval='replay-v1:'+account.RUNNIT_NATIVE_ACCOUNT_REVIEW;
 const env={...account,RUNNIT_NATIVE_REVIEWED_REPLAY:'true',RUNNIT_NATIVE_REPLAY_REVIEW:approval};
 assert.doesNotThrow(()=>validateNativeDispatch(env,dispatchSha));
 const config=previewEnvironment(env);
 assert.deepEqual(config,previewEnvironment(account));
 assert.equal(reviewedReplayBuild(account,config),false);
 assert.equal(reviewedReplayBuild({...account,VITE_DUEL_REPLAY_ENABLED:'true'},config),false);
 for(const patch of [{RUNNIT_NATIVE_REVIEWED_ACCOUNT:'false'},{RUNNIT_NATIVE_REVIEWED_REPLAY:'yes'},
   {RUNNIT_NATIVE_REPLAY_REVIEW:undefined},{RUNNIT_NATIVE_REPLAY_REVIEW:account.RUNNIT_NATIVE_ACCOUNT_REVIEW},
   {RUNNIT_NATIVE_REPLAY_REVIEW:approval.replace(dispatchSha,'b'.repeat(40))},
   {RUNNIT_NATIVE_REPLAY_REVIEW:approval.replace(account.RUNNIT_NATIVE_TEST_REF,testEnv.RUNNIT_NATIVE_TEST_REF)},
   {...reviewEnv(documentText+' ')},{RUNNIT_NATIVE_BACKEND_MODE:'test'},{RUNNIT_NATIVE_BACKEND_MODE:'offline'}])
  assert.throws(()=>previewEnvironment({...env,...patch}));
 const child={...env,RUNNIT_VERIFIED_REPLAY_COMMIT:dispatchSha};
 for(const k of ['RUNNIT_NATIVE_REPLAY_REVIEW','RUNNIT_NATIVE_ACCOUNT_REVIEW','RUNNIT_NATIVE_LEGAL_PAGES_JSON'])delete child[k];
 assert.equal(reviewedReplayBuild(child,config),true);
 assert.throws(()=>reviewedReplayBuild(env,config));
 for(const patch of [{RUNNIT_VERIFIED_REPLAY_COMMIT:'b'.repeat(40)},{GITHUB_REF:'refs/heads/main'},
  {RUNNIT_NATIVE_REVIEWED_ACCOUNT:'false'},{RUNNIT_NATIVE_BACKEND_MODE:'test'},{RUNNIT_EXTERNAL_BETA:'true'}])
  assert.throws(()=>reviewedReplayBuild({...child,...patch},config));
 for(const patch of [{VITE_SUPABASE_URL:previewEnvironment(testEnv).VITE_SUPABASE_URL},{VITE_IOS_PREVIEW_SMOKE:'true'},
  {VITE_LEGAL_PAGES_ENABLED:'false'},{VITE_ACCOUNT_DELETION_REQUESTS_ENABLED:'false'}])
  assert.throws(()=>reviewedReplayBuild(child,{...config,...patch}));
});

test('reject stale, partial or unreviewed replay clients in the actual device output',t=>{
 const config=previewEnvironment(reviewEnv());
 const {dir}=bundleFixture(t,config);
 writeFileSync(join(dir,'assets','account.js'),documentChunk(config)+';'+deletionChunk.join(';'));
 const opts={internalBeta:true,replay:true};
 const js=join(dir,'assets','controls.js');
 for(const partial of ['','duel_replay','Replay-Freigabe beenden','duel-pair-consent',
   'duel_replay Replay-Freigabe beenden','duel_replay duel-pair-consent','duel-pair-consent Replay-Freigabe beenden']){
  writeFileSync(js,partial);
  assert.throws(()=>verifyPreviewBundle(dir,config,opts),/history withdrawal/);
  if(partial)assert.throws(()=>verifyPreviewBundle(dir,config,{internalBeta:true}),/history withdrawal/);
 }
 writeFileSync(js,'duel_replay duel-pair-consent Replay-Freigabe beenden');
 verifyPreviewBundle(dir,config,opts);
 assert.throws(()=>verifyPreviewBundle(dir,config,{internalBeta:true}),/history withdrawal/);
 assert.throws(()=>verifyPreviewBundle(dir,config,{externalBeta:true,replay:true}));
});

test('only the selected internal web preparation receives the replay review',()=>{
 const flow=readFileSync(new URL('../.github/workflows/ios-preview.yml',import.meta.url),'utf8');
 const script=readFileSync(new URL('../scripts/build-native-preview-web.mjs',import.meta.url),'utf8');
 assert.match(flow,/reviewed_replay:\s*\n\s*description:[^\n]*\n\s*required: true\s*\n\s*type: boolean\s*\n\s*default: false/);
 const key='inputs.reviewed_replay && secrets.RUNNIT_NATIVE_REPLAY_REVIEW';
 assert.equal(flow.split('secrets.RUNNIT_NATIVE_REPLAY_REVIEW').length,2);
 assert.equal(flow.split('RUNNIT_NATIVE_REVIEWED_REPLAY:').length,3);
 assert.ok(flow.indexOf(key)>flow.indexOf('Build explicitly authorized internal mixed-data beta'));
 assert.ok(flow.indexOf(key)<flow.indexOf('Prepare clean native shell'));
 assert.ok(script.includes('delete env.RUNNIT_NATIVE_REPLAY_REVIEW;'));
});

test('reviewed shared replay requires the exact catalog verdict again inside the signed app',async t=>{
 const {checkSignedBackend}=await import('../scripts/check-ios-backend.mjs');
 const directory=mkdtempSync(join(tmpdir(),'signed-replay-'));
 t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const account=reviewEnv();
 const config=previewEnvironment({...account,RUNNIT_UPLOAD_TESTFLIGHT:'true',
  RUNNIT_NATIVE_REVIEWED_REPLAY:'true',RUNNIT_NATIVE_REPLAY_REVIEW:'replay-v1:'+account.RUNNIT_NATIVE_ACCOUNT_REVIEW});
 const url=config.VITE_SUPABASE_URL,key=config.VITE_SUPABASE_ANON_KEY;
 const options={internalBeta:true,upload:true,replay:true};
 const calls=[];
 let verdict=()=>Response.json('runnit/replay-v2');
 const request=async(endpoint,init)=>{
  if(endpoint===url+'/auth/v1/settings')return Response.json({external:{email:true}});
  if(endpoint===url+'/rest/v1/rpc/runnit_sprint_capability')return Response.json('runnit/sprint-60-v1');
  if(endpoint===url+'/rest/v1/rpc/runnit_street_capability')return Response.json('runnit/street-v8');
  calls.push([endpoint,init]);
  return verdict();
 };
 await checkTestBackend(config,request,options);
 writeFileSync(join(directory,'index.js'),JSON.stringify([url,key,'duel_replay']));
 writeFileSync(join(directory,'share.mjs'),'duel-pair-consent');
 await assert.rejects(checkSignedBackend(directory,assert.fail),/history withdrawal/);
 writeFileSync(join(directory,'history.js'),'Replay-Freigabe beenden');
 await checkSignedBackend(directory,request);
 assert.equal(calls.length,2);
 for(const [endpoint,init] of calls){
  assert.equal(endpoint,url+'/rest/v1/rpc/runnit_replay_capability');
  assert.equal(init.method,'POST');
  assert.equal(init.body,'{}');
  assert.equal(init.redirect,'error');
  assert.equal(init.cache,'no-store');
  assert.deepEqual(init.headers,{apikey:key,'Content-Type':'application/json','x-client-info':'runnit/sprint-60-v1'});
 }
 for(const fail of [()=>Response.json(null),()=>Response.json('runnit/street-v8'),
   ()=>Response.json('runnit/replay-v1'),
   ()=>Response.json(['runnit/replay-v2']),()=>Response.json('runnit/replay-v2',{status:206}),
   ()=>({ok:true,status:200,redirected:true,json:async()=>'runnit/replay-v2'}),
   ()=>new Response('private failure',{status:404}),()=>{throw Error('private failure');}]){
  verdict=fail;
  for(const probe of [()=>checkTestBackend(config,request,options),()=>checkSignedBackend(directory,request)])
   await assert.rejects(probe(),{message:'Shared replay unconfirmed on RUNNIT-BETA'});
 }
 for(const patch of [{upload:false},{replay:'true'},{internalBeta:false}])
  await assert.rejects(checkTestBackend(config,assert.fail,{...options,...patch}),/Invalid TestFlight upload target/);
});

test('signed app rechecks the verified project after preparation and fails on a rollback',async t=>{
 const {checkSignedBackend}=await import('../scripts/check-ios-backend.mjs');
 const directory=mkdtempSync(join(tmpdir(),'signed-web-'));
 t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const assets=join(directory,'assets');
 mkdirSync(assets);
 const config=previewEnvironment({...internalEnv,RUNNIT_UPLOAD_TESTFLIGHT:'true'});
 const url=config.VITE_SUPABASE_URL,key=config.VITE_SUPABASE_ANON_KEY;
 const write=value=>writeFileSync(join(assets,'index.js'),JSON.stringify(value));
 write([url,key,url,key]);
 let offline;
 let streetVersion='runnit/street-v8';
 const calls=[];
 const request=async(endpoint,options)=>{
  calls.push([endpoint,options.headers.apikey]);
  if(endpoint===url+'/auth/v1/settings')return Response.json({external:{email:true}});
  if(endpoint===offline)return new Response('private failure',{status:404});
  return Response.json(endpoint===sprint?'runnit/sprint-60-v1':streetVersion);
 };
 const sprint=url+'/rest/v1/rpc/runnit_sprint_capability',street=url+'/rest/v1/rpc/runnit_street_capability';
 await checkTestBackend(config,request,{internalBeta:true,upload:true});
 offline=sprint;
 await assert.rejects(checkSignedBackend(directory,request),/Current sprint contract unconfirmed/);
 offline=street;
 await assert.rejects(checkSignedBackend(directory,request),/Street services unconfirmed/);
 offline=undefined;
 streetVersion='runnit/street-v7';
 await assert.rejects(checkSignedBackend(directory,request),/Street services unconfirmed/);
 streetVersion='runnit/street-v8';
 await checkSignedBackend(directory,request);
 const full=[[url+'/auth/v1/settings',key],[sprint,key],[street,key]];
 assert.deepEqual(calls,[...full,...full.slice(0,2),...full,...full,...full]);
 for(const content of [[url],[key],[url,key,key+'X'],[url,key,'https://abcdefghijklmnopqrst.supabase.co'],
   ['https://abcdefghijklmnopqrst.supabase.co',key]]){
  write(content);
  await assert.rejects(checkSignedBackend(directory,request),/configuration/);
 }
 assert.equal(calls.length,14);
});
