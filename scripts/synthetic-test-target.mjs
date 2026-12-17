// Operator/build-time only. Known real-data targets cannot be synthetic fixtures.
// An unknown ref is not proof of synthetic provenance; operator approval remains required.
export const PRODUCTION_REF='fcbffqcmvgdojsdfwgyt';
export const MIXED_BETA_REF='jyimbfnrqszduomisvfj';
export function isSyntheticTestProjectRef(ref){
 return typeof ref==='string'&&/^[a-z0-9]{20}$/.test(ref)&&ref!==PRODUCTION_REF&&ref!==MIXED_BETA_REF;
}

// The mixed project's known 951 schema cannot persist a new 60 m session.
// Retire this compatibility branch only after the actual transition is verified.
// The isolated browser rehearsal uses a reserved offline URL and fake key.
export function legacySprintBuild(system,config){
 const url=config.VITE_SUPABASE_URL;
 if(system.RUNNIT_QA_951_CONTRACT==='true'){
  if(url!=='https://runnit-preview.invalid'||config.VITE_SUPABASE_ANON_KEY!=='preview-not-a-real-key'||
     ![undefined,'offline'].includes(system.RUNNIT_NATIVE_BACKEND_MODE)||system.RUNNIT_EXTERNAL_BETA==='true')
   throw Error('Legacy sprint rehearsal requires the isolated offline preview');
  return true;
 }
 if(!url)return false;
 return new URL(url).hostname.replace(/\.$/,'')===MIXED_BETA_REF+'.supabase.co';
}
