// node scripts/qa-account-calendar.mjs dist /tmp/account-calendar
// Production entry, synthetic logins and intercepted HTTP. Only reads are allowed.
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'

const { chromium }=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const [dist,output]=process.argv.slice(2)
assert.ok(dist&&output,'Expected offline build and screenshot directory')
await mkdir(output,{recursive:true})
const root=resolve(dist)
const origin='http://127.0.0.1:4173'
const backend='https://runnit-preview.invalid'
const calendarURL=origin+'/rivals?tab=calendar'
const contactsRPC='/rest/v1/rpc/rival_contacts'
const calendarRPC='/rest/v1/rpc/rival_calendar'
const plansRPC='/rest/v1/rpc/rival_duel_plans'
const sessionKey='sb-runnit-preview-auth-token'
let sequence=0
const uuid=()=>'10000000-0000-4000-8000-'+String(++sequence).padStart(12,'0')
function account(display_name){
  const id=uuid()
  const claims=Buffer.from(JSON.stringify({sub:id,session_id:uuid()})).toString('base64url')
  return {access_token:'header.'+claims+'.sig',refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,
    user:{id,user_metadata:{display_name},app_metadata:{provider:'email'},aud:'authenticated'}}
}
const owner=account('AeroPilot'),second=account('NorthWing')
const contact=name=>({id:uuid(),version:uuid(),name,state:'accepted'})
const confirmed=contact('WaveRunner'),incoming=contact('Skyline'),outgoing=contact('NeonRush')
const other=contact('Solaris')
const ineligible=['incoming','outgoing','blocked','available'].map((state,i)=>({
  ...contact('Unconfirmed'+i),state,version:state==='available'?null:uuid()
}))
const hour=3600000
const base=Math.floor(Date.now()/hour)*hour
const time=h=>base+h*hour
const iso=t=>new Date(t).toISOString()
function entry(peer,host_id,distance,slots,slot=null){
  return {peer_id:peer.id,version:peer.version,plan:{id:uuid(),revision:uuid(),host_id,distance,slots,slot}}
}
// A confirmed second choice, one elapsed incoming option and a sent invitation.
const booked=entry(confirmed,confirmed.id,60,[time(4),time(6)],time(6))
const received=entry(incoming,incoming.id,100,[time(-2),time(24),time(28)])
const sent=entry(outgoing,owner.user.id,50,[time(48),time(52)])
const alternate=entry(other,second.user.id,60,[time(72)])
const resolved={...received,plan:{...received.plan,revision:uuid(),slot:time(28)}}
const changed=uuid()
const privateData=[confirmed.name,incoming.name,outgoing.name,other.name,changed,
  ...ineligible.flatMap(peer=>[peer.name,peer.id,peer.version].filter(Boolean)),
  ...[booked,received,sent,alternate,resolved].flatMap(({peer_id,version,plan})=>[
    peer_id,version,plan.id,plan.revision,...plan.slots.flatMap(ms=>[String(ms),iso(ms).slice(0,16)])
  ])]
