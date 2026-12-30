// Final browser-only leg of the 951 upgrade. Same storage and vault, new login,
// regular offline entry. There is no simulator account overlay in this build.
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {getOfflineSession,offlineFetch,assertOfflineAccount} from './ios-offline-account.ts'
import {candidateHistory} from './ios-candidate-transport.ts'
import {settleStudioImages} from './qa-studio-images.mjs'
import {isInboxRPC,unavailableInbox} from './qa-inbox-unavailable.mjs'

const backend='https://runnit-preview.invalid'
const owner='00000000-0000-4000-8000-000000000953'
const email='aeropilot@example.invalid'
const password='Only-Fixture-42'
const publicKey='preview-not-a-real-key'
const claims=token=>JSON.parse(Buffer.from(token.split('.')[1],'base64url'))
const field=name=>'runnit:street:v1:'+JSON.stringify([owner,name])

// A copy of the expected hostname anywhere in the bundle does not prove
// that the SDK was configured for that endpoint.
export function checkRegularEntry(bundle){
  const configured=[...bundle.matchAll(/VITE_SUPABASE_URL:(["'`])([^"'`]+)\1/g)]
  assert.ok(configured.length===1&&configured[0][2]===backend,'Expected exactly one offline preview endpoint')
  assert.ok(!bundle.includes('runnit-ios-offline-account-v1'),'Simulator transport in regular entry')
}

function checkHistoryRead(req,url,duels=false){
  const q=url.searchParams
  assert.equal(req.method(),'GET')
  assert.equal(q.get('user_id'),'eq.'+owner)
  assert.equal(q.get('order'),duels?'created_at.desc,duel_id.desc':'created_at.desc,id.desc')
  assert.equal(q.get('limit'),'150')
  assert.equal(q.size,5)
  assert.equal(q.get(duels?'duels.target_distance_m':'target_distance_m'),'in.(50,60,100)')
  if(duels){
    assert.equal(q.get('select'),'duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json,duels!inner(target_distance_m)')
    return
  }
  const training='id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted'
  const select=q.get('select')
  assert.ok(select===training || select===training+',max_accel_mps2')
  return select.split(',')
}

function trainingRows(req,url,runs){
  const columns=checkHistoryRead(req,url)
  return runs.map(row=>Object.fromEntries(columns.map(name=>[name,row[name]])))
}

// Separate from the simulator transport. Advance only the new WebView clock,
// never edit the initial SDK session. A refresh preserves the login identity.
function afterPause(original,runs,rejected,outages){
  const prior=JSON.parse(original)
  const {iss,sub,session_id,exp}=claims(prior.access_token)
  assert.ok(iss==='runnit-ios-offline-account-v1' && sub===owner && prior.user.id===owner &&
    session_id && prior.refresh_token===iss+'-'+session_id && Number.isSafeInteger(exp) && exp===prior.expires_at)
  const iat=exp+60
  const encode=data=>Buffer.from(JSON.stringify(data)).toString('base64url')
  const next={user:prior.user,token_type:'bearer',expires_at:iat+1200,expires_in:1200,
    refresh_token:'synthetic-rotated-'+session_id,
    access_token:[encode({typ:'JWT',alg:'none'}),encode({...claims(prior.access_token),iat,exp:iat+1200}),
      encode(['synthetic-rotated',iat])].join('.')}
  let refreshes=0,profiles=0,duels=0,interruptions=0
  let loggedOut=false,guestBoard=false
  function respond(req){
    const url=new URL(req.url()),h=req.headers()
    assert.ok(url.origin===backend && h.apikey===publicKey)
    if(loggedOut){
      // Missing session redirects to Home. Its public podium may load once,
      // with the anonymous key only and no account-specific arguments.
      assert.ok(!guestBoard && req.method()==='POST' &&
        url.href===backend+'/rest/v1/rpc/list_beta_runnit_records' &&
        h.authorization==='Bearer '+publicKey && h['x-client-info']==='runnit/sprint-60-v1')
      assert.deepEqual(req.postDataJSON(),{p_metric:'times',p_distance_m:100,p_limit:3})
      guestBoard=true
      return {json:[]}
    }
    if(url.pathname==='/auth/v1/token'){
      assert.ok(req.method()==='POST' && url.search==='?grant_type=refresh_token' &&
        h.authorization==='Bearer '+publicKey)
      const body=req.postDataJSON()
      assert.ok(Object.keys(body).length===1 && body.refresh_token===prior.refresh_token)
      assert.equal(refreshes,0)
      if(interruptions<outages.length)return outages[interruptions++]
      refreshes++
      if(rejected)return {status:400,json:{code:'refresh_token_not_found',message:'Invalid Refresh Token'}}
      return {json:next}
    }
    assert.ok(!rejected && refreshes===1 && h.authorization==='Bearer '+next.access_token &&
      h['x-client-info']==='runnit/sprint-60-v1')
    // The global inbox validates the restored identity before reading counts.
    if(url.href===backend+'/auth/v1/user'){
      assert.equal(req.method(),'GET')
      return {json:next.user}
    }
    if(url.pathname==='/rest/v1/duel_results'){
      checkHistoryRead(req,url,true)
      duels++
      return {json:[]}
    }
    assert.equal(url.pathname,'/rest/v1/ghost_run_sessions')
    const json=trainingRows(req,url,runs)
    profiles++
    return {json}
  }
  function stored(raw){
    const value=JSON.parse(raw??'null')
    return !rejected && refreshes===1 && value?.access_token===next.access_token &&
      value.refresh_token===next.refresh_token && value.expires_at===next.expires_at && value.user?.id===owner
  }
  return {respond,stored,clock:new Date(iat*1000),counts:()=>({refreshes,profiles,duels,interruptions}),
    inboxSession:()=>!loggedOut && !rejected && refreshes===1 ? next : undefined,
    endSession(){
      assert.ok(!loggedOut && !rejected && refreshes===1 && profiles>0)
      loggedOut=true
    },
    guestBoardRead:()=>guestBoard,
    canRemove:()=>rejected && refreshes===1}
}

// Use the original synthetic owner's archived row. The additional cloud
// record and the faster on-device Ghost deliberately have different times.
export async function reloginAccount(original){
  const next=getOfflineSession()
  const fresh=claims(next.access_token)
  const previous=JSON.parse(original)
  assert.equal(fresh.sub,owner)
  assert.equal(previous.user.id,owner)
  assert.notEqual(fresh.session_id,claims(previous.access_token).session_id)
  const user={...previous.user,email}
  const session={...next,user,token_type:'bearer',expires_in:fresh.exp-fresh.iat,expires_at:fresh.exp}
  const headers={apikey:publicKey,authorization:'Bearer '+next.access_token}
  const query=new URLSearchParams({select:'id,user_id,created_at,target_distance_m,run_state,elapsed_ms,steps_count,observed_distance_m',
    user_id:'eq.'+owner,order:'created_at.desc,id.desc',limit:'6'})
  const result=await offlineFetch(backend+'/rest/v1/ghost_run_sessions?'+query,{headers})
  const [history]=await result.json()
  assert.deepEqual([history.user_id,history.target_distance_m,history.elapsed_ms],[owner,75,12340])
  const motion={motion_permission:'granted',motion_samples:300,motion_gaps:0,interrupted:false,max_speed_mps:8,max_accel_mps2:2}
  const runs=candidateHistory({...history,...motion})
  let login=false,profiles=0,consents=0,goals=0
  async function respond(req){
    const url=new URL(req.url()),path=url.pathname
    assert.equal(url.origin,backend)
    const h=req.headers()
    assert.ok(h.apikey===headers.apikey)
    if(path==='/auth/v1/token'){
      const body=req.postDataJSON()
      assert.ok(!login && req.method()==='POST' && url.search==='?grant_type=password' &&
        body.email===email && body.password===password)
      login=true
      return {json:session}
    }
    assert.ok(login && h.authorization===headers.authorization)
    if(path.startsWith('/rest/v1/'))assert.equal(h['x-client-info'],'runnit/sprint-60-v1')
    if(path==='/rest/v1/runner_stats_preferences'){
      const q=url.searchParams
      assert.equal(req.method(),'GET')
      assert.equal(q.size,2)
      assert.equal(q.get('user_id'),'eq.'+owner)
      assert.equal(q.get('select'),'user_id,weekly_distance_goal_m')
      goals++
      return {json:[{user_id:owner,weekly_distance_goal_m:3000}]}
    }
    if(path==='/rest/v1/duel_results'){
      checkHistoryRead(req,url,true)
      return {json:[]}
    }
    if(path==='/rest/v1/ghost_run_sessions'){
      const json=trainingRows(req,url,runs)
      profiles++
      return {json}
    }
    const reply=await offlineFetch(req.url(),{method:req.method(),headers:h,body:req.postData()})
    if(path==='/rest/v1/users'&&reply.ok)consents++
    return {status:reply.status,contentType:'application/json',body:await reply.text()}
  }
  return {respond,stored:raw=>JSON.parse(raw??'null')?.access_token===next.access_token,
    inboxSession:()=>login ? session : undefined,
    afterPause:(rejected,outages=[])=>afterPause(original,runs,rejected,outages),
    counts:()=>({profiles,consents,goals})}
}

async function checkActiveOnly(scope){
  assert.doesNotMatch(await scope.textContent(),/75\s*m|12,34|Archiv/i)
  assert.equal(await scope.locator('a[href*="distance=75"]').count(),0)
}

async function checkHistoryAndStats(page,origin,account,capture){
  const before=account.counts()
  await page.locator('.st-last a').click()
  await page.waitForURL(origin+'/stats?history=1')
  const ledger=page.locator('.account-history')
  const result=ledger.locator('.st-result')
  assert.equal(await result.locator('.st-verdict b').textContent(),'8,12 s')
  assert.match(await result.locator('header small').textContent(),/60 m · Gespeichert/)
  assert.equal(await result.getByRole('link',{name:'Nochmal'}).getAttribute('href'),'/races?mode=solo&distance=60')
  await checkActiveOnly(ledger)
  const rows=ledger.locator('.st-ledger .st-row')
  assert.equal(await rows.count(),1)
  assert.match(await rows.textContent(),/60 m.*8,12 s/)
  assert.equal(await rows.getAttribute('aria-pressed'),'true')
  assert.deepEqual(await result.locator('.st-verdict').evaluate(el=>{
    const style=getComputedStyle(el)
    return [style.animationName,style.opacity,style.transform]
  }),['none','1','none'])
  await capture('history-60')
  const history=account.counts()
  assert.ok(history.profiles>before.profiles)
  await ledger.getByRole('button',{name:'Zurück zum Verlauf'}).click()
  await result.waitFor({state:'detached'})
  await ledger.getByRole('link',{name:'Statistik und Wochenziel'}).click()
  await page.waitForURL(origin+'/stats?view=week')
  const stats=page.locator('.account-week')
  const records=stats.locator('section[aria-labelledby=stats-records]')
  await records.getByRole('button',{name:'Training',pressed:true}).waitFor()
  // The saved goal arrives independently of the history and its initial value is 1 km.
  await stats.locator('#stats-goal-select option[value="3000"]:checked').waitFor({state:'attached'})
  assert.ok(account.counts().goals>history.goals && account.counts().profiles>history.profiles)
  assert.equal(await stats.locator('[role=alert]').count(),0)
  assert.deepEqual(await records.locator('.week-metrics span').allTextContents(),['50 m','60 m','100 m'])
  assert.deepEqual(await records.locator('.week-metrics strong').allTextContents(),['—','00:08,12','—'])
  await checkActiveOnly(stats)
  await records.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
  const training=stats.locator('section[aria-labelledby=stats-duel] .week-metrics').last()
  assert.deepEqual(await training.locator('span').allTextContents(),['Läufe','Tage','Strecke'])
  assert.deepEqual(await training.locator('strong').allTextContents(),['1','1','0,06 km'])
  await capture('records')
  await training.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
  await capture('training-days')
  await records.getByRole('button',{name:'1v1'}).click()
  await records.getByRole('button',{name:'1v1',pressed:true}).waitFor()
  assert.deepEqual(await records.locator('.week-metrics strong').allTextContents(),['—','—','—'])
  await checkActiveOnly(stats)
}

async function regularPage({ctx,root,vault,key,origin,serve,account,failures,lateBridge=false}){
  const page=await ctx.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror',()=>failures.push('page'))
  await page.routeWebSocket('**/*',ws=>{failures.push('socket');ws.close()})
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(url.origin===origin)return serve(root,route,()=>failures.push('unexpected local request'))
    if(isInboxRPC(url.pathname)){
      const headers=route.request().headers()
      if(headers.apikey!==publicKey || headers['x-client-info']!=='runnit/sprint-60-v1'){
        failures.push('unexpected inbox client')
        return route.abort()
      }
      return unavailableInbox(route,account.inboxSession(),'summary',failures)
    }
    let reply
    try{reply=await account.respond(route.request())}
    catch{failures.push('unexpected API request');return route.abort()}
    return route.fulfill(reply)
  })
  await page.exposeFunction('qaReloginVault',(plugin,method,options)=>{
    if(plugin==='RunnitSensorProbe'&&method==='previewPing')return {ready:false}
    if(plugin==='RunnitSessionVault'){
      if(method==='readSession'&&[key,key+'-code-verifier'].includes(options.key))
        return {value:vault.get(options.key)??null}
      if(method==='writeSession'&&options.key===key&&account.stored(options.value)){
        vault.set(key,options.value)
        return {}
      }
      if(method==='removeSession' && account.canRemove?.() &&
          [key,key+'-code-verifier',key+'-user'].includes(options.key)){
        vault.delete(options.key)
        return {}
      }
    }
    failures.push('unexpected bridge request')
    throw Error('Unexpected relogin bridge operation')
  })
  await page.addInitScript(delay=>{
    const request=window.fetch.bind(window)
    window.fetch=(url,options)=>url==='capacitor://localhost/runnit-ios-build.json'
      ? Promise.resolve(new Response(null,{status:404})):request(url,options)
    window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>'ios',
      isPluginAvailable:name=>['RunnitHaptics','RunnitSessionVault'].includes(name)}
    if(!delay)window.Capacitor.nativePromise=window.qaReloginVault
  },lateBridge)
  await page.setViewportSize({width:390,height:844})
  return page
}

export async function checkTimes(page){
  await page.locator('.st-identity h1').filter({hasText:'AeroPilot'}).waitFor()
  await page.locator('.st-last a').first().waitFor()
  assert.equal(await page.locator('.st-records dt').first().textContent(),'Bestzeit · 60 m')
  assert.equal(await page.locator('.st-records dd').first().textContent(),'8,12 s')
  assert.deepEqual(await page.locator('.st-last a strong').allTextContents(),['8,12 s'])
  assert.match(await page.locator('.st-last a').textContent(),/60 m.*Training/)
  await checkActiveOnly(page.locator('[data-profile=member]'))
}

// Simulate a cached WebView, a transient read failure and a missed sign-out. Hold only
// the synthetic vault read, never the network or a real Keychain item.
async function checkCachedProfile(page,vault,key,out,account,origin){
  const member=page.locator('[data-profile=member]')
  for(const state of ['same','unavailable','timeout','signed-out']){
    const signedOut=state==='signed-out'
    await member.waitFor()
    const prior=await member.elementHandle()
    await page.evaluate(mode=>{
      // Like the regional search dialog, this element lives outside #root.
      const probe=document.createElement('div')
      probe.setAttribute('role','dialog')
      probe.id='qa-region-portal'
      document.body.append(probe)
      const bridge=window.Capacitor
      const call=bridge.nativePromise
      const hold=new Promise(resolve=>{window.qaReleaseVault=resolve})
      window.qaVaultPending=false
      window.qaLateVaultReply=false
      bridge.nativePromise=async(plugin,method,options)=>{
        if(plugin==='RunnitSessionVault'&&method==='readSession'){
          bridge.nativePromise=call
          window.qaVaultPending=true
          await hold
          if(mode==='unavailable')throw Error('Synthetic vault unavailable')
          if(mode==='timeout'){
            window.qaLateVaultReply=true
            return {value:null}
          }
        }
        return call(plugin,method,options)
      }
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
    },state)
    assert.equal(await page.locator('#root').evaluate(node=>getComputedStyle(node).opacity),'0')
    const portal=page.locator('#qa-region-portal')
    assert.equal(await portal.evaluate(node=>getComputedStyle(node).opacity),'0')
    if(signedOut){
      assert.ok(vault.delete(key))
      account.endSession()
    }
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})))
    try{
      await page.waitForFunction(()=>window.qaVaultPending)
      const shield=page.getByRole('dialog',{name:'Anmeldung prüfen'})
      await shield.waitFor()
      assert.ok(await shield.evaluate(node=>node.matches(':modal')))
      await page.keyboard.press('Escape')
      assert.equal(await page.locator('#root').evaluate(node=>getComputedStyle(node).opacity),'0')
      assert.ok(await shield.isVisible())
      if(signedOut)await page.screenshot({path:resolve(out,'account-session-check.png'),animations:'disabled'})
    }finally{
      // The timeout case holds the bridge response past a successful
      // retry. A deadline on the UI alone would leave the SDK lock held.
      if(state!=='timeout')await page.evaluate(()=>window.qaReleaseVault())
    }
    await page.waitForFunction(()=>getComputedStyle(document.getElementById('root')).opacity==='1')
    assert.equal(await portal.evaluate(node=>getComputedStyle(node).opacity),'1')
    await portal.evaluate(node=>node.remove())
    if(signedOut){
      assert.equal(await member.count(),0)
      assert.equal(await page.locator('.st-last').count(),0)
      assert.doesNotMatch(await page.locator('#root').innerText(),/AeroPilot|12,34 s|8,12 s/)
      assert.ok(!vault.has(key))
      await page.waitForURL(origin+'/home')
      await page.locator('.sr-welcome h1').filter({hasText:'GAST'}).waitFor()
      await page.locator('.sr-board-body p').filter({hasText:'Noch keine öffentliche 1v1-Zeit.'}).waitFor()
      assert.ok(account.guestBoardRead())
      await page.screenshot({path:resolve(out,'account-after-logout.png'),animations:'disabled'})
    }else if(state==='unavailable'||state==='timeout'){
      const retry=page.getByRole('button',{name:'Erneut versuchen',exact:true})
      await retry.waitFor()
      assert.equal(page.url(),origin+'/profile')
      assert.equal(await page.locator('[data-profile],.st-last').count(),0)
      assert.doesNotMatch(await page.locator('#root').innerText(),/AeroPilot|12,34 s|8,12 s/)
      assert.equal(await page.getByRole('link',{name:'Zur Anmeldung'}).getAttribute('href'),'/login?next=%2Fprofile')
      assert.ok(account.stored(vault.get(key)))
      if(state==='unavailable')await page.screenshot({path:resolve(out,'account-vault-unavailable.png'),animations:'disabled'})
      await retry.click()
      await checkTimes(page)
      if(state==='timeout'){
        assert.equal(await page.evaluate(()=>window.qaLateVaultReply),false)
        await page.evaluate(()=>window.qaReleaseVault())
        await page.waitForFunction(()=>window.qaLateVaultReply)
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
        await checkTimes(page)
        assert.equal(account.counts().refreshes,1)
        await page.screenshot({path:resolve(out,'account-vault-recovered.png'),animations:'disabled'})
        console.log('Late empty vault reply ignored after retry, 951 profile and 60 m history restored')
      }
      assert.equal(page.url(),origin+'/profile')
      assert.ok(account.stored(vault.get(key)))
    }else{
      assert.ok(await prior.evaluate(node=>node.isConnected))
      await checkTimes(page)
    }
    await prior.dispose()
  }
  console.log('Cached profile retained, recovered after a vault retry and cleared after missed sign-out')
}

