// node scripts/qa-account-history.mjs dist /tmp/account-history
// Regular app, synthetic accounts and history. All requests intercepted locally,
// including the simulated weekly goal change and replay withdrawal.
import { checkInPageChoices } from './qa-in-page-choice.mjs'
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
import assert from 'node:assert/strict'
import { access, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { trainingColumns } from '../src/lib/trainingReceipt.ts'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'

const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const [dist,output]=process.argv.slice(2)
assert.ok(dist&&output,'Expected offline build and screenshot directory')
await mkdir(output,{recursive:true})
const root=resolve(dist)
const origin='http://127.0.0.1:4173'
const backend='https://runnit-preview.invalid'
const sessionKey='sb-runnit-preview-auth-token'
const uuid=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0')
function account(n,display_name){
  const id=uuid(n)
  const payload=Buffer.from(JSON.stringify({sub:id,session_id:uuid(10+n)})).toString('base64url')
  return {access_token:'header.'+payload+'.sig',refresh_token:'fixture-'+n,expires_at:Math.floor(Date.now()/1000)+3600,
    user:{id,user_metadata:{display_name},app_metadata:{provider:'email'},aud:'authenticated'}}
}
const owner=account(1,'AeroPilot'),second=account(2,'SecondRunner')
function training(n,target_distance_m,elapsed_ms){
  return {id:uuid(100+n),user_id:owner.user.id,created_at:new Date(Date.UTC(2026,8,30-n,12)).toISOString(),
    target_distance_m,elapsed_ms,run_state:'finished',observed_distance_m:target_distance_m,
    steps_count:0,motion_permission:'denied',motion_samples:0,max_speed_mps:null,max_accel_mps2:null}
}
// Same retired run as qa-account-upgrade and the V172 stats reference.
const archive={...training(20,75,12340),id:'20000000-0000-4000-8000-000000000001',
  steps_count:36,motion_permission:'granted',motion_samples:300,max_speed_mps:8,max_accel_mps2:2}
const mixed=[
  training(0,100,12740),training(1,50,6910),
  training(2,60,8123),training(3,60,8124),
  ...Array.from({length:12},(_,n)=>training(4+n,100,13100+n*30)),archive,
]
const receiptRun={...mixed[2],gps_accepted:10,gps_rejected:2,motion_gaps:0,max_speed_mps:8.6,
  max_accel_mps2:4.2,interrupted:false,source:'ios-web-beta'}
let receiptReads=0,exactReceipt=false
const duelId=uuid(640)
let duel=null
let withdrawal=null
const ids=[duelId,owner.user.id,second.user.id,uuid(11),uuid(12),uuid(500),...mixed.map(row=>row.id)]
let viewer=owner,runs=[],foreign=false,weekly=false,goalM=3000,goalWrites=0
const reads=[],errors=[]
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
    timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
  // Check every SPA entry, including selection hints replaced before rendering.
  await context.addInitScript(ids=>{
    for(const method of ['pushState','replaceState']){
      const apply=history[method].bind(history)
      history[method]=(...args)=>{
        const target=JSON.stringify([args[0],args[2]])
        if(ids.some(id=>target.includes(id)))window.historyIdentityLeak=true
        if(window.soloRoutes && (args[0]?.usr!=null ||
          !window.soloRoutes.includes(new URL(args[2]??location.href,location.href).href)))window.historyIdentityLeak=true
        return apply(...args)
      }
    }
  },ids)
  await context.routeWebSocket('**/*',socket=>socket.close())
  await context.route('**/*',async route=>{
    const req=route.request(),target=new URL(req.url()),path=target.pathname,q=target.searchParams
    if(isInboxRPC(path))return unavailableInbox(route,viewer,'summary',errors)
    if(req.method()==='GET'&&target.origin===origin&&!path.startsWith('/api/')){
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(async()=>{
        await access(file).catch(()=>errors.push('Missing offline asset '+path))
        await route.abort().catch(()=>{})
      })
    }
    if(duel && target.origin===backend && req.headers().authorization==='Bearer '+owner.access_token){
      if(withdrawal&&path==='/rest/v1/rpc/duel_replay'&&req.method()==='POST'&&!target.search){
        const body=req.postDataJSON()
        // Never log headers, bodies, or a mistakenly attached track.
        if(!body||Object.keys(body).sort().join(',')!=='p_action,p_duel_id,p_run,p_user_id'||
            body.p_action!=='revoke'||body.p_duel_id!==duelId||body.p_user_id!==owner.user.id||body.p_run!==null){
          errors.push('Unexpected history replay request')
          return route.abort()
        }
        withdrawal.push('revoke')
        if(withdrawal.filter(action=>action==='revoke').length===1)return route.abort('connectionreset')
        return route.fulfill({json:{state:'closed',mine:null,peer:null}})
      }
      if(path==='/rest/v1/duels'&&req.method()==='GET'&&q.get('id')==='in.('+duelId+')')
        return route.fulfill({json:[{id:duelId,status:'completed',target_distance_m:duel.distance??60,host_user_id:owner.user.id,
          challenger_user_id:second.user.id,created_at:mixed[0].created_at}]})
      if(path==='/rest/v1/rpc/get_duel_results'&&req.method()==='POST'){
        assert.deepEqual(req.postDataJSON(),{p_duel_id:duelId})
        if(duel.hold)await duel.hold
        return route.fulfill({json:[{user_id:owner.user.id,time_ms:duel.ms},{user_id:second.user.id,time_ms:duel.other}]})
      }
    }
    if(weekly&&target.origin===backend&&path==='/rest/v1/runner_stats_preferences'&&
      req.method()==='POST'&&req.headers().authorization==='Bearer '+owner.access_token){
      assert.deepEqual(req.postDataJSON(),{user_id:owner.user.id,weekly_distance_goal_m:5000})
      assert.equal(q.get('on_conflict'),'user_id')
      assert.equal(++goalWrites,1)
      goalM=5000
      return route.fulfill({json:req.postDataJSON()})
    }
    if(req.method()==='GET'&&target.origin===backend&&req.headers().authorization==='Bearer '+viewer.access_token){
      if(path==='/auth/v1/user'){
        withdrawal?.push('verify')
        return route.fulfill({json:viewer.user})
      }
      if(q.get('user_id')==='eq.'+viewer.user.id){
        if(duel?.distance&&viewer===owner&&path==='/rest/v1/ghost_run_sessions'&&q.get('limit')==='6'&&
          q.get('target_distance_m')==='in.(50,60,100)')return route.fulfill({json:[]})
        if(path==='/rest/v1/ghost_run_sessions'&&q.get('id')==='eq.'+receiptRun.id&&
          q.get('select')===trainingColumns(true)&&q.size===3&&viewer===owner){
          receiptReads++
          const row=Object.fromEntries(trainingColumns(true).split(',').map(k=>[k,receiptRun[k]]))
          if(!exactReceipt)row.elapsed_ms++
          return route.fulfill({json:[row]})
        }
        if(weekly&&path==='/rest/v1/runner_stats_preferences'){
          reads.push('goal')
          return route.fulfill({json:[{user_id:viewer.user.id,weekly_distance_goal_m:goalM}]})
        }
        if(q.get('limit')==='150'&&!q.has('id')&&!q.has('duel_id')){
          if(path==='/rest/v1/duel_results'||path==='/rest/v1/archived_personal_duel_times'){
            reads.push(path)
            if(duel?.archived)return route.fulfill({json:path==='/rest/v1/duel_results'?[]:[{
              id:duelId,user_id:owner.user.id,occurred_at:mixed[0].created_at,target_distance_m:60,
              time_ms:duel.ms,steps_count:29,distance_m:60}]})
            if(duel&&path==='/rest/v1/duel_results')return route.fulfill({json:[{duel_id:duelId,
              user_id:owner.user.id,time_ms:duel.ms,steps_count:29,distance_m:duel.distance??60,created_at:duel.created_at??mixed[0].created_at}]})
            return route.fulfill({json:[]})
          }
          if(path==='/rest/v1/ghost_run_sessions'){
            reads.push('training')
            const rows=runs.filter(row=>row.user_id===viewer.user.id)
            if(foreign)rows.push({...archive,id:uuid(500),user_id:second.user.id})
            return route.fulfill({json:rows})
          }
        }
      }
    }
    errors.push(req.method()+' '+path)
    return route.abort()
  })
  const page=await context.newPage()
  page.on('pageerror',err=>errors.push(err.name))
  page.setDefaultTimeout(10000)
  const ledger=page.locator('.st-history')
  const rows=ledger.locator('.st-ledger .st-row')
  const filters=ledger.locator('.st-filters')
  const trend=ledger.locator('.st-trend')
  const quickest=ledger.locator('.st-quickest')
  const result=ledger.locator('.st-result')
  const time=result.locator('.st-verdict b')
  const close=ledger.getByRole('button',{name:'Zurück zum Verlauf',exact:true})
  const debut=ledger.locator('.st-debut')
  const picks=debut.locator('.sr-race-picks')
  const recent=page.locator('.st-last a')
  const frame=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  async function privacy(){
    const leak=await page.evaluate(ids=>{
      const text=JSON.stringify([location.href,history.state,document.documentElement.outerHTML])
      return !!window.historyIdentityLeak||ids.some(id=>text.includes(id))
    },ids)
    assert.equal(leak,false,'Account, session or run ID in the page, URL or navigation state')
    assert.deepEqual(errors,[])
  }
  async function checkWeekLink(scene,width){
    const link=ledger.getByRole('link',{name:'Statistik und Wochenziel',exact:true})
    assert.equal(await link.getAttribute('href'),'/stats?view=week')
    const before=await link.evaluate(el=>{
      const stack=document.querySelector('.account-history .st-stack').getBoundingClientRect()
      const box=el.getBoundingClientRect()
      return {gap:box.top-stack.bottom,visible:scrollY===0&&box.bottom<=document.querySelector('.aero-base').getBoundingClientRect().top}
    })
    assert.ok(before.gap>=5&&before.gap<=13,scene+' detached week link at '+width+' '+JSON.stringify(before))
    if(width===390&&scene!=='history-all')assert.ok(before.visible,scene+' week link below dock')
    const initial=await page.evaluate(()=>document.documentElement.style.fontSize)
    try{
      for(const size of width===320?[initial,'125%']:[initial]){
        await page.evaluate(value=>{document.documentElement.style.fontSize=value},size)
        await frame()
        // Scroll the page naturally. Locator auto-scroll would mask a
        // footer hidden behind the dock or covering the last saved run.
        await page.evaluate(()=>scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}))
        await frame()
        const clear=await link.evaluate(el=>{
          const box=el.getBoundingClientRect()
          const dock=document.querySelector('.aero-base').getBoundingClientRect()
          const row=document.querySelector('.account-history .st-ledger .st-row:last-of-type')
          if(!row)return false
          const last=row.getBoundingClientRect()
          const range=document.createRange()
          range.selectNodeContents(el)
          const label=range.getBoundingClientRect()
          return box.height>=44&&box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=dock.top&&
            label.left>=box.left&&label.right<=box.right&&label.top>=box.top&&label.bottom<=box.bottom&&
            last.top>=0&&last.bottom<=box.top&&row.contains(document.elementFromPoint(last.x+last.width/2,last.y+last.height/2))&&
            [box.top+4,box.bottom-4].every(y=>el.contains(document.elementFromPoint(box.x+box.width/2,y)))
        })
        assert.ok(clear,scene+' week link clipped at '+width+' '+(size||'default'))
        if(width===320&&size==='125%'&&scene==='history-duel')
          await page.screenshot({path:resolve(output,'history-duel-week-320-125.png'),animations:'disabled'})
      }
    }finally{
      await page.evaluate(value=>{document.documentElement.style.fontSize=value;scrollTo(0,0)},initial)
      await frame()
    }
  }
  async function capture(name){
    const sizes=[[390,844],[320,568]]
    if(name==='history-week')sizes.push([440,956],[844,390])
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height})
      await page.evaluate(async()=>{
        scrollTo(0,0)
        await document.fonts.ready
        await Promise.all([...document.images].filter(el=>el.isConnected&&el.currentSrc).map(el=>el.decode()))
      })
      await frame()
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow '+width)
      if(name==='history-empty-form'||name==='history-older-form'){
        const start=page.locator('.account-dna .soc-review .aero-cta')
        assert.equal(await start.getAttribute('href'),'/races?mode=solo&distance=60')
        assert.ok(await start.evaluate(el=>{
          const box=el.getBoundingClientRect()
          const dock=document.querySelector('.aero-base').getBoundingClientRect()
          return scrollY===0&&box.top>=0&&box.bottom<=dock.top&&box.height>=44&&
            [box.top+4,box.bottom-4].every(y=>el.contains(document.elementFromPoint(box.x+box.width/2,y)))
        }),name+' solo action obscured at '+width)
      }
      if(name==='profile-clock'||name==='history-profile'){
        // Both the mascot and settings glyph are SVGs. The narrow coach
        // card can omit the glyph but must retain the selected trainer.
        assert.ok(await page.locator('.st-sound .st-trainer').evaluate(el=>{
          const art=el.getBoundingClientRect(),card=el.parentElement.getBoundingClientRect()
          const name=el.parentElement.querySelector('small').textContent.toLowerCase()
          return el.querySelector('image')?.getAttribute('href')==='/street/'+name+'-point.webp'&&
            Math.min(art.right,card.right)-Math.max(art.left,card.left)>=36&&
            Math.min(art.bottom,card.bottom)-Math.max(art.top,card.top)>=36
        }),name+' hidden coach at '+width)
      }
      if(width===320&&(name==='profile-clock'||name==='history-profile')){
        // Check both layouts (with and without the form chart) before any scrolling.
        assert.equal(await recent.count(),2)
        assert.equal(await page.locator('.st-options a').count(),3)
        assert.equal(await page.locator('.st-shortcuts a').count(),3)
        const blocked=await page.locator('.st-entry a,.st-highlight a,.st-shortcuts a,.st-options a').evaluateAll(links=>{
          const dock=document.querySelector('.aero-base').getBoundingClientRect().top
          return links.filter(el=>{
            const box=el.getBoundingClientRect()
            return box.width<44||box.height<44||box.top<0||box.bottom>dock||box.left<0||box.right>innerWidth||
              [box.top+4,box.bottom-4].some(y=>!el.contains(document.elementFromPoint(box.x+box.width/2,y)))
          }).map(el=>el.innerText)
        })
        assert.deepEqual(blocked,[],name+' profile controls at 320×568')
        assert.equal(await page.evaluate(()=>scrollY),0)
      }
      await page.screenshot({path:resolve(output,name+'-'+width+'.png'),animations:'disabled'})
      if(['history-all','history-trend','history-duel'].includes(name))await checkWeekLink(name,width)
      if(name==='history-week-legacy-link'){
        assert.equal(await page.locator('.week-chart').count(),0)
        const start=page.locator('.week-activity').getByRole('link',{name:'Zum Sprint'})
        assert.equal(await start.getAttribute('href'),'/races')
        assert.ok(await start.evaluate(el=>{
          const box=el.getBoundingClientRect()
          return box.height>=44&&box.width>=44&&box.top>=0&&
            [box.top+3,box.bottom-3].every(y=>el.contains(document.elementFromPoint(box.x+box.width/2,y)))
        }),'Empty week sprint action obscured at '+width)
      }
      if(name==='history-goal-close'||name==='history-week-legacy-link'){
        assert.ok(await page.locator('.week-goal summary').evaluate(el=>{
          const box=el.getBoundingClientRect()
          return box.height>=44 && box.bottom<=document.querySelector('.aero-base').getBoundingClientRect().top &&
            el.contains(document.elementFromPoint(box.x+box.width/2,box.bottom-3))
        }),'Goal control behind dock at '+width)
        if(name==='history-week-legacy-link'){
          const goalToggle=page.locator('.week-goal summary')
          const selector=page.locator('#stats-goal-select')
          await goalToggle.click()
          await selector.waitFor({state:'visible'})
          assert.equal(await selector.inputValue(),'5000')
          await goalToggle.click()
          await selector.waitFor({state:'hidden'})
        }
      }
      if(name==='history-week'){
        for(const control of await page.locator('.account-week :is(a,button,summary,select):visible').all()){
          await control.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
          await frame()
          assert.ok(await control.evaluate(el=>{
            const box=el.getBoundingClientRect()
            return box.height>=44&&[box.top+3,box.bottom-3].every(y=>el.contains(document.elementFromPoint(box.x+box.width/2,y)))
          }),'Unreachable control at '+width+' '+await control.innerText())
        }
      }
      await privacy()
    }
    await page.setViewportSize({width:390,height:844})
    await frame()
    console.log(name,'ok')
  }
  async function login(account){
    viewer=account
    await page.evaluate(([key,value])=>localStorage.setItem(key,JSON.stringify(value)),[sessionKey,viewer])
  }
  async function switchTo(next){
    await login(next)
    await page.evaluate(([key,session])=>{
      const channel=new BroadcastChannel(key)
      channel.postMessage({event:'SIGNED_IN',session})
      channel.close()
    },[sessionKey,next])
  }
  async function checkReceiptSwitch(){
    const key='runnit:training-receipts:v1:'+owner.user.id
    const values=trainingColumns(true).split(',').map(field=>receiptRun[field])
    const digest=createHash('sha256').update(JSON.stringify(values)).digest('hex')
    const raw=JSON.stringify([{id:receiptRun.id,at:Date.now(),digest,acceleration:true}])
    const marker=()=>page.evaluate(k=>localStorage.getItem(k),key)
    const card=ledger.getByRole('region',{name:'Frühere Trainings'})
    const sameDocument=await page.evaluateHandle(()=>document)
    await page.evaluate(([k,v])=>localStorage.setItem(k,v),[key,raw])
    await switchTo(owner)
    await card.getByRole('button',{name:'Frühere Läufe prüfen'}).waitFor()
    await rows.first().waitFor()
    assert.equal(await marker(),raw)
    assert.ok(receiptReads>0)
    await privacy()
    await switchTo(second)
    await debut.waitFor()
    await frame()
    assert.equal(await card.count(),0)
    assert.equal(await marker(),raw)
    assert.equal(await rows.count(),0)
    await privacy()
    // Reopen the original account with the device offline. Only the
    // confirmation reader is under test, all history requests stay simulated.
    await page.evaluate(()=>{
      Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
      window.dispatchEvent(new Event('offline'))
    })
    const before=receiptReads
    await switchTo(owner)
    await card.getByText(/Sobald du online bist/).waitFor()
    await rows.first().waitFor()
    assert.equal(receiptReads,before)
    assert.equal(await marker(),raw)
    exactReceipt=true
    await page.evaluate(()=>{
      delete navigator.onLine
      window.dispatchEvent(new Event('online'))
    })
    await card.getByText('Privat gespeichert · 60 m · 8,123 s',{exact:true}).waitFor()
    await rows.first().waitFor()
    assert.equal(receiptReads,before+1)
    assert.equal(await marker(),null)
    assert.ok(await sameDocument.evaluate(doc=>doc===document))
    await sameDocument.dispose()
    await privacy()
    console.log('Private 60 m confirmation stayed with its account and recovered once on reconnect')
  }
  async function filter(name){
    const button=filters.getByRole('button',{name,exact:true})
    await button.click()
    await filters.getByRole('button',{name,exact:true,pressed:true}).waitFor()
    assert.equal(await button.getAttribute('aria-pressed'),'true')
    await privacy()
  }
  async function staticFinish(){
    const header=result.locator('header.st-victory')
    await header.waitFor()
    assert.ok(await header.evaluate(async el=>{
      const photo=new Image()
      photo.src='/street/finish.webp'
      await photo.decode()
      return getComputedStyle(el,'::before').backgroundImage.includes(photo.src)
    }))
    assert.equal(await result.locator('.st-finish-portrait, :is(header,.st-race-pair) :is(.st-face,.sr-crest,[data-view],img,image,canvas:not(.sr-confetti))').count(),0)
  }
  async function opened(pattern){
    await time.waitFor()
    assert.match(await time.textContent(),pattern)
    await staticFinish()
    assert.equal(await result.locator('.st-timeline,.st-race-pair,.account-replay').count(),0,
      'A saved training time has no trace or opponent')
    assert.equal(await ledger.getByRole('button',{name:'Replay-Freigabe beenden',exact:true}).count(),0)
    await privacy()
  }
  async function closeTo(row){
    await close.click()
    await result.waitFor({state:'detached'})
    await frame()
    assert.ok(await row.evaluate(el=>{
      const b=el.getBoundingClientRect()
      return document.activeElement===el && b.top>=0 && b.bottom<=innerHeight &&
        el.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2))
    }),'Closing history must restore an unobscured, focused row')
    await privacy()
  }
  async function checkHistoryReturn(){
    await page.clock.install({time:new Date()})
    for(const [width,height] of [[320,568],[390,844]]){
      runs=mixed
      await page.setViewportSize({width,height})
      await page.goto(origin+'/stats?distance=100')
      await quickest.click()
      await opened(/12,74(?:0)? s/)
      const deepRow=rows.nth(9)
      await deepRow.evaluate(el=>{
        el.scrollIntoView({block:'center',behavior:'instant'})
        el.focus({preventScroll:true})
      })
      await frame()
      const top=await page.evaluate(()=>scrollY)
      assert.ok(top>100)
      const before=reads.length
      await page.clock.fastForward(61000)
      await frame()
      assert.equal(reads.length,before)
      assert.equal(await page.evaluate(()=>scrollY),top,'History clock moved the list')
      assert.ok(await deepRow.evaluate(el=>document.activeElement===el),'History clock stole focus')
      // Reopening the same run explicitly should still return to the result.
      await rows.first().click()
      await frame()
      assert.ok(await close.evaluate(el=>document.activeElement===el&&scrollY===0))
      await closeTo(rows.first())
      await quickest.click()
      await opened(/12,74(?:0)? s/)
      // On the smaller screen, also push the old best below the dock.
      const recent=Array.from({length:width===320?8:1},(_,i)=>training(-1-i,100,i?13500+i:12100))
      runs=[...recent,...mixed]
      const countTraining=()=>reads.filter(read=>read==='training').length
      const prior=countTraining()
      // Reconnect may precede restoration while visibilityState still says
      // visible. The new best must arrive in one batch after login resumes.
      await page.evaluate(()=>{
        window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
        window.dispatchEvent(new Event('online'))
        window.dispatchEvent(new Event('focus'))
      })
      await frame()
      assert.equal(countTraining(),prior,'History refreshed before pageshow')
      await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})))
      await rows.nth(12+recent.length).waitFor()
      await opened(/12,74(?:0)? s/)
      assert.equal(countTraining(),prior+1,'Expected one history batch after pageshow')
      assert.equal(await page.locator('dialog.runnit-session-check[open]').count(),0)
      const oldBest=rows.nth(recent.length)
      await closeTo(oldBest)
      assert.match(await quickest.textContent(),/12,10(?:0)? s/)
      assert.match(await oldBest.textContent(),/12,74(?:0)? s/)
      await page.screenshot({path:resolve(output,'history-new-best-'+width+'.png'),animations:'disabled'})
    }
    await rows.nth(1).click()
    await opened(/12,74(?:0)? s/)
    await switchTo(second)
    await debut.waitFor()
    assert.equal(await result.count()+await rows.count()+await quickest.count(),0)
    await privacy()
    // Replace the stored login while away, without a BroadcastChannel
    // notification. The retired view must not query as its old owner.
    await switchTo(owner)
    await rows.nth(1).click()
    await opened(/12,74(?:0)? s/)
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})))
    await login(second)
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})))
    await debut.waitFor()
    assert.equal(await result.count()+await rows.count()+await quickest.count(),0)
    assert.doesNotMatch(await ledger.textContent(),/12,74|12,10|AeroPilot/)
    await privacy()
    console.log('History refreshed once after pageshow, kept the selected 100 m run and cleared on account switch')
  }
  async function supportedSprints(scope){
    assert.doesNotMatch(await scope.innerText(),/\b75\s*m\b|\b12,340?\s*s\b/i)
    const spoken=await scope.ariaSnapshot()
    assert.ok(!/\b75\s*[-–]?\s*(?:m|Meter)\b|\b12,340?\s*s\b/i.test(spoken),
      'Retired sprint or time in accessible history')
    assert.equal(await scope.locator('a[href*="distance=75"]').count(),0)
    assert.equal(await scope.getByRole('button',{name:/\b75\s*m\b/i}).count(),0)
  }
  async function captureSoloGoal(goal){
    const initial=await page.evaluate(()=>document.documentElement.style.fontSize)
    try{
      for(const [width,height,large] of [[390,844],[440,956],[844,390],[320,568],[320,568,true]]){
        await page.setViewportSize({width,height})
        await page.evaluate(async size=>{
          document.documentElement.style.fontSize=size
          scrollTo(0,0)
          await document.fonts.ready
        },large?'125%':initial)
        await frame()
        const label=large?'large':width
        // Check the initial view. Auto-scrolling to a target would conceal a clipped filter.
        const back=await close.evaluate(el=>{
          const b=el.getBoundingClientRect()
          const title=el.parentElement.querySelector('h1').getBoundingClientRect()
          const stamp=el.parentElement.querySelector('time').getBoundingClientRect()
          return {width:b.width,height:b.height,clear:scrollY===0&&b.left>=0&&b.top>=0&&
            b.right<=title.left&&title.right<=stamp.left&&stamp.right<=innerWidth&&
            el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))}
        })
        const clearance=await filters.evaluate(el=>{
          const dock=document.querySelector('.aero-base').getBoundingClientRect().top
          return dock-el.getBoundingClientRect().bottom
        })
        console.log('History Solo layout',label,'back',back.width,back.height,'dock gap',clearance)
        assert.ok(back.clear&&back.width>=44&&back.height>=44,'History back target at '+label)
        assert.ok(clearance>=4,'History filter under dock at '+label)
        assert.ok(await filters.locator('button').evaluateAll(items=>items.length===5&&items.every(el=>{
          const b=el.getBoundingClientRect()
          return b.width>=44&&b.height>=44&&[b.top+3,b.bottom-3].every(y=>
            el.contains(document.elementFromPoint(b.x+b.width/2,y)))
        })),'History filter touch area at '+label)
        assert.ok(await goal.evaluate(el=>{
          const b=el.getBoundingClientRect()
          const dock=document.querySelector('.aero-base').getBoundingClientRect().top
          const time=el.querySelector('strong').getBoundingClientRect()
          return document.documentElement.scrollWidth<=innerWidth&&el.scrollWidth<=el.clientWidth&&
            b.top>=0&&b.bottom<=dock&&b.left>=0&&b.right<=innerWidth&&b.height>=44&&
            el.previousElementSibling.getBoundingClientRect().bottom<=b.top+1&&
            time.width>0&&time.left>=b.left&&time.right<=b.right&&time.top>=b.top&&time.bottom<=b.bottom&&
            el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
        }),'History Solo goal clipped or obscured at '+label)
        await page.screenshot({path:resolve(output,'history-solo-'+label+'.png'),animations:'disabled'})
      }
    }finally{
      await page.evaluate(size=>{document.documentElement.style.fontSize=size},initial)
      await frame()
    }
  }
  async function checkHistorySolo(){
    // Each cold visit has only the server pair. No live duel, local replay or shared track.
    const goal=result.locator('.st-duo + a.duel-solo-goal')
    const prepare=page.locator('.sr-race-setup a.aero-cta')
    async function checkRoute(url,initialEntry=false){
      assert.ok(page.url()===url,'Unexpected history Solo route')
      // A direct visit can have just a routing index, without a usr field.
      assert.ok(await page.evaluate(initial=>history.state?.usr===null||
        (initial&&history.state?.usr===undefined),initialEntry),'Private Solo navigation state')
      assert.equal(await page.evaluate(()=>window.soloGps),0)
      await privacy()
    }
    for(const distance of [50,60,100]){
      duel={ms:9015,other:8004,distance}
      const historyUrl=origin+'/stats?distance='+distance
      const query='?mode=solo&distance='+distance
      const menu='/races'+query,ready='/ghost-run'+query
      await page.setViewportSize({width:320,height:568})
      await page.goto(historyUrl)
      await page.evaluate(routes=>{
        window.soloRoutes=routes
        window.soloGps=0
        Object.defineProperty(navigator,'geolocation',{value:{
          getCurrentPosition(){window.soloGps++},
          watchPosition(){window.soloGps++;return 1},
          clearWatch(){}
        }})
      },[historyUrl,origin+menu,origin+ready])
      await rows.first().tap()
      await goal.waitFor()
      if(distance===50){
        const response=Promise.withResolvers()
        duel.hold=response.promise
        try{
          await page.evaluate(()=>window.dispatchEvent(new Event('online')))
          await ledger.getByText('Läufe werden geladen …',{exact:true}).waitFor()
          assert.equal(await ledger.locator('.duel-solo-goal').count(),0)
        }finally{response.resolve()}
        await goal.waitFor()
      }
      assert.deepEqual(await result.locator('.st-split b').allTextContents(),['9,015 s','8,004 s'])
      assert.equal(await goal.locator('strong').textContent(),'9,015 s')
      assert.ok(await goal.getAttribute('href')===menu,'Unexpected Solo target link')
      assert.ok(await result.locator('.st-duo a.aero-cta').getAttribute('href')==='/map?distance='+distance)
      if(distance===60)await captureSoloGoal(goal)
      await goal.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
      await goal.tap()
      const selected=page.locator('#sr-solo-comparison')
      await selected.waitFor()
      assert.equal(await selected.textContent(),'Vergleich · 9,015 s')
      assert.ok(await prepare.getAttribute('href')===ready,'Unexpected Solo preparation link')
      await checkRoute(origin+menu)
      await prepare.tap()
      const idle=page.locator('[data-sprint=idle]')
      await idle.getByRole('button',{name:/Sensoren freigeben/i}).waitFor()
      assert.equal(await idle.locator('.st-personal-time strong').textContent(),'9,015 s')
      assert.equal(await idle.getByRole('group',{name:'Distanz',exact:true})
        .getByRole('button',{name:new RegExp('^'+distance+' *m$','i'),pressed:true}).count(),1)
      assert.equal(await idle.getByRole('button',{name:'Solo',exact:true,pressed:true}).count(),1)
      assert.equal(await idle.locator('.st-signal').first().textContent(),'Inaktiv')
      await frame()
      await checkRoute(origin+ready)
      if(distance===60)await page.screenshot({path:resolve(output,'history-solo-ready.png'),animations:'disabled'})
      // Browser Back expires the handoff. A fresh selection is allowed from the list.
      await page.goBack()
      await prepare.waitFor()
      assert.equal(await selected.count(),0)
      await checkRoute(origin+menu)
      await page.goBack()
      await rows.first().waitFor()
      await checkRoute(historyUrl,true)
    }
    await page.setViewportSize({width:390,height:844})
    if(reads.includes('/rest/v1/archived_personal_duel_times')){
      duel={archived:true,ms:9015}
      await page.goto(origin+'/stats?distance=60')
      await rows.first().tap()
      await result.waitFor()
      assert.equal(await ledger.locator('.duel-solo-goal').count(),0)
      await privacy()
    }
    console.log('History to private Solo target and back passed at 50, 60 and 100 m')
  }
  async function checkWithdrawal(){
    // Reopen a recent duel after losing the in-memory finish and its tracks.
    // The older historical fixtures test rendering, not a live sharing window.
    duel.created_at=new Date(Date.now()-60000).toISOString()
    await page.goto(origin+'/stats?distance=60')
    await rows.first().waitFor()
    const end=ledger.getByRole('button',{name:'Replay-Freigabe beenden',exact:true})
    assert.equal(await end.count(),0)
    withdrawal=[]
    await rows.first().click()
    await end.waitFor()
    await page.evaluate(()=>scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}))
    await frame()
    assert.ok(await end.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.height>=44 && r.top>=0 && r.bottom<=document.querySelector('.aero-base').getBoundingClientRect().top &&
        el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }),'Withdrawal action behind the dock')
    const options={name:'Replay-Freigabe beenden?',exact:true}
    const dialog=page.getByRole('dialog',options).or(page.getByRole('alertdialog',options))
    const cancel=dialog.getByRole('button',{name:'Abbrechen',exact:true})
    const revoke=dialog.getByRole('button',{name:'Für beide beenden',exact:true})
    const focused=el=>document.activeElement===el
    for(const action of ['cancel','escape']){
      // A tap on iOS may leave focus on an unrelated control. Exercise that
      // path independently of the ordinary pointer click.
      if(action==='escape')await end.evaluate(el=>{el.blur();el.click()})
      else await end.click()
      await cancel.waitFor()
      assert.ok(await cancel.evaluate(focused),'Initial focus must be on Abbrechen')
      if(action==='escape'){
        await revoke.focus()
        await page.keyboard.press('Escape')
      }else await cancel.click()
      await dialog.waitFor({state:'hidden'})
      await frame()
      assert.ok(await end.evaluate(focused),'Restore the withdrawal opener after '+action)
      assert.deepEqual(withdrawal,[])
    }
    await end.click()
    await dialog.waitFor()
    await privacy()
    for(const [width,height] of [[320,568],[390,844]]){
      await page.setViewportSize({width,height})
      await frame()
      assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      for(const button of [cancel,revoke]){
        assert.ok(await button.evaluate(el=>{
          const box=el.getBoundingClientRect()
          return box.height>=44&&[box.top+3,box.bottom-3].every(y=>el.contains(document.elementFromPoint(box.x+box.width/2,y)))
        }),'Unreachable withdrawal dialog control at '+width)
      }
      assert.ok(await revoke.evaluate(el=>!!el.querySelector('svg[aria-hidden="true"]')&&
        getComputedStyle(el).borderTopColor==='rgb(255, 198, 93)'))
      await page.screenshot({path:resolve(output,'history-withdraw-'+width+'.png'),animations:'disabled'})
    }
    assert.deepEqual(withdrawal,[])
    await revoke.click()
    await page.getByText(/Widerruf nicht bestätigt/i).waitFor()
    assert.deepEqual(withdrawal,['verify','revoke'])
    await privacy()
    await page.evaluate(()=>scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}))
    await frame()
    await page.screenshot({path:resolve(output,'history-withdraw-retry.png'),animations:'disabled'})
    // Returning to the list must neither forget the failed receipt nor
    // submit another request without an explicit user action.
    await closeTo(rows.first())
    const retry=ledger.locator('.history-withdraw').getByRole('button',{name:'Erneut versuchen',exact:true})
    await retry.waitFor()
    await filter('100 m')
    await ledger.getByRole('heading',{name:'Keine geladene Zeit über 100 m',exact:true}).waitFor()
    assert.equal(await rows.count(),0)
    assert.equal(await retry.count(),1)
    await filter('60 m')
    await rows.first().click()
    await result.waitFor()
    await page.getByText(/Widerruf nicht bestätigt/i).waitFor()
    assert.equal(await retry.count(),1)
    // A reconnect can invalidate the entire list on an unrelated bad
    // training row. Keep only the explicit retry for this login.
    foreign=true
    await page.evaluate(()=>window.dispatchEvent(new Event('online')))
    await ledger.getByRole('alert').waitFor()
    assert.equal(await rows.count()+await result.count(),0)
    assert.equal(await ledger.locator('.duel-solo-goal').count(),0)
    await retry.waitFor()
    // The closed confirmation dialog repeats the timestamp. Verify only
    // the visible label belonging to the single retry, outside the dialog.
    await ledger.locator('.history-withdraw > strong').filter({hasText:/Replay-Aktion um/}).waitFor()
    await retry.scrollIntoViewIfNeeded()
    await frame()
    await privacy()
    await page.screenshot({path:resolve(output,'history-withdraw-unlisted.png'),animations:'disabled'})
    assert.deepEqual(withdrawal,['verify','revoke'])
    await retry.click()
    await page.getByText(/Gemeinsames Replay geschlossen/i).waitFor()
    foreign=false
    await ledger.getByRole('button',{name:'Erneut laden',exact:true}).click()
    await result.waitFor()
    await page.getByText(/Gemeinsames Replay geschlossen/i).waitFor()
    assert.equal(await retry.count(),0)
    assert.equal(await end.count(),0)
    assert.deepEqual(withdrawal,['verify','revoke','verify','revoke'])
    assert.equal(await ledger.locator('.st-timeline,.account-replay').count(),0)
    await privacy()
    withdrawal=null
    console.log('History withdrawal, cancellation, lost receipt and explicit retry passed across filters and failed reload')
  }
  try{
    await page.goto(origin+'/?classic=1')
    await login(owner)
    await page.goto(origin+'/stats')
    await debut.waitFor()
    assert.deepEqual(await picks.locator('button').allTextContents(),['50 m','60 m','100 m'])
    assert.equal(await rows.count(),0)
    await capture('stats-empty')
    const firstSprint=async()=>({
      accessible:await ledger.ariaSnapshot(),
      destinations:await ledger.locator('a').evaluateAll(links=>links.map(link=>link.getAttribute('href')))
    })
    const blank=await firstSprint()
    for(const d of [50,60,100]){
      await picks.getByRole('button',{name:d+' m',exact:true}).click()
      const href=new URL(await debut.locator('.aero-cta').getAttribute('href'),origin)
      assert.equal(href.searchParams.get('distance'),String(d))
      assert.equal(href.searchParams.get('mode'),'solo')
    }

    // Keep the original synthetic 951 input and V172 comparison filename.
    // The retired run alone must produce the normal first-sprint view.
    runs=[archive]
    await page.goto(origin+'/stats')
    await debut.waitFor()
    assert.equal(await rows.count()+await result.count(),0)
    assert.deepEqual(await picks.locator('button').allTextContents(),['50 m','60 m','100 m'])
    await supportedSprints(ledger)
    await capture('stats-75')
    assert.deepEqual(await firstSprint(),blank)
    await page.goto(origin+'/stats?distance=75')
    await page.waitForURL(origin+'/stats')
    await debut.waitFor()
    assert.deepEqual(await firstSprint(),blank)
    await supportedSprints(ledger)
    assert.equal(await rows.count()+await result.count(),0)

    // The historical result must never become today's distance. Restore the
    // same active 60 m choice that the regular Home screen saves for this tab.
    await page.evaluate(()=>sessionStorage.setItem('runnit.home.sprint','distance=60&mode=solo'))
    await page.goto(origin+'/dna?tab=history&distance=50&distance=75&mode=live')
    await page.waitForURL(origin+'/dna?tab=history')
    const dna=page.locator('.account-dna')
    await dna.getByRole('button',{name:'Form',exact:true}).click()
    await page.waitForURL(origin+'/dna?tab=form')
    const formChoices=dna.locator('.soc-lens')
    await formChoices.waitFor()
    const emptyForm=dna.locator('.ad-form-start')
    assert.match(await emptyForm.textContent(),/Keine Zeit in den letzten 28 Tagen/)
    assert.equal(await dna.locator('.soc-power,.soc-form,.ad-form-start b').count(),0)
    await capture('history-empty-form')
    assert.equal(await formChoices.getByRole('button',{pressed:true}).textContent(),'60 m')
    assert.equal(await page.locator('.aero-dock a[href="/map?distance=60"]').count(),1)
    await supportedSprints(dna)
    await formChoices.getByRole('button',{name:'50 m',exact:true}).click()
    // The URL and active tab update through React Router's transition.
    // Wait for that specific selection before inspecting the linked actions.
    await formChoices.getByRole('button',{name:'50 m',exact:true,pressed:true}).waitFor()
    assert.equal(await formChoices.getByRole('button',{pressed:true}).textContent(),'50 m')
    assert.equal(await page.locator('.aero-dock a[href="/map?distance=50"]').count(),1)
    assert.equal(await dna.locator('a[href="/races?mode=solo&distance=50"]').count(),1)
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('runnit.home.sprint')),'distance=60&mode=solo')
    await page.evaluate(()=>sessionStorage.removeItem('runnit.home.sprint'))

    // A separate 60 m run is the only feature, even alongside the old record.
    runs=[mixed[2],archive]
    await page.goto(origin+'/stats')
    await rows.first().waitFor()
    assert.equal(await rows.count(),1)
    assert.match(await rows.first().textContent(),/60 m · Training/)
    await supportedSprints(ledger)
    await capture('stats-60')
    await rows.first().click()
    await opened(/8,12(?:3)? s/)
    await supportedSprints(ledger)
    await closeTo(rows.first())
    await rows.first().click()
    await opened(/8,12(?:3)? s/)
    await result.locator('a[href="/dna?distance=60"]').click()
    await dna.locator('.soc-records').waitFor()
    await supportedSprints(dna)

    // Older peaks are not current form. The 75 m archive must not
    // supply a missing measurement for the selected active distance.
    runs=[{...training(2,60,8350),created_at:new Date(Date.now()-35*86400000).toISOString(),max_speed_mps:9},archive]
    await page.goto(origin+'/dna?tab=form&distance=60')
    await emptyForm.waitFor()
    assert.match(await emptyForm.innerText(),/Bisherige Bestzeit · 8,35 s/)
    assert.deepEqual(await dna.locator('.soc-power dd').allTextContents(),['32,4 km/h'])
    assert.equal(await dna.locator('.soc-form').count(),0)
    await capture('history-older-form')
    await formChoices.getByRole('button',{name:'100 m',exact:true}).click()
    await dna.locator('a[href="/races?mode=solo&distance=100"]').waitFor()
    assert.equal(await dna.locator('.soc-power,.ad-form-start b').count(),0)

    runs=[12345,12368].map((ms,i)=>({...training(2+i,100,ms),
      created_at:new Date(Date.now()-(i+1)*86400000).toISOString()}))
    await page.goto(origin+'/profile')
    await recent.first().waitFor()
    assert.deepEqual(await recent.locator('strong').allTextContents(),['12,345 s','12,368 s'])
    assert.equal(await page.locator('.st-records dd').first().textContent(),'12,345 s')
    assert.match(await page.locator('.st-form').textContent(),/23 ms schneller/)
    await capture('profile-clock')
    await page.locator('.st-form').click()
    await dna.locator('.soc-form').waitFor()
    assert.deepEqual(await dna.locator('.soc-form li').allTextContents(),['12,368 s','12,345 s'])
    assert.equal(await dna.locator('.ad-form-start,a[href*="mode=solo"]').count(),0)
    // Make the retired sprint newest, so even the two-entry profile and
    // short DNA preview exercise exclusion before ranking and truncation.
    runs=[{...archive,created_at:training(-1,75,12340).created_at},...mixed.slice(0,-1)]
    await page.goto(origin+'/stats')
    await rows.first().waitFor()
    assert.equal(await rows.count(),16)
    await supportedSprints(ledger)
    assert.deepEqual(await filters.locator('button').allTextContents(),['Alle','50 m','60 m','100 m','Routen'])
    assert.equal(await trend.count()+await quickest.count(),0)
    const before=reads.length
    assert.match(await ledger.textContent(),/8,123 s/)
    assert.match(await ledger.textContent(),/8,124 s/)
    await capture('history-all')
    await filter('60 m')
    await trend.waitFor()
    assert.equal(await rows.count(),2)
    assert.match(await rows.nth(0).textContent(),/8,123 s/)
    assert.match(await rows.nth(1).textContent(),/8,124 s/)
    assert.match(await quickest.textContent(),/8,123 s/)
    assert.equal(await rows.nth(0).getByRole('img',{name:'Beste Zeit der Liste'}).count(),1)
    assert.equal(await rows.nth(1).getByRole('img',{name:'Beste Zeit der Liste'}).count(),0)
    assert.match(await trend.textContent(),/1 ms schneller/i)
    await capture('history-trend')
    await quickest.click()
    await opened(/8,12(?:3)? s/)
    await close.click()
    await trend.waitFor()
    await frame()
    assert.ok(await quickest.evaluate(el=>document.activeElement===el))
    await filter('50 m')
    assert.equal(await rows.count(),1)
    assert.match(await rows.first().textContent(),/6,91(?:0)? s/)
    await filter('100 m')
    assert.equal(await rows.count(),13)
    await supportedSprints(ledger)
    await filter('Routen')
    assert.equal(await quickest.count()+await trend.count()+await rows.count(),0)
    await ledger.locator('a[href="/routes"]').first().waitFor()
    await filter('Alle')
    const deep=rows.nth(11)
    // The regular entry resets the viewport once more on the frame after
    // replacing the filter URL. Position the row after that navigation.
    await frame()
    await deep.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await frame()
    const top=await deep.evaluate(el=>{
      const box=el.getBoundingClientRect()
      if(box.top<0||box.bottom>innerHeight||
         !el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)))
        throw Error('History row not visible before opening')
      return box.top
    })
    await deep.click()
    await opened(/13,31(?:0)? s/)
    await closeTo(deep)
    const restored=await deep.evaluate(el=>el.getBoundingClientRect().top)
    assert.ok(Math.abs(restored-top)<3,'Scroll position lost on return, '+top+' → '+restored)
    assert.equal(reads.length,before,'Selecting or filtering unexpectedly fetched data')

    const dnaHistory=origin+'/dna?tab=history'
    await page.goto(dnaHistory)
    const records=page.locator('.soc-best')
    const trainingLinks=page.locator('.soc-recent a.soc-line')
    await trainingLinks.first().waitFor()
    assert.equal(await trainingLinks.count(),8)
    assert.match(await trainingLinks.nth(2).innerText(),/8,123 s/)
    assert.match(await trainingLinks.nth(3).innerText(),/8,124 s/)
    await checkInPageChoices(page,[['Profilansicht',1],['Sprintdistanz',1],['Profilansicht',2]])
    await capture('dna-history')
    await trainingLinks.nth(3).click()
    await opened(/8,124 s/)
    await close.click()
    await rows.first().waitFor()
    await page.goto(dnaHistory)
    await records.locator('a[href="/stats?distance=60"]').click()
    await trend.waitFor()
    assert.equal(await rows.count(),2)
    assert.match(await quickest.textContent(),/8,123 s/)
    await privacy()
    await page.goto(dnaHistory)
    await records.waitFor()
    await supportedSprints(dna)
    assert.deepEqual(await records.locator('dt').allTextContents(),['50 m','60 m','100 m'])
    await records.locator('a[href="/stats?distance=100"]').click()
    await trend.waitFor()
    assert.equal(await rows.count(),13)
    await quickest.click()
    await opened(/12,74(?:0)? s/)
    await close.click()
    await result.waitFor({state:'detached'})
    await privacy()

    await page.goto(origin+'/profile')
    await recent.first().waitFor()
    assert.equal(await recent.count(),2)
    await supportedSprints(page.locator('body'))
    await capture('history-profile')
    const insets=await context.newCDPSession(page)
    try{
      for(const [width,height,top,bottom] of [[375,812,44,34],[390,844,47,34],[402,874,62,34],[440,956,62,34],[320,568,0,0]]){
        await page.setViewportSize({width,height})
        await insets.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,bottom,left:0,right:0}})
        await page.evaluate(()=>scrollTo(0,0))
        await frame()
        const options=page.locator('.st-options')
        const dock=page.locator('.aero-base')
        const clearance=(await dock.boundingBox()).y-(await options.boundingBox()).y-(await options.boundingBox()).height
        if(width>=375)assert.ok(clearance>=44,'Profile options obstructed at '+width)
        await page.screenshot({path:resolve(output,'profile-safe-'+width+'.png'),animations:'disabled'})
        for(const link of await page.locator('.st-options a,.st-session a,.st-session button').all()){
          await link.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
          await frame()
          const hit=await link.evaluate(el=>{
            const box=el.getBoundingClientRect()
            return box.height>=44 && [box.top+4,box.bottom-4].every(y=>el.contains(document.elementFromPoint(box.x+box.width/2,y)))
          })
          assert.ok(hit,'Profile control covered at '+width+' '+await link.innerText())
        }
      }
    }finally{
      await insets.send('Emulation.setSafeAreaInsetsOverride',{insets:{}})
      await insets.detach()
      await page.setViewportSize({width:390,height:844})
      await page.evaluate(()=>scrollTo(0,0))
      await frame()
    }

    for(const [index,pattern] of [[1,/6,91(?:0)? s/],[0,/12,74(?:0)? s/]]){
      if(index===0)await page.goto(origin+'/profile')
      const link=recent.nth(index)
      assert.equal(await link.getAttribute('href'),'/stats?history=1')
      // Simulate a WebView with getRandomValues but without randomUUID.
      if(index===0)await page.evaluate(()=>{Object.defineProperty(crypto,'randomUUID',
        {value:undefined,configurable:true})})
      try {
        await link.click()
        await opened(pattern)
        if(index===0)assert.match(await page.evaluate(()=>history.state.usr.historyTicket),/^[0-9a-f]{32}$/)
      } finally {
        if(index===0)await page.evaluate(()=>Reflect.deleteProperty(crypto,'randomUUID'))
      }
      if(index===1)await capture('history-detail')
      await close.click()
      await result.waitFor({state:'detached'})
      await rows.first().waitFor()
    }
    await privacy()

    weekly=true
    const stats=page.locator('.account-week')
    const selector=stats.locator('#stats-goal-select')
    const goalToggle=stats.locator('.week-goal summary')
    const recordsPanel=stats.locator('section[aria-labelledby=stats-records]')
    const streetWeek=async expected=>{
      await stats.locator('#stats-week').waitFor()
      await selector.waitFor({state:'attached'})
      assert.equal(await selector.inputValue(),expected)
      assert.equal(await stats.getByRole('alert').count()+await ledger.count(),0)
      assert.equal(await page.locator('.aero-base').count(),1)
      assert.equal(await page.locator('.runnit-stats-v2,.runnit-game-dock').count(),0)
      assert.equal(await stats.locator('a[href*="classic"],a[href*="distance=75"]').count(),0)
      await privacy()
    }
    assert.equal(await ledger.locator('a[href*="classic"]').count(),0)
    // Simulate current activity only for the weekly chart. Keep the original
    // archive and the same account and goal across legacy navigation.
    const today=new Date()
    const daysAgo=(today.getUTCDay()+6)%7
    runs=mixed.map((run,i)=>i<6?{...run,created_at:new Date(Date.UTC(
      today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate()-Math.min(daysAgo,Math.floor(i/2)),0,0,0,6-i
    )).toISOString()}:run)
    // Six runs remain in the activity totals. Only one has complete motion data.
    for(const [index,run] of runs.slice(0,3).entries()){
      Object.assign(run,{motion_permission:'granted',motion_samples:300,
        steps_count:34+index,motion_gaps:index===1?1:0,interrupted:index===2})
    }
    runs[0].max_speed_mps=9
    await ledger.locator('a[href="/stats?view=week"]').click()
    await streetWeek('3000')
    assert.equal(await page.evaluate(()=>window.scrollY),0)
    assert.equal(reads.filter(read=>read==='goal').length,1)
    assert.equal(await recordsPanel.getByRole('button',{name:'Training',pressed:true}).count(),1)
    assert.match(await recordsPanel.innerText(),/00:06,91/)
    assert.equal(await stats.locator('.week-metrics strong').nth(1).textContent(),'34')
    await stats.getByText('Schritte aus 1 von 6 Läufen.',{exact:true}).waitFor()
    assert.equal(await stats.locator('.week-chart>div').count(),7)
    assert.equal(await stats.locator('.week-opening').count(),0)
    await capture('history-week')
    await goalToggle.click()
    await selector.selectOption('5000')
    await stats.getByRole('button',{name:'Speichern',exact:true}).click()
    await stats.getByText('Dein neues Ziel ist gespeichert.').waitFor()
    assert.equal(goalWrites,1)
    await recordsPanel.getByRole('button',{name:'1v1'}).click()
    assert.doesNotMatch(await recordsPanel.innerText(),/75 m|00:06,91/)
    await recordsPanel.getByRole('button',{name:'Training'}).click()
    await recordsPanel.getByRole('button',{name:'Training',pressed:true}).waitFor()
    assert.match(await recordsPanel.innerText(),/00:06,91/)
    await supportedSprints(recordsPanel)
    await stats.locator('#stats-history').click()
    assert.equal(await stats.locator('ol li:visible').count(),12)
    await stats.getByRole('button',{name:/Ältere Läufe/}).click()
    assert.equal(await stats.locator('ol li:visible').count(),16)
    await supportedSprints(stats)
    await stats.locator('#stats-performance').click()
    const performance=stats.locator('details:has(#stats-performance)')
    await performance.getByRole('button',{name:'Training'}).click()
    assert.match(await performance.innerText(),/32,4 km\/h/)
    assert.doesNotMatch(await performance.innerText(),/28,8 km\/h/)
    await supportedSprints(performance)
    runs=mixed
    await page.goBack()
    await rows.first().waitFor()
    assert.equal(await result.count(),0,'Closed profile selection reopened from browser history')
    await privacy()
    await page.goto(origin+'/stats?classic=1')
    await streetWeek('5000')
    await capture('history-week-legacy-link')
    assert.equal(goalWrites,1)
    // A rounded kilometre is not a completed weekly goal. Use actual measured
    // distance, including one run with a short GPS trace, and check both labels.
    goalM=1000
    runs=mixed.slice(4,14).map((run,i)=>({...run,created_at:new Date(today.getTime()-i).toISOString(),
      observed_distance_m:i===0?96:100}))
    const gauge=stats.locator('.week-speed')
    const bar=stats.getByRole('progressbar')
    for(const metres of [996,1000]){
      runs[0].observed_distance_m=metres-900
      await page.goto(origin+'/stats?view=week')
      await streetWeek('1000')
      const percent=metres===1000?100:99
      assert.equal(await bar.getAttribute('aria-valuenow'),String(metres))
      if(metres===996)await capture('history-goal-close')
      assert.equal(await gauge.textContent(),percent+'%')
      assert.equal(await gauge.getAttribute('aria-label'),'Wochenziel zu '+percent+' Prozent erreicht')
      assert.equal(await bar.getAttribute('aria-valuetext'),percent+' Prozent')
      assert.equal(await stats.getByText('Noch 4 m',{exact:true}).count(),metres===996?1:0)
      assert.equal(await stats.locator('.week-metrics strong').nth(2).textContent(),metres===996?'996 m':'1,00 km')
    }
    assert.equal(goalWrites,1)
    weekly=false

    runs=[]
    // Check both clocks and the exported personal time. Independent rounding
    // of 8004 and 8015 would display a 20 ms difference beside an 11 ms lead.
    for(const [ms,other,mine,rival,margin] of [
      [8123,8124,'8,123 s','8,124 s','1 ms voraus'],
      [8004,8015,'8,004 s','8,015 s','11 ms voraus'],
      [9015,8004,'9,015 s','8,004 s','1,011 s zurück']
    ]){
      duel={ms,other}
      await page.goto(origin+'/stats?distance=60')
      await rows.first().waitFor()
      assert.ok((await rows.first().textContent()).includes(mine))
      assert.ok((await quickest.textContent()).includes(mine))
      // Only one loaded run. Never badge a defeat as if it were a win.
      assert.equal(await rows.count(),1)
      assert.equal(await rows.locator('strong svg').count(),0)
      assert.equal(await quickest.locator('svg.lucide-crown').count(),0)
      await rows.first().click()
      await result.locator('.st-race-pair').waitFor()
      assert.equal(await time.textContent(),mine)
      assert.deepEqual(await result.locator('.st-split b').allTextContents(),[mine,rival])
      assert.equal(await result.locator('.st-gap').textContent(),margin)
      if(ms<other)await staticFinish()
      if(ms===8123)await capture('history-duel')
      await result.getByRole('button',{name:'Karte teilen'}).click()
      const picture=result.locator('dialog[open] img')
      await picture.waitFor()
      assert.equal(await picture.getAttribute('alt'),'1V1  /  60 M · '+mine+' · 1v1, ungeprüft')
      assert.deepEqual(await picture.evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]}),[1080,1080])
      await privacy()
    }
    await checkWithdrawal()
    await checkHistorySolo()
    duel=null
    runs=mixed

    // A foreign row invalidates the response, even among valid own entries.
    foreign=true
    await page.goto(origin+'/stats')
    await ledger.getByRole('alert').waitFor()
    assert.equal(await rows.count()+await result.count()+await debut.count(),0)
    assert.equal(await ledger.locator('.duel-solo-goal').count(),0)
    await privacy()
    foreign=false
    await login(second)
    await page.goto(origin+'/stats?history=1')
    await debut.waitFor()
    assert.equal(await result.count()+await rows.count(),0)
    assert.doesNotMatch(await ledger.textContent(),/12,74|6,91|8,123|AeroPilot/)
    assert.ok(reads.includes('training')&&reads.includes('/rest/v1/duel_results'))
    await privacy()
    await checkReceiptSwitch()
    await checkHistoryReturn()
    await context.close()
    assert.deepEqual(errors,[])
  }catch(error){
    await page.screenshot({path:resolve(output,'history-failure.png')}).catch(()=>{})
    console.error({reads,errors})
    throw error
  }
}finally{await browser.close()}