const errors=[],reads=[],detailReads=[]
let viewer=owner,mode='normal',selected=false,holdPlan,holdCalendar
function response(){
  if(viewer===second)return {ok:true,entries:[alternate]}
  if(mode==='denied')return {ok:false}
  if(mode==='empty')return {ok:true,entries:[]}
  return {ok:true,entries:[booked,mode==='confirmed'?resolved:received,sent]}
}
async function intercept(route){
  const request=route.request(),url=new URL(request.url()),path=url.pathname
  if(isInboxRPC(path))return unavailableInbox(route,viewer,'list',errors)
  if(url.origin===origin && request.method()==='GET' && !path.startsWith('/api/')){
    const file=resolve(root,request.isNavigationRequest()?'index.html':'.'+path)
    if(file.startsWith(root+sep))return route.fulfill({path:file})
  }
  assert.equal(url.origin,backend)
  assert.ok(request.headers().authorization==='Bearer '+viewer.access_token)
  if(request.method()==='GET' && ['/rest/v1/duel_results','/rest/v1/ghost_run_sessions','/rest/v1/archived_personal_duel_times'].includes(path)){
    assert.equal(url.searchParams.get('user_id'),'eq.'+viewer.user.id)
    assert.equal(url.searchParams.get('limit'),'150')
    return route.fulfill({json:[]})
  }
  assert.equal(url.search,'')
  if(request.method()==='GET'&&path==='/auth/v1/user'){
    reads.push('auth')
    return route.fulfill({json:viewer.user})
  }
  assert.equal(request.method(),'POST')
  assert.equal(reads.at(-1),'auth','Missing fresh identity proof')
  const args=request.postDataJSON(),p_user_id=viewer.user.id
  if(path===contactsRPC){
    assert.deepEqual(args,{p_user_id,p_action:'list',p_peer_id:null,p_version:null})
    reads.push('contacts')
    const current=mode==='stale'?{...incoming,version:changed}:incoming
    const peers=mode==='invalid'?[{...confirmed,version:null}]:mode==='alone'?[]:[outgoing,current,confirmed]
    return route.fulfill({json:{ok:true,contacts:viewer===owner?[...peers,...ineligible]:[other]}})
  }
  if(path===calendarRPC){
    assert.deepEqual(args,{p_user_id})
    assert.equal(reads.at(-2),'contacts','Verify contacts before each calendar query')
    reads.push('calendar')
    if(mode==='offline')return route.abort('connectionreset')
    if(mode==='missing')return route.fulfill({status:404,json:{code:'PGRST202',
      message:'Could not find the function public.rival_calendar(p_user_id) in the schema cache'}})
    const json=response()
    if(holdCalendar)await holdCalendar.promise
    return route.fulfill({json})
  }
  if(path===plansRPC){
    assert.ok(selected && viewer===owner,'Unrequested peer lookup')
    assert.deepEqual(args,{p_user_id,p_action:'list',p_peer_id:incoming.id,p_version:incoming.version,
      p_plan_id:null,p_revision:null,p_distance:null,p_slots:null,p_slot:null})
    reads.push('detail')
    detailReads.push(args.p_action)
    if(holdPlan)await holdPlan.promise
    return route.fulfill({json:{ok:true,plan:resolved.plan}})
  }
  throw new Error('Unexpected calendar request')
}

