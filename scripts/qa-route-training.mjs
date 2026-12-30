// node scripts/qa-route-training.mjs dist /tmp/route-training
// Regular offline build. All identities, GPS observations and HTTP responses
// are synthetic. No network, mapping service, physical sensor or race writes.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'
import { lengthOf } from '../src/street/geometry.ts'
import { MAX_LIVE_FIX_AGE_MS } from '../src/lib/sprintGps.ts'
import { inspectRouteStorageRetry } from './qa-route-storage-retry.mjs'
import { inspectSharedCourses } from './qa-shared-courses.mjs'
import { inboxRPC, isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'

const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const [dist, output] = process.argv.slice(2)
assert.ok(dist && output, 'Expected offline preview dist and screenshot directory')
await mkdir(output,{recursive:true})
const root = resolve(dist)
const origin = 'http://127.0.0.1:4173'
const backend = 'https://runnit-preview.invalid'
const owner = '10000000-0000-4000-8000-000000000001'
const session_id = '20000000-0000-4000-8000-000000000001'
const id = '30000000-0000-4000-8000-000000000001'
const duel = '40000000-0000-4000-8000-000000000001'
const token = Buffer.from(JSON.stringify({sub:owner,session_id})).toString('base64url')
const session = {
  access_token:'header.'+token+'.sig', refresh_token:'fixture', expires_at:Math.floor(Date.now()/1000)+3600,
  user:{id:owner,user_metadata:{display_name:'AeroPilot'},app_metadata:{provider:'email'},aud:'authenticated'}
}
const slotUrl = backend+'/rest/v1/rpc/route_training_slot'
const versionCheck = ['identity','version']
const preflight = ['identity',...versionCheck,'duel','identity']
const admitted = [...preflight,'probe','claim',...versionCheck]
const sent = action => req => req.url()===slotUrl && req.method()==='POST' && req.postDataJSON().p_action===action
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try {
  if(!process.argv.includes('--training-only')){
    await inspectRouteStorageRetry(browser,root,output,{session,origin,backend})
    await inspectSharedCourses(browser,root,resolve(output,'shared'),resolve(output,'..'))
  }
  for (const scenario of ['finish','shared-finish','removed','removed-after-claim','mismatched','duel','recovery','missing-slot','unknown-slot','claim-denied','renew-denied','expired-slot','lost','permission','late-denial','cancel','background','unavailable-history','history']) {
    const shared=scenario==='shared-finish'
    const unavailable=scenario==='unavailable-history'
    const history=unavailable || scenario==='history'
    // Both paths are twelve equal steps long. For the ghost, retrace the
    // last two steps so the second run can straddle the turnaround.
    const points=history?[[0,0],[10/12000,0],[8/12000,0]]:[[0,0],[.001,0]]
    const course={id,user_id:owner,name:'Aero Park',points,parent_id:null,meters:lengthOf(points),created_at:'2026-03-01T10:00:00Z'}
    const completes=history || scenario==='finish'
    const page = await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',
      isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
    page.setDefaultTimeout(7500)
    const errors = [], checks = []
    let reads = 0, attempt, generation=8, documents=0
    // Each navigation gets exactly one fresh identity check before its
    // private GET. Keep those separate from admission after explicit start.
    let pendingRead, unavailableReply, resumeHold
    const verifiedReads=[]
    // Outside training, the course and both inboxes can verify the same
    // login concurrently. Spend each authenticated GET exactly once on the
    // same menu, in whichever order the three independent reads arrive.
    const menuIdentities=[]
    let crewMissing=false
    function menuView(){
      const url=new URL(page.url())
      return url.origin===origin && ['/routes','/stats','/profile','/dna'].includes(url.pathname) &&
        !url.searchParams.has('run') ? url.href : null
    }
    function verifiedMenuRead(){
      const index=menuIdentities.indexOf(menuView())
      if(index<0)return false
      menuIdentities.splice(index,1)
      return true
    }
    function expectPrivate(kind) {
      assert.equal(pendingRead,undefined,'Unfinished private course read')
      pendingRead={kind,verified:false}
    }
    function privateReply(route,kind) {
      // Each admission read has its own identity check. Count these in
      // the exact start sequence, separately from navigation requests.
      if(!menuView() && !pendingRead && kind==='detail' && checks.at(-1)==='identity'){
        checks.push('version')
        if(scenario==='removed' || (scenario==='removed-after-claim' && attempt))return route.fulfill({json:[]})
        if(scenario==='mismatched' && attempt)
          return route.fulfill({json:[{...course,points:points.toReversed()}]})
        return route.fulfill({json:[course]})
      }
      if(pendingRead?.kind!==kind || !(menuView()?verifiedMenuRead():pendingRead.verified)) {
        errors.push('Private course read without its own login verification')
        return route.abort()
      }
      verifiedReads.push(kind)
      pendingRead=undefined
      if(unavailableReply==='denied')return route.fulfill({status:403,json:{code:'42501',message:'Read denied'}})
      if(unavailableReply==='failed')return route.fulfill({status:500,json:{message:'Offline'}})
      if(unavailableReply==='gone')return route.fulfill({json:[]})
      return route.fulfill({json:[course]})
    }
    const profileReads=[]
    let sprintHold
    const attempts=[]
    const claimGate=Promise.withResolvers()
    const hintKey='runnit:active-duel:v1:'+owner
    const legacyKey='runnit:pending-finish:v1:'+owner
    const sixtyKey='runnit:pending-finish:v2:'+owner
    const replacement='40000000-0000-4000-8000-000000000002'
    const receipt=(duelId,targetDistanceM)=>JSON.stringify({
      userId:owner,duelId,targetDistanceM,startedAt:Date.now()-30000,timeMs:12340
    })
    const oldFinish=receipt(duel,75),newFinish=receipt(replacement,60)
    let recovery
    page.on('pageerror',()=>errors.push('page error'))
    await page.routeWebSocket('**/*',socket=>socket.close())
    await page.route('**/*', async route=>{
      const req=route.request(), url=new URL(req.url()), path=url.pathname, query=url.searchParams
      // The chat bubble can request counts in the surrounding menus, never
      // inside an active training view. No previews, thread or receipts.
      if(url.origin===backend && isInboxRPC(path) && menuView()){
        if(!verifiedMenuRead()){
          errors.push('Inbox read without its own login verification')
          return route.abort()
        }
        if(path==='/rest/v1/rpc/rival_crew_inbox'){
          if(crewMissing)errors.push('Missing crew endpoint queried again in the same session')
          crewMissing=true
        }
        return unavailableInbox(route,session,'summary',errors)
      }
      if (req.method()==='POST' && url.href===slotUrl && req.headers().authorization==='Bearer '+session.access_token) {
        const body=req.postDataJSON()
        const action=body.p_action
        if(action==='claim' && attempt===undefined){
          attempt=body.p_attempt_id
          if(attempts.includes(attempt))errors.push('Reused training attempt')
          attempts.push(attempt)
        }
        const probing=action==='probe'
        if(!['probe','claim','renew','release'].includes(action) ||
           (!probing && !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(attempt)) ||
           !isDeepStrictEqual(body,{p_action:action,p_user_id:owner,p_attempt_id:probing?null:attempt,p_generation:probing?null:generation})){
          errors.push('Invalid slot request or leaked route data')
          return route.abort()
        }
        checks.push(action)
        if(probing && scenario==='missing-slot')
          return route.fulfill({status:404,json:{code:'PGRST202',message:
            'Could not find the function public.route_training_slot(p_action, p_attempt_id, p_generation, p_user_id) in the schema cache'}})
        if(probing && scenario==='unknown-slot')
          return route.fulfill({status:404,json:{code:'PGRST202',message:'Function unavailable'}})
        if(action==='claim' && scenario==='finish')await claimGate.promise
        // Same-document writes don't dispatch a storage event. Admission must
        // independently resample both keys when the delayed claim resolves.
        if(action==='claim' && (recovery==='new-hint'||recovery==='new-finish')){
          await page.evaluate(([key,value])=>localStorage.setItem(key,value),
            recovery==='new-hint'?[hintKey,replacement]:[sixtyKey,newFinish])
        }
        if((action==='claim' && scenario==='claim-denied') || (action==='renew' && scenario==='renew-denied'))
          return route.fulfill({json:{ok:false,generation:null,ttl_ms:0}})
        const ttl_ms=probing || action==='release' ? 0 : scenario==='expired-slot' ? 7500 : 60000
        return route.fulfill({json:{ok:true,generation,ttl_ms}})
      }
      if(shared && req.method()==='POST' && url.href===backend+'/rest/v1/rpc/shared_courses' &&
          req.headers().authorization==='Bearer '+session.access_token &&
          isDeepStrictEqual(req.postDataJSON(),{p_action:'get',p_id:id,p_course:null})){
        reads++
        if(pendingRead?.kind==='detail' && pendingRead.verified){
          verifiedReads.push('detail')
          pendingRead=undefined
        }else if(!pendingRead && checks.at(-1)==='identity')checks.push('version')
        else errors.push('Unverified course access')
        if(resumeHold)await resumeHold.promise
        const path=unavailableReply==='changed'?points.toReversed():points
        return route.fulfill({json:{ok:true,items:[{id,name:course.name,meters:course.meters,points:path}]}})
      }
      if (req.method()==='GET') {
        if (url.origin===origin && !path.startsWith('/api/')) {
          if(req.isNavigationRequest())documents++
          const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
          if (file.startsWith(root+sep)) return route.fulfill({path:file}).catch(()=>route.abort())
        }
        if (url.origin===backend && req.headers().authorization==='Bearer '+session.access_token) {
          if(completes && query.get('user_id')==='eq.'+owner){
            if(query.get('limit')==='150' && ['/rest/v1/duel_results','/rest/v1/ghost_run_sessions',
              '/rest/v1/archived_personal_duel_times'].includes(path)){
              // No server sprints. Only the remembered route can award XP.
              profileReads.push(path)
              if(sprintHold&&path==='/rest/v1/duel_results'&&new URL(page.url()).pathname==='/stats'){
                await sprintHold.promise
                return route.fulfill({status:403,json:{code:'42501',message:'History unavailable'}})
              }
              return route.fulfill({json:[]})
            }
            if(history && path==='/rest/v1/private_courses' && !query.has('id') && query.get('limit')==='100')
              return privateReply(route,'directory')
          }
          if (path==='/rest/v1/private_courses' && query.get('id')==='eq.'+id && query.get('user_id')==='eq.'+owner) {
            reads++
            if(resumeHold)await resumeHold.promise
            return privateReply(route,'detail')
          }
          if (url.href===backend+'/auth/v1/user') {
            const menu=menuView()
            if(menu)menuIdentities.push(menu)
            else if(pendingRead && !pendingRead.verified) pendingRead.verified=true
            else checks.push('identity')
            return route.fulfill({json:session.user})
          }
          if (path==='/rest/v1/duels' && query.size===4 && query.get('select')==='id' && query.get('limit')==='1' &&
              query.get('or')==='(host_user_id.eq.'+owner+',challenger_user_id.eq.'+owner+')' &&
              req.headers().prefer?.split(',').some(value=>value.trim()==='count=exact')) {
            const answer=hit=>route.fulfill({json:hit?[{id:duel}]:[],headers:{
              'content-range':hit?'0-0/1':'*/0','access-control-expose-headers':'Content-Range'
            }})
            if(query.get('status')==='in.(open,matched)'){
              checks.push('duel')
              if(recovery==='uncounted-active')return route.fulfill({json:[]})
              return answer(scenario==='duel')
            }
            if(recovery && query.get('id')==='eq.'+duel){
              checks.push('exact')
              if(recovery==='failed')return route.fulfill({status:403,json:{code:'42501',message:'Access denied'}})
              // PostgREST can normalize a 404 array into a successful empty read.
              if(recovery==='missing'||recovery==='uncounted')
                return route.fulfill({status:recovery==='missing'?404:200,json:[]})
              return answer(recovery==='readable')
            }
          }
        }
      }
      errors.push(req.method()+' '+req.resourceType())
      return route.abort()
    })
    await page.addInitScript(session=>{
      localStorage.setItem('sb-runnit-preview-auth-token',JSON.stringify(session))
      const draw=CanvasRenderingContext2D.prototype.fillText
      const paint=CanvasRenderingContext2D.prototype.drawImage
      window.finishBounds=[]
      CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
        if(this.canvas.width===1080 && this.canvas.height===1080 && image.src?.endsWith('/street/finish.webp')){
          window.finishBounds.push(args)
        }
        return paint.call(this,image,...args)
      }
      window.exportLabels=[]
      CanvasRenderingContext2D.prototype.fillText=function(text,...args){
        if(this.canvas.width===1080 && this.canvas.height===1080)window.exportLabels.push(text)
        return draw.call(this,text,...args)
      }
      window.outgoing=[]
      Object.defineProperties(navigator,{
        canShare:{value:()=>true},
        share:{value:async payload=>{
          const f=payload.files[0]
          window.outgoing.push([Object.keys(payload),payload.files.length,f.name,f.type])
        }},
      })
      const calls=window.gpsCalls={watch:0,clear:[],single:0}
      const singles=[], watches=[]
      window.failSingle=(index,code)=>singles[index].fail({code})
      window.startSingle=index=>singles[index].ok({timestamp:Date.now(),coords:{longitude:0,latitude:0,accuracy:3}})
      window.failWatch=(index,code)=>watches[index]({code})
      Object.defineProperty(navigator,'geolocation',{value:{
        getCurrentPosition(ok,fail){ calls.single++; singles.push({ok,fail}) },
        watchPosition(ok,fail,options){
          calls.watch++
          watches.push(fail)
          calls.maximumAge=options?.maximumAge
          window.fix = (step,lag=0)=>ok({timestamp:Date.now()-lag,coords:{
            longitude:step/12000,latitude:0,accuracy:3,altitude:null,altitudeAccuracy:null,heading:null,speed:null
          }})
          // Zero is a valid watch identifier. Retain the callback after
          // clearWatch to simulate delivery of an already queued sample.
          return 0
        },
        clearWatch(id){calls.clear.push(id)}
      }})
    },session)
    // Let one Auth read outlive its deadline even when fetch is aborted.
    // Late rejection must not log out the runner during the next attempt.
    if(scenario==='cancel')await page.addInitScript(endpoint=>{
      const request=window.fetch.bind(window)
      window.fetch=(url,options)=>{
        const address=url instanceof Request?url.url:String(url)
        if(!window.holdIdentity || address!==endpoint || options?.method!=='GET')return request(url,options)
        window.holdIdentity=false
        return new Promise(resolve=>{
          options.signal.addEventListener('abort',()=>{window.identityAborted=true},{once:true})
          window.rejectOldIdentity=()=>resolve(Response.json({error_code:'session_not_found'},{status:403}))
          document.documentElement.dataset.identity='pending'
        })
      }
    },backend+'/auth/v1/user')
    const now=Date.now()
    await page.clock.install({time:new Date(now)})
    await page.clock.pauseAt(new Date(now+10000))
    const panel=page.locator('.rt-run')
    async function suspendTraining(){
      expectPrivate('detail')
      assert.ok(await panel.evaluate(el=>{
        window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
        const detached=!el.isConnected
        window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
        return detached
      }),'Private training remained visible during suspension')
    }
    async function captureWebp(name){
      const cdp=await page.context().newCDPSession(page)
      try{
        await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0)})
        const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality:80})
        await writeFile(resolve(output,'../'+name+'.webp'),Buffer.from(data,'base64'))
      }finally{await cdp.detach()}
    }
    const captureResume=state=>captureWebp('route-storage-resume-'+state)
    const phase=name=>page.locator('.rt-run[data-phase='+name+']').waitFor()
    const calls=()=>page.evaluate(()=>window.gpsCalls)
    const button=name=>page.getByRole('button',{name,exact:true})
    const start=button('Start A finden')
    const guide=panel.locator('.rt-start-guide')
    const openLobby=panel.getByRole('button',{name:'Startlobby öffnen',exact:true})
    const lobby=panel.locator('.rt-start-lobby')
    const launch=lobby.getByRole('button',{name:'Lauf starten',exact:true})
    const runner=guide.locator('.rt-start-runner')
    const remember=panel.getByRole('checkbox',{name:'Training für diese Sitzung merken',exact:true})
    const ghost=panel.getByRole('checkbox',{name:'Gegen meinen Ghost laufen',exact:true})
    const challenge=panel.locator('button.rt-challenge')
    const safety=panel.getByRole('checkbox',{name:'Strecke und Auslauf vor Ort geprüft',exact:true})
    const replay=button('Replay der Bestzeit')
    const timeline=page.locator('section.st-timeline')
    const erase=button('Verlauf löschen')
    const saved='Training gemerkt · EXPLORER für diese Sitzung.'
    const train=page.getByRole('link',{name:'GPS-Training',exact:true})
    const back=page.getByRole('link',{name:'Zur Strecke',exact:true})
    const fix=async (step,interval=1000)=>{
      await page.clock.fastForward(interval)
      await page.evaluate(n=>window.fix(n),step)
    }
    async function stillWaiting(){
      await phase('waiting')
      assert.equal(await panel.getByRole('timer').count(),0,'The race clock started before a fresh post-tap fix')
    }
    async function beginAtA(){
      await runner.waitFor({state:'attached'})
      await stillWaiting()
      assert.equal(await lobby.count(),0,'Arrival at A opened the lobby automatically')
      const before=await calls()
      await openLobby.click()
      await lobby.waitFor()
      await stillWaiting()
      if(scenario==='finish'){
        // A second good observation in the lobby cannot start the timer.
        await fix(0,100)
        await stillWaiting()
        await capture('start-lobby')
        await page.clock.fastForward(100)
      }
      await launch.click()
      await stillWaiting()
      // On the first run this sample is newer than the last observation
      // but predates the tap. Otherwise it repeats the last timestamp.
      await page.evaluate(lag=>window.fix(0,lag),scenario==='finish'?50:0)
      await stillWaiting()
      await fix(0,100)
      await phase('running')
      await panel.getByRole('timer').filter({hasText:'0:00,00'}).waitFor()
      assert.equal(await guide.count()+await lobby.count(),0)
      assert.equal((await calls()).watch,before.watch,'Starting created a second GPS watch')
      assert.deepEqual((await calls()).clear,before.clear,'Starting retired the active GPS watch')
    }
    async function capture(name,detail=false) {
      await page.evaluate(async()=>{await document.fonts.ready})
      const {width}=page.viewportSize()
      if(!detail)assert.equal(await page.locator('.aero-dock,.runnit-game-dock').count(),0)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow at '+width)
      await page.screenshot({path:resolve(output,name+'-'+width+'.png'),animations:'disabled'})
      assert.deepEqual(errors,[])
    }
    async function briefing(name,sizes=[[320,568],[375,667],[440,956],[390,844]]) {
      for(const [width,height] of sizes) {
        await page.setViewportSize({width,height})
        await page.evaluate(()=>window.scrollTo(0,0))
        await capture(name)
        const box=await start.boundingBox()
        const gap=height-box.y-box.height
        assert.ok(gap<=62 && gap>=0,name+' start margin '+gap+' at '+width)
        const path=await panel.locator('.rt-briefing').boundingBox()
        assert.ok(path.height>=34,name+' course too small at '+width)
        for(const [control,text] of [[remember,'Optional'],[safety,'Pflicht']]){
          assert.ok(await control.evaluate((el,marker)=>{
            const row=el.closest('label'),tag=row.querySelector('small')
            const box=row.getBoundingClientRect(),label=tag.getBoundingClientRect()
            return box.height>=44&&box.top>=0&&box.bottom<=innerHeight&&row.scrollWidth<=row.clientWidth+1&&
              label.width>0&&label.left>=box.left&&label.right<=box.right&&tag.innerText===marker&&
              tag.contains(document.elementFromPoint(label.left+label.width/2,label.top+label.height/2))
          },text),name+' '+text+' label clipped at '+width)
        }
      }
    }
    async function result(name,time) {
      const hero=panel.locator('.st-result header')
      assert.equal(await hero.locator('.st-verdict b').textContent(),time)
      assert.match(await hero.textContent(),/Ohne Wertung.*Im Ziel.*GPS-Schätzung/s)
      assert.equal(await panel.locator('.rt-venue > svg.lucide-flag').count(),1)
      assert.equal(await panel.locator('.rt-self, .rt-venue :is(canvas,img,[data-view])').count(),0)
      const compared=name==='history-ghost-finish'
      assert.equal(await hero.locator('.st-gap').textContent(),compared?'7,20 s schneller als dein Ghost\nGPS-Schätzung':'GPS-Schätzung')
      assert.equal(await panel.locator('.rt-comparison').count(),compared?1:0)
      const actions=[back,button(history?'Ohne Ghost':'Noch einmal'),button('Zeitkarte')]
      assert.equal(await challenge.count(),history?1:0,'Only a retained trace can offer a rematch')
      if(history){
        assert.equal(await challenge.locator('span').textContent(),'Ghost fordern')
        assert.equal(await challenge.locator('strong').textContent(),'0:18,00')
        assert.ok(await challenge.isEnabled())
        actions.push(challenge)
      }
      assert.equal(await panel.locator('.st-record,.st-race-pair,.st-standing,[data-podium]').count(),0)
      assert.equal(await panel.getByRole('img',{name:/Streckenverlauf · Von Start A bis Ziel B/}).count(),1)
      assert.equal(await panel.locator('.rt-finish-course dt').filter({hasText:'Letzter Fix'}).count(),1)
      for (const [width,height] of [[320,568],[375,667],[844,390],[360,740],[440,956],[390,844]]) {
        await page.setViewportSize({width,height})
        await page.evaluate(()=>window.scrollTo(0,0))
        await capture(name)
        if(height>width){
          assert.ok(await hero.evaluate(el=>{
            const box=el.getBoundingClientRect()
            const verdict=el.querySelector('.st-verdict').getBoundingClientRect()
            const gap=el.querySelector('.st-gap').getBoundingClientRect()
            return verdict.top-box.top>=box.width*.36 && gap.bottom<=box.bottom &&
              gap.left>=box.left && gap.right<=box.right
          }),name+' obscured finish at '+width)
          const bottom=await panel.locator('.rt-finish-summary').evaluate(el=>el.getBoundingClientRect().bottom)
          assert.ok(height-bottom>=8 && height-bottom<=36,name+' bottom gap '+(height-bottom)+' at '+width)
        }
        for (const control of actions) {
          assert.ok(await control.evaluate(el=>{
            const box=el.getBoundingClientRect()
            return box.height>=44 && box.top>=0 && box.bottom<=innerHeight &&
              [box.top+3,box.bottom-3].every(y=>el.contains(document.elementFromPoint(box.x+box.width/2,y)))
          }),name+' action clipped at '+width)
        }
        if(compared && (width===320 || width===390))await captureWebp('aero-route-rematch-finish-'+width)
      }
      const cdp=await page.context().newCDPSession(page)
      try{
        await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:47,bottom:34,left:0,right:0}})
        await capture(name+'-insets')
        assert.ok(await panel.evaluate(el=>{
          const bounds=el.getBoundingClientRect()
          return bounds.top>=47 && bounds.bottom<=innerHeight-33 && bounds.bottom>=innerHeight-42
        }),'Result outside the safe area')
        await page.evaluate(()=>{document.documentElement.style.fontSize='125%'})
        await capture(name+'-zoom')
        for(const control of actions){
          await control.scrollIntoViewIfNeeded()
          assert.ok(await control.evaluate(el=>{
            const box=el.getBoundingClientRect()
            return el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
          }),'Result action unreachable with large type')
        }
      }finally{
        await page.evaluate(()=>{document.documentElement.style.removeProperty('font-size');scrollTo(0,0)})
        await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{}})
        await cdp.detach()
      }
    }
    async function previewCard(){
      // Never open the actual OS sheet. Inspect only the fixture PNG and
      // intercept the explicit second gesture with the local Web Share stub.
      assert.deepEqual(await page.evaluate(()=>window.outgoing),[])
      assert.deepEqual(await page.evaluate(()=>window.exportLabels),[])
      await button('Zeitkarte').click()
      const dialog=page.getByRole('dialog',{name:'Deine Zeitkarte'})
      const png=dialog.locator('img')
      await png.waitFor()
      assert.match(await png.getAttribute('alt'),/0:10,80.*Training, ungeprüft/)
      await png.evaluate(async img=>img.decode())
      assert.deepEqual(await png.evaluate(el=>[el.naturalWidth,el.naturalHeight]),[1080,1080])
      assert.deepEqual(await page.evaluate(()=>window.exportLabels),[
        'Street Routes · GPS','0:10,80','Persönliche Laufzeit  ·  Training  ·  ungeprüft'])
      assert.deepEqual(await page.evaluate(()=>window.outgoing),[])
      assert.deepEqual(await page.evaluate(()=>window.finishBounds),[[0,0,1080,720]])
      for (const [width,height] of [[320,568],[844,390],[440,956],[390,844]]){
        await page.setViewportSize({width,height})
        await capture('route-card')
        for(const [role,name] of [['button','Zeitkarte schließen'],['link','PNG speichern'],['button','Teilen']]){
          assert.ok(await dialog.getByRole(role,{name,exact:true}).evaluate(el=>{
            const box=el.getBoundingClientRect()
            return box.top>=0 && box.bottom<=innerHeight && box.height>=44 && box.width>=44 &&
              [box.top+4,box.bottom-4].every(y=>el.contains(document.elementFromPoint(box.x+box.width/2,y)))
          }),name+' clipped at '+width)
        }
      }
      await page.keyboard.press('Escape')
      await dialog.waitFor({state:'hidden'})
      assert.ok(await button('Zeitkarte').evaluate(el=>document.activeElement===el))
      await button('Zeitkarte').click()
      await png.waitFor()
      await button('Zeitkarte schließen').click()
      await dialog.waitFor({state:'hidden'})
      assert.deepEqual(await page.evaluate(()=>window.outgoing),[])
      await button('Zeitkarte').click()
      await dialog.getByRole('button',{name:'Teilen',exact:true}).click()
      await dialog.waitFor({state:'hidden'})
      assert.deepEqual(await page.evaluate(()=>window.outgoing),[[['files'],1,'RUNNIT.png','image/png']])
    }
    async function detail(){
      const before=reads
      expectPrivate('detail')
      await Promise.all([
        // The crew client caches a missing endpoint for the full login.
        ...(crewMissing?[inboxRPC]:[inboxRPC,'/rest/v1/rpc/rival_crew_inbox']).map(path=>
          page.waitForResponse(r=>r.url()===backend+path && r.request().method()==='POST' && r.status()===404)),
        back.click()
      ])
      await page.waitForURL(origin+'/routes?id='+id)
      await page.getByRole('heading',{name:course.name,exact:true}).waitFor()
      await train.waitFor()
      assert.ok(reads>before,'Detail must revalidate the private course')
      assert.deepEqual(menuIdentities,[],'Unmatched login verification after leaving training')
      assert.equal(await timeline.count(),0,'No automatic replay')
    }
    async function training(){
      const before=reads
      assert.deepEqual(menuIdentities,[],'Unmatched menu login verification before training')
      expectPrivate('detail')
      await train.click()
      await page.waitForURL(origin+'/routes?run='+id)
      await phase('idle')
      assert.ok(reads>before,'Training must revalidate the private course')
      assert.equal(await safety.isChecked(),false)
      assert.equal(await remember.isChecked(),false)
      assert.ok(await start.isDisabled())
    }
    async function noStorage(){
      assert.equal(await page.evaluate(({name,id,attempts,points})=>[localStorage,sessionStorage].some(storage=>
        Object.keys(storage).some(key=>{
          const text=key+' '+storage.getItem(key)
          return attempts.some(attempt=>text.includes(attempt))||text.includes(id)||text.includes(name)||
            points.slice(1).some(point=>text.includes(JSON.stringify(point)))||
            /explorer|"medal"|longitude|latitude|gps_trace|"ms":(?:12000|18000|10800)\b/i.test(text)
        })),{...course,attempts}),false,'Session award, private path, slot identifier, trace or GPS in browser storage')
    }
    async function historyIndex(remembered){
      const before=await calls(),slotChecks=checks.slice(),detailReads=reads
      if(remembered)await page.locator('.aero-dock a[href="/profile"]').click()
      if(unavailable&&remembered)sprintHold=Promise.withResolvers()
      await page.locator('.st-club .st-shortcuts a[href="/stats"]').click()
      const card=page.getByRole('region',{name:'Gemerkte Streckentrainings'})
      if(!remembered){
        await page.locator('.account-history .st-debut').waitFor()
        assert.equal(await card.count(),0,'Removed training remained in account history')
        assert.equal(reads,detailReads)
        return
      }
      const filters=page.getByRole('group',{name:'Läufe anzeigen'})
      await filters.waitFor()
      await card.waitFor()
      assert.equal(await page.locator('.account-history .st-debut').count(),0)
      if(unavailable)await page.getByText('Läufe werden geladen …',{exact:true}).waitFor()
      await filters.getByRole('button',{name:'60 m',exact:true}).click()
      if(unavailable){
        sprintHold.resolve()
        await page.locator('.account-history [role=alert]').getByRole('button',{name:'Erneut laden'}).waitFor()
        assert.equal(await page.locator('.account-history .st-debut').count(),0)
        assert.equal(await button('60 m').getAttribute('aria-pressed'),'true')
      }else await page.locator('.account-history .st-debut').waitFor()
      assert.equal(await card.count(),0,'A free course was listed as a sprint')
      await filters.getByRole('button',{name:'Routen',exact:true}).click()
      const entry=card.locator('.st-row')
      await entry.waitFor()
      assert.deepEqual(await entry.locator('strong').allTextContents(),['Zuletzt0:18,00','Bestzeit0:18,00'])
      assert.doesNotMatch(await card.textContent(),/Aero Park/)
      assert.equal(reads,detailReads,'Listing training fetched private geometry')
      const toHistory=page.getByRole('link',{name:'Zurück zum Verlauf',exact:true})
      if(unavailable){
        async function captureControls(state,controls,aboveDock=false){
          const snapshot=await page.context().newCDPSession(page)
          try{
            for(const [width,height] of [[320,568],[390,844]]){
              await page.setViewportSize({width,height})
              await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0)})
              for(const control of controls)assert.ok(await control.evaluate((el,checkDock)=>{
                const box=el.getBoundingClientRect()
                const bottom=document.querySelector('.aero-base')?.getBoundingClientRect().top??innerHeight
                return box.height>=44 && box.left>=0 && box.right<=innerWidth &&
                  (!checkDock || box.top>=0 && box.bottom<=bottom && el.scrollWidth<=el.clientWidth) &&
                  el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
              },aboveDock),state+' control covered at '+width)
              const {data}=await snapshot.send('Page.captureScreenshot',{format:'webp',quality:80})
              await writeFile(resolve(output,'../route-storage-'+state+'-'+width+'.webp'),Buffer.from(data,'base64'))
            }
          }finally{await snapshot.detach()}
        }
        const alert=page.locator('.account-history [role=alert]').filter({hasText:'Sprintzeiten'})
        await alert.waitFor()
        assert.equal(await button('Routen').getAttribute('aria-pressed'),'true')
        await captureControls('sprints-failed',[button('Routen'),alert.getByRole('button'),entry,
          card.getByRole('link',{name:'Alle Strecken',exact:true})],true)
        const retries=profileReads.filter(path=>path==='/rest/v1/duel_results').length
        sprintHold=undefined
        await alert.getByRole('button',{name:'Erneut laden'}).tap()
        await alert.waitFor({state:'hidden'})
        await page.getByText('Läufe werden geladen …',{exact:true}).waitFor({state:'hidden'})
        assert.equal(profileReads.filter(path=>path==='/rest/v1/duel_results').length,retries+1)
        assert.equal(await button('Routen').getAttribute('aria-pressed'),'true')
        assert.deepEqual(await entry.locator('strong').allTextContents(),['Zuletzt0:18,00','Bestzeit0:18,00'])
        assert.equal(reads,detailReads)
        assert.deepEqual(await calls(),before)
        console.log('Route filters and remembered training survived delayed, failed and retried sprint history')
        unavailableReply='failed'
        expectPrivate('detail')
        await entry.tap()
        await button('Erneut versuchen').waitFor()
        await erase.tap()
        await button('Behalten').tap()
        await erase.waitFor()
        const safe=async()=>{
          assert.equal(await page.locator('.rt-view,.rt-times,.st-timeline').count(),0)
          assert.equal(await train.count()+await replay.count(),0)
          assert.doesNotMatch(await page.locator('main.account-routes').innerText(),/Aero Park/)
          assert.match(await page.locator('.rt-unavailable').innerText(),/0:18,00/)
        }
        await safe()
        await toHistory.tap()
        await entry.waitFor()
        assert.equal(await button('Routen').getAttribute('aria-pressed'),'true')
        unavailableReply=undefined
        expectPrivate('detail')
        await entry.tap()
        await replay.tap()
        await timeline.waitFor()
        await button('Replay starten').tap()
        await button('Pause').waitFor()
        // A second device removed the private version during a short
        // app switch. Both notifications can arrive in one JS task.
        unavailableReply='gone'
        expectPrivate('detail')
        assert.ok(await timeline.evaluate(el=>{
          Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'})
          document.dispatchEvent(new Event('visibilitychange'))
          const detached=!el.isConnected && !document.querySelector('.rt-view,.rt-times')
          delete document.visibilityState
          document.dispatchEvent(new Event('visibilitychange'))
          return detached
        }),'Previous route and replay remained mounted during suspension')
        await page.getByRole('heading',{name:'Strecke nicht verfügbar'}).waitFor()
        await safe()
        console.log('Private course removed while away: no stale path, playback or GPS after a fast return')
        await captureControls('removed',[toHistory,erase])
        await erase.tap()
        await button('Verlauf endgültig löschen').tap()
        await page.getByText('Trainingsverlauf gelöscht.',{exact:true}).waitFor()
        // Even with the last training gone, the route directory belongs to
        // this session and must not wait for a successful sprint request.
        sprintHold=Promise.withResolvers()
        await toHistory.tap()
        await page.getByText('Läufe werden geladen …',{exact:true}).waitFor()
        const directory=page.getByRole('link',{name:'Strecken öffnen',exact:true})
        await directory.waitFor()
        sprintHold.resolve()
        await alert.waitFor()
        await page.getByRole('heading',{name:'Deine Street Routes'}).waitFor()
        assert.equal(await button('Routen').getAttribute('aria-pressed'),'true')
        assert.equal(await card.count(),0)
        assert.equal(await page.locator('.account-history .st-debut').count(),0)
        await captureControls('cleared-offline',[button('Routen'),alert.getByRole('button'),directory],true)
        assert.equal(pendingRead,undefined)
        expectPrivate('directory')
        await directory.tap()
        await page.getByText(/Wähle beim Speichern .*Privat/).waitFor()
        assert.equal(await page.locator('.rt-course').count(),0)
        assert.equal(documents,1)
        console.log('Course directory opened after clearing the last training during a sprint outage')
        assert.equal(reads,detailReads+3)
        assert.deepEqual(await calls(),before)
        assert.deepEqual(checks,slotChecks)
        await noStorage()
        return
      }
      const cdp=await page.context().newCDPSession(page)
      try{
        for(const [width,height] of [[320,568],[390,844]]){
          await page.setViewportSize({width,height})
          await entry.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
          await page.evaluate(()=>document.fonts.ready)
          assert.ok(await entry.evaluate(el=>{
            const box=el.getBoundingClientRect()
            return box.height>=44 && el.scrollWidth<=el.clientWidth && box.left>=0 && box.right<=innerWidth &&
              el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
          }),'Training link clipped at '+width)
          const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality:80})
          await writeFile(resolve(output,'../route-storage-history-'+width+'.webp'),Buffer.from(data,'base64'))
        }
      }finally{await cdp.detach()}
      expectPrivate('detail')
      await entry.tap()
      await train.waitFor()
      await erase.waitFor()
      assert.equal(reads,detailReads+1,'Opening from history must recheck the private version')
      await toHistory.tap()
      await entry.waitFor()
      assert.equal(await button('Routen').getAttribute('aria-pressed'),'true')
      expectPrivate('detail')
      await entry.tap()
      await train.waitFor()
      await erase.waitFor()
      assert.equal(reads,detailReads+2,'Returning to a course must recheck the version again')
      assert.equal(await timeline.count(),0,'No automatic playback from the history list')
      assert.deepEqual(await calls(),before,'History triggered GPS')
      assert.deepEqual(checks,slotChecks,'History triggered training admission')
      await noStorage()
    }
    async function explorer(earned){
      const before=await calls(),slotChecks=checks.slice(),readCount=profileReads.length
      const profile=page.locator('.st-club')
      const pin=profile.locator('.st-award').filter({hasText:'EXPLORER'})
      const xp=earned?50:0
      async function verifyProfile(pinned){
        await page.waitForURL(origin+'/profile')
        await profile.locator('.st-entry progress').waitFor()
        assert.equal(await profile.locator('.st-entry .sr-welcome span').textContent(),'Level 1 · '+xp+' XP')
        assert.equal(await profile.locator('.st-last').count(),0,'Training became a sprint result')
        assert.equal(await pin.count(),pinned?1:0)
        await noStorage()
      }
      async function shots(name,target){
        for(const [width,height] of [[320,568],[390,844]]){
          await page.setViewportSize({width,height})
          await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
          assert.ok(await target.evaluate(el=>{
            const box=el.getBoundingClientRect()
            return box.top>=0 && box.bottom<=document.querySelector('.aero-dock').getBoundingClientRect().top
          }),name+' clipped at '+width)
          await capture(name,true)
        }
      }
      await page.locator('.aero-dock a[href="/profile"]').click()
      await verifyProfile(false)
      await profile.locator('.st-shortcuts a[href^="/dna"]').click()
      await button('Belohnungen').click()
      const medal=page.locator('.soc-awards .soc-line').filter({hasText:'EXPLORER'})
      await medal.waitFor()
      assert.equal(new URL(page.url()).pathname,'/dna')
      assert.equal(new URL(page.url()).searchParams.get('tab'),'awards')
      assert.equal(await page.locator('.soc-progress span').textContent(),xp+' XP')
      assert.equal(await page.locator('.soc-awards .soc-earned').count(),earned?1:0)
      assert.match(await medal.textContent(),/Erste gemerkte Street Route · nur diese Sitzung/)
      const choose=button('EXPLORER im Profil')
      const badge=page.getByRole('img',{name:'Dein Abzeichen · EXPLORER',exact:true})
      assert.equal(await badge.count(),0)
      if(earned){
        assert.match(await medal.textContent(),/\+50 XP/)
        assert.equal(await choose.getAttribute('aria-pressed'),'false')
        const storage=()=>page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]))
        const prior=await storage()
        await choose.click()
        await badge.waitFor()
        assert.equal(await choose.getAttribute('aria-pressed'),'true')
        assert.equal(await storage()===prior,true,'Pinning EXPLORER changed browser storage')
        await shots('history-explorer',medal)
      }else{
        assert.equal(await choose.count(),0)
        assert.match(await medal.textContent(),/Offen/)
        if(history)await shots('history-explorer-cleared',medal)
      }
      await noStorage()
      await page.getByRole('link',{name:'Zurück zum Profil',exact:true}).click()
      await verifyProfile(earned)
      if(earned){
        await shots('history-explorer-profile',pin)
        expectPrivate('directory')
        await profile.locator('.st-shortcuts a[href="/routes"]').click()
        const detailReads=reads
        const entry=page.locator('.rt-course[href="/routes?id='+id+'"]')
        await entry.waitFor()
        expectPrivate('detail')
        await entry.click()
        await train.waitFor()
        assert.ok(reads>detailReads)
        await erase.waitFor()
      }
      for(const path of ['/rest/v1/duel_results','/rest/v1/ghost_run_sessions'])
        assert.equal(profileReads.slice(readCount).filter(p=>p===path).length,3)
      assert.deepEqual(await calls(),before,'Profile triggered GPS')
      assert.deepEqual(checks,slotChecks,'Profile changed training admission')
      assert.equal(documents,1,'Navigating to an award reloaded the session')
      assert.deepEqual(errors,[])
    }

    if(scenario==='recovery')await page.addInitScript(([hint,match,key,finish])=>{
      localStorage.setItem(hint,match)
      localStorage.setItem(key,finish)
    },[hintKey,duel,legacyKey,oldFinish])
    expectPrivate('detail')
    await page.goto(origin+'/routes?run='+(shared?'shared-':'')+id)
    await phase('idle')
    assert.ok(reads>0)
    assert.ok(await start.isDisabled())
    assert.equal(await remember.isChecked(),false)
    assert.equal(await ghost.count(),0)
    if(history){
      await remember.check()
      assert.ok(await start.isDisabled(),'Remembering a run is not start consent')
      await capture('history-opt-in')
      const box=await start.boundingBox()
      assert.ok(box.y+box.height<=page.viewportSize().height,'Start action clipped after opt-in')
    }
    if(scenario==='finish'){
      assert.ok(await remember.evaluate(el=>!el.required&&
        document.getElementById(el.getAttribute('aria-describedby'))?.textContent==='Optional'))
      assert.ok(await safety.evaluate(el=>el.required&&!el.checked))
      const borders=await panel.locator('.rt-choice').evaluateAll(rows=>rows.map(row=>getComputedStyle(row).borderTopColor))
      assert.notEqual(borders[0],borders[1],'Safety must be visually distinct from storage')
      await briefing('ready')
    }
    await safety.check()
    assert.equal(await remember.isChecked(),history)
    assert.ok(await start.isEnabled(),'Safety confirmation must suffice without opting into storage')
    if(scenario==='finish')await briefing('safety-only',[[320,568],[390,844]])
    assert.deepEqual(await calls(),{watch:0,clear:[],single:0})
    assert.equal(checks.length,0,'No admission before explicit consent and start')
    if(scenario==='cancel'){
      await page.evaluate(()=>{window.holdIdentity=true})
      await start.click()
      await page.locator('html[data-identity=pending]').waitFor({state:'attached'})
      await phase('checking')
      await page.clock.fastForward(10000)
      await phase('error')
      assert.equal(await page.evaluate(()=>window.identityAborted),true)
      assert.equal(await panel.locator('.rt-gps b').innerText(),'Nicht gestartet')
      assert.match(await panel.innerText(),/Konto konnte nicht geprüft werden/)
      assert.doesNotMatch(await panel.innerText(),/melde dich erneut an/i)
      assert.equal(await safety.isChecked(),false)
      assert.ok(await start.isDisabled())
      assert.deepEqual(checks,[])
      assert.deepEqual(await calls(),{watch:0,clear:[],single:0})
      await captureResume('identity-timeout')
      await safety.check()
    }
    if(scenario==='recovery'){
      const active=['identity',...versionCheck,'duel']
      const exact=[...active,'exact']
      const claimed=[...exact,'identity','probe','claim']
      const stored=()=>page.evaluate(keys=>keys.map(key=>localStorage.getItem(key)),[hintKey,legacyKey,sixtyKey])
      // Keep one page and login. Only the fixture retires a receipt or restores
      // the old hint between explicit starts, never the route under test.
      const failures=['uncounted-active','failed','missing','uncounted']
      const blockedKeys=new Map([['unreadable-hint',hintKey],['unreadable-legacy',legacyKey],['unreadable-60',sixtyKey]])
      const blockRead=key=>page.evaluate(blocked=>{
        const get=Storage.prototype.getItem
        Storage.prototype.getItem=function(key){
          if(this===localStorage && key===blocked)throw new DOMException('Blocked','SecurityError')
          return get.call(this,key)
        }
        window.restoreRead=()=>{Storage.prototype.getItem=get;delete window.restoreRead}
      },key)
      const future=JSON.stringify({...JSON.parse(newFinish),startedAt:now+60000})
      for(const mode of ['pending',...blockedKeys.keys(),'clock','readable',...failures,'new-hint','new-finish','empty']){
        recovery=mode
        const legacy=mode==='pending'?oldFinish:mode==='unreadable-legacy'?receipt(duel,50):null
        const sprint=mode==='clock'?future:mode==='unreadable-60'?newFinish:null
        if(mode!=='pending'){
          await page.evaluate(([key,value,old,newer,first,second])=>{
            localStorage.setItem(key,value)
            if(first)localStorage.setItem(old,first)
            else localStorage.removeItem(old)
            if(second)localStorage.setItem(newer,second)
            else localStorage.removeItem(newer)
          },[hintKey,duel,legacyKey,sixtyKey,legacy,sprint])
          await safety.check()
        }
        if(blockedKeys.has(mode))await blockRead(blockedKeys.get(mode))
        const before=checks.length
        const claims=mode==='new-hint'||mode==='new-finish'||mode==='empty'
        const release=claims?page.waitForResponse(r=>sent('release')(r.request())):null
        await start.click()
        if(mode==='empty'){
          await phase('waiting')
          assert.deepEqual(checks.slice(before),[...claimed,...versionCheck])
          assert.equal((await calls()).watch,1)
          assert.deepEqual(await stored(),[duel,null,null])
          await button('Abbrechen').click()
        }
        await phase('error')
        await release
        assert.ok(await start.isDisabled())
        if(mode!=='empty'){
          if(blockedKeys.has(mode)){
            await page.evaluate(()=>window.restoreRead())
            assert.match(await panel.innerText(),/Speicherzugriff/)
            assert.equal(await page.getByRole('link',{name:'Zur Duellkarte'}).count(),0)
          }else if(mode==='clock'){
            assert.match(await panel.innerText(),/automatische Uhrzeit/)
            await page.getByRole('link',{name:'Zur Duellkarte'}).waitFor()
          }else if(failures.includes(mode))assert.match(await panel.innerText(),/Duellprüfung fehlgeschlagen/)
          else await page.getByRole('link',{name:'Zur Duellkarte'}).waitFor()
          assert.deepEqual(await calls(),{watch:0,clear:[],single:0})
        }else assert.deepEqual((await calls()).clear,[0])
        assert.doesNotMatch(await panel.innerText(),/75\s*m|12,34/)
        assert.deepEqual(await stored(),[mode==='new-hint'?replacement:duel,
          legacy,mode==='new-finish'?newFinish:sprint],mode)
        const expected=mode==='pending'||mode==='clock'||blockedKeys.has(mode)?[]:mode==='uncounted-active'?active:!claims?exact:
          [...claimed,...(mode==='empty'?versionCheck:[]),'release']
        assert.deepEqual(checks.slice(before),expected,mode)
        if(claims){generation++;attempt=undefined}
      }
      // A receipt becomes unreadable after the reservation. The next
      // observation must stop GPS, release once and leave the receipt alone.
      recovery='lost-access'
      const before=checks.length
      await safety.check()
      await start.click()
      await phase('waiting')
      assert.equal((await calls()).watch,2)
      await blockRead(sixtyKey)
      await page.evaluate(([key,value])=>localStorage.setItem(key,value),[sixtyKey,newFinish])
      await Promise.all([
        page.waitForResponse(r=>sent('release')(r.request())),
        page.evaluate(()=>window.fix(0))
      ])
      await phase('error')
      assert.match(await panel.innerText(),/Speicherzugriff/)
      await page.evaluate(()=>{window.restoreRead();window.fix(12)})
      await page.clock.fastForward(61000)
      assert.deepEqual(await stored(),[duel,null,newFinish])
      assert.deepEqual((await calls()).clear,[0,0])
      assert.ok(await start.isDisabled())
      assert.equal(await safety.isChecked(),false)
      assert.deepEqual(checks.slice(before),[...claimed,...versionCheck,'release'])
      assert.equal(attempts.length,4)
      console.log('Route storage: unreadable 50/60 m receipts blocked admission, lost access released GPS and slot once')
      await noStorage()
      assert.deepEqual(errors,[])
      await page.close()
      console.log('recovery ok: exact hint reads, protected finishes and delayed claims')
      continue
    }
    if(['removed','removed-after-claim','mismatched'].includes(scenario)){
      const released=scenario==='removed'?null:page.waitForRequest(sent('release'))
      await Promise.all([released,start.click()])
      await page.getByRole('heading',{name:'Strecke nicht verfügbar',exact:true}).waitFor()
      assert.equal(await panel.count(),0)
      await page.clock.fastForward(61000)
      assert.deepEqual(checks,scenario==='removed'?['identity',...versionCheck]:[...admitted,'release'])
      assert.deepEqual(await calls(),{watch:0,clear:[],single:0})
      await noStorage()
      assert.deepEqual(errors,[])
      await page.close()
      console.log(scenario,'ok')
      continue
    }
    if(scenario==='finish'){
      try {
        await Promise.all([page.waitForRequest(sent('claim')),start.click()])
        await phase('checking')
        assert.deepEqual(await calls(),{watch:0,clear:[],single:0},'GPS must wait for claim confirmation')
      } finally { claimGate.resolve() }
    }else await start.click()
    if(shared){
      await phase('waiting')
      assert.deepEqual(checks,admitted)
      const released=page.waitForResponse(r=>sent('release')(r.request()))
      await fix(0)
      await beginAtA()
      for(let i=1;i<=12;i++)await fix(i)
      await phase('finished')
      await released
      assert.match(await panel.innerText(),/0:12,00/)
      const before=await calls()
      assert.deepEqual(before.clear,[0])
      assert.equal(before.watch,1)
      for(const changed of [false,true]){
        unavailableReply=changed?'changed':undefined
        expectPrivate('detail')
        resumeHold=Promise.withResolvers()
        try{
          assert.ok(await panel.evaluate(el=>{
            document.dispatchEvent(new Event('pause'))
            const hidden=!el.isConnected
            document.dispatchEvent(new Event('resume'))
            return hidden
          }))
          await page.getByText('Freigabe wird geprüft …',{exact:true}).waitFor()
          assert.doesNotMatch(await page.locator('main.account-routes').innerText(),/Aero Park|0:12,00/)
        }finally{resumeHold.resolve();resumeHold=undefined}
        if(!changed){
          await phase('finished')
          assert.match(await panel.innerText(),/0:12,00/)
          await captureResume('shared-finish')
        }else{
          await page.getByText('Diese Streckenversion ist nicht mehr verfügbar.',{exact:true}).waitFor()
          assert.equal(await panel.count(),0)
          assert.doesNotMatch(await page.locator('main.account-routes').innerText(),/Aero Park|0:12,00/)
        }
      }
      assert.deepEqual(verifiedReads,['detail','detail','detail'])
      assert.deepEqual(await calls(),before)
      assert.deepEqual(checks,[...admitted,'release'])
      await noStorage()
      assert.deepEqual(errors,[])
      await page.close()
      console.log('Shared finish survived app switch only for the same course, no repeat GPS or reservation')
      continue
    }
    if (scenario==='duel') {
      await phase('error')
      await page.getByRole('link',{name:'Zur Duellkarte'}).waitFor()
      assert.deepEqual(checks,['identity',...versionCheck,'duel'])
      assert.deepEqual(await calls(),{watch:0,clear:[],single:0})
      await capture('duel')
    } else if (scenario==='missing-slot') {
      await phase('error')
      assert.match(await panel.innerText(),/GPS-Training ist auf diesem Server noch nicht verfügbar/)
      assert.doesNotMatch(await panel.innerText(),/Verbindung|Lauf gestoppt|Trainingsplatz/)
      assert.equal(await start.count(),0)
      assert.equal(await panel.getByRole('checkbox').count(),0)
      const preview=button('Rennvorschau ohne GPS')
      for (const [width,height] of [[320,568],[390,844]]) {
        await page.setViewportSize({width,height})
        await page.evaluate(()=>window.scrollTo(0,0))
        await capture(scenario)
        for(const control of [back,preview])await control.click({trial:true})
      }
      await preview.click()
      const dialog=page.getByRole('dialog',{name:'Streckenvorschau'})
      await dialog.getByRole('button',{name:'Vorschau schließen'}).click()
      await dialog.waitFor({state:'hidden'})
      assert.deepEqual(await calls(),{watch:0,clear:[],single:0})
    } else if (scenario==='unknown-slot' || scenario==='claim-denied') {
      await phase('error')
      assert.equal(await panel.locator('.rt-gps b').innerText(),'Nicht gestartet')
      assert.match(await panel.innerText(),/Trainingsplatz/)
      assert.deepEqual(await calls(),{watch:0,clear:[],single:0})
      assert.ok(await start.isDisabled())
      await capture(scenario)
    } else {
      await phase('waiting')
      assert.deepEqual(checks,admitted)
      if(scenario==='cancel'){
        await page.evaluate(()=>window.rejectOldIdentity())
        await page.clock.fastForward(100)
        assert.ok(await page.evaluate(()=>!!localStorage.getItem('sb-runnit-preview-auth-token')))
        assert.equal((await calls()).watch,1)
        await phase('waiting')
      }
      assert.equal((await calls()).maximumAge,0)
      await page.evaluate(()=>window.fix(0,10000))
      await stillWaiting()
      assert.ok(await openLobby.isDisabled(),'An old position at A must not unlock the lobby')
      assert.equal(await runner.count(),0)
      await fix(3)
      await guide.locator('.rt-start-distance').filter({hasText:'28 m'}).waitFor()
      await stillWaiting()
      assert.ok(await openLobby.isDisabled(),'A runner 28 m from A could enter the lobby')
      assert.equal(await lobby.count(),0)
      assert.equal(await guide.locator('.rt-start-dial').count(),0)
      assert.equal(await guide.locator('.rt-briefing').count(),0)
      // The runner is a zero-size geographic anchor. In this eastbound
      // fixture, the start must appear west of it on the local map.
      await runner.waitFor({state:'attached'})
      assert.ok(await guide.evaluate(el=>{
        const a=el.querySelector('.rt-start-pin').getBoundingClientRect()
        const p=el.querySelector('.rt-start-runner').getBoundingClientRect()
        const b=el.getBoundingClientRect()
        return a.width>0 && a.height>0 && a.left>=b.left && a.left+a.width/2<p.x &&
          p.x<=b.right && p.y>=b.top && p.y<=b.bottom
      }),'A must be visible west of the runner without loading external map data')
      if (['finish','permission','late-denial','lost'].includes(scenario)) {
        if(scenario==='finish')for(const [width,height] of [[320,568],[844,390],[390,844]]){
          await page.setViewportSize({width,height})
          await capture('waiting')
        }
        await page.clock.fastForward(2100)
        assert.equal((await calls()).single,1)
      }
      if(scenario==='lost'){
        // The watch loses its provider while the first one-shot is still
        // pending. A stationary runner at A needs the next scheduled read.
        await page.evaluate(()=>window.failWatch(0,2))
        await panel.getByText(/GPS kurzzeitig nicht verfügbar/).waitFor()
        assert.equal(await runner.count(),0)
        assert.ok(await openLobby.isDisabled())
        await page.clock.fastForward(2100)
        assert.equal((await calls()).single,2,'Old provider blocked a fresh GPS read')
        await page.evaluate(()=>{
          window.fix(0,-1000) // future timestamp cannot clear the outage
          window.fix(0,2100) // acquired at the outage, before recovery
          window.startSingle(0) // obsolete request, even with a current timestamp
        })
        await page.clock.fastForward(2100)
        await phase('waiting')
        assert.ok(await openLobby.isDisabled(),'An obsolete callback unlocked the lobby after GPS loss')
        assert.equal((await calls()).single,2,'Obsolete callback unlocked a second live request')
        await page.evaluate(()=>window.startSingle(1))
        console.log('Stationary GPS recovery used a fresh request after provider loss, ignoring future and superseded fixes')
      }else{
        if(scenario==='late-denial')await page.evaluate(()=>window.failWatch(0,2))
        await fix(0)
      }
      await beginAtA()
      if (completes) {
        if(!history)await page.evaluate(()=>window.failSingle(0,3))
        await phase('running')
        assert.equal(await panel.locator('.rt-ghost').count(),0)
        for(let i=1;i<=12;i++){
          // Both first attempts reach the 15 s renewal deadline, one after
          // an extra wait at A and the other with a slower training pace.
          const advance=()=>fix(history&&i>10?20-i:i,history?1500:1000)
          if(i===(history?9:11))await Promise.all([page.waitForResponse(r=>sent('renew')(r.request())),advance()])
          else await advance()
          if(i===6 && !history){
            await phase('running')
            const live=panel.locator('.rt-live-progress')
            const total=Number(await live.locator('progress').getAttribute('max'))
            const labels=await live.locator('span').allTextContents()
            assert.equal(labels.length,2)
            assert.equal(labels.reduce((sum,text)=>sum+Number(text.match(/(\d+) m$/)[1]),0),Math.round(total))
            for (const [width,height] of [[320,568],[844,390],[390,844]]) {
              await page.setViewportSize({width,height})
              await capture('running')
              assert.ok((await button('Abbrechen').boundingBox()).height>=44)
            }
          }
        }
        await phase('finished')
        assert.match(await panel.innerText(),/ohne Wertung/i)
        assert.match(await panel.innerText(),history?/18[.,]00/:/12[.,]00/)
        assert.equal((await panel.textContent()).includes(saved),history)
      } else {
        if (scenario==='late-denial') {
          // The platform dialog outlives the 15.5 s UI deadline. The watch
          // remains healthy and keeps its reservation until access is denied.
          const renewed=page.waitForResponse(r=>sent('renew')(r.request()))
          for(let i=0;i<16;i++)await fix(1)
          await renewed
          await phase('running')
          assert.deepEqual((await calls()).clear,[])
          await Promise.all([page.waitForResponse(r=>sent('release')(r.request())),
            page.evaluate(()=>window.failSingle(0,1))])
          await phase('error')
          assert.ok(await start.isDisabled())
        }
        if (scenario==='permission') {
          const release=()=>page.waitForResponse(response=>sent('release')(response.request()))
          await Promise.all([release(),button('Abbrechen').click()])
          await phase('error')
          assert.deepEqual((await calls()).clear,[0])
          assert.ok(await start.isDisabled())
          generation++
          attempt=undefined
          await safety.check()
          await start.click()
          await phase('waiting')
          assert.equal(attempts.length,2)
          await page.clock.fastForward(2100)
          assert.equal((await calls()).single,2)
          await fix(0)
          await beginAtA()
          // Both retired callbacks may arrive after watch ID 0 was reused.
          await page.evaluate(()=>{window.failSingle(0,1);window.failWatch(0,1)})
          await fix(1)
          await panel.getByRole('timer').filter({hasText:'0:01,00'}).waitFor()
          assert.deepEqual((await calls()).clear,[0])
          // Denial on the live one-shot must stop without waiting for the
          // next watch error or advancing the GPS watchdog.
          await Promise.all([release(),page.evaluate(()=>window.failSingle(1,1))])
          await phase('error')
          assert.ok(await start.isDisabled())
        }
        if (scenario==='renew-denied') {
          // Continue feeding fresh samples until the renewal is denied.
          for(let i=0;i<13;i++)await fix(1)
        }
        if (scenario==='expired-slot') await page.clock.fastForward(600)
        if (scenario==='lost') await page.clock.fastForward(MAX_LIVE_FIX_AGE_MS+1000)
        if (scenario==='cancel') await button('Abbrechen').click()
        if (scenario==='background') {
          resumeHold=Promise.withResolvers()
          try{
            const before=reads
            const release=page.waitForRequest(sent('release'))
            await panel.evaluate(el=>{
              const audio=document.createElement('audio')
              el.append(audio)
              audio.dispatchEvent(new Event('pause',{bubbles:true}))
              audio.remove()
              if(!el.isConnected||window.gpsCalls.clear.length)throw Error('Media pause stopped training')
              document.dispatchEvent(new Event('pause'))
              if(el.isConnected||window.gpsCalls.clear.length!==1)throw Error('GPS still active after Capacitor pause')
              window.fix(12)
              window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
              window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
            })
            await release
            await page.locator('dialog.runnit-session-check').waitFor({state:'hidden'})
            await page.clock.fastForward(250)
            assert.equal(reads,before,'Page restoration lifted the app pause')
            assert.equal(await panel.count(),0)
            assert.deepEqual((await calls()).clear,[0])
            expectPrivate('detail')
            await page.evaluate(()=>document.dispatchEvent(new Event('resume')))
            await page.getByText('Private Strecke wird geprüft …',{exact:true}).waitFor()
            await page.evaluate(()=>window.fix(12))
            assert.equal(await panel.count(),0)
            assert.deepEqual((await calls()).clear,[0])
            assert.doesNotMatch(await page.locator('main.account-routes').innerText(),/Aero Park/)
          }finally{resumeHold.resolve();resumeHold=undefined}
        }
        await phase('error')
        assert.equal(await panel.locator('.rt-gps b').innerText(),'Lauf gestoppt')
        if(scenario==='cancel')await captureResume('stopped')
        assert.match(await panel.innerText(),{lost:/GPS-Signal verloren/,cancel:/abgebrochen/i,background:/Hintergrund/,
          permission:/Kein Zugriff auf den Standort/,'late-denial':/Kein Zugriff auf den Standort/,'renew-denied':/Trainingsplatz/,'expired-slot':/Trainingsplatz/}[scenario])
      }
      await fix(12)
      await phase(completes?'finished':'error')
      assert.equal((await calls()).watch,scenario==='permission'?2:1)
      assert.deepEqual((await calls()).clear,scenario==='permission'?[0,0]:[0])
      if(completes)await result(scenario,history?'0:18,00':'0:12,00')
      else if(scenario==='permission') {
        assert.match(await panel.innerText(),/Browser-Einstellungen oder nutze die Rennvorschau/)
        await briefing('permission')
      } else await capture(scenario)
    }
    const expected=scenario==='duel'?['identity',...versionCheck,'duel']:['missing-slot','unknown-slot'].includes(scenario)?[...preflight,'probe']:
      scenario==='claim-denied'?[...preflight,'probe','claim','release']:
      scenario==='permission'?[...admitted,'release',...admitted,'release']:
      [...admitted,...(['finish','history','unavailable-history','renew-denied','late-denial'].includes(scenario)?['renew']:[]),'release']
    if(expected.includes('release')&&!checks.includes('release'))await page.waitForRequest(sent('release'))
    // No deferred retries after expiry, cancellation, failure or completion.
    await page.clock.fastForward(61000)
    assert.deepEqual(checks,expected)
    if(scenario==='cancel')
      console.log('Stalled identity expired before GPS. Explicit retry survived late rejection and released exactly one slot.')
    await noStorage()
    if(scenario==='background'){
      assert.equal(await safety.isChecked(),false)
      assert.ok(await start.isDisabled())
      await safety.check()
      // The WebView may deliver only the foreground event. A safety
      // confirmation from before the app switch must not enable a start.
      expectPrivate('detail')
      assert.ok(await panel.evaluate(el=>{
        document.dispatchEvent(new Event('resume'))
        return !el.isConnected
      }))
      await phase('error')
      assert.equal(await safety.isChecked(),false)
      assert.ok(await start.isDisabled())
      await safety.check()
      unavailableReply='gone'
      await suspendTraining()
      await page.getByText('Diese Streckenversion ist nicht mehr verfügbar.',{exact:true}).waitFor()
      await page.locator('dialog.runnit-session-check').waitFor({state:'hidden'})
      await captureResume('training-removed')
      assert.equal(await panel.count()+await start.count(),0)
      assert.doesNotMatch(await page.locator('main.account-routes').innerText(),/Aero Park/)
      await page.getByRole('link',{name:'Meine Strecken',exact:true}).click({trial:true})
      assert.equal((await calls()).watch,1)
      assert.deepEqual(checks,expected)
      assert.deepEqual(verifiedReads,['detail','detail','detail','detail'])
      assert.deepEqual(errors,[])
      await page.close()
      console.log('Capacitor pause retired GPS before pageshow, released once, ignored late fixes and reset consent even on standalone resume')
      continue
    }
    if(scenario==='finish'){
      const before=await calls()
      unavailableReply='denied'
      await suspendTraining()
      const retry=button('Erneut prüfen')
      await retry.waitFor()
      await page.locator('dialog.runnit-session-check').waitFor({state:'hidden'})
      await captureResume('training-retry')
      assert.equal(await panel.count(),0)
      assert.doesNotMatch(await page.locator('main.account-routes').innerText(),/Aero Park|0:12,00/)
      unavailableReply=undefined
      expectPrivate('detail')
      await retry.click()
      await phase('finished')
      assert.match(await panel.innerText(),/12[.,]00/)
      assert.deepEqual(await calls(),before)
      assert.deepEqual(checks,expected)
      await captureResume('training-finish')
      console.log('Private finish preserved after denied read and explicit retry, no extra GPS or slot')
      await button('Noch einmal').click()
      await phase('idle')
      assert.equal(await safety.isChecked(),false)
      assert.equal(await remember.isChecked(),false)
      assert.equal(await start.isDisabled(),true)
      assert.equal(await panel.locator('.st-result').count(),0)
      assert.equal((await calls()).watch,1)
    }
    if(scenario==='history'){
      const before=await calls()
      await button('Ohne Ghost').tap()
      await phase('idle')
      assert.equal(await panel.locator('.rt-format').textContent(),'Solo-Training')
      assert.equal(await ghost.isChecked(),false)
      assert.equal(await safety.isChecked(),false)
      assert.equal(await remember.isChecked(),false)
      assert.ok(await start.isDisabled())
      assert.deepEqual(await calls(),before)
    }
    await detail()
    assert.deepEqual(checks,expected,'Unexpected slot request after leaving training')
    if(history){
      const slider=timeline.getByRole('slider',{name:'Zeit im Replay',exact:true})
      const openReplay=async()=>{
        assert.equal(await page.locator('.rt-times strong').textContent(),'0:18,00')
        assert.deepEqual(await page.locator('.rt-history .st-row strong').allTextContents(),['0:18,00'])
        assert.equal(await replay.getAttribute('aria-expanded'),'false')
        assert.equal(await replay.getAttribute('aria-description'),'Bestzeit 0:18,00')
        await replay.click()
        await slider.waitFor()
        assert.equal(await slider.getAttribute('max'),'18000')
        assert.equal(await slider.inputValue(),'0')
        assert.match(await timeline.textContent(),/Rekonstruktion/)
      }
      await erase.waitFor()
      await historyIndex(true)
      if(unavailable){
        assert.deepEqual(verifiedReads,['detail','detail','detail','detail','detail','directory'])
        assert.equal(pendingRead,undefined)
        assert.deepEqual(menuIdentities,[],'Unmatched menu login verification in history')
        assert.deepEqual(errors,[])
        await page.close()
        console.log('History kept on failed read and cleared on request after removal')
        continue
      }
      await openReplay()
      const stops=timeline.getByRole('group',{name:'Zur Streckenposition springen'})
      await stops.waitFor()
      // Only the rendered, synthetic course and relative playback labels.
      // Equal total duration alone does not identify the original replay.
      const readReplay=()=>timeline.evaluate(panel=>({
        path:panel.querySelector('svg[role=img] polyline')?.getAttribute('points'),
        marks:[...panel.querySelectorAll('.st-course-stops button')].map(b=>b.getAttribute('aria-description'))
      }))
      const original=await readReplay()
      assert.ok(original.path&&original.marks.length===5&&original.marks.every(Boolean))
      const labels=['Start','25 %','50 %','75 %','Ziel']
      async function captureReplay(view){
        const cdp=await page.context().newCDPSession(page)
        try {
          const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality:80})
          await writeFile(resolve(output,'../route-storage-replay-'+view+'.webp'),Buffer.from(data,'base64'))
        } finally { await cdp.detach() }
      }
      for(const [width,height] of [[320,568],[390,844]]){
        await page.setViewportSize({width,height})
        await timeline.evaluate(el=>el.scrollIntoView({block:'center'}))
        await button('Replay starten').tap()
        await button('Pause').waitFor()
        for(const i of [3,0,4,1,2]){
          const seek=stops.getByRole('button',{name:labels[i],exact:true})
          const box=await seek.boundingBox()
          assert.ok(box.width>=44&&box.height>=44&&box.x>=0&&box.x+box.width<=width,'Course stop target at '+width)
          await seek.tap()
          await button('Replay starten').waitFor()
          assert.equal(await slider.inputValue(),String(i*4500))
          assert.equal(await stops.locator('[aria-current=step]').textContent(),labels[i])
          assert.equal(await slider.getAttribute('aria-valuetext'),(await seek.getAttribute('aria-description')).split(' · ').reverse().join(' · '))
        }
        // Both numbers round to the finish on the penultimate tick.
        // Going backwards must immediately leave the recorded finish.
        await slider.press('End')
        await slider.press('ArrowLeft')
        assert.equal(await slider.inputValue(),'17999')
        assert.equal(await stops.locator('[aria-current=step]').textContent(),'75 %')
        const before='0:18,00 · vor dem Ziel'
        assert.equal(await slider.getAttribute('aria-valuetext'),before)
        assert.equal(await timeline.locator('.st-readout span').textContent(),before)
        await captureReplay('approach-'+width)
        await slider.press('ArrowRight')
        assert.equal(await stops.locator('[aria-current=step]').textContent(),'Ziel')
        assert.equal(await slider.getAttribute('aria-valuetext'),'0:18,00 · '+course.meters.toFixed(1).replace('.',',')+' m')
        await captureReplay('finish-'+width)
        await stops.getByRole('button',{name:'50 %',exact:true}).tap()
        await captureReplay(width)
      }
      await slider.press('End')
      assert.equal(await slider.inputValue(),'18000')
      assert.equal(await stops.locator('[aria-current=step]').textContent(),'Ziel')
      assert.equal(await slider.getAttribute('aria-valuetext'),'0:18,00 · '+course.meters.toFixed(1).replace('.',',')+' m')
      await timeline.evaluate(el=>el.scrollIntoView({block:'center'}))
      await capture('history-replay',true)
      await noStorage()

      // Reopen the suspended view only after a new identity and version
      // read, even when the cached document never reports hidden.
      const beforeResume=await calls(),count=reads
      resumeHold=Promise.withResolvers()
      expectPrivate('detail')
      try{
        const [,detached]=await Promise.all([
          page.waitForRequest(req=>{
            const url=new URL(req.url())
            return url.pathname==='/rest/v1/private_courses' && url.searchParams.get('id')==='eq.'+id
          }),
          timeline.evaluate(el=>{
            window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
            const removed=!el.isConnected
            window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
            return removed
          })
        ])
        assert.ok(detached,'Cached replay remained attached')
        await page.getByText('Private Strecken laden …',{exact:true}).waitFor()
        await page.locator('dialog.runnit-session-check').waitFor({state:'hidden'})
        assert.equal(await page.locator('.rt-view,.rt-times,.st-timeline').count(),0)
        assert.equal(await train.count()+await replay.count(),0)
        assert.doesNotMatch(await page.locator('main.account-routes').innerText(),/Aero Park/)
        await captureResume('checking')
      }finally{
        resumeHold.resolve()
        resumeHold=undefined
      }
      await replay.waitFor()
      assert.equal(reads,count+1)
      assert.equal(pendingRead,undefined)
      assert.equal(await timeline.count(),0)
      assert.deepEqual(await calls(),beforeResume)
      assert.deepEqual(checks,expected)
      await captureResume('verified')
      await openReplay()
      assert.ok(isDeepStrictEqual(await readReplay(),original),'Course or playback marks changed on return')
      await stops.getByRole('button',{name:'50 %',exact:true}).tap()
      assert.equal(await slider.inputValue(),'9000')
      assert.equal(await slider.getAttribute('aria-valuetext'),original.marks[2].split(' · ').reverse().join(' · '))
      await slider.press('Home')
      assert.equal(await slider.inputValue(),'0')
      assert.deepEqual(await calls(),beforeResume)
      console.log('Private course checked again after page restore, 18 s preserved, replay reopened manually at zero')

      // A ghost is a comparison, not permission to save a new personal best.
      await training()
      assert.equal(await ghost.isChecked(),false)
      await ghost.check()
      await capture('history-challenge')
      assert.equal(await remember.isChecked(),false)
      assert.ok(await start.isDisabled())
      await safety.check()
      assert.equal((await calls()).watch,1)
      assert.deepEqual(checks,expected)
      generation++
      attempt=undefined
      await start.click()
      await phase('waiting')
      assert.deepEqual(checks,[...expected,...admitted])
      assert.equal(attempts.length,2)
      assert.equal((await calls()).watch,2)
      await fix(0)
      await beginAtA()
      for(let i=1;i<=12;i++){
        if(i===10){
          await fix(9.8,900)
          await panel.locator('.rt-ghost-point').waitFor()
          await fix(9.7,200)
          // Both projections are reachable. The previous lead exceeds
          // 30 m, so a plain accuracy-margin check would still show it.
          const hint=panel.getByRole('status').filter({hasText:'Wende unklar'})
          await hint.waitFor()
          assert.equal(await panel.locator('.rt-ghost,.rt-ghost-point').count(),0)
          await panel.locator('.rt-telemetry [data-ready="true"]').waitFor()
          assert.equal(Math.round(await panel.locator('progress').evaluate(el=>el.value)),91)
          for(const [width,height] of [[320,568],[390,844]]){
            await page.setViewportSize({width,height})
            await capture('history-ghost-finish-approach')
            const box=await hint.boundingBox()
            assert.ok(box.y>=0&&box.y+box.height<=height,'Turn hint clipped at '+width)
          }
        }else if(i===11){
          await fix(9,700)
          await panel.locator('.rt-ghost-point').waitFor()
          assert.doesNotMatch(await panel.innerText(),/Wende unklar/)
          assert.equal(Math.round(await panel.locator('progress').evaluate(el=>el.value)),102)
        }else await fix(i===12?8:i,900)
        // Never announce a lead inside the V172 combined accuracy margin.
        if(i===1||i===8){
          await panel.locator('.rt-ghost').filter({hasText:/Abstand unklar/}).waitFor()
          assert.equal(await panel.locator('.rt-ghost-point').count(),0)
        }
        if(i===9){
          // At 8.1 s the two recorded progress values differ by 33.36 m.
          const comparison=panel.locator('.rt-ghost').filter({hasText:/Ghost\s+ca\. 33 m hinter dir/})
          await comparison.waitFor()
          await panel.locator('.rt-ghost-point').waitFor()
          const progress=await panel.locator('.rt-live-progress progress').evaluate(el=>el.value)
          assert.equal(Math.round(progress),83)
          await panel.locator('.rt-telemetry [data-ready="true"]').waitFor()
          for(const [width,height] of [[320,568],[390,844]]){
            await page.setViewportSize({width,height})
            await capture('history-ghost')
            const badge=await comparison.boundingBox()
            assert.ok(badge.x>=0 && badge.x+badge.width<=width && badge.y>=0 && badge.y+badge.height<=height,
              'Ghost comparison outside viewport at '+width)
            assert.ok(await comparison.evaluate(el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight),
              'Ghost comparison clipped at '+width)
          }
        }
      }
      await phase('finished')
      assert.equal((await panel.textContent()).includes(saved),false)
      assert.deepEqual((await calls()).clear,[0,0])
      assert.equal(await panel.locator('.rt-comparison').textContent(),'Ghost0:18,00')
      await result('history-ghost-finish','0:10,80')
      await previewCard()
      if(checks.at(-1)!=='release')await page.waitForRequest(sent('release'))
      await page.clock.fastForward(61000)
      // The faster 10.80 s finish was not retained. Choosing the old Ghost
      // only prepares the next attempt, with both consents still off.
      const beforeRematch=await calls(),admission=checks.slice()
      await challenge.tap()
      await phase('idle')
      assert.equal(await panel.locator('.rt-format').textContent(),'Ghost-Training')
      assert.ok(await ghost.isChecked())
      assert.equal(await ghost.evaluate(el=>document.getElementById(el.getAttribute('aria-describedby')).textContent),'0:18,00')
      assert.equal(await safety.isChecked(),false)
      assert.equal(await remember.isChecked(),false)
      assert.ok(await start.isDisabled())
      for(const [width,height] of [[320,568],[390,844]]){
        await page.setViewportSize({width,height})
        await captureWebp('aero-route-rematch-selected-'+width)
        assert.ok(await ghost.evaluate(el=>{
          const row=el.closest('label'),box=row.getBoundingClientRect()
          const title=row.querySelector('span').getBoundingClientRect(),time=row.querySelector('strong').getBoundingClientRect()
          const map=document.querySelector('.rt-pregame .rt-briefing').getBoundingClientRect()
          return box.top>=0 && box.bottom<=innerHeight && box.left>=0 && box.right<=innerWidth &&
            title.right<=time.left && time.right<=box.right && time.top>=box.top && time.bottom<=box.bottom &&
            map.width>0 && map.height>=34 && map.right<=innerWidth*.63
        }),'Preselected Ghost clipped at '+width)
      }
      assert.deepEqual(await calls(),beforeRematch,'Ghost selection started GPS')
      assert.deepEqual(checks,admission,'Ghost selection started another admission')
      console.log('Route training: free retry and 18.00 s Ghost retained after unsaved 10.80 s, no automatic GPS or admission')
      await detail()
      await explorer(true)
      await openReplay()
      await erase.click()
      const confirm=button('Verlauf endgültig löschen')
      await confirm.waitFor()
      await button('Behalten').click()
      assert.equal(await slider.getAttribute('max'),'18000','Cancelled deletion lost the ghost')
      await erase.click()
      await confirm.waitFor()
      await capture('history-confirm',true)
      await confirm.click()
      await erase.waitFor({state:'detached'})
      await confirm.waitFor({state:'detached'})
      assert.equal(await timeline.count(),0)
      assert.equal(await replay.count(),0)
      await training()
      assert.equal(await ghost.count(),0,'Deleted history still offers a ghost')
      await detail()
      assert.deepEqual(checks,[...expected,...expected.filter(step=>step!=='renew')],'Replay, comparison or deletion caused a slot request')
      assert.equal((await calls()).watch,2)
      await noStorage()
    }
    assert.equal(await replay.count(),0)
    assert.equal(await erase.count(),0)
    assert.equal(await page.locator('.rt-history').count(),0)
    assert.equal(await page.locator('.rt-times em').textContent(),'Noch keine Zeit')
    if(completes)await explorer(false)
    if(history)await historyIndex(false)
    assert.equal(pendingRead,undefined)
    assert.deepEqual(menuIdentities,[],'Unmatched menu login verification')
    assert.deepEqual(verifiedReads,history
      ? ['detail','detail','detail','detail','detail','detail','detail','directory','detail','detail','detail']
      : scenario==='finish'?['detail','detail','detail','detail']:['detail','detail'])
    assert.deepEqual(errors,[])
    await page.close()
    console.log(scenario,'ok')
  }
} finally { await browser.close() }
