// Only the manually dispatched offline simulator uses this source overlay.
// It is absent from regular builds and never uses an external Supabase service.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { lstatSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { validateNativeDispatch } from './build-native-preview-web.mjs'

export function accountDispatch(env,commit) {
  validateNativeDispatch(env,commit)
  if(env.RUNNIT_NATIVE_BACKEND_MODE!=='offline'||env.RUNNIT_BUILD_SIMULATOR!=='true'||
    env.RUNNIT_BUILD_TESTFLIGHT!=='false'||env.RUNNIT_UPLOAD_TESTFLIGHT!=='false'||
    env.RUNNIT_NATIVE_INTERNAL_BETA!=='false'||env.RUNNIT_TEST_BACKEND!=='false')
    throw Error('Expected standalone offline simulator')
}

const origin="'self' capacitor://localhost"
const policy=[
  "default-src 'none'",'connect-src '+origin,'script-src '+origin,
  'style-src '+origin+" 'unsafe-inline'",'font-src '+origin+' data:',
  'media-src '+origin+' blob: data:', 'img-src '+origin+' blob: data:',
  'worker-src '+origin+' blob:',"base-uri 'none'","form-action 'none'"
].join('; ')

export function withAccountSimulator(root,build) {
  const files=[]
  function change(name,match,replacement) {
    const path=resolve(root,name)
    if(!lstatSync(path).isFile())throw Error('Expected regular source')
    const before=readFileSync(path,'utf8')
    const fixture=name==='scripts/ios-offline-account.ts'
    if(fixture && createHash('sha256').update(before).digest('hex')!=='33a137c74924add136f3b4de389f33a89412f6cdb53e865d684d9e62f01973f1')
      throw Error('Unexpected account simulator source')
    if(before.split(match).length!==2 || (!fixture && before.includes('ios-offline-account')) ||
       before.includes('ios-account-run') || before.includes('ios-candidate-transport') || before.includes('Content-Security-Policy'))
      throw Error('Unexpected account simulator source')
    files.push([path,before,before.replace(match,replacement)])
  }
  change('index.html','<head>','<head>\n    <meta http-equiv="Content-Security-Policy" content="'+policy+'">')
  change('src/lib/supabaseClient.ts','global: { headers:', 'global: { fetch:offlineFetch, headers:')
  files[1][2]+="\nimport { offlineFetch } from '../../scripts/ios-candidate-transport';\n"
  change('src/main.tsx',"import React from 'react'", "import { startAccountSmoke } from '../scripts/ios-account-run'\nimport React from 'react'")
  files[2][2]+='\nvoid startAccountSmoke().catch(()=>{})\n'
  // Only the disposable candidate can request the full public board. The
  // same fictional peer appears on Home. No account consent is inferred.
  const lookup="  if(pathname==='/rest/v1/rpc/list_beta_runnit_records' &&"
  change('scripts/ios-offline-account.ts',lookup,`  if(signedIn && pathname==='/rest/v1/rpc/list_beta_runnit_records' &&
     [3,100].some(p_limit=>fields(body,{p_distance_m:60,p_metric:'times',p_limit}))){
    return Response.json([{rank_position:1,user_id:'10000000-0000-4000-8000-000000000954',
      username:'NeonRush',metric_value:8420,races_count:1,wins_count:1}]);
  }
`+lookup)
  // The candidate reads motion coverage with its history. Keep 951's pinned query intact.
  const history='motion_permission,motion_samples,max_speed_mps,max_accel_mps2'
  const fixture=files.at(-1)
  if(fixture[2].split(history).length!==2)throw Error('Unexpected account history projection')
  fixture[2]=fixture[2].replace(history,'motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted,max_accel_mps2')
  try{
    for(const [path,,after] of files)writeFileSync(path,after)
    build()
  }finally{
    for(const [path,before] of files)writeFileSync(path,before)
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
  accountDispatch(process.env,commit)
  // Do not modify the checkout or share an output directory with any other
  // build. Even an interrupted build must leave device input sources clean.
  const tmp=process.env.RUNNER_TEMP
  if(!tmp || resolve(tmp)!==tmp)throw Error('An absolute job temporary directory is required')
  const cwd=resolve(tmp,'runnit-ios-account')
  mkdirSync(cwd,{mode:0o700})
  const archive=resolve(cwd,'source.tar')
  execFileSync('git',['archive','-o',archive,commit,'--','.',':!node_modules',':!dist'])
  execFileSync('tar',['-xf',archive,'-C',cwd])
  symlinkSync(resolve('node_modules'),resolve(cwd,'node_modules'),'dir')
  withAccountSimulator(cwd,()=>{
    execFileSync(process.execPath,['scripts/build-native-preview-web.mjs'],{cwd,stdio:'inherit'})
    const html=readFileSync(resolve(cwd,'dist/index.html'),'utf8')
    if(!html.includes(policy)||html.indexOf('Content-Security-Policy')>html.indexOf('<script'))
      throw Error('Missing offline simulator policy')
  })
}
