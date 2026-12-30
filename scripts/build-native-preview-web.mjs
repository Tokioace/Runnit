// Build-time guard only. Never output credentials or accept admin keys.
import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import { parseApprovedLegalPages } from '../src/lib/parseApprovedLegalPages.ts';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { archivedRunnerAsset } from './bundle-import-report.mjs';

import {isApprovedTestConfig,checkTestBackend,replayBundleCheck,assertNoCourseSharing} from './check-ios-backend.mjs';
export {checkTestBackend};
import {PRODUCTION_REF,MIXED_BETA_REF,isSyntheticTestProjectRef} from './synthetic-test-target.mjs';
// Account requests and legal text are a single, opt-in content change to
// the existing signed build. A review is scoped to one develop SHA, one
// project and the exact reviewed UTF-8 bytes. Never log the supplied text.
function selectedAccount(env){
 const selected=env.RUNNIT_NATIVE_REVIEWED_ACCOUNT??'false';
 if(selected==='false')return null;
 if(selected!=='true'||env.RUNNIT_NATIVE_INTERNAL_BETA!=='true'||
    env.RUNNIT_BUILD_TESTFLIGHT!=='true'||env.RUNNIT_BUILD_SIMULATOR!=='false'||
    env.RUNNIT_TEST_BACKEND!=='false'||env.RUNNIT_EXTERNAL_BETA==='true')
  throw Error('Reviewed account requires the existing signed internal beta path');
 return true;
}
function selectedReplay(env){
 const selected=env.RUNNIT_NATIVE_REVIEWED_REPLAY??'false';
 if(selected==='false')return false;
 if(selected!=='true'||!selectedAccount(env))
  throw Error('Shared replay requires an explicit reviewed account build');
 return true;
}
function reviewedAccount(env){
 if(!selectedAccount(env))return null;
 const raw=env.RUNNIT_NATIVE_LEGAL_PAGES_JSON;
 const pages=parseApprovedLegalPages(raw,'true');
 if(!pages||Buffer.byteLength(raw,'utf8')>48*1024||!isDeepStrictEqual(JSON.parse(raw),pages)||
    pages.version==='QA 1'||JSON.stringify(pages).includes('Kein gültiger Rechtstext.'))
  throw Error('Missing or invalid approved account documents');
 const hash=createHash('sha256').update(raw,'utf8').digest('hex');
 if(env.RUNNIT_NATIVE_ACCOUNT_REVIEW!==[env.GITHUB_SHA,MIXED_BETA_REF,hash].join(':'))
  throw Error('Account review does not match the selected commit, project and documents');
 // The account approval alone cannot enable sharing. This separate
 // attestation covers the server contract, expiry worker and withdrawal.
 if(selectedReplay(env)&&env.RUNNIT_NATIVE_REPLAY_REVIEW!=='replay-v1:'+env.RUNNIT_NATIVE_ACCOUNT_REVIEW)
  throw Error('Missing matching shared replay review');
 // Include only the three public pages and fields supported by the client.
 return {VITE_LEGAL_PAGES_ENABLED:'true',VITE_APPROVED_LEGAL_PAGES_JSON:JSON.stringify(pages),
  VITE_ACCOUNT_DELETION_REQUESTS_ENABLED:'true'};
}
// Validate the selected manual job before dependencies, credentials or paid runners.
export function validateNativeDispatch(env,checkoutCommit){
 if(env.GITHUB_EVENT_NAME!=='workflow_dispatch')throw Error('Native dispatch validation requires a manual workflow');
 const names=['RUNNIT_BUILD_TESTFLIGHT','RUNNIT_UPLOAD_TESTFLIGHT','RUNNIT_BUILD_SIMULATOR','RUNNIT_TEST_BACKEND'];
 for(const name of names)if(env[name]!=='true'&&env[name]!=='false')throw Error('Invalid manual native build inputs');
 const signed=env.RUNNIT_BUILD_TESTFLIGHT==='true',upload=env.RUNNIT_UPLOAD_TESTFLIGHT==='true',
  simulator=env.RUNNIT_BUILD_SIMULATOR==='true',connected=env.RUNNIT_TEST_BACKEND==='true';
 const internalFlag=env.RUNNIT_NATIVE_INTERNAL_BETA ?? 'false';
 if(internalFlag!=='true'&&internalFlag!=='false')throw Error('Invalid internal beta input');
 const internalBeta=internalFlag==='true';
 if(upload&&!signed)throw Error('TestFlight upload requires a signed archive');
 if(upload&&env.GITHUB_RUN_ATTEMPT!=='1')throw Error('TestFlight upload requires the first attempt. Check App Store Connect before starting a new dispatch with a fresh build number.');
 // The Supabase project determines the session key used by build 951.
 if(upload&&(!internalBeta||connected))throw Error('TestFlight upload requires RUNNIT-BETA with internal_beta=true and test_backend=false');
 if(internalBeta&&(!signed||connected||simulator))throw Error('Internal beta requires signed archive, no synthetic backend and no simulator');
 if(signed&&(!(connected||internalBeta)||simulator))throw Error('Signed archive requires the test backend without simulator compilation');
 if((connected||internalBeta)&&env.GITHUB_REF!=='refs/heads/develop')throw Error('Connected preview requires manual develop workflow');
 const selected=env.RUNNIT_EXPECTED_COMMIT;
 const sha=env.GITHUB_SHA;
 if(typeof sha!=='string'||!/^[0-9a-f]{40}$/.test(sha)||checkoutCommit!==sha)
  throw Error('Checked-out commit differs from workflow commit');
 if(signed||selected){
  if(typeof selected!=='string'||!/^[0-9a-f]{40}$/.test(selected)||selected!==sha)
   throw Error('Selected commit differs from workflow commit');
 }
 selectedAccount(env);
 selectedReplay(env);
}
// Do not let a .env file enable an experimental surface on a web or beta build.
// The native wrapper validates the synthetic project before dropping its inputs.
export function assertSharedCourseBuild(system,config){
 if(config.VITE_SHARED_COURSES_TEST!=='true')return;
 const offline=config.VITE_SUPABASE_URL==='https://runnit-preview.invalid' &&
   config.VITE_SUPABASE_ANON_KEY==='preview-not-a-real-key';
 const synthetic=system.RUNNIT_NATIVE_BACKEND_MODE==='test' &&
   system.GITHUB_EVENT_NAME==='workflow_dispatch' && system.GITHUB_REF==='refs/heads/develop' &&
   isApprovedTestConfig(config) &&
   config.VITE_SUPABASE_URL==='https://'+system.RUNNIT_VERIFIED_COURSE_REF+'.supabase.co';
 if(system.RUNNIT_EXTERNAL_BETA==='true'||system.RUNNIT_NATIVE_INTERNAL_BETA==='true'||
    system.RUNNIT_NATIVE_BACKEND_MODE==='internal-beta'||(!offline&&!synthetic))
   throw Error('Street Routes sharing requires the offline fixture or verified synthetic project');
}
// Vite gets a private, per-build marker from the wrapper. No public VITE_*
// variable, .env file or legacy simulator switch enables the real endpoint.
export function reviewedReplayBuild(system,config){
 if(!selectedReplay(system))return false;
 validateNativeDispatch(system,system.GITHUB_SHA);
 if(system.RUNNIT_NATIVE_BACKEND_MODE!=='internal-beta'||
    system.RUNNIT_VERIFIED_REPLAY_COMMIT!==system.GITHUB_SHA||
    !isApprovedTestConfig(config,{internalBeta:true})||config.VITE_IOS_PREVIEW_SMOKE!=='false'||
    config.VITE_LEGAL_PAGES_ENABLED!=='true'||config.VITE_ACCOUNT_DELETION_REQUESTS_ENABLED!=='true')
  throw Error('Unverified native replay configuration');
 return true;
}
export function previewEnvironment(env){
 const mode=env.RUNNIT_NATIVE_BACKEND_MODE||'offline';
 if(mode!=='offline'&&mode!=='test'&&mode!=='internal-beta')throw Error('Unknown native preview backend mode');
 if(mode!=='internal-beta'&&(selectedReplay(env)||selectedAccount(env)))throw Error('Reviewed account requires RUNNIT-BETA');
 // Only explicit offline QA may enable the staged rankings. Override both
 // Vite variables even when the caller relies on the default offline mode.
 const offlinePodium=env.RUNNIT_NATIVE_BACKEND_MODE==='offline'&&env.VITE_RUNNIT_PODIUM_ENABLED==='true'&&
   env.RUNNIT_EXTERNAL_BETA!=='true'&&env.RUNNIT_NATIVE_INTERNAL_BETA!=='true'&&env.RUNNIT_TEST_BACKEND!=='true'&&
   env.RUNNIT_BUILD_TESTFLIGHT!=='true'&&env.RUNNIT_UPLOAD_TESTFLIGHT!=='true';
 const flags={
  VITE_SHARED_COURSES_TEST:mode==='internal-beta'?'false':'true',
  VITE_ACCOUNT_DELETION_REQUESTS_ENABLED:'false',
  VITE_LEGAL_PAGES_ENABLED:'false',
  VITE_APPROVED_LEGAL_PAGES_JSON:'',
  VITE_IOS_PREVIEW_SMOKE:mode==='offline'||(mode==='test'&&env.RUNNIT_BUILD_SIMULATOR==='true'&&env.RUNNIT_BUILD_TESTFLIGHT==='false')?'true':'false',
  VITE_BETA_ELO_ENABLED:'false',
  VITE_RUNNIT_PODIUM_ENABLED:offlinePodium?'true':'false',
  VITE_BETA_REGIONS_ENABLED:offlinePodium&&env.VITE_BETA_REGIONS_ENABLED==='true'?'true':'false',
  VITE_HISTORY_PAIR_BATCH_ENABLED:'false',
  VITE_COMPLETE_STATISTICS_ENABLED:'false',
 };
 if(mode==='offline')return {...flags,VITE_SUPABASE_URL:'https://runnit-preview.invalid',VITE_SUPABASE_ANON_KEY:'preview-not-a-real-key'};
 if(env.GITHUB_EVENT_NAME!=='workflow_dispatch'||env.GITHUB_REF!=='refs/heads/develop')
  throw Error('Connected preview requires manual develop workflow');
 const ref=env.RUNNIT_NATIVE_TEST_REF;
 const key=env.RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY;
 if(mode==='internal-beta'){
  // Explicit manual authorization for the known mixed-data project only.
  // Never treat this target as synthetic or infer approval from a legacy flag.
  if(env.RUNNIT_NATIVE_INTERNAL_BETA!=='true')throw Error('Explicit internal beta authorization required');
  validateNativeDispatch(env,env.GITHUB_SHA);
  Object.assign(flags,reviewedAccount(env));
  if(ref!==MIXED_BETA_REF)throw Error('Internal beta requires exact RUNNIT-BETA project');
  // Only for the reviewed, explicitly dispatched upload. The public
  // capability probe must succeed before building and before sending.
  if(env.RUNNIT_UPLOAD_TESTFLIGHT==='true'&&env.RUNNIT_NATIVE_PERSONAL_SERVICES==='runnit/personal-v1'){
   if(env.RUNNIT_EXTERNAL_BETA==='true')throw Error('Personal services require internal beta');
   flags.VITE_RUNNIT_PODIUM_ENABLED='true';
   flags.VITE_BETA_REGIONS_ENABLED='true';
  }
  if(env.RUNNIT_NATIVE_TEST_DATA_CONFIRMED!==undefined)throw Error('Internal beta must not assert synthetic provenance');
 }else{
  if(env.RUNNIT_NATIVE_INTERNAL_BETA==='true')throw Error('Synthetic and internal beta are mutually exclusive');
  if(typeof ref!=='string'||!(/^[a-z]{20}$/).test(ref)||!isSyntheticTestProjectRef(ref))
   throw Error('A distinct, approved test project reference is required');
  if(env.RUNNIT_NATIVE_TEST_DATA_CONFIRMED!=='synthetic-only')
   throw Error('Synthetic-only test project confirmation missing');
 }
 if(typeof key!=='string'||!/^sb_publishable_[A-Za-z0-9_-]{16,128}$/.test(key))
  throw Error('Only a Supabase publishable key is allowed');
 return {...flags,VITE_SUPABASE_URL:'https://'+ref+'.supabase.co',VITE_SUPABASE_ANON_KEY:key};
}
// Inspect the actual build output, not only the environment supplied to Vite.
// The Swift preview methods verify their runtime independently. No simulator
// JS, fixture keys or receipts should survive a build for a physical phone.
const smokeMarkers=['runnit-ios-offline-account-v1','account-seed','account-verify','account-exit','runnit-951-offline-phase','sb-runnit-preview-smoke-auth-token','synthetic-simulator-smoke-v1',
 'sb-runnit-upgrade951-auth-token','runnit-951-upgrade-v1','previewSmokeComplete','Missing sprint capability on candidate data request'];
