// node scripts/qa-account-realtime.mjs dist /tmp/account-realtime
// Regular entry and SDK. Playwright answers every HTTP and Phoenix frame locally.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'
import { createDistrict } from './street-qa-district.mjs'
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'

const { chromium }=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const [dist,output]=process.argv.slice(2)
assert.ok(dist&&output,'Expected offline preview dist and screenshot directory')
await mkdir(output,{recursive:true})
const root=resolve(dist)
const origin='http://127.0.0.1:4173'
const backend='https://runnit-preview.invalid'
const coords={latitude:48.761,longitude:10.237,accuracy:3,altitude:null,altitudeAccuracy:null,heading:null,speed:null}
const district=createDistrict(origin,coords)
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0')
const viewer=id(1),peer=id(2)
const claims=Buffer.from(JSON.stringify({sub:viewer,session_id:id(3)})).toString('base64url')
const session={
  access_token:'header.'+claims+'.sig',refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,
  user:{id:viewer,user_metadata:{display_name:'AeroPilot'},app_metadata:{provider:'email'},aud:'authenticated'}
}
const duel={id:id(4),status:'matched',host_user_id:peer,challenger_user_id:viewer,
  target_distance_m:60,host_ready:false,challenger_ready:false,start_at:null}
const topic='realtime:duels-realtime'
const changes={event:'*',schema:'public',table:'duels'}
const errors=[],reads=[],joins=[]
let confirmedFinish
let opponentMs,resultsOffline=false,failedReads=0
const holdResults=Promise.withResolvers(),holdRepeat=Promise.withResolvers()
const tie=process.env.STREET_QA_DUEL_TIE==='1'
const admission=Promise.withResolvers(),terminal=Promise.withResolvers(),manual=Promise.withResolvers()
const manualClock=Promise.withResolvers()
const manualStorage=Promise.withResolvers()
// No Realtime INSERT announces this offer. Headerless subscriptions
// cannot see an open 60 m row, even on a fully connected client.
const silentOffer={id:id(10),host_user_id:peer,status:'open',target_distance_m:60,
  location:{type:'Point',coordinates:[coords.longitude,coords.latitude+.001]},
  expires_at:new Date(Date.now()+3600000).toISOString()}
let silentReads=0
let phase='initial'
let abortWrites=0
const restoredAbort=Promise.withResolvers()

// No connectToServer. Delay the second join acknowledgement so the test can
// distinguish a re-subscription from a socket merely opening.
function intercept(socket){
  const url=new URL(socket.url())
  if(url.origin!=='wss://runnit-preview.invalid'||url.pathname!=='/realtime/v1/websocket'||
     url.searchParams.get('vsn')!=='1.0.0'){
    errors.push('Unexpected WebSocket endpoint')
    return socket.close()
  }
  socket.onMessage(raw=>{
    try{
      const frame=JSON.parse(raw.toString())
      const {event,ref,join_ref,payload}=frame
      const reply=response=>socket.send(JSON.stringify({event:'phx_reply',topic:frame.topic,ref,join_ref,
        payload:{status:'ok',response}}))
      if(event==='heartbeat'&&frame.topic==='phoenix')return reply({})
      assert.equal(frame.topic,topic)
      if(event==='phx_leave')return reply({})
      if(event==='access_token'||payload.access_token)assert.ok(payload.access_token===session.access_token)
      if(event==='access_token')return reply({})
      assert.equal(event,'phx_join')
      assert.deepEqual(payload.config.postgres_changes,[changes])
      const binding=101+joins.length
      const acknowledge=()=>reply({postgres_changes:[{...changes,id:binding}]})
      const notify=(type,record)=>socket.send(JSON.stringify({topic,event:'postgres_changes',ref:null,join_ref,
        payload:{ids:[binding],data:{schema:'public',table:'duels',type,errors:null,
          commit_timestamp:new Date().toISOString(),columns:[],old_record:{id:record.id},record:{...record,location:record.location??null}}}}))
      joins.push({socket,acknowledge,insert:row=>notify('INSERT',row),update:row=>notify('UPDATE',row)})
      if(joins.length!==2)acknowledge()
    }catch(error){errors.push(error.message)}
  })
}

