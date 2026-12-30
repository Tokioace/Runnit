// node scripts/qa-account-upgrade-finish.mjs /tmp/web951 dist /tmp/upgrade-finish
// Two offline production web bundles, one origin and one browser storage area.
// Only 951 runs the matched 75 m event. Its real GPS pipeline creates the
// recovery payload. No recovery record is injected or modified by the test.
import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {resolve,sep} from 'node:path'
import {rehearseDeviceWeb} from './qa-device-web.mjs'
import {isInboxRPC,unavailableInbox} from './qa-inbox-unavailable.mjs'

const [previous,candidate,output]=process.argv.slice(2)
assert(previous && candidate && output,'Expected 951 dist, candidate dist and screenshot directory')
const oldRoot=resolve(previous)
const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const origin='http://127.0.0.1:4173'
const backend='https://runnit-preview.invalid'
const sessionKey='sb-runnit-preview-auth-token'
function account(n,display_name){
  const id='10000000-0000-4000-8000-00000000000'+n
  const session_id='40000000-0000-4000-8000-00000000000'+n
  const payload=Buffer.from(JSON.stringify({sub:id,session_id})).toString('base64url')
  return {access_token:'header.'+payload+'.sig',refresh_token:'fixture-'+n,
    expires_at:Math.floor(Date.now()/1000)+3600,user:{id,user_metadata:{display_name},aud:'authenticated',app_metadata:{provider:'email'}}}
}
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try {
  await checkRecovery(resolve(candidate),output,false)
  // Repeat with a fresh 951 race and the device startup check. No simulator
  // hooks, account request forms, sharing or real backend in this build.
  await rehearseDeviceWeb(async(root,endpoint)=>{
    assert.equal(endpoint,backend)
    await checkRecovery(root,resolve(output,'device'),true)
  },{account:false})
} finally { await browser.close() }

