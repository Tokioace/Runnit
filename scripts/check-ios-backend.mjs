// Shared by Linux preparation and the final check on the verified IPA.
// No npm dependencies or Apple configuration required on the signing host.
import {PRODUCTION_REF,MIXED_BETA_REF,isSyntheticTestProjectRef} from './synthetic-test-target.mjs';
import {lstatSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

export function isApprovedTestConfig(config,{externalBeta=false,internalBeta=false}={}){
 return typeof config?.VITE_SUPABASE_URL==='string'&&
  /^https:\/\/[a-z]{20}\.supabase\.co$/.test(config.VITE_SUPABASE_URL)&&
  config.VITE_SUPABASE_URL!=='https://'+PRODUCTION_REF+'.supabase.co'&&
  (internalBeta ? config.VITE_SUPABASE_URL==='https://'+MIXED_BETA_REF+'.supabase.co' :
   (externalBeta||isSyntheticTestProjectRef(config.VITE_SUPABASE_URL.slice(8,-12))))&&
  typeof config.VITE_SUPABASE_ANON_KEY==='string'&&
  /^sb_publishable_[A-Za-z0-9_-]{16,128}$/.test(config.VITE_SUPABASE_ANON_KEY);
}
// The regular private directory can contain the shared navigation label.
// Reject the actual RPC or its dedicated copy/report controls, even in a
// stale lazy chunk. This check also runs without npm on the signing host.
export function assertNoCourseSharing(source){
 if(/(["'`]) *(?:shared_courses|Streckencode kopieren|Strecke melden) *\1/.test(source))
  throw Error('Community course sharing found in a disabled build');
}
export function replayBundleCheck(){
 const markers=['duel_replay','duel-pair-consent','Replay-Freigabe beenden'];
 const seen=new Set();
 return {
  inspect(source){for(const marker of markers)if(source.includes(marker))seen.add(marker);},
  enabled(){
   if(seen.size!==0&&seen.size!==markers.length)
    throw Error('Shared replay and history withdrawal must match the reviewed build');
   return seen.size===markers.length;
  }
 };
}
export async function checkTestBackend(config,request=fetch,{internalBeta=false,upload=false,replay=false}={}){
 if(typeof upload!=='boolean'||typeof replay!=='boolean'||(replay&&!upload)||(upload&&internalBeta!==true))
  throw Error('Invalid TestFlight upload target');
 if(!isApprovedTestConfig(config,{internalBeta}))throw Error('Invalid test backend configuration');
 // The app signs in with email. Existing invitees can still sign in when
 // signup is disabled. This read-only check cannot verify RLS or test data.
 let response;
 try{
  response=await request(config.VITE_SUPABASE_URL+'/auth/v1/settings',{
   method:'GET',headers:{apikey:config.VITE_SUPABASE_ANON_KEY},
   redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)
  });
 }catch{throw Error('Test backend unreachable');}
 if(!response.ok)throw Error('Test backend rejected public credential');
 if(response.status!==200||response.redirected)throw Error('Invalid test backend Auth settings');
 let settings;
 try{settings=await response.json();}catch{throw Error('Invalid test backend Auth settings');}
 if(typeof settings?.external?.email!=='boolean')throw Error('Invalid test backend Auth settings');
 if(!settings.external.email)throw Error('Test backend email sign-in disabled');
 // Every upload needs the live 60 m contract, even with optional
 // account screens disabled. An export-only rehearsal may use 951.
 if(internalBeta&&(upload||config.VITE_ACCOUNT_DELETION_REQUESTS_ENABLED==='true')){
  const client='runnit/sprint-60-v1';
  async function confirm(name,expected,error){
   try{
    const result=await request(config.VITE_SUPABASE_URL+'/rest/v1/rpc/'+name,{
     method:'POST',headers:{apikey:config.VITE_SUPABASE_ANON_KEY,'Content-Type':'application/json',
      'x-client-info':client},body:'{}',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)
    });
    if(result.ok && result.status===200 && !result.redirected && await result.json()===expected)return;
   }catch{ /* Never forward backend responses to the signing log. */ }
   throw Error(error);
  }
  await confirm('runnit_sprint_capability',client,'Current sprint contract unconfirmed on RUNNIT-BETA');
  // The sprint upgrade can succeed before courses and rivals are installed.
  // Read only a catalog verdict. Never invoke account RPCs from the build.
  if(upload)await confirm('runnit_street_capability','runnit/street-v8','Street services unconfirmed on RUNNIT-BETA');
  if(upload&&config.VITE_RUNNIT_PODIUM_ENABLED==='true')
   await confirm('runnit_personal_capability','runnit/personal-v1','Personal services unconfirmed on RUNNIT-BETA');
  if(replay)await confirm('runnit_replay_capability','runnit/replay-v2','Shared replay unconfirmed on RUNNIT-BETA');
 }
}

// verify-ios-project.py has already compared this tree byte-for-byte to
// the prepared app. Never execute its JS or use an endpoint from the job.
export async function checkSignedBackend(directory,request=fetch,personal=false){
 const urls=new Set(),keys=new Set();
 const replay=replayBundleCheck();
 function inspect(folder){
  if(!lstatSync(folder).isDirectory())throw Error('Invalid signed web directory');
  for(const entry of readdirSync(folder,{withFileTypes:true})){
   const file=join(folder,entry.name);
   if(entry.isDirectory()){inspect(file);continue;}
   if(!entry.isFile())throw Error('Unexpected signed web entry');
   if(!/\.m?js$/.test(entry.name))continue;
   const source=readFileSync(file,'utf8');
   assertNoCourseSharing(source);
   replay.inspect(source);
   for(const [url] of source.matchAll(/https?:\/\/[a-z0-9]{20}\.supabase\.co\b/gi))urls.add(url);
   for(const [key] of source.matchAll(/\bsb_publishable_[A-Za-z0-9_-]{16,}/g))keys.add(key);
  }
 }
 inspect(directory);
 if(urls.size!==1||keys.size!==1)throw Error('Missing or ambiguous signed beta configuration');
 const [VITE_SUPABASE_URL]=urls,[VITE_SUPABASE_ANON_KEY]=keys;
 await checkTestBackend({VITE_SUPABASE_URL,VITE_SUPABASE_ANON_KEY,VITE_RUNNIT_PODIUM_ENABLED:String(personal)},request,{internalBeta:true,upload:true,replay:replay.enabled()});
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length!==3)throw Error();
  await checkSignedBackend(process.argv[2],fetch,true);
 }catch{
  console.error('Signed beta backend, 60 m, Street or selected replay services unconfirmed. Upload stopped.');
  process.exitCode=1;
 }
}