async function respond(route){
  const req=route.request(),url=new URL(req.url()),path=url.pathname,q=url.searchParams
  const send=json=>route.fulfill({json})
  if(req.method()==='GET'){
    if(url.href==='https://tiles.openfreemap.org/styles/liberty'||
       (url.origin===origin&&/^\/qa\/\d+\/\d+\/\d+\.pbf$/.test(path)))return district.handle(route)
    if(url.href===origin+'/qa-reset')return route.fulfill({contentType:'text/html',body:'<!doctype html>'})
    if(url.origin===origin&&!path.startsWith('/api/')){
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep))return route.fulfill({path:file})
    }
  }
  assert.equal(url.origin,backend)
  assert.ok(req.headers().authorization==='Bearer '+session.access_token)
  if(isInboxRPC(path))return unavailableInbox(route,session,'summary',errors)
  if(req.method()==='GET'){
    if(path==='/auth/v1/user')return send(session.user)
    if(path==='/rest/v1/users')return send([{id:viewer,username:'AeroPilot'},{id:peer,username:'NeonRush'}])
    if(path==='/rest/v1/duels'){
      if(q.get('status')==='eq.open')return send([])
      if(q.get('status')==='eq.matched'){
        assert.equal(q.get('or'),'('+'host_user_id.eq.'+viewer+',challenger_user_id.eq.'+viewer+')')
        assert.equal(q.get('limit'),'1')
        reads.push(phase+':matched')
        if(phase==='both-unavailable'||phase==='list-unavailable')
          return route.fulfill({status:503,json:{message:'List unavailable'}})
        if(phase==='insert'){
          await admission.promise
          return send([duel])
        }
        return send([])
      }
      assert.equal(q.get('id'),'eq.'+duel.id)
      reads.push(phase+':exact')
      if(phase.startsWith('abort-')&&q.get('select')?.split(',').includes('host_ready'))
        reads.push(phase+':recovery')
      if(phase==='abort-lost')return route.fulfill({status:503,json:{message:'Offline'}})
      if(phase==='abort-restart'){
        await restoredAbort.promise
        return send([confirmedFinish])
      }
      if(phase==='both-unavailable')return route.fulfill({status:503,json:{message:'Status unavailable'}})
      if(phase==='list-unavailable')return send([confirmedFinish])
      if(['another-tab','restore','unconfirmed','storage-restored'].includes(phase))return send([])
      if(phase==='manual'){await manual.promise;return send([])}
      if(phase==='manual-storage'){await manualStorage.promise;return send([])}
      if(phase==='manual-clock'){await manualClock.promise;return send([])}
      assert.equal(phase,'rejoined')
      await terminal.promise
      return send([{...duel,status:'abandoned'}])
    }
  }else if(req.method()==='POST'){
    if(path==='/rest/v1/rpc/get_duels_nearby'&&['silent','withdrawn'].includes(phase)){
      assert.equal(req.headers()['x-client-info'],'runnit/sprint-60-v1')
      assert.deepEqual(req.postDataJSON(),{lat:coords.latitude,lng:coords.longitude,radius_km:5})
      silentReads++
      return send(phase==='silent'?[silentOffer]:[])
    }
    if(['/rest/v1/rpc/get_duels_nearby','/rest/v1/rpc/get_top_ghost_runs'].includes(path))return send([])
    if(phase==='list-unavailable'&&path==='/rest/v1/rpc/abort_duel'){
      assert.deepEqual(req.postDataJSON(),{p_duel_id:duel.id})
      assert.equal(confirmedFinish.status,'matched')
      assert.equal(++abortWrites,1)
      confirmedFinish={...confirmedFinish,status:'abandoned'}
      phase='abort-lost'
      return route.fulfill({status:502,json:{message:'Gateway'}})
    }
    if(['list-unavailable','abort-lost'].includes(phase)&&path==='/rest/v1/rpc/get_duel_results'){
      assert.deepEqual(req.postDataJSON(),{p_duel_id:duel.id})
      if(resultsOffline){
        failedReads++
        await (failedReads===1?holdResults:holdRepeat).promise
        return route.fulfill({status:503,json:{message:'Results unavailable'}})
      }
      return send([
        {user_id:viewer,username:'AeroPilot',time_ms:8214,distance_m:60},
        ...(opponentMs!==undefined?[{user_id:peer,username:tie?'WestsideMarathonCrew2026':'NeonRush',time_ms:opponentMs,distance_m:60}]:[])
      ])
    }
    if(phase==='list-unavailable'&&path==='/rest/v1/rpc/rival_contacts'){
      assert.deepEqual(req.postDataJSON(),{p_user_id:viewer,p_action:'list',p_peer_id:null,p_version:null})
      return send({ok:true,contacts:[]})
    }
    if(path==='/rest/v1/rpc/duel_server_clock')return send(Date.now())
  }
  throw new Error('Unexpected request or automatic write: '+req.method()+' '+path)
}