async function checkRecovery(newRoot,output,guarded){
  assert.notEqual(await readFile(resolve(oldRoot,'index.html'),'utf8'),
    await readFile(resolve(newRoot,'index.html'),'utf8'),'Pass distinct offline builds')
  await mkdir(output,{recursive:true})
  const owner=account(1,'AeroPilot'), peer=account(2,'NeonRush'), stranger=account(3,'NorthWing')
  const duel={id:'20000000-0000-4000-8000-000000000001',host_user_id:owner.user.id,challenger_user_id:peer.user.id,
    target_distance_m:75,status:'matched',host_ready:false,challenger_ready:true,start_at:null}
  const pendingKey='runnit:pending-finish:v1:'+owner.user.id
  const sprint60Key='runnit:pending-finish:v2:'+owner.user.id
  const activeKey='runnit:active-duel:v1:'+owner.user.id
  const writes=[], failures=[], results=[]
  const probes=[]
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
  await context.routeWebSocket('**/*',socket=>socket.close())
  let page
  const capture=async name=>page.screenshot({path:resolve(output,name+'.png'),animations:'disabled'})
  const storage=key=>page.evaluate(k=>localStorage.getItem(k),key)
  // Only install a synthetic login at the initial launch or an explicit
  // account switch. A normal update/restart must read the previous session.
  async function open(stage,session,path='/map',login=false){
    await page?.close()
    const old=stage==='951', root=old?oldRoot:newRoot
    const state={reads:0,rejected:false,exact:0,lists:0,allowReceipt:stage!=='guard'}
    page=await context.newPage()
    page.setDefaultTimeout(15000)
    page.on('pageerror',error=>failures.push(stage+': '+error.name))
    await page.addInitScript(legacy=>{
      let start
      window.gpsCalls=0
      const fix=()=>{
        if(legacy && document.querySelector('.race-arcade-live'))start??=performance.now()
        const m=start===undefined?0:(performance.now()-start)*8/1000
        return {timestamp:Date.now(),coords:{latitude:10+m/111195,longitude:0,accuracy:3,
          altitude:null,altitudeAccuracy:null,heading:null,speed:null}}
      }
      Object.defineProperty(navigator,'geolocation',{value:{
        getCurrentPosition(ok){window.gpsCalls++;setTimeout(()=>ok(fix()),0)},
        watchPosition(ok){window.gpsCalls++;return setInterval(()=>ok(fix()),500)},
        clearWatch(id){clearInterval(id)}
      }})
    },old)
    await page.route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url()), p=url.pathname, query=url.searchParams
      const unexpected=()=>{
        failures.push(stage+' '+req.method()+' '+p)
        console.error('Unexpected fixture request',stage,req.method(),p)
        return route.abort()
      }
      if(url.origin===origin){
        if(req.method()!=='GET' || p.startsWith('/api/'))return unexpected()
        if(p==='/qa-login')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixture</title>'})
        const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+p)
        if(!file.startsWith(root+sep))return unexpected()
        return route.fulfill({path:file}).catch(()=>route.abort())
      }
      // Third-party map tiles and geocoding never leave the browser.
      if(url.origin!==backend)return route.abort()
      if(req.headers().authorization!=='Bearer '+session.access_token)return unexpected()
      if(!old && isInboxRPC(p))return unavailableInbox(route,session,'summary',failures)
      if(p==='/rest/v1/rpc/runnit_sprint_capability'){
        const contract='runnit/sprint-60-v1'
        if(!guarded || old || probes.includes(stage) || req.method()!=='POST' || url.search ||
          req.postData()!=='{}' || req.headers().apikey!=='preview-not-a-real-key' ||
          req.headers()['x-client-info']!==contract)return unexpected()
        probes.push(stage)
        // The first launch cannot establish the new sprint contract. Recovery
        // of a pending 75 m receipt must work before and after the switch.
        return stage==='guard'
          ? route.fulfill({status:404,json:{code:'PGRST202',message:'Function not found'}})
          : route.fulfill({json:contract})
      }
      const mine=session===owner
      if(req.method()==='GET'){
        if(p==='/auth/v1/user')return route.fulfill({json:session.user})
        if(stage==='guard' && p==='/rest/v1/ghost_run_sessions' && query.get('user_id')==='eq.'+owner.user.id)
          return route.fulfill({json:[]})
        if(p==='/rest/v1/users')return route.fulfill({json:(mine?[owner,peer]:[stranger]).map(s=>({
          id:s.user.id,username:s.user.user_metadata.display_name,leaderboard_opt_in:false}))})
        if(p==='/rest/v1/duels'){
          if(query.has('id')){
            if(!mine || query.get('id')!=='eq.'+duel.id)return unexpected()
            if(query.get('select')?.split(',').includes('host_ready'))state.exact++
            return route.fulfill({json:[duel]})
          }
          if(query.get('status')==='eq.matched'){
            if(query.get('or')!=='(host_user_id.eq.'+session.user.id+',challenger_user_id.eq.'+session.user.id+')')return unexpected()
            state.lists++
            return route.fulfill({json:mine && duel.status==='matched'?[duel]:[]})
          }
          return route.fulfill({json:[]})
        }
      }
      if(req.method()!=='POST')return unexpected()
      if(['/rest/v1/rpc/get_duels_nearby','/rest/v1/rpc/get_top_ghost_runs'].includes(p))return route.fulfill({json:[]})
      if(p==='/rest/v1/rpc/duel_server_clock')return route.fulfill({json:Date.now()})
      const body=req.postDataJSON()
      if(!mine || body?.p_duel_id!==duel.id)return unexpected()
      if(p==='/rest/v1/rpc/get_duel_results'){
        if(old || !state.allowReceipt){
          // Keep the receipt offline through the first visible error. An
          // automatic refresh must not race the check for a false success.
          state.rejected=true
          return route.fulfill({status:503,json:{message:'fixture unavailable'}})
        }
        state.reads++
        return route.fulfill({json:results})
      }
      writes.push(p)
      if(!old || req.headers()['x-client-info']==='runnit/sprint-60-v1')return unexpected()
      if(p==='/rest/v1/rpc/ready_for_duel' && !duel.host_ready){
        duel.host_ready=true
        duel.start_at=new Date(Date.now()+10000).toISOString()
        return route.fulfill({json:duel})
      }
      if(p==='/rest/v1/rpc/submit_duel_result' && duel.start_at && !results.length){
        if(!Number.isSafeInteger(body.p_time_ms) || body.p_time_ms<=0 || Date.now()<Date.parse(duel.start_at) ||
          !Number.isFinite(body.p_distance_m) || body.p_distance_m<75)return unexpected()
        results.push({user_id:owner.user.id,username:owner.user.user_metadata.display_name,
          time_ms:body.p_time_ms,distance_m:body.p_distance_m})
        // Commit to the mock first, then break transport without a response.
        return route.abort('connectionreset')
      }
      return unexpected()
    })
    if(login){
      await page.goto(origin+'/qa-login')
      await page.evaluate(([key,value])=>{
        localStorage.setItem(key,JSON.stringify(value))
        localStorage.setItem('runnit:street:v1:'+JSON.stringify([value.user.id,'tour']),'done')
      },[sessionKey,session])
    }
    // Returning with a saved measurement checks only that race. The other
    // account and a clean start still discover matches scoped to the viewer.
    await Promise.all([
      path==='/map' && page.waitForResponse(response=>{
        const url=new URL(response.url())
        return url.origin===backend && url.pathname==='/rest/v1/duels' &&
          (stage==='return' ? url.searchParams.get('id')==='eq.'+duel.id :
            url.searchParams.get('status')==='eq.matched') && response.ok()
      }),
      page.goto(origin+path,{waitUntil:'domcontentloaded'})
    ])
    assert.equal(JSON.parse(await storage(sessionKey)).user.id,session.user.id)
    return state
  }

  await open('951',owner,'/map',true)
  const lobby=page.locator('.race-arcade-lobby')
  await lobby.getByText(/75 M/).first().waitFor()
  await lobby.getByRole('button',{name:/ICH BIN READY/i}).click()
  await page.locator('.race-arcade-countdown').waitFor()
  await page.locator('.race-arcade-live .race-arcade-live-distance').filter({hasText:/75 M/}).waitFor()
  await Promise.all([
    page.waitForEvent('requestfailed',{predicate:req=>req.url()===backend+'/rest/v1/rpc/submit_duel_result',timeout:30000}),
    capture('951-live'),
    page.locator('.race-arcade-finish').waitFor({timeout:30000})
  ])
  await page.locator('.race-arcade-error').first().waitFor()
  assert.equal(results.length,1,'951 finish must be committed with no acknowledgement')
  assert.equal(await storage(activeKey),duel.id)
  assert.equal(await storage(sprint60Key),null)
  const original=await storage(pendingKey)
  assert.doesNotMatch(original,/"(?:latitude|longitude|lat|lng|coords|trace|points|access_token|refresh_token)"\s*:/i)
  const pending=JSON.parse(original)
  assert.equal(pending.userId,owner.user.id)
  assert.equal(pending.duelId,duel.id)
  assert.equal(pending.targetDistanceM,75)
  assert.equal(pending.startedAt,Date.parse(duel.start_at))
  assert.equal(pending.timeMs,results[0].time_ms)
  assert.equal(pending.metrics.distanceM,results[0].distance_m)
  await capture('951-unconfirmed')
  console.log('951 submitted one finish and retained the unacknowledged measurement')

  // The first new launch uses the untouched login and pending finish.
  const guard=await open('guard',owner,'/ghost-run?mode=solo&distance=50')
  await page.getByRole('button',{name:/Sensoren freigeben/i}).click()
  await page.getByText(/Eine Zielzeit wartet auf Bestätigung/).first().waitFor()
  assert.equal(await page.evaluate(()=>window.gpsCalls),0)
  assert.equal(await storage(pendingKey),original)
  assert.equal(guard.lists,0)
  const resume=page.getByRole('link',{name:/Zum aktiven Duell/i})
  assert.equal(await resume.getAttribute('href'),'/map?view=list')
  assert.equal(await page.getByRole('button',{name:/Sensoren freigeben/i}).count(),0)
  assert.ok(await resume.evaluate(el=>{
    const r=el.getBoundingClientRect()
    return getComputedStyle(el).textAlign==='center' && r.height>=44 && r.top>=0 && r.bottom<=window.innerHeight &&
      el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
  }))
  await capture('upgrade-solo-blocked')
  assert.equal(guard.rejected,false)
  await resume.click()
  await page.waitForURL(origin+'/map?view=list')

  async function checkRecoveryLayout(finish){
    for(const [width,height] of [[320,568],[440,956],[390,844]]){
      await page.setViewportSize({width,height})
      await finish.evaluate(async panel=>{
        await document.fonts.ready
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
        const icon=panel.querySelector('.duel-recovery-icon').getBoundingClientRect()
        const title=panel.querySelector('h2').getBoundingClientRect()
        if(icon.width<44 || icon.bottom>title.top || panel.scrollWidth>panel.clientWidth+1)
          throw Error('Clipped recovery header at '+innerWidth)
        const buttons=[...panel.querySelectorAll('button')]
        if(!buttons.length || buttons.some(button=>{
          const r=button.getBoundingClientRect()
          return r.top<0 || r.bottom>innerHeight+1 ||
            !button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        }))throw Error('Unreachable recovery action at '+innerWidth)
      })
    }
  }
  async function restored(stage,login=false){
    const state=stage==='upgrade'?guard:await open(stage,owner,'/map',login)
    const finish=page.locator('.race-arcade-finish')
    if(stage==='upgrade'){
      await finish.getByRole('status').filter({hasText:/Abruf fehlgeschlagen/}).waitFor()
      assert.ok(state.rejected)
      assert.equal(state.reads,0)
      assert.equal(await storage(pendingKey),original)
      await finish.getByRole('heading',{name:'Duell prüfen',exact:true}).waitFor()
      await finish.getByText('Bestätigung offen',{exact:true}).waitFor()
      assert.equal(await finish.getByText('Deine Zeit ist gespeichert',{exact:true}).count(),0)
      assert.equal(await finish.locator('.race-arcade-result-retry').count(),0)
      await checkRecoveryLayout(finish)
      await capture('upgrade-unconfirmed')
      state.allowReceipt=true
      await page.evaluate(()=>window.dispatchEvent(new Event('online')))
    }
    await finish.getByText('Deine Zeit ist gespeichert',{exact:true}).waitFor()
    await finish.getByRole('heading',{name:'Im Ziel',exact:true}).waitFor()
    assert.ok(state.reads>0)
    assert.ok(state.exact>0)
    assert.equal(state.lists,0)
    assert.equal(await finish.getAttribute('data-verdict'),'recovery')
    assert.doesNotMatch(await finish.innerText(),/75\s*m|Archiv|Sieg!|Niederlage/i)
    assert.equal(await finish.locator('.race-arcade-result-retry,.st-result,.race-arcade-result-runner').count(),0)
    assert.equal(await page.locator('.race-arcade-countdown,.race-arcade-lobby,.race-arcade-live').count(),0)
    assert.equal(await storage(activeKey),duel.id)
    assert.equal(await storage(pendingKey),original)
    assert.equal(await storage(sprint60Key),null)
    if(stage==='return')await checkRecoveryLayout(finish)
    await capture(stage+'-confirmed')
    return finish
  }
  await restored('upgrade')
  console.log('Update kept the session, blocked Solo and verified the original race directly')
  const other=await open('other',stranger,'/map',true)
  await page.getByRole('button',{name:'LISTE',exact:true}).click()
  await page.locator('.runnit-arcade-map-empty').waitFor()
  assert.equal(other.reads,0)
  assert.equal(await page.locator('.race-arcade-finish,.race-arcade-lobby,.race-arcade-live').count(),0)
  assert.equal(await storage('runnit:pending-finish:v1:'+stranger.user.id),null)
  assert.equal(await storage('runnit:pending-finish:v2:'+stranger.user.id),null)
  assert.equal(await storage('runnit:active-duel:v1:'+stranger.user.id),null)
  assert.equal(await storage(pendingKey),original)
  assert.equal(await storage(activeKey),duel.id)

  const finish=await restored('return',true)
  results.push({user_id:peer.user.id,username:peer.user.user_metadata.display_name,
    time_ms:results[0].time_ms+1500,distance_m:75.1})
  // Both receipts can arrive before the match is marked complete.
  await finish.getByRole('heading',{name:'Ergebnis ausstehend',exact:true}).waitFor()
  await finish.getByText('Beide Zeiten gespeichert',{exact:true}).waitFor()
  assert.equal(await finish.getByRole('button',{name:/abbrechen/i}).count(),0)
  assert.equal(await storage(pendingKey),original)
  duel.status='completed'
  await finish.getByRole('heading',{name:'Duell abgeschlossen',exact:true}).waitFor()
  assert.equal(await finish.getAttribute('data-verdict'),'recovery')
  assert.doesNotMatch(await finish.innerText(),/75\s*m|Archiv|Sieg!|Niederlage/i)
  assert.equal(await finish.locator('section.account-replay,a[href*="distance=75"],.st-result,.st-split,.race-arcade-result-runner').count(),0)
  assert.equal(await finish.getByRole('button',{name:/Revanche|erneut speichern/i}).count(),0)
  await page.waitForFunction(key=>localStorage.getItem(key)===null,pendingKey)
  assert.equal(await storage(activeKey),duel.id)
  await checkRecoveryLayout(finish)
  await capture('upgrade-completed')
  await finish.getByRole('button',{name:/^ZUR KARTE/i}).click()
  await finish.waitFor({state:'hidden'})
  assert.equal(await storage(activeKey),null)

  const restart=await open('restart',owner)
  await page.getByRole('button',{name:'LISTE',exact:true}).click()
  await page.locator('.runnit-arcade-map-empty').waitFor()
  assert.equal(restart.reads,0)
  assert.equal(await page.locator('.race-arcade-finish').count(),0)
  assert.equal(await storage(activeKey),null)
  assert.equal(await storage(pendingKey),null)
  assert.equal(await storage(sprint60Key),null)
  assert.deepEqual(writes,['/rest/v1/rpc/ready_for_duel','/rest/v1/rpc/submit_duel_result'])
  assert.deepEqual(probes,guarded?['guard','other','return','restart']:[])
  assert.deepEqual(failures,[])
  await context.close()
  if(guarded)console.log('951 recovery with four session-scoped sprint checks, first unavailable, then confirmed')
  console.log('951 → candidate: one 75 m finish, lost response, solo guard, authenticated recovery, account isolation, completion and restart passed')
}