async function checkPause({browser,root,out,pausedVault,key,proof,origin,serve,account,rejected}){
  const vault=new Map(pausedVault),failures=[]
  const ctx=await browser.newContext({serviceWorkers:'block'})
  try{
    await ctx.clock.setFixedTime(account.clock)
    for(let start=0;start<2;start++){
      const before=account.counts()
      const lateBridge=start===1&&!rejected
      const page=await regularPage({ctx,root,vault,key,origin,serve,account,failures,lateBridge})
      // The old WebView transport can hang after dispatch and deliver a
      // rejection after Auth has already rotated the same login. Hold only
      // the first refresh, without recording credentials or session data.
      const stall=start===0&&!rejected
      if(stall)await page.addInitScript(endpoint=>{
        const request=window.fetch.bind(window)
        window.fetch=(url,options)=>{
          const address=url instanceof Request?url.url:String(url)
          if(address!==endpoint||window.qaLateRefresh)return request(url,options)
          return new Promise(resolve=>{
            options.signal.addEventListener('abort',()=>{window.qaRefreshAborted=true},{once:true})
            window.qaLateRefresh=()=>resolve(Response.json({code:'refresh_token_not_found'},{status:400}))
          })
        }
      },backend+'/auth/v1/token?grant_type=refresh_token')
      if(rejected)await page.addInitScript(()=>{
        window.qaMemberShown=false
        new MutationObserver(records=>{
          for(const record of records)for(const node of record.addedNodes){
            const member='[data-profile="member"],.st-last'
            if(node.matches?.(member)||node.querySelector?.(member))window.qaMemberShown=true
          }
        }).observe(document,{childList:true,subtree:true})
      })
      await page.goto(origin+'/profile')
      if(stall){
        await page.waitForFunction(()=>typeof window.qaLateRefresh==='function')
        assert.ok(vault.get(key)===pausedVault.get(key))
        assert.deepEqual(account.counts(),before)
        await page.waitForFunction(()=>window.qaRefreshAborted)
      }
      if(lateBridge){
        const retry=page.getByRole('button',{name:'Erneut versuchen',exact:true})
        await retry.waitFor()
        assert.equal(page.url(),origin+'/profile')
        assert.equal(await page.locator('[data-profile],.st-last').count(),0)
        assert.doesNotMatch(await page.locator('#root').innerText(),/AeroPilot|12,34 s|8,12 s/)
        assert.equal(await page.getByRole('link',{name:'Zur Anmeldung'}).count(),0)
        const guard=page.getByRole('alert',{name:'Anmeldung pausiert'})
        await guard.waitFor()
        await page.screenshot({path:resolve(out,'account-late-bridge.png'),animations:'disabled'})
        await page.setViewportSize({width:320,height:568})
        await page.screenshot({path:resolve(out,'account-paused-compact.png'),animations:'disabled'})
        await page.setViewportSize({width:390,height:844})
        await retry.click()
        await guard.getByText('Wenn du zur App zurückkehrst',{exact:false}).waitFor()
        assert.deepEqual(account.counts(),before)
        assert.ok(account.stored(vault.get(key)))
        // A registered plugin is not proof of an unlocked, readable Keychain.
        await page.evaluate(k=>{
          window.qaReadAttempts=[]
          window.Capacitor.nativePromise=async(plugin,method,options)=>{
            if(plugin!=='RunnitSessionVault')return window.qaReloginVault(plugin,method,options)
            window.qaReadAttempts.push(method)
            if(method!=='readSession'||options.key!==k)throw Error('Unexpected vault access')
            if(window.qaReadAttempts.length===1)throw Error('Synthetic device lock')
            return {value:'{"user":{}}'}
          }
        },key)
        for(const count of [1,2]){
          await retry.click()
          await page.waitForFunction(n=>window.qaReadAttempts.length>=n,count)
          await guard.waitFor()
          assert.deepEqual(await page.evaluate(()=>window.qaReadAttempts),Array(count).fill('readSession'))
          assert.deepEqual(account.counts(),before)
          assert.ok(account.stored(vault.get(key)))
          assert.equal(await page.locator('[data-profile],.st-last').count(),0)
          assert.equal(await page.getByRole('link',{name:'Zur Anmeldung'}).count(),0)
        }
        // A network change or keyboard focus must not probe the vault.
        // Return from the background with the original login readable again.
        await page.evaluate(()=>{
          window.dispatchEvent(new Event('online'))
          window.dispatchEvent(new Event('focus'))
          window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
          window.dispatchEvent(new Event('focus'))
        })
        assert.deepEqual(await page.evaluate(()=>window.qaReadAttempts),['readSession','readSession'])
        assert.deepEqual(account.counts(),before)
        await page.evaluate(()=>{
          window.Capacitor.nativePromise=window.qaReloginVault
          window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
        })
      }
      if(rejected){
        await page.locator('[data-profile=guest] .st-identity h1').filter({hasText:'Gast'}).waitFor()
        assert.equal(await page.evaluate(()=>window.qaMemberShown),false)
        assert.ok(!vault.has(key))
        assert.deepEqual(account.counts(),{refreshes:1,profiles:0,duels:0,interruptions:0})
      }else{
        await checkTimes(page)
        if(stall){
          const recovered=vault.get(key)
          assert.ok(account.stored(recovered))
          await page.evaluate(async()=>{
            window.qaLateRefresh()
            await new Promise(resolve=>setTimeout(resolve,0))
          })
          await checkTimes(page)
          assert.ok(vault.get(key)===recovered)
          console.log('Stalled 951 refresh expired, late rejection ignored, profile and run times preserved')
        }
        if(lateBridge){
          await page.screenshot({path:resolve(out,'account-reopened.png'),animations:'disabled'})
          console.log('Cold start resumed from the protected vault without a tap or a second sign-in')
        }
        assert.ok(account.stored(vault.get(key)))
        const reads=account.counts()
        assert.ok(reads.interruptions===2 && reads.refreshes===1 && reads.profiles>before.profiles && reads.duels>before.duels)
      }
      assert.equal(page.url(),origin+'/profile')
      assert.ok(await page.evaluate(k=>localStorage.getItem(k)===null&&sessionStorage.getItem(k)===null,key))
      assert.ok(vault.get(proof)===pausedVault.get(proof))
      if(start===1&&!rejected){
        await checkCachedProfile(page,vault,key,out,account,origin)
        assert.ok(vault.get(proof)===pausedVault.get(proof))
      }
      await page.close()
    }
  }finally{await ctx.close()}
  assert.deepEqual(failures,[])
}