const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
    isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
  await context.routeWebSocket('**/*',intercept)
  await context.route('**/*',async route=>{
    try{await respond(route)}
    catch(error){errors.push(error.message);await route.abort().catch(()=>{})}
  })
  await context.addInitScript(({session,coords})=>{
    localStorage.setItem('sb-runnit-preview-auth-token',JSON.stringify(session))
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([session.user.id,'tour']),'done')
    // Isolate socket recovery. Keep SDK reconnect timers and GPS running.
    const every=window.setInterval.bind(window)
    window.setInterval=(fn,ms,...args)=>every(fn,ms===4000?300000:ms,...args)
    const fix=cb=>cb({timestamp:Date.now(),coords})
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(cb){setTimeout(()=>fix(cb),0)},
      watchPosition(cb){setTimeout(()=>fix(cb),0);return every(()=>fix(cb),500)},
      clearWatch(id){clearInterval(id)}
    }})
  },{session,coords})
  const page=await context.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror',error=>errors.push(error.message))
  const lobby=page.locator('.race-arcade-lobby')
  const live=page.locator('.runnit-arcade-live-dot')
  const empty=page.locator('.runnit-arcade-map-empty')
  const active=()=>page.evaluate(id=>localStorage.getItem('runnit:active-duel:v1:'+id),viewer)
  async function until(condition,label){
    const end=Date.now()+10000
    while(!condition()){
      assert.deepEqual(errors,[])
      assert.ok(Date.now()<end,'Missing '+label)
      await page.waitForTimeout(25)
    }
  }
  async function capture(scene){
    const result=scene==='realtime-list-unavailable'
    const clockHold=scene==='realtime-clock-hold'
    const storageHold=scene==='realtime-storage-hold'
    const recovery=clockHold||storageHold||scene==='realtime-pending'
    const sizes=result||recovery||scene.startsWith('finish-')?[[390,844],[320,568],[440,956],[844,390],[393,852]]:[[390,844],[320,568]]
    const checkingList=scene==='realtime-list'||scene==='realtime-abandoned'
    if(checkingList)sizes.push([568,320])
    const cdp=sizes.some(([width])=>width===393)?await context.newCDPSession(page):null
    for(const [width,height] of sizes){
      if(width===393)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:59,bottom:34,left:0,right:0}})
      await page.setViewportSize({width,height})
      await page.evaluate(async()=>{
        await document.fonts.ready
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
      })
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      if(['realtime-recovery-offer','realtime-clock-offer','realtime-storage-offer'].includes(scene)){
        const kind=scene==='realtime-storage-offer'?'unavailable':scene==='realtime-clock-offer'?'clock':'pending'
        const note=page.locator('[data-finish-note="'+kind+'"]')
        assert.match(await note.innerText(),kind==='unavailable'?/Speicher nicht lesbar/i:kind==='clock'?/Automatische Uhrzeit/i:/Bestätigung vom Server/i)
        assert.ok(await note.evaluate(el=>{
          const feed=el.closest('.st-map-entries')
          const rect=el.getBoundingClientRect()
          return rect.height>0 && rect.top>=el.previousElementSibling.getBoundingClientRect().bottom &&
            rect.bottom<=feed.getBoundingClientRect().bottom+1 && feed.scrollWidth<=feed.clientWidth+1 &&
            el.contains(document.elementFromPoint(rect.x+rect.width/2,rect.bottom-4))
        }),'Saved finish details outside the visible list at '+width)
      }
      if(recovery){
        const panel=page.locator('.runnit-arcade-map-list')
        const details=panel.locator('[data-recovery="'+(storageHold?'unavailable':clockHold?'clock':'pending')+'"]')
        await details.waitFor()
        assert.match(await details.innerText(),storageHold?/Speicher nicht lesbar/i:clockHold?/automatische Uhrzeit/i:/Rennstatus/i)
        assert.doesNotMatch(await panel.innerText(),/Zur Karte|Startpunkt|Eigenes 1v1|BEITRETEN/i)
        assert.ok(await details.locator('p').evaluate(el=>{
          const box=el.getBoundingClientRect(),feed=el.closest('.st-map-entries').getBoundingClientRect()
          return box.height>0 && box.bottom<=feed.bottom+1 && box.left>=feed.left-1 && box.right<=feed.right+1
        }),'Recovery instructions clipped at '+width)
      }
      if(storageHold||scene==='realtime-storage-offer'){
        assert.ok(await page.locator('button.race-arcade-resume').evaluate(el=>{
          const box=el.getBoundingClientRect()
          return box.height>=44 && box.left>=0 && box.right<=innerWidth && box.bottom<=innerHeight &&
            el.scrollWidth<=el.clientWidth+1 && [box.top+5,box.bottom-5].every(y=>
              el.contains(document.elementFromPoint(box.x+box.width/2,y)))
        }),'Storage retry clipped or covered at '+width)
      }
      if(clockHold){
        const visible=await page.locator('[data-clock-hold]').evaluate(el=>{
          const box=el.getBoundingClientRect()
          const list=document.querySelector('.runnit-arcade-map-list')?.getBoundingClientRect()
          return box.height>=44 && box.left>=0 && box.right<=innerWidth && box.bottom<=innerHeight &&
            (!list || list.bottom<=box.top+1) && el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1 &&
            [box.top+5,box.bottom-5].every(y=>el.contains(document.elementFromPoint(box.x+box.width/2,y)))
        })
        assert.ok(visible,'Clock correction notice clipped or covered at '+width)
      }
      if(checkingList){
        const valid=await page.locator('.runnit-arcade-map-list').evaluate((panel,abandoned)=>{
          const heading=panel.querySelector('.runnit-arcade-map-list-heading h2')
          const status=panel.querySelector('.st-list-status[role=status]')
          const notice=status?.querySelector('.runnit-arcade-race-notice')
          const rect=panel.getBoundingClientRect()
          const title=heading.getBoundingClientRect()
          const feed=panel.querySelector('.st-map-entries')
          const start=feed.getBoundingClientRect().top
          if(heading.textContent.trim()!=='OFFENE DUELLE'||title.height>24||
             panel.scrollWidth>panel.clientWidth||feed.scrollWidth>feed.clientWidth||!!notice!==abandoned)return false
          if(notice){
            const r=notice.getBoundingClientRect()
            if(r.top<title.bottom||r.bottom>start+1||r.bottom>rect.bottom||r.height===0||
              !notice.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))return false
          }
          const button=feed.querySelector('button')
          const b=button.getBoundingClientRect()
          return b.height>=44&&b.top>=start&&b.bottom<=rect.bottom&&
            button.contains(document.elementFromPoint(b.x+b.width/2,b.bottom-3))
        },scene==='realtime-abandoned')
        assert.ok(valid,'Inaccessible header, notice or map action at '+width+' in '+scene)
      }
      if(scene.startsWith('finish-')){
        const hero=page.locator('.duel-finish-hero')
        assert.equal(await hero.locator('[data-view],canvas').count(),0)
        assert.ok(await hero.evaluate(async el=>{
          const art=new Image()
          art.src='/street/intro-arena.webp'
          await art.decode()
          return getComputedStyle(el).backgroundImage.includes(art.src)
        }))
      }
      await page.screenshot({path:resolve(output,scene+'-'+width+'.png'),animations:'disabled'})
      assert.deepEqual(errors,[])
      if(scene.startsWith('finish-')){
        const layout=await page.locator('.race-arcade-finish').evaluate(el=>{
          const buttons=Array.from(el.querySelectorAll('button'))
          return {overflow:el.scrollWidth-el.clientWidth,controls:buttons.length,
            bottom:Math.round(innerHeight-el.querySelector('.race-arcade-shell').getBoundingClientRect().bottom),
            hits:buttons.every(button=>{
              const r=button.getBoundingClientRect()
              return r.height>=44 && r.width>=44 && [r.top+3,r.bottom-3].every(y=>
                button.contains(document.elementFromPoint(r.x+r.width/2,y)))
            })}
        })
        console.log(scene,width,JSON.stringify(layout))
        const notices=page.locator('.race-arcade-result-runner strong[data-time-status]')
        assert.equal(await notices.count(),scene==='finish-pair'?0:1)
        if(scene!=='finish-pair')assert.ok(await notices.evaluate(el=>{
          const rect=el.getBoundingClientRect()
          const card=el.parentElement.getBoundingClientRect()
          return rect.width>0&&rect.height>0&&rect.left>=card.left-.5&&rect.right<=card.right+.5&&
            rect.top>=card.top-.5&&rect.bottom<=card.bottom+.5&&el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1
        }),'Finish notice clipped at '+width)
        assert.equal(layout.controls,scene==='finish-pair'?1:2)
        assert.equal(layout.overflow,0)
        assert.ok(layout.hits,'Unreachable control at '+width)
        if(height>width)assert.ok(layout.bottom>=0&&layout.bottom<=(width===393?50:20),'Unbalanced at '+width)
      }
      if(result){
        const layout=await page.locator('.race-arcade-finish').evaluate(el=>{
          const controls=Array.from(el.querySelectorAll('.st-duo>button,.st-metrics,.st-finish-nav button'))
          const hits=controls.every(button=>{
            const box=button.getBoundingClientRect()
            return box.height>=44 && box.width>=44 &&
              [box.top+3,box.bottom-3].every(y=>button.contains(document.elementFromPoint(box.x+box.width/2,y)))
          })
          return {hits,controls:controls.length,overflow:el.scrollWidth-el.clientWidth,
            bottom:Math.round(innerHeight-el.querySelector('.race-arcade-shell').getBoundingClientRect().bottom)}
        })
        console.log('Finish layout',width,JSON.stringify(layout))
        assert.equal(layout.controls,4)
        assert.equal(layout.overflow,0)
        assert.ok(layout.hits,'An action is clipped at '+width)
        if(height>width)assert.ok(layout.bottom>=0&&layout.bottom<=(width===393?50:20),'Unbalanced finish at '+width)
      }
    }
    if(cdp)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{}})
    await page.setViewportSize({width:390,height:844})
  }
  try{
    await page.goto(origin+'/map?view=list',{waitUntil:'domcontentloaded'})
    await live.waitFor()
    await empty.waitFor()
    await until(()=>reads.length>=2,'mount and subscription recovery')
    await capture('realtime-list')
    assert.equal(joins.length,1)
    const initial=reads.length
    phase='silent'
    const offer=page.getByRole('article',{name:'1v1-Duell, 60 Meter'})
    await offer.getByText(/@NeonRush/).waitFor({timeout:22000})
    assert.equal(silentReads,1)
    assert.equal(joins.length,1)
    assert.equal(reads.length,initial)
    assert.ok(await live.isVisible())
    assert.ok(await offer.getByRole('button',{name:/BEITRETEN/i}).isEnabled())
    assert.equal(await active(),null)
    await capture('realtime-silent-offer')
    // RLS also hides a withdrawn offer from a nonparticipant.
    phase='withdrawn'
    await offer.waitFor({state:'detached',timeout:22000})
    await empty.waitFor()
    assert.equal(silentReads,2)
    assert.equal(joins.length,1)
    assert.equal(reads.length,initial)
    assert.equal(await active(),null)
    console.log('60 m offer found and withdrawn in the stationary list without Realtime events')
    phase='foreign'
    joins[0].insert({...duel,id:id(5),host_user_id:id(6),challenger_user_id:id(7)})
    await page.waitForTimeout(300)
    assert.equal(reads.length,initial,'Unrelated match triggered recovery')
    assert.equal(await page.locator('.race-arcade-screen').count(),0)
    assert.equal(await active(),null)
    phase='insert'
    // Neither the stale distance nor the Ready bits in the notification
    // may be displayed. Only the held authenticated response can admit us.
    joins[0].insert({...duel,target_distance_m:100,host_ready:true,challenger_ready:true})
    await until(()=>reads.includes('insert:matched'),'participant-scoped read after INSERT')
    assert.equal(await lobby.count(),0)
    assert.equal(await active(),null)
    admission.resolve()
    await lobby.getByText('NeonRush',{exact:true}).waitFor()
    await lobby.locator('.race-arcade-primary:enabled').waitFor()
    assert.equal(await lobby.locator('#arcade-lobby-title b').textContent(),'1v1 · 60 m')
    assert.equal(await lobby.locator('.race-arcade-help strong').textContent(),'0 / 2 bereit')
    assert.equal(await active(),duel.id)
    await capture('realtime-private')
    phase='disconnected'
    await joins[0].socket.close({code:4001,reason:'fixture disconnect'})
    await live.waitFor({state:'detached'})
    // The other participant abandoned the duel. No UPDATE is delivered.
    await until(()=>joins.length===2,'new socket and channel join')
    assert.notEqual(joins[1].socket,joins[0].socket)
    assert.equal(await lobby.isVisible(),true)
    assert.deepEqual(reads.slice(initial),['insert:matched'])
    phase='rejoined'
    joins[1].acknowledge()
    await until(()=>reads.includes('rejoined:exact'),'exact duel read after re-subscription')
    assert.equal(await lobby.isVisible(),true,'An empty matched list cannot prove termination')
    assert.equal(await active(),duel.id)
    terminal.resolve()
    await lobby.waitFor({state:'detached'})
    await live.waitFor()
    await empty.waitFor()
    const neutralNotice=page.locator('.runnit-arcade-race-notice').filter({hasText:'Duell abgebrochen. Du kannst ein neues Rennen starten.'})
    await neutralNotice.waitFor()
    assert.doesNotMatch(await neutralNotice.innerText(),/Gegner/i)
    assert.equal(await active(),null)
    assert.equal(await page.locator('.race-arcade-screen').count(),0)
    await capture('realtime-abandoned')
    assert.deepEqual(reads.slice(initial),['insert:matched','rejoined:matched','rejoined:exact'])
    assert.equal(joins.length,2)
    assert.deepEqual(errors,[])
    // A second tab saves a time while this map is open. No storage event
    // or periodic poll is needed to protect it from a terminal notification.
    phase='another-tab'
    duel.id='abc00008-0000-4000-8000-000000000008'
    const pending={userId:viewer,duelId:duel.id.toUpperCase(),startedAt:Date.now()-15000,timeMs:8214,targetDistanceM:60}
    const key='runnit:pending-finish:v2:'+viewer
    const legacy=()=>page.evaluate(id=>localStorage.getItem('runnit:pending-finish:v1:'+id),viewer)
    assert.equal(await legacy(),null)
    await page.evaluate(({key,pending})=>localStorage.setItem(key,JSON.stringify(pending)),{key,pending})
    const completed={...duel,status:'completed',start_at:new Date(pending.startedAt).toISOString(),
      host_ready:true,challenger_ready:true}
    joins[1].update(completed)
    await until(()=>reads.includes('another-tab:exact'),'check after storage changed')
    const check=page.getByRole('button',{name:'Zielzeit lokal · Prüfen',exact:true})
    await check.waitFor()
    assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),pending)
    // A stale key for a different race must not hide the newer pending time.
    phase='clock-hold'
    // One reload with the phone clock behind the saved measurement.
    await page.addInitScript(key=>{
      if(sessionStorage.getItem('test-clock-hold')!=='once')return
      sessionStorage.removeItem('test-clock-hold')
      const now=Date.now
      window.suspendClock=()=>{Date.now=()=>now()-120000}
      window.suspendClock()
      window.correctClock=()=>{Date.now=now}
      const get=Storage.prototype.getItem
      window.lockFinish=()=>{
        Storage.prototype.getItem=function(name){
          if(name===key)throw new DOMException('Locked','SecurityError')
          return get.call(this,name)
        }
      }
      window.unlockFinish=()=>{Storage.prototype.getItem=get}
      window.lockFinish()
    },key)
    await page.evaluate(()=>sessionStorage.setItem('test-clock-hold','once'))
    const otherDuel='aBC00009-0000-4000-8000-000000000009'
    await page.evaluate(({viewer,otherDuel})=>localStorage.setItem('runnit:active-duel:v1:'+viewer,otherDuel),{viewer,otherDuel})
    await page.reload({waitUntil:'domcontentloaded'})
    await live.waitFor()
    const retryStorage=page.getByRole('button',{name:'Speicher erneut prüfen',exact:true})
    await retryStorage.waitFor()
    await capture('realtime-storage-hold')
    assert.equal(await active(),otherDuel)
    assert.equal(reads.includes('clock-hold:exact'),false)
    await retryStorage.evaluate(el=>el.addEventListener('click',window.unlockFinish,{once:true}))
    await retryStorage.click()
    const clockNotice=page.locator('[role=status][data-clock-hold]')
    await clockNotice.waitFor()
    await until(()=>reads.filter(r=>r==='clock-hold:matched').length>=2,'suspended finish and subscription')
    assert.equal(await check.count(),0)
    assert.equal(await page.locator('.race-arcade-screen').count(),0)
    assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),pending)
    assert.equal(await active(),otherDuel)
    await capture('realtime-clock-hold')
    assert.equal(reads.includes('clock-hold:exact'),false)
    phase='restore'
    await page.evaluate(()=>{
      window.correctClock()
      window.dispatchEvent(new Event('online'))
    })
    await check.waitFor()
    await clockNotice.waitFor({state:'detached'})
    await until(()=>reads.includes('restore:exact'),'same pending finish after clock correction')
    assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),pending)
    console.log('60 m pending finish retained across clock rollback, reload and reconnect')
    assert.equal(joins.length,3)
    phase='unconfirmed'
    joins[2].update(completed)
    await until(()=>reads.includes('unconfirmed:exact'),'confirmation after completion notification')
    await capture('realtime-pending')
    assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),pending)
    assert.equal(await page.locator('.race-arcade-screen').count(),0)
    assert.deepEqual(errors,[])
    assert.equal(await active(),otherDuel)
    // A reserved finish pauses list polling. A different open challenge
    // may still arrive on the headerless Realtime channel.
    const competing={...silentOffer,id:id(11),target_distance_m:100}
    const blocked=page.getByRole('article',{name:'1v1-Duell, 100 Meter'})
    joins[2].insert(competing)
    await blocked.getByText('Erst Zielzeit prüfen',{exact:true}).waitFor()
    assert.match(await blocked.innerText(),/Ein Platz frei/i)
    assert.doesNotMatch(await blocked.innerText(),/@host/i)
    assert.equal(await blocked.getByRole('button',{name:/BEITRETEN/i}).count(),0)
    assert.equal(await page.getByRole('button',{name:/Eigenes 1v1 starten/i}).count(),0)
    await capture('realtime-recovery-offer')
    phase='manual-storage'
    await check.click()
    await until(()=>reads.includes('manual-storage:exact'),'in-flight status before storage lock')
    await page.evaluate(()=>window.lockFinish())
    manualStorage.resolve()
    await retryStorage.waitFor()
    await blocked.getByText('Erst Speicher prüfen',{exact:true}).waitFor()
    await capture('realtime-storage-offer')
    await retryStorage.click()
    await page.getByText('Speicher noch nicht lesbar. Bitte später erneut prüfen.',{exact:true}).waitFor()
    assert.equal(await page.getByText(/Keine lokale Zielzeit/).count(),0)
    assert.equal(await blocked.getByRole('button',{name:/BEITRETEN/i}).count(),0)
    assert.equal(await active(),otherDuel)
    phase='storage-restored'
    await retryStorage.evaluate(el=>el.addEventListener('click',window.unlockFinish,{once:true}))
    await retryStorage.click()
    await until(()=>reads.includes('storage-restored:exact'),'original finish after unlock')
    await check.waitFor()
    assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),pending)
    console.log('60 m finish preserved across storage lock on reload and during status check with 100 m offer')
    phase='manual-clock'
    await check.click()
    await until(()=>reads.includes('manual-clock:exact'),'in-flight manual check before rollback')
    await page.evaluate(()=>window.suspendClock())
    manualClock.resolve()
    await clockNotice.waitFor()
    await blocked.getByText('Erst Uhrzeit prüfen',{exact:true}).waitFor()
    await capture('realtime-clock-offer')
    assert.equal(await page.getByText(/Keine lokale Zielzeit/).count(),0)
    assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),pending)
    phase='restore'
    const restores=reads.filter(r=>r==='restore:exact').length
    await page.evaluate(()=>{
      window.correctClock()
      window.dispatchEvent(new Event('online'))
    })
    await until(()=>reads.filter(r=>r==='restore:exact').length>restores,'manual check after clock correction')
    await check.waitFor()
    assert.ok(await check.isEnabled())
    console.log('60 m manual status check protected through clock rollback with an incoming 100 m offer')
    joins[2].update({...competing,status:'cancelled'})
    await blocked.waitFor({state:'detached'})
    phase='manual'
    await check.click()
    await until(()=>reads.includes('manual:exact'),'manual verification of the saved finish')
    assert.equal(await page.locator('button.race-arcade-resume').isDisabled(),true)
    manual.resolve()
    await page.getByText(/Rennstatus noch offen/).waitFor()
    assert.equal(await check.isEnabled(),true)
    assert.deepEqual(reads.filter(r=>r.startsWith('manual:')),['manual:exact'])
    assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),pending)
    assert.deepEqual(errors,[])
    // Neither a failed check nor a restart should request an unrelated
    // match list when the local measurement identifies the exact race.
    confirmedFinish={...completed,status:'matched'}
    for(const next of ['both-unavailable','list-unavailable']){
      phase=next
      await check.click()
      await until(()=>reads.includes(next+':exact'),'status of the original saved finish')
      assert.equal(reads.includes(next+':matched'),false)
      if(next==='both-unavailable'){
        await page.locator('button.race-arcade-resume:enabled').waitFor()
        assert.equal(await check.isEnabled(),true)
        assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),pending)
        assert.equal(await active(),otherDuel)
        assert.equal(await page.locator('.race-arcade-screen').count(),0)
      }
    }
    const waiting=page.locator('.race-arcade-finish[data-verdict=pending]')
    await waiting.getByText('Deine Zeit ist gespeichert',{exact:true}).waitFor()
    const times=waiting.locator('.race-arcade-result-runner strong')
    assert.deepEqual(await times.allTextContents(),['8,21s','Zeit steht aus'])
    assert.equal(await times.last().getAttribute('data-time-status'),'waiting')
    await capture('finish-waiting')
    assert.equal(await waiting.locator('.st-result').count(),0)
    assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),pending)
    const refresh=waiting.locator('.duel-status button')
    const abort=waiting.getByRole('button',{name:/Duell abbrechen/i})
    await abort.click()
    await waiting.getByRole('alertdialog').waitFor()
    resultsOffline=true
    await page.evaluate(()=>document.dispatchEvent(new Event('pause')))
    await waiting.getByRole('alertdialog').waitFor({state:'detached'})
    assert.ok(await abort.isDisabled())
    assert.deepEqual(await times.allTextContents(),['8,21s','Status unbekannt'])
    await page.evaluate(()=>document.dispatchEvent(new Event('resume')))
    await until(()=>failedReads===1,'new result lookup on app return')
    assert.ok(await abort.isDisabled())
    holdResults.resolve()
    const stale=waiting.getByRole('alert')
    await stale.filter({hasText:'Wir prüfen automatisch erneut.'}).waitFor()
    assert.ok(await abort.isDisabled())
    assert.equal(abortWrites,0)
    assert.equal(await waiting.getByRole('alertdialog').count(),0)
    assert.match(await stale.innerText(),/Letzter bestätigter Stand/)
    assert.doesNotMatch(await waiting.innerText(),/steht noch aus|GEGNER · OFFEN/i)
    await waiting.getByText('Deine Zeit ist gespeichert',{exact:true}).waitFor()
    assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),pending)
    assert.equal(await active(),otherDuel)
    assert.equal(await waiting.locator('.st-result,.winner').count(),0)
    // Let the visible result screen poll on its own, without a click or reconnect.
    await until(()=>failedReads>=2,'automatic result check after the first failed read')
    holdRepeat.resolve()
    await stale.filter({hasText:'Tippe auf „Status prüfen“.'}).waitFor()
    assert.equal(await abort.count(),0)
    assert.doesNotMatch(await waiting.innerText(),/automatisch|steht noch aus/i)
    assert.deepEqual(await times.allTextContents(),['8,21s','Status unbekannt'])
    assert.equal(await times.last().getAttribute('data-time-status'),'unknown')
    await capture('finish-stale')
    await waiting.getByRole('button',{name:/zur karte .*weiter prüfen/i}).click()
    const resume=page.getByRole('button',{name:/1v1 .*Ergebnis prüfen/i})
    await resume.waitFor()
    assert.equal(abortWrites,0)
    assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),pending)
    await resume.click()
    await stale.filter({hasText:'Tippe auf „Status prüfen“.'}).waitFor()
    resultsOffline=false
    await refresh.click()
    await stale.waitFor({state:'detached'})
    await waiting.getByRole('status').filter({hasText:'steht noch aus'}).waitFor()
    assert.deepEqual(await times.allTextContents(),['8,21s','Zeit steht aus'])
    await waiting.locator('.race-arcade-finish-actions button:enabled').waitFor()
    assert.equal(await waiting.getByRole('alertdialog').count(),0)
    assert.equal(abortWrites,0)
    console.log('60 m abort confirmation retired across app switch, offline map return preserved the saved finish without a write')
    // A second time retires the closed abort action too. Only transfer
    // keyboard focus if it was still on that action at removal.
    for(const keepFocus of [false,true]){
      await waiting.locator('.duel-status button:enabled').waitFor()
      await abort.focus()
      assert.ok(await abort.evaluate(el=>el===document.activeElement))
      if(!keepFocus)await abort.blur()
      // These stored times would look identical at centisecond precision.
      opponentMs=8213
      await page.evaluate(()=>window.dispatchEvent(new Event('online')))
      await waiting.getByText('Beide Zeiten gespeichert',{exact:true}).waitFor()
      assert.deepEqual(await times.allTextContents(),['8,214 s','8,213 s'])
      assert.equal(await waiting.locator('[data-time-status]').count(),0)
      assert.equal(await waiting.locator('.st-result,.winner').count(),0)
      assert.equal(await abort.count(),0)
      assert.ok(await refresh.evaluate((el,transfer)=>document.activeElement===(transfer?el:document.body),keepFocus))
      assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),pending)
      // Restore the original synthetic finish in a fresh result view.
      opponentMs=undefined
      await page.reload({waitUntil:'domcontentloaded'})
      await waiting.getByText('Deine Zeit ist gespeichert',{exact:true}).waitFor()
      assert.equal(reads.includes('list-unavailable:matched'),false)
      assert.equal(await active(),otherDuel)
      assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),pending)
    }
    console.log('60 m saved finish recovered directly after two reloads without listing matches or replacing an unread race')
    await abort.click()
    await waiting.getByRole('alertdialog').waitFor()
    await waiting.getByRole('button',{name:'NEIN'}).focus()
    opponentMs=tie?8214:8420
    await page.evaluate(()=>window.dispatchEvent(new Event('online')))
    await waiting.locator('.race-arcade-result-runner').last().getByText(/NeonRush|WestsideMarathon/).waitFor()
    await waiting.getByText('Beide Zeiten gespeichert',{exact:true}).waitFor()
    const pairTimes=tie?['8,21 s','8,21 s']:['8,214 s','8,420 s']
    assert.deepEqual(await times.allTextContents(),pairTimes)
    assert.equal(await waiting.getByRole('alertdialog').count(),0)
    assert.ok(await refresh.evaluate(el=>el===document.activeElement))
    assert.doesNotMatch(await waiting.innerText(),/abbrechen|steht noch aus/i)
    await capture('finish-pair')
    assert.equal(await waiting.locator('.st-result,.winner').count(),0)
    assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),pending)
    confirmedFinish=completed
    // Resume both independent reads. The map's regular four-second
    // poll is intentionally held while this test isolates socket recovery.
    await page.evaluate(()=>window.dispatchEvent(new Event('online')))
    const finish=page.locator('.race-arcade-finish[data-verdict='+(tie?'tie':'won')+']')
    await finish.locator('#duel-finish-title').waitFor()
    assert.equal(await finish.locator('#duel-finish-title').textContent(),tie?'Gleichstand':'Sieg!')
    assert.deepEqual(await finish.locator('.st-split b').allTextContents(),pairTimes)
    if(tie){
      assert.equal(await finish.locator('.st-split strong svg').count(),0)
      assert.equal(await finish.locator('.st-split strong span').last().textContent(),'WestsideMarathonCrew2026')
    }
    await page.waitForFunction(key=>localStorage.getItem(key)===null,key,{timeout:10000})
    assert.equal(await active(),otherDuel,'A separate unread result must be preserved')
    await capture('realtime-list-unavailable')
    assert.deepEqual(errors,[])
    console.log('Private INSERT, missed abandonment and exact finish after list failure checked without writes')
    // Restore the other duel with its own local receipt. The server applies
    // the abort once, but both the acknowledgement and the next read fail.
    // Stop all old result polls before switching the fixture's exact ID.
    const appUrl=page.url()
    await page.goto(origin+'/qa-reset')
    // The same UUID can have three spellings across the old active hint,
    // receipt and Postgres row. Neither stored value may change before proof.
    duel.id=otherDuel.toLowerCase()
    const saved={...pending,duelId:otherDuel.toUpperCase(),startedAt:Date.now()-15000}
    confirmedFinish={...completed,id:duel.id,status:'matched',start_at:new Date(saved.startedAt).toISOString()}
    opponentMs=undefined
    const receipt=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
    await page.evaluate(({key,saved})=>localStorage.setItem(key,JSON.stringify(saved)),{key,saved})
    await page.goto(appUrl,{waitUntil:'domcontentloaded'})
    await waiting.getByText('Deine Zeit ist gespeichert',{exact:true}).waitFor()
    await abort.click()
    await waiting.getByRole('button',{name:'JA, ABBRECHEN',exact:true}).click()
    await waiting.getByRole('alert').filter({hasText:'Abbruch noch offen'}).waitFor()
    assert.equal(await waiting.getByRole('alertdialog').count(),0)
    assert.equal(await waiting.locator('.race-arcade-danger-link:enabled').count(),0)
    await until(()=>reads.includes('abort-lost:recovery'),'read after lost abort acknowledgement')
    assert.deepEqual(await receipt(),saved)
    assert.equal(await active(),otherDuel)
    phase='abort-restart'
    await page.reload({waitUntil:'domcontentloaded'})
    await until(()=>reads.includes('abort-restart:recovery'),'reload with unconfirmed abort')
    assert.deepEqual(await receipt(),saved)
    assert.equal(await active(),otherDuel)
    assert.equal(await neutralNotice.count(),0)
    restoredAbort.resolve()
    await neutralNotice.waitFor()
    assert.doesNotMatch(await neutralNotice.innerText(),/Gegner/i)
    assert.equal(await receipt(),null)
    assert.equal(await legacy(),null)
    assert.equal(await active(),null)
    assert.equal(abortWrites,1)
    assert.deepEqual(errors,[])
    console.log('One abort write, local receipt preserved until exact confirmation after restart')
  }catch(error){
    await page.screenshot({path:resolve(output,'realtime-failure.png')}).catch(()=>{})
    console.error({phase,joins:joins.length,reads,errors})
    throw error
  }finally{
    restoredAbort.resolve()
    admission.resolve()
    terminal.resolve()
    manual.resolve()
  }
}finally{await browser.close()}