const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
    timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
  await context.exposeBinding('qaUnexpectedLocation',()=>errors.push('Unexpected location request'))
  await context.addInitScript(()=>{
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(){void window.qaUnexpectedLocation()},
      watchPosition(){void window.qaUnexpectedLocation();return 1},clearWatch(){}
    }})
  })
  await context.routeWebSocket('**/*',socket=>socket.close())
  await context.route('**/*',async route=>{
    try{await intercept(route)}
    catch{
      const req=route.request()
      errors.push(req.method()+' '+new URL(req.url()).pathname)
      await route.abort().catch(()=>{})
    }
  })
  const page=await context.newPage()
  page.setDefaultTimeout(10000)
  page.on('pageerror',err=>errors.push(err.name))
  const calendar=page.locator('main.account-calendar')
  const cards=calendar.locator('button.calendar-event')
  const runners=calendar.locator('button.calendar-runner')
  const card=peer=>cards.filter({hasText:peer.name})
  const refresh=calendar.getByRole('button',{name:/^(Aktualisieren|Erneut laden)$/})
  const detail=page.locator('main.account-plans')
  const back=detail.getByRole('link',{name:'Zurück',exact:true})
  const selectAccount=async(session,path)=>{
    await page.evaluate(([key,value])=>localStorage.setItem(key,JSON.stringify(value)),[sessionKey,session])
    viewer=session
    await page.goto(path)
  }
  async function privateOnly(){
    const leak=await page.evaluate(tokens=>{
      const data=JSON.stringify([localStorage,sessionStorage,location.href,history.state])
      return tokens.some(token=>data.includes(token))
    },privateData)
    assert.equal(leak,false,'Appointment, contact or revision leaked into storage or navigation')
    assert.deepEqual(errors,[])
  }
  async function capture(scene){
    for(const [width,height] of [[390,844],[320,568],[844,390]]){
      await page.setViewportSize({width,height})
      await page.evaluate(async()=>{
        scrollTo(0,0)
        await document.fonts.ready
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
      })
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),scene+' overflow at '+width)
      if(scene==='calendar-picker')assert.ok(await runners.evaluateAll(nodes=>nodes.length===3&&nodes.every(el=>{
        const r=el.getBoundingClientRect()
        return r.height>=44 && r.left>=0 && r.right<=innerWidth+1 && el.scrollWidth<=el.clientWidth+1
      })),'clipped runner at '+width)
      if(['calendar-denied','calendar-retry','calendar-offline'].includes(scene)){
        const notice=calendar.locator('.calendar-notice')
        assert.equal(await notice.getAttribute('role'),scene==='calendar-retry'?'status':'alert')
        assert.ok(await notice.evaluate(el=>{
          const rect=el.getBoundingClientRect()
          return rect.left>=0 && rect.right<=innerWidth+1 && el.scrollWidth<=el.clientWidth+1 &&
            [...el.querySelectorAll('h2,p,svg')].every(n=>n.getBoundingClientRect().right<=rect.right+1)
        }),'clipped calendar status at '+width)
      }
      if(scene==='calendar-denied'||scene==='calendar-retry'){
        const retry=calendar.getByRole('button',{name:'Erneut laden',exact:true})
        assert.ok(await retry.locator('span').isVisible(),'missing retry text at '+width)
        assert.ok(await retry.evaluate(el=>{
          const r=el.getBoundingClientRect()
          return r.height>=44 && r.left>=0 && r.right<=innerWidth+1 && el.scrollWidth<=el.clientWidth+1
        }),'clipped calendar retry at '+width)
      }
      assert.ok(await cards.evaluateAll(nodes=>nodes.every(el=>{
        const r=el.getBoundingClientRect()
        return r.height>=44 && r.left>=0 && r.right<=innerWidth+1 && el.scrollWidth<=el.clientWidth+1
      })),scene+' clipped appointment at '+width)
      if(scene==='calendar')assert.ok(await cards.first().evaluate(el=>{
        const r=el.getBoundingClientRect()
        return r.top>=0 && r.bottom<innerHeight && el.contains(document.elementFromPoint(r.left+20,r.bottom-5))
      }),'first appointment must be reachable without scrolling at '+width)
      await page.screenshot({path:resolve(output,scene+'-'+width+'.png'),animations:'disabled'})
      await privateOnly()
    }
    await page.setViewportSize({width:390,height:844})
    console.log(scene,'ok')
  }
  async function inspect(peer,entry,when){
    const row=card(peer)
    await row.waitFor()
    assert.equal(await row.locator('bdi').textContent(),peer.name)
    assert.equal(await row.locator('time').getAttribute('datetime'),iso(when))
    assert.ok((await row.textContent()).includes(entry.plan.distance+' m'))
  }
  async function reload(next,checkRetry=false){
    mode=next
    const start=reads.length
    const before=checkRetry?await refresh.boundingBox():null
    if(checkRetry)holdCalendar=Promise.withResolvers()
    try{
      await Promise.all([page.waitForRequest(backend+calendarRPC),refresh.click()])
      if(checkRetry){
        const retry=calendar.getByRole('button',{name:'Erneut laden',exact:true})
        await calendar.getByRole('status').filter({hasText:'Termine laden'}).waitFor()
        assert.ok(before && await retry.isDisabled())
        assert.deepEqual(await retry.boundingBox(),before,'retry moved while the calendar response was pending')
        assert.equal(await calendar.getByRole('alert').count(),0)
        assert.equal(await cards.count(),0)
        await page.touchscreen.tap(before.x+before.width/2,before.y+before.height/2)
        assert.equal(page.url(),calendarURL)
        assert.ok(await retry.isDisabled())
        await capture('calendar-retry')
      }
    }finally{
      if(checkRetry){holdCalendar.resolve();holdCalendar=undefined}
    }
    await calendar.locator('button:is([aria-label="Aktualisieren"],[aria-label="Erneut laden"]):enabled').waitFor()
    if(checkRetry)assert.deepEqual(await refresh.boundingBox(),before,'planning moved into the retry target after success')
    assert.deepEqual(reads.slice(start),['auth','contacts','auth','calendar'])
    await privateOnly()
  }

  try{
    await page.goto(origin+'/?classic=1')
    await selectAccount(owner,origin+'/rivals?tab=contacts')
    await page.locator('.ar-contact').filter({hasText:confirmed.name}).waitFor()
    assert.equal(await page.getByRole('button',{name:'1v1 planen',exact:true}).count(),0)
    assert.ok(!reads.includes('calendar'))
    const toRivals=page.locator('.account-contacts .soc-head > a')
    assert.equal(await toRivals.getAttribute('href'),'/rivals')
    await toRivals.click()
    await page.waitForURL(origin+'/rivals')
    await page.getByRole('heading',{name:'Deine Duellbilanz',exact:true}).waitFor()
    const link=page.getByRole('link',{name:'Termine',exact:true})
    assert.equal(await link.getAttribute('href'),'/rivals?tab=calendar')
    await link.click()
    await page.waitForURL(calendarURL)
    await inspect(confirmed,booked,time(6))
    await inspect(incoming,received,time(24))
    await inspect(outgoing,sent,time(48))
    assert.equal(await cards.count(),3)
    for(const [label,peer] of [['Zugesagt',confirmed],['Anfragen',incoming],['Gesendet',outgoing]]){
      const group=calendar.locator('section').filter({has:page.getByRole('heading',{name:label,exact:true})})
      assert.equal(await group.locator('button.calendar-event bdi').textContent(),peer.name)
    }
    assert.deepEqual(detailReads,[])
    await capture('calendar')

    // Choosing an opponent reads only the confirmed directory. Backgrounding
    // or losing connectivity must retire every name before the next selection.
    const pick=calendar.getByRole('link',{name:'1v1 planen',exact:true})
    assert.equal(await pick.getAttribute('href'),'/rivals?tab=calendar&pick=1')
    const beforePick=reads.length
    await pick.click()
    await page.waitForURL(calendarURL+'&pick=1')
    await runners.first().waitFor()
    assert.deepEqual(reads.slice(beforePick),['auth','contacts'])
    assert.deepEqual((await runners.locator('bdi').allTextContents()).sort(),[outgoing.name,incoming.name,confirmed.name].sort())
    assert.doesNotMatch(await calendar.textContent(),/Unconfirmed/)
    const toCalendar=calendar.getByRole('link',{name:'Zurück',exact:true})
    assert.equal(await toCalendar.getAttribute('href'),'/rivals?tab=calendar')
    await capture('calendar-picker')
    await page.evaluate(()=>{
      Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
      window.dispatchEvent(new Event('offline'))
    })
    await calendar.getByRole('alert').filter({hasText:'Offline'}).waitFor()
    assert.equal(await runners.count(),0)
    assert.doesNotMatch(await calendar.textContent(),/WaveRunner|Skyline|NeonRush/)
    await privateOnly()
    mode='invalid'
    await page.evaluate(()=>{
      delete navigator.onLine
      window.dispatchEvent(new Event('online'))
    })
    await calendar.getByRole('button',{name:'Erneut laden',exact:true}).waitFor()
    assert.equal(await runners.count(),0)
    mode='alone'
    await refresh.click()
    const contacts=calendar.getByRole('link',{name:'Zu den Kontakten',exact:true})
    await contacts.waitFor()
    assert.equal(await contacts.getAttribute('href'),'/rivals?tab=contacts')
    assert.equal(await runners.count(),0)
    assert.doesNotMatch(await calendar.textContent(),/Unconfirmed/)
    await capture('calendar-picker-empty')
    assert.deepEqual(reads.slice(beforePick),['auth','contacts','auth','contacts','auth','contacts'])
    assert.deepEqual(detailReads,[])
    mode='normal'
    await toCalendar.click()
    await page.waitForURL(calendarURL)
    await inspect(incoming,received,time(24))

    // The old invitation is now accepted on the server. No action can use
    // the snapshot before the plan-specific lookup confirms its new revision.
    selected=true
    holdPlan=Promise.withResolvers()
    try{
      await Promise.all([page.waitForRequest(backend+plansRPC),card(incoming).click()])
      await page.waitForURL(calendarURL+'&plan=1')
      await detail.waitFor()
      assert.equal(await detail.locator('.plan-slot,form').count(),0)
      assert.equal(await detail.getByRole('button',{name:/Zusagen|Ablehnen|Absagen|Zurückziehen/}).count(),0)
      await privateOnly()
    }finally{holdPlan.resolve();holdPlan=undefined}
    await detail.getByRole('button',{name:'Absagen',exact:true}).waitFor()
    assert.equal(await detail.locator('.plan-board h2 bdi').textContent(),incoming.name)
    assert.equal(await detail.locator('.plan-slot time').getAttribute('datetime'),iso(time(28)))
    assert.equal(await detail.getByRole('button',{name:/Zusagen|Ablehnen/}).count(),0)
    assert.equal(await back.getAttribute('href'),'/rivals?tab=calendar')
    await capture('calendar-detail')
    selected=false
    mode='confirmed'
    await back.click()
    await page.waitForURL(calendarURL)
    await inspect(incoming,resolved,time(28))
    assert.deepEqual(detailReads,['list'])

    for(const failure of ['denied','offline','missing','stale']){
      await reload(failure)
      await calendar.getByRole('alert').waitFor()
      assert.equal(await cards.count(),0)
      assert.equal(await calendar.locator('time').count(),0)
      assert.equal(await card(incoming).count(),0)
      assert.ok(!(await calendar.textContent()).includes(incoming.name))
      if(failure==='denied')await capture('calendar-denied')
      await reload('normal',failure==='denied')
      await inspect(incoming,received,time(24))
    }

    // Hide sensitive rows immediately, including while a resumed read is pending.
    await page.evaluate(()=>{
      Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'})
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await cards.first().waitFor({state:'detached'})
    holdCalendar=Promise.withResolvers()
    try{
      await Promise.all([page.waitForRequest(backend+calendarRPC),page.evaluate(()=>{
        delete document.visibilityState
        document.dispatchEvent(new Event('visibilitychange'))
        window.dispatchEvent(new Event('focus'))
      })])
      assert.equal(await cards.count(),0)
      await privateOnly()
    }finally{holdCalendar.resolve();holdCalendar=undefined}
    await inspect(outgoing,sent,time(48))

    // A cached page can still report visible. A reconnect before pageshow
    // must not restore private appointments or start a second list read.
    const prior=reads.length
    await page.evaluate(()=>{
      Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
      window.dispatchEvent(new Event('offline'))
    })
    await calendar.getByRole('alert').filter({hasText:'Offline'}).waitFor()
    assert.equal(await cards.count(),0)
    assert.equal(await calendar.locator('time').count(),0)
    assert.ok(!(await calendar.textContent()).includes(incoming.name))
    const offlineButton=calendar.getByRole('button',{name:'Offline',exact:true})
    assert.ok(await offlineButton.isDisabled())
    await capture('calendar-offline')
    await offlineButton.evaluate(el=>el.click())
    assert.equal(reads.length,prior)
    await page.evaluate(()=>{
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
      delete navigator.onLine
      window.dispatchEvent(new Event('online'))
      window.dispatchEvent(new Event('focus'))
    })
    await calendar.getByRole('status').filter({hasText:'Termine laden'}).waitFor()
    assert.ok(await refresh.isDisabled())
    assert.equal(await cards.count(),0)
    assert.equal(reads.length,prior)
    holdCalendar=Promise.withResolvers()
    try{
      await Promise.all([page.waitForRequest(backend+calendarRPC),page.evaluate(()=>{
        window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
      })])
      assert.equal(await cards.count(),0)
      await privateOnly()
    }finally{holdCalendar.resolve();holdCalendar=undefined}
    await inspect(confirmed,booked,time(6))
    assert.deepEqual(reads.slice(prior),['auth','contacts','auth','calendar'])

    await reload('empty')
    await calendar.getByRole('heading',{name:'Noch keine Termine',exact:true}).waitFor()
    assert.equal(await cards.count(),0)
    assert.equal(await calendar.getByRole('alert').count(),0)
    await capture('calendar-empty')
    await reload('normal')
    await inspect(confirmed,booked,time(6))
    await selectAccount(second,calendarURL)
    await inspect(other,alternate,time(72))
    assert.equal(await cards.count(),1)
    assert.doesNotMatch(await calendar.textContent(),/WaveRunner|Skyline|NeonRush/)
    await capture('calendar-switched')
    assert.deepEqual(detailReads,['list'])
    await context.close()
    assert.deepEqual(errors,[])
  }catch(error){
    await page.screenshot({path:resolve(output,'calendar-failure.png')}).catch(()=>{})
    console.error({mode,reads,errors})
    throw error
  }
}finally{await browser.close()}