// Read literal values from the emitted JS without executing it. Vite can
// change quoting and escaping, including inside the reviewed JSON string.
// Dispatch validation runs before npm ci, so load the parser only here.
function accountBundleCheck(config){
 const enabled=config.VITE_LEGAL_PAGES_ENABLED==='true';
 const deletion=config.VITE_ACCOUNT_DELETION_REQUESTS_ENABLED==='true';
 const approved=config.VITE_APPROVED_LEGAL_PAGES_JSON;
 const routes=new Set(['/privacy','/terms','/imprint']);
 const operations=new Set(['select','insert']);
 let documents=false,confirmation=false,table=false;
 const reject=()=>{throw Error('Account documents or deletion request differ from build configuration');};
 if(enabled&&!parseApprovedLegalPages(approved,'true'))reject();
 function inspect(source){
  if(!/privacy|imprint|\/terms|confirm-account-deletion|account_deletion_requests/.test(source))return;
  const ts=createRequire(import.meta.url)('typescript');
  const file=ts.createSourceFile('bundle.js',source,ts.ScriptTarget.Latest,false,ts.ScriptKind.JS);
  if(file.parseDiagnostics.length)reject();
  function visit(node){
   if(ts.isStringLiteralLike(node)){
    const text=node.text;
    routes.delete(text);
    if(text==='account_deletion_requests')table=true;
    if(text==='confirm-account-deletion')confirmation=true;
    if(text.trimStart().startsWith('{')&&text.includes('"privacy"')&&text.includes('"sections"')){
     if(!enabled||text!==approved)reject();
     documents=true;
    }
   }
   if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)){
    const from=node.expression.expression;
    if(ts.isCallExpression(from)&&ts.isPropertyAccessExpression(from.expression)&&from.expression.name.text==='from'&&
       from.arguments[0]&&ts.isStringLiteralLike(from.arguments[0])&&from.arguments[0].text==='account_deletion_requests')
     operations.delete(node.expression.name.text);
   }
   ts.forEachChild(node,visit);
  }
  visit(file);
 }
 return {inspect,verify(){
  if(documents!==enabled||(enabled&&routes.size)||confirmation!==deletion||table!==deletion||
     (deletion&&operations.size))reject();
 }};
}
export function verifyPreviewBundle(directory,config,{externalBeta=false,internalBeta=false,replay=false}={}){
 const offline=config?.VITE_SUPABASE_URL==='https://runnit-preview.invalid'&&config?.VITE_SUPABASE_ANON_KEY==='preview-not-a-real-key';
 if((internalBeta||!offline)&&!isApprovedTestConfig(config,{externalBeta,internalBeta}))throw Error('Invalid preview backend configuration');
 const beta=internalBeta||externalBeta;
 if(beta&&(offline||config.VITE_IOS_PREVIEW_SMOKE==='true'))throw Error('Simulator configuration forbidden in beta');
 const allowSmoke=!beta && config.VITE_IOS_PREVIEW_SMOKE==='true';
 const root=lstatSync(directory);
 if(!root.isDirectory()||root.isSymbolicLink())throw Error('Invalid preview output directory');
 if(!lstatSync(join(directory,'index.html')).isFile())throw Error('Missing preview entry');
 if(replay&&(!internalBeta||externalBeta))throw Error('Shared replay requires internal beta');
 const account=accountBundleCheck(config);
 const shared=replayBundleCheck();
 let hasUrl=false,hasKey=false;
 function walk(folder){
  for(const entry of readdirSync(folder,{withFileTypes:true})){
   const file=join(folder,entry.name);
   if(entry.isSymbolicLink())throw Error('Linked preview asset forbidden');
   if(entry.isDirectory()){walk(file);continue;}
   if(!entry.isFile())throw Error('Invalid preview asset');
   const bytes=readFileSync(file);
   if(!allowSmoke && smokeMarkers.some(marker=>bytes.includes(marker)))throw Error('Simulator code found in device bundle');
   if(bytes.includes(PRODUCTION_REF))throw Error('Production project reference found in preview');
   if(!externalBeta&&!internalBeta&&bytes.includes(MIXED_BETA_REF))throw Error('Mixed-data beta project reference found in synthetic preview');
   // Expected configuration alone is not enough: another embedded project
   // URL or private credential can coexist with it in a stale/mixed build.
   const content=bytes.toString('utf8');
   for(const match of content.matchAll(/https?:\/\/[a-z0-9]{20}\.supabase\.co\b/gi)){
    if(match[0]!==config.VITE_SUPABASE_URL)throw Error('Unexpected Supabase project URL in preview');
   }
   if(/\bsb_secret_[A-Za-z0-9_-]{16,}\b/.test(content))throw Error('Private Supabase key found in preview');
   for(const match of content.matchAll(/\bsb_publishable_[A-Za-z0-9_-]{16,}/g)){
    if(match[0]!==config.VITE_SUPABASE_ANON_KEY)throw Error('Unexpected Supabase publishable key in preview');
   }
   if(/\.(?:js|mjs)$/.test(entry.name)){
    if(beta||config.VITE_SHARED_COURSES_TEST!=='true')assertNoCourseSharing(content);
    account.inspect(content);
    shared.inspect(bytes);
    hasUrl ||= bytes.includes(config.VITE_SUPABASE_URL);
    hasKey ||= bytes.includes(config.VITE_SUPABASE_ANON_KEY);
   }
  }
 }
 walk(directory);
 if(!offline&&shared.enabled()!==replay)
  throw Error('Shared replay and history withdrawal must match the reviewed build');
 if(!hasUrl||!hasKey)throw Error('Expected preview backend configuration missing from JavaScript');
 account.verify();
}
// Static files have no import graph. Runtime-selected kits, voices
// and replay strips can otherwise disappear before Capacitor takes its copy.
export function verifyStreetAssets(directory,source='public'){
 const expected=new Set(['voice/arcade-en.mp3','slipstream.mp3','terraces.mp3','murr-rush.mp3']);
 for(const name of ['AlexJ','ElenaR','JonasM','LeoB','MaiS','NiaK','TimK'])
  expected.add('kit/city-'+name+'.webp');
 for(const coach of ['Zak','Zoe']){
  const id=coach.toLowerCase();
  for(const clip of [0,1,2,3,4,5,6,7,8,9,'races','routes','solo','ghost','live','rivals','leaderboard','route'])
   expected.add('voice/'+coach+'-'+clip+'.mp3');
  for(const part of ['body.webp','portrait.webp','comic.bin'])
   expected.add('athletes/'+id+'-'+part);
  for(const fabric of [0,1]){
   expected.add('replay/'+id+'-'+fabric+'.webp');
   expected.add('replay/'+id+'-'+fabric+'-still.webp');
  }
 }
 // Inspect and read the same open object. A link or named pipe cannot
 // substitute a different file or leave the build waiting for input.
 function inspect(path,relative,check){
  let fd;
  try{
   fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  }catch{throw Error('Invalid or mismatched Street asset: '+relative)}
  try{
   const info=fstatSync(fd);
   // Linux CI can traverse the pinned directory even if its name changes.
   const folder=process.platform==='linux'?'/proc/self/fd/'+fd:path;
   check(fd,info,folder);
  }finally{closeSync(fd)}
 }
 function compare(origin,output,relative){
  inspect(origin,relative,(src,a,left)=>inspect(output,relative,(dst,b,right)=>{
   if(a.isDirectory()&&b.isDirectory()){
    // Exclude only the archived source files. Keep the output inventory
    // unfiltered so even one stale legacy thumbnail fails validation.
    const names=readdirSync(left).filter(name=>!archivedRunnerAsset(relative+'/'+name));
    if(names.length!==readdirSync(right).length)throw Error('Street asset inventory differs: '+relative);
    for(const name of names)compare(join(left,name),join(right,name),relative?relative+'/'+name:name);
    return;
   }
   if(!a.isFile()||!b.isFile()||!a.size||a.size!==b.size||!readFileSync(src).equals(readFileSync(dst)))
    throw Error('Invalid or mismatched Street asset: '+relative);
   expected.delete(relative);
  }));
 }
 compare(join(source,'street'),join(directory,'street'),'');
 if(expected.size)throw Error('Missing Street asset: '+expected.values().next().value);
}
// Exercise the regular packaging and verification path with a disposable
// offline target. No CLI switch, signing inputs, hosted target or .env file.
export function buildOfflineDeviceReview(directory,pages){
 if(readdirSync('.').some(file=>/^\.env(?:\.production)?(?:\.local)?$/.test(file)))
  throw Error('Use a clean fixture checkout without local build configuration');
 const config={...previewEnvironment({}),VITE_SHARED_COURSES_TEST:'false',VITE_IOS_PREVIEW_SMOKE:'false'};
 if(pages!==null)Object.assign(config,{
  VITE_LEGAL_PAGES_ENABLED:'true',VITE_APPROVED_LEGAL_PAGES_JSON:JSON.stringify(pages),
  VITE_ACCOUNT_DELETION_REQUESTS_ENABLED:'true'});
 buildWeb(config,{PATH:process.env.PATH,NODE_ENV:'production',RUNNIT_QA_951_CONTRACT:'true',...config},
  directory,{rehearsal:true});
 return config.VITE_SUPABASE_URL;
}
function buildWeb(config,env,directory,{internalBeta=false,rehearsal=false}){
 const args=['run','build'];
 if(rehearsal)args.push('--','--outDir',directory,'--logLevel','error');
 const run=spawnSync('npm',args,{env,stdio:'inherit',timeout:rehearsal?120000:undefined});
 if(run.error||run.status!==0)throw Error('Native preview web build failed');
 try{verifyPreviewBundle(directory,config,{internalBeta,replay:reviewedReplayBuild(env,config)});}
 catch{throw Error('Native preview output validation failed; check expected backend and readable assets');}
 verifyStreetAssets(directory);
}
async function main(){
 if(process.argv[2]==='--validate-dispatch'){
  const checkout=spawnSync('git',['rev-parse','HEAD'],{encoding:'utf8'});
  if(checkout.error||checkout.status!==0)throw Error('Cannot verify native checkout identity');
  validateNativeDispatch(process.env,checkout.stdout.trim());
  console.log('Manual native build inputs and selected commit verified.');
  return;
 }
 const config=previewEnvironment(process.env);
 const internalBeta=process.env.RUNNIT_NATIVE_BACKEND_MODE==='internal-beta';
 if(internalBeta){
  const checkout=spawnSync('git',['rev-parse','HEAD'],{encoding:'utf8'});
  if(checkout.error||checkout.status!==0)throw Error('Cannot verify internal beta checkout identity');
  validateNativeDispatch(process.env,checkout.stdout.trim());
 }
 const upload=process.env.RUNNIT_UPLOAD_TESTFLIGHT==='true';
 if(internalBeta||process.env.RUNNIT_NATIVE_BACKEND_MODE==='test')await checkTestBackend(config,fetch,{
  internalBeta,upload,replay:upload&&selectedReplay(process.env)
 });
 // Do not pass build credential source variables into the build subprocess.
 const env={...process.env,...config};
 delete env.RUNNIT_VERIFIED_COURSE_REF;
 delete env.RUNNIT_NATIVE_LEGAL_PAGES_JSON;
 delete env.RUNNIT_NATIVE_ACCOUNT_REVIEW;
 delete env.RUNNIT_NATIVE_REPLAY_REVIEW;
 delete env.RUNNIT_VERIFIED_REPLAY_COMMIT;
 if(internalBeta&&selectedReplay(process.env))env.RUNNIT_VERIFIED_REPLAY_COMMIT=process.env.GITHUB_SHA;
 if(env.RUNNIT_NATIVE_BACKEND_MODE==='test')env.RUNNIT_VERIFIED_COURSE_REF=env.RUNNIT_NATIVE_TEST_REF;
 for(const key of Object.keys(env))if(key.startsWith('RUNNIT_NATIVE_TEST_'))delete env[key];
 buildWeb(config,env,'dist',{internalBeta});
 console.log(internalBeta ? 'Internal mixed-data RUNNIT-BETA build verified; not synthetic evidence.' :
  'Preview output contains expected backend configuration and no known production reference.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 main().catch(error=>{console.error(error.message);process.exitCode=1;});
}
