// The offline simulator and its browser checks use this source overlay.
// It is absent from regular builds and never uses an external Supabase service.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs, { constants, mkdirSync, readFileSync, symlinkSync } from 'node:fs'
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

// readFileSync advances the descriptor offset. Always overwrite from
// byte zero, including on rollback after a short or interrupted write.
function overwrite(fd,bytes) {
  for(let pos=0;pos<bytes.length;){
    const written=fs.writeSync(fd,bytes,pos,bytes.length-pos,pos)
    if(!written)throw Error('Incomplete account simulator write')
    pos+=written
  }
  fs.ftruncateSync(fd,bytes.length)
}

export function withAccountSimulator(root,build) {
  const files=[],errors=[]
  try{
    prepareSources(root,files)
    for(const file of files){
      file.changed=true
      overwrite(file.fd,Buffer.from(file.after))
    }
    build()
  }catch(error){
    errors.push(error)
  }finally{
    for(const {fd,changed,original} of files){
      if(changed){
        try{overwrite(fd,original)}catch(error){errors.push(error)}
      }
      try{fs.closeSync(fd)}catch(error){errors.push(error)}
    }
  }
  if(errors.length===1)throw errors[0]
  if(errors.length)throw new AggregateError(errors,'Account simulator cleanup failed')
}

function prepareSources(root,files) {
  function change(name,match,replacement) {
    // The parent directories belong to the private build tree. Never
    // follow a link at the source name or reopen it after validation.
    const fd=fs.openSync(resolve(root,name),constants.O_RDWR|constants.O_NOFOLLOW|constants.O_NONBLOCK)
    const file={fd,changed:false}
    files.push(file)
    const info=fs.fstatSync(fd)
    if(!info.isFile()||info.nlink!==1)throw Error('Expected regular source')
    file.original=readFileSync(fd)
    const before=file.original.toString('utf8')
    const fixture=name==='scripts/ios-offline-account.ts'
    if(fixture && createHash('sha256').update(file.original).digest('hex')!=='33a137c74924add136f3b4de389f33a89412f6cdb53e865d684d9e62f01973f1')
      throw Error('Unexpected account simulator source')
    if(before.split(match).length!==2 || (!fixture && before.includes('ios-offline-account')) ||
       before.includes('ios-account-run') || before.includes('ios-candidate-transport') || before.includes('Content-Security-Policy'))
      throw Error('Unexpected account simulator source')
    file.after=before.replace(match,replacement)
    return file
  }
  change('index.html','<head>','<head>\n    <meta http-equiv="Content-Security-Policy" content="'+policy+'">')
  const client=change('src/lib/supabaseClient.ts','global: { headers:', 'global: { fetch:offlineFetch, headers:')
  client.after+="\nimport { offlineFetch } from '../../scripts/ios-candidate-transport';\n"
  const entry=change('src/main.tsx',"import React from 'react'", "import { startAccountSmoke } from '../scripts/ios-account-run'\nimport React from 'react'")
  entry.after+='\nvoid startAccountSmoke().catch(()=>{})\n'
  // Only the disposable candidate can request the full public board. The
  // same fictional peer appears on Home. No account consent is inferred.
  const lookup="  if(pathname==='/rest/v1/rpc/list_beta_runnit_records' &&"
  const fixture=change('scripts/ios-offline-account.ts',lookup,`  if(signedIn && pathname==='/rest/v1/rpc/list_beta_runnit_records' &&
     [3,100].some(p_limit=>fields(body,{p_distance_m:60,p_metric:'times',p_limit}))){
    return Response.json([{rank_position:1,user_id:'10000000-0000-4000-8000-000000000954',
      username:'NeonRush',metric_value:8420,races_count:1,wins_count:1}]);
  }
`+lookup)
  // Only the candidate uses filtered lists. Preserve the unfiltered six-row
  // SDK probe so a hidden legacy row must still be readable by its owner.
  const active="'in.(50,60,100)'"
  // Replace only the pinned 951 history read in the disposable candidate.
  // Home and history omit acceleration. The profile still requests it.
  const base='id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps'
  const history="matches(query,{user_id,order,limit:'150',select:'"+base+",max_accel_mps2'})"
  if(fixture.after.split(history).length!==2)throw Error('Unexpected account history projection')
  const training=base+',motion_gaps,interrupted'
  const projections=JSON.stringify([training,training+',max_accel_mps2'])
  const recent="matches(query,{user_id,order,limit:'6',select:'id,user_id,created_at,target_distance_m,run_state,elapsed_ms,steps_count,observed_distance_m'})"
  fixture.after=fixture.after
    .replace("limit:'150',select:'duel_id","limit:'150','duels.target_distance_m':"+active+",select:'duel_id")
    .replace("limit:'200',select:'duel_id","limit:'200','duels.target_distance_m':"+active+",select:'duel_id")
    .replaceAll("metrics_json'})","metrics_json,duels!inner(target_distance_m)'})")
    .replace(history,projections+".some(select=>matches(query,{user_id,order,limit:'150',target_distance_m:"+active+",select}))")
    .replace("limit:'200',run_state:","limit:'200',target_distance_m:"+active+",run_state:")
    .replace(recent,recent+'||'+recent.replace("limit:'6'","limit:'6',target_distance_m:"+active))
  if(fixture.after.split(active).length!==6 || fixture.after.split('duels!inner(target_distance_m)').length!==3)
    throw Error('Unexpected candidate distance projections')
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