export async function checkRelogin({ctx,root,out,vault,pausedVault,key,proof,original,ghostKey,savedGhost,origin,serve}){
  const html=await readFile(resolve(root,'index.html'),'utf8')
  const entry=html.match(/<script type="module"[^>]+src="(\/assets\/[\w.-]+\.js)"/)?.[1]
  assert.ok(entry&&!html.includes('Content-Security-Policy'))
  const bundle=await readFile(resolve(root,'.'+entry),'utf8')
  checkRegularEntry(bundle)
  const account=await reloginAccount(original)
  const legacy=vault.get(proof)
  assert.ok(pausedVault.get(key)===original && pausedVault.get(proof)===legacy)
  for(const rejected of [false,true]){
    await checkPause({browser:ctx.browser(),root,out,pausedVault,key,proof,origin,serve,
      account:account.afterPause(rejected,rejected?[]:[
        {status:500,json:{message:'Temporary outage'}},
        {status:403,contentType:'text/html',body:'<html>Gateway unavailable</html>'},
      ]),rejected})
    if(!rejected)console.log('951 refresh recovered after HTTP 500 and gateway HTML 403, same profile and 60 m history after restart')
  }
  const failures=[]
  const page=await regularPage({ctx,root,vault,key,origin,serve,account,failures})
  const local=k=>page.evaluate(k=>localStorage.getItem(k),k)
  await page.goto(origin+'/login?next=%2Fprofile')
  await page.locator('#account-email').waitFor()
  assert.ok(!vault.has(key))
  const priorLook=await local(field('runner'))
  assert.equal(JSON.parse(priorLook).model,1)
  assert.equal(await local(field('pulse')),'off')
  assert.equal(await local(ghostKey),savedGhost)
  await page.locator('#account-email').fill(email)
  await page.locator('#account-password').fill(password)
  await page.getByRole('button',{name:'Anmelden',exact:true}).click()
  await page.waitForURL(origin+'/profile')
  async function checkProfile(){
    await checkTimes(page)
    assert.equal(await local(field('runner')),priorLook)
    assert.ok(await page.evaluate(k=>{
      const stored=JSON.parse(localStorage.getItem(k))
      return !!stored?.body&&document.querySelector('.st-plinth svg[data-view=body] image')?.href.baseVal===stored.body
    },field('runnerArt')))
    assert.ok(account.stored(vault.get(key)))
    assert.ok(await page.evaluate(k=>localStorage.getItem(k)===null&&sessionStorage.getItem(k)===null,key))
  }
  await checkProfile()
  const first=account.counts().profiles
  assert.ok(first>0)
  await page.reload()
  await checkProfile()
  assert.ok(account.counts().profiles>first)
  await page.evaluate(settleStudioImages)
  const cdp=await ctx.newCDPSession(page)
  const capture=async name=>{
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality:86})
    await writeFile(resolve(out,'../account-'+name+'.webp'),Buffer.from(data,'base64'))
  }
  try{
    await capture('relogin')
    await checkHistoryAndStats(page,origin,account,capture)
  }finally{await cdp.detach()}
  await page.goto(origin+'/settings')
  const haptics=page.getByRole('checkbox',{name:'Haptik · Reaktion & Ziel'})
  await haptics.waitFor()
  assert.equal(await haptics.isChecked(),false)
  const reads=account.counts().consents
  await page.goto(origin+'/profile?classic=1&privacy=ranking&distance=60')
  await page.locator('.ranking-consent [role=status]').filter({hasText:'Privat'}).waitFor()
  assert.ok(account.counts().consents>reads)
  assert.equal(await page.locator('.ranking-consent input[type=checkbox]').isChecked(),false)
  await page.goto(origin+'/races?distance=60&mode=ghost')
  assert.equal(await page.locator('#ghost-summary b').textContent(),'8,00 s')
  assert.equal(await local(ghostKey),savedGhost)
  assert.ok(vault.get(proof)===legacy&&account.stored(vault.get(key)))
  assertOfflineAccount()
  await page.close()
  assert.deepEqual(failures,[])
  console.log('951 account re-login, restored 60 m best, local Ghost, hidden legacy finish, weekly stats, kit, haptics and ranking privacy ok')
}
