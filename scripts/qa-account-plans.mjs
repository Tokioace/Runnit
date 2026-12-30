// node scripts/qa-account-plans.mjs dist /tmp/account-plans
// Production entry, synthetic sessions, intercepted HTTP only. No live services.
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const [dist, output] = process.argv.slice(2)
assert.ok(dist && output, 'Expected offline preview dist and screenshot directory')
await mkdir(output, {recursive:true})
const root = resolve(dist)
const origin = 'http://127.0.0.1:4173'
const sessionKey = 'sb-runnit-preview-auth-token'
function account(n, display_name) {
  const id = '10000000-0000-4000-8000-00000000000'+n
  const session_id = '20000000-0000-4000-8000-00000000000'+n
  const payload = Buffer.from(JSON.stringify({sub:id,session_id})).toString('base64url')
  return {
    access_token:'header.'+payload+'.sig', refresh_token:'fixture-'+n, expires_at:Math.floor(Date.now()/1000)+3600,
    user:{id,user_metadata:{display_name},app_metadata:{provider:'email'},aud:'authenticated'}
  }
}
const owner = account(1, 'AeroPilot')
const second = account(2, 'NorthWing')
const rpc = '/rest/v1/rpc/rival_contacts'
let sequence=0
const version=()=> '30000000-0000-4000-8000-'+String(++sequence).padStart(12,'0')
function contact(n,name,state='available'){
  return {id:account(n,name).user.id,name,state,version:state==='available'?null:version()}
}
const wave=contact(3,'WaveRunner','accepted')
const pending=contact(4,'Skyline','incoming')
const other=contact(5,'Solaris','accepted')
const plans='/rest/v1/rpc/rival_duel_plans'
const day=86400000
const tomorrow=Math.floor(Date.now()/day)*day+day
const slots=[tomorrow+18*3600000,tomorrow+day+19*3600000]
const local=ms=>new Date(ms).toISOString().slice(0,16) // Browser timezone is UTC.
let viewer=owner, plan=null, expected, held, pendingProbe
const actions=[],privateTokens=[...[wave,pending,other].flatMap(peer=>[peer.name,peer.id,peer.version]),...slots.map(String),...slots.map(local)]
const arrivals=[]
let calendarPlan
const duelId=version()
let attempt, delayed, revoked, generation=1, paired=false
async function checkIn(route,args){
  assert.equal(viewer,owner)
  const target=revoked??plan
  assert.ok(target?.slot && target.distance===60)
  const action=args.p_action
  const input={p_user_id:owner.user.id,p_action:action,p_peer_id:wave.id,p_version:wave.version,
    p_plan_id:target.id,p_revision:target.revision,p_generation:null,p_attempt_id:null}
  if(action==='arrive'){
    assert.equal(attempt,undefined)
    assert.match(args.p_attempt_id,/^[a-f0-9-]{14}4[a-f0-9-]{21}$/)
    if(delayed)assert.equal(args.p_attempt_id,delayed)
    attempt=args.p_attempt_id
    privateTokens.push(attempt)
  }
  if(action==='leave' && !attempt)attempt=delayed
  if(action==='arrive'||action==='leave'){
    assert.ok(attempt)
    Object.assign(input,{p_generation:generation,p_attempt_id:attempt})
  }else assert.equal(action,'probe')
  assert.deepEqual(args,input)
  assert.equal(route.request().headers()['x-client-info'],'runnit/sprint-60-v1')
  arrivals.push(action)
  if(pendingProbe){
    assert.equal(action,'probe')
    await pendingProbe.promise
    return route.fulfill({json:{ok:true,state:'matched',generation:null,ttl_ms:0,duel_id:duelId}})
  }
  if(action==='leave'){generation++;attempt=undefined;delayed=undefined}
  // First attempt did not arrive. A probe must not cause an automatic
  // retry. The next explicit attempt commits but its response is lost.
  if(action==='arrive' && !delayed && generation<=2){
    delayed=attempt
    attempt=undefined
    return route.fulfill({status:502,json:{message:'offline'}})
  }
  if(action==='arrive' && generation===2)return route.fulfill({status:502,json:{message:'offline'}})
  // The third arrival commits, but its acknowledgement is lost and the
  // following read is denied. Keep the exact attempt for an explicit leave.
  if(action==='arrive' && generation===3)return route.abort('connectionreset')
  if(action==='probe' && (revoked || (generation===3 && attempt)))
    return route.fulfill({json:{ok:false,state:'denied',generation:null,ttl_ms:0,duel_id:null}})
  // A fresh generation receives a match on the next authorized read,
  // without another arrival or a Ready call.
  if(action==='probe' && generation===4 && attempt)paired=true
  const state=paired?'matched':attempt?'waiting':'idle'
  return route.fulfill({json:{ok:true,state,generation:paired?null:generation,
    ttl_ms:state==='waiting'?75000:0,duel_id:paired?duelId:null}})
}
async function reply(route,args){
  const peer=viewer===owner?wave:other
  const base={p_user_id:viewer.user.id,p_peer_id:peer.id,p_version:peer.version,p_action:'list',
    p_plan_id:null,p_revision:null,p_distance:null,p_slots:null,p_slot:null}
  const action=expected??'list'
  const input={...base,p_action:action}
  if(action==='propose'){
    assert.equal(plan,null)
    assert.match(args.p_plan_id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    Object.assign(input,{p_plan_id:args.p_plan_id,p_distance:60,p_slots:slots})
  }else if(action!=='list'){
    Object.assign(input,{p_plan_id:plan.id,p_revision:plan.revision,p_slot:action==='accept'?slots[1]:null})
    assert.equal(action==='cancel',plan.host_id===viewer.user.id)
  }
  // Reject any undeclared data, including coordinates, profile or race payloads.
  assert.deepEqual(args,input)
  actions.push(action)
  expected=undefined
  if(action==='propose'){
    plan={id:input.p_plan_id,revision:version(),host_id:viewer.user.id,distance:60,slots,slot:null}
    privateTokens.push(plan.id,plan.revision)
  }else if(action==='cancel'||action==='decline')plan=null
  else if(action==='accept'){
    plan={...plan,slot:input.p_slot,revision:version()}
    privateTokens.push(plan.revision)
    // The server accepted one time, but the acknowledgement was lost.
    return route.abort('connectionreset')
  }
  if(held && await held.promise==='offline')return route.abort('connectionreset')
  return route.fulfill({json:{ok:true,plan:viewer===owner?plan:null}})
}
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
    timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
  const errors = []
  await context.exposeBinding('qaUnexpectedLocation',()=>errors.push('Unexpected location request'))
  await context.addInitScript(()=>{
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(){void window.qaUnexpectedLocation()},
      watchPosition(){void window.qaUnexpectedLocation();return 1},
      clearWatch(){}
    }})
  })
  await context.routeWebSocket('**/*', socket=>socket.close())
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    if (isInboxRPC(path)) return unavailableInbox(route, viewer, 'list', errors)
    if(url.origin===origin&&req.method()==='GET'&&!path.startsWith('/api/')){
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
    }
    if(url.origin==='https://runnit-preview.invalid'&&!url.search&&req.headers().authorization==='Bearer '+viewer.access_token){
      if(req.method()==='GET'){
        if(path==='/auth/v1/user')return route.fulfill({json:viewer.user})
      }
      if(req.method()==='POST'){
        const args=req.postDataJSON()
        try {
          if(path===rpc){
            assert.deepEqual(args,{p_user_id:viewer.user.id,p_action:'list',p_peer_id:null,p_version:null})
            return route.fulfill({json:{ok:true,contacts:viewer===owner?[wave,pending]:[other]}})
          }
          if(path===plans)return await reply(route,args)
          if(path==='/rest/v1/rpc/rival_calendar'){
            assert.ok(viewer===owner&&calendarPlan&&plan===calendarPlan)
            assert.deepEqual(args,{p_user_id:owner.user.id})
            return route.fulfill({json:{ok:true,entries:[{peer_id:wave.id,version:wave.version,plan}]}})
          }
          if(path==='/rest/v1/rpc/rival_duel_start')return await checkIn(route,args)
        }catch(error){
          errors.push(error.message)
          return route.fulfill({status:400,json:{message:'Unexpected plan request'}})
        }
      }
    }
    errors.push(req.method()+' '+url.origin+' '+path+' '+req.resourceType())
    return route.abort()
  })
  const page=await context.newPage()
  page.on('pageerror',err=>errors.push(err.message))
  page.setDefaultTimeout(7500)
  async function capture(scene,target){
    const checkButtons=scene==='check-in'||scene==='check-in-denied'
    const summaries={'plans-outgoing':2,'plans-accepted':1,'plans-four':4}
    const slotCount=summaries[scene]
    const sizes=checkButtons||slotCount||scene==='plans-empty'?[[440,956],[375,667],[390,844],[320,568]]:[[390,844],[320,568]]
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height})
      await page.evaluate(async()=>{
        scrollTo(0,0)
        await document.fonts.ready
        await Promise.all([...document.images].filter(el=>el.currentSrc).map(el=>el.decode()))
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
      })
      if(scene==='plans-empty'){
        await page.locator('.chat-orb').waitFor()
        const clear=await panel.evaluate(el=>{
          const orb=document.querySelector('.chat-orb').getBoundingClientRect()
          return [...el.querySelectorAll('h1,button,a,.plan-picker')].every(item=>{
            const b=item.getBoundingClientRect()
            return !b.width || orb.right+5<b.left || orb.left-4>b.right || orb.bottom+4<b.top || orb.top-6>b.bottom
          })
        })
        if(!clear)await page.screenshot({path:resolve(output,'covered-'+width+'.png')})
        assert.ok(clear,'Planner title or input obscured by the bubble at '+width)
      }
      if(checkButtons||slotCount){
        const dock=await page.locator('.aero-dock').boundingBox()
        const targets=checkButtons?panel.locator('.plan-check button'):calendar
        const check=async label=>{
          const controls=await targets.evaluateAll(buttons=>buttons.map(button=>{
            const {x,y,width,height,bottom}=button.getBoundingClientRect()
            const hit=button.contains(document.elementFromPoint(x+width/2,y+height/2))
            return {x,y,width,height,bottom,hit}
          }))
          assert.equal(controls.length,slotCount?1:scene==='check-in'?2:3)
          console.log(scene,width,label,'last button bottom',controls.at(-1).bottom,'dock top',dock.y)
          assert.ok(controls.every(rect=>rect.hit&&rect.width>=44&&rect.height>=44&&rect.x>=0&&rect.y>=0&&
            rect.x+rect.width<=width&&rect.bottom+8<=dock.y),scene+' controls must clear the dock without scrolling')
          if(slotCount && slotCount<=2){
            const privacy=panel.locator('.plan-privacy')
            const note=await privacy.boundingBox()
            const hint=await privacy.locator('span').boundingBox()
            const clearance=dock.y-note.y-note.height
            console.log(scene,width,label,'notice clearance',clearance)
            assert.ok(note.height>hint.height&&hint.height>0&&clearance>=8,'Incomplete check-in notice in '+scene)
          }
        }
        await check('local date')
        const times=panel.locator('.plan-slot time')
        assert.equal(await times.count(),slotCount||1)
        if(width===320 && slotCount!==4){
          // Exercise the long-date layout even if today's weekday, month and clock fit.
          try {
            const lines=await times.evaluateAll(nodes=>nodes.map(el=>{
              el.style.maxInlineSize='10em'
              return Math.round(el.getBoundingClientRect().height/parseFloat(getComputedStyle(el).lineHeight))
            }))
            assert.ok(lines.every(n=>n===2))
            await check('two-line date')
          } finally {
            await times.evaluateAll(nodes=>nodes.forEach(el=>el.style.removeProperty('max-inline-size')))
          }
        }
      }else if(target)await target.scrollIntoViewIfNeeded()
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      if(scene==='check-in-return-offline'||scene==='plans-uncertain'){
        const heading=panel.locator('.plan-board header h2')
        assert.equal(await heading.textContent(),'Termin')
        assert.equal(await heading.evaluate(el=>{
          const range=document.createRange()
          range.selectNodeContents(el.lastChild)
          return range.getClientRects().length
        }),1,'Termin must fit on one line at '+width+'px')
      }
      if(scene==='check-in-revoked'||scene==='plans-empty'||scene==='plans-form'){
        const privacy=panel.locator('.plan-privacy')
        if(scene==='plans-form')await privacy.evaluate(el=>el.scrollIntoView({block:'end',behavior:'instant'}))
        const search=await panel.getByRole('link',{name:'Aktives Duell suchen'}).boundingBox()
        const dock=await page.locator('.aero-dock').boundingBox()
        const note=await privacy.boundingBox()
        assert.ok(search.y+search.height<=note.y&&note.y+note.height+8<=dock.y,
          'Privacy and check-in notice must clear the dock at '+width+'px in '+scene)
        assert.ok(await panel.locator('.plan-board :is(button,input,a)').evaluateAll(controls=>controls.every(el=>{
          const {width,height}=el.getBoundingClientRect()
          return width>=44&&height>=44
        })),'Small appointment target at '+width+'px in '+scene)
      }
      if(width===390||width===320)
        await page.screenshot({path:resolve(output,scene+'-'+width+'.png'),animations:'disabled'})
      assert.deepEqual(errors,[])
    }
    await page.setViewportSize({width:390,height:844})
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    console.log(scene,'ok')
  }
  const panel=page.locator('.account-plans')
  const open=peer=>page.locator('.calendar-picker button.calendar-runner').filter({hasText:peer.name})
  const button=label=>panel.getByRole('button',{name:new RegExp('^'+label+'$','i')})
  const inputs=panel.locator('input[type=datetime-local]')
  const accept=panel.locator('.plan-slot button').filter({hasText:/Zusagen/i})
  const confirm=button('Bestätigen')
  const calendar=panel.getByRole('link',{name:/^Zu meinen Terminen$/i})
  const checkCalendar=async visible=>{
    if(!visible){
      assert.equal(await calendar.count(),0)
      return
    }
    await calendar.waitFor()
    assert.equal(await calendar.getAttribute('href'),'/rivals?tab=calendar')
    // Check the actual target without leaving this isolated planner fixture.
    await calendar.click({trial:true})
    assert.equal(await button('Zum Check-in').count(),0)
  }
  const chooseAccount=async session=>{
    await page.evaluate(([key,value])=>localStorage.setItem(key,JSON.stringify(value)),[sessionKey,session])
    viewer=session
    await page.goto(origin+'/rivals?tab=calendar&pick=1')
  }
  const noStoredPlan=async()=>{
    assert.equal(await page.evaluate(tokens=>[localStorage,sessionStorage,history.state].some(store=>
      tokens.some(token=>JSON.stringify(store).includes(token))),privateTokens),false)
    assert.ok(privateTokens.every(token=>!page.url().includes(token)))
  }
  const revoke=async(label,action)=>{
    const start=actions.length
    await button(label).click()
    await confirm.waitFor()
    await checkCalendar(false)
    assert.equal(actions.length,start)
    expected=action
    await confirm.click()
    await inputs.first().waitFor()
    assert.deepEqual(actions.slice(start),[action])
    assert.equal(plan,null)
  }

  await page.goto(origin+'/?classic=1')
  await chooseAccount(owner)
  await open(wave).waitFor()
  assert.equal(await open(pending).count(),0)
  assert.deepEqual(actions,[])
  await noStoredPlan()
  await open(wave).click()
  await page.waitForURL(origin+'/rivals?tab=calendar&plan=1')
  await inputs.first().waitFor()
  assert.equal(await panel.getByRole('link',{name:'Zurück',exact:true}).getAttribute('href'),'/rivals?tab=calendar')
  assert.equal(await inputs.count(),1)
  assert.equal(await panel.locator('.plan-picker span').textContent(),'Datum und Uhrzeit wählen')
  assert.equal(await panel.locator('.plan-preview').count(),0)
  await checkCalendar(false)
  await capture('plans-empty')
  await button('60 m').click()
  await inputs.first().fill(local(slots[0]))
  await panel.getByRole('button',{name:/Termin hinzufügen|^\+?\s*Termin$/i}).click()
  await inputs.nth(1).fill(local(slots[1]))
  await inputs.nth(1).blur()
  const verifySlots=async()=>{
    assert.deepEqual(await panel.locator('.plan-picker span').allTextContents(),slots.map(ms=>{
      const [day,clock]=local(ms).split('T')
      return day.split('-').reverse().join('.')+' · '+clock+' Uhr'
    }))
    assert.deepEqual(await panel.locator('.plan-preview time').evaluateAll(nodes=>nodes.map(el=>el.dateTime)),
      slots.map(ms=>new Date(ms).toISOString()))
  }
  await verifySlots()
  await capture('plans-form')
  assert.deepEqual(actions,['list'])
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
    window.dispatchEvent(new Event('offline'))
  })
  await panel.getByRole('status').filter({hasText:'Offline.'}).waitFor()
  assert.equal(await inputs.count(),0)
  assert.equal(await panel.locator('.plan-preview,.plan-picker').count(),0)
  await noStoredPlan()
  await page.evaluate(()=>{
    delete navigator.onLine
    window.dispatchEvent(new Event('online'))
    window.dispatchEvent(new Event('focus'))
  })
  await inputs.nth(1).waitFor()
  assert.deepEqual(await inputs.evaluateAll(nodes=>nodes.map(el=>el.value)),slots.map(local))
  await verifySlots()
  assert.deepEqual(actions,['list','list'])
  expected='propose'
  await button('Anfrage senden').click()
  await button('Zurückziehen').waitFor()
  await checkCalendar(true)
  assert.deepEqual(actions,['list','list','propose'])
  assert.deepEqual(arrivals,[])
  assert.equal(await accept.count(),0)
  await capture('plans-outgoing')
  await noStoredPlan()
  // A new invitation with all four options is already on the server.
  // Measure its calendar link before any click can scroll the view.
  const more=[slots[1]+day,slots[1]+2*day]
  plan={...plan,id:version(),revision:version(),slots:[...slots,...more]}
  privateTokens.push(plan.id,plan.revision,...more.map(String),...more.map(local))
  await button('Aktualisieren').click()
  await panel.locator('.plan-slot').nth(3).waitFor()
  await capture('plans-four')
  assert.deepEqual(actions,['list','list','propose','list'])
  await noStoredPlan()
  await revoke('Zurückziehen','cancel')

  // A fresh invitation arrives. Retire both proposed times while hidden and
  // require a new list before either option is actionable on resume.
  plan={id:version(),revision:version(),host_id:wave.id,distance:100,slots,slot:null}
  privateTokens.push(plan.id,plan.revision)
  await button('Aktualisieren').click()
  await accept.nth(1).waitFor()
  assert.equal(await accept.count(),2)
  assert.equal(await button('Zurückziehen').count(),0)
  await checkCalendar(false)
  await capture('plans-incoming')
  await page.evaluate(()=>{
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await panel.locator('.plan-slot').first().waitFor({state:'detached'})
  assert.equal(await confirm.count(),0)
  plan={...plan,revision:version()}
  privateTokens.push(plan.revision)
  held=Promise.withResolvers()
  try {
    await Promise.all([
      page.waitForRequest(req=>new URL(req.url()).pathname===plans&&req.postDataJSON().p_action==='list'),
      page.evaluate(()=>{
        delete document.visibilityState
        document.dispatchEvent(new Event('visibilitychange'))
        window.dispatchEvent(new Event('focus'))
      })
    ])
    assert.equal(await accept.count(),0)
  } finally {
    held.resolve()
    held=undefined
  }
  await accept.nth(1).waitFor()
  const start=actions.length
  expected='accept'
  await accept.nth(1).click()
  await button('Status neu prüfen').waitFor()
  await checkCalendar(false)
  assert.equal(await accept.count(),0)
  await capture('plans-uncertain')
  assert.deepEqual(actions.slice(start),['accept'])
  await button('Status neu prüfen').click()
  await button('Absagen').waitFor()
  await checkCalendar(true)
  assert.deepEqual(actions.slice(start),['accept','list'])
  assert.deepEqual(arrivals,[])
  assert.equal(plan.slot,slots[1])
  assert.equal(await accept.count(),0)
  await capture('plans-accepted')
  // Returning must never restore a half-finished cancellation or submit it.
  const agreed=await panel.locator('.plan-slot').allTextContents()
  assert.equal(agreed.length,1)
  await button('Absagen').click()
  await confirm.waitFor()
  await checkCalendar(false)
  await page.evaluate(()=>{
    window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
    window.dispatchEvent(new Event('online'))
    window.dispatchEvent(new Event('focus'))
  })
  await panel.locator('.plan-slot').first().waitFor({state:'detached'})
  assert.equal(await confirm.count(),0)
  await checkCalendar(false)
  assert.deepEqual(actions.slice(start),['accept','list'])
  await page.evaluate(()=>{
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
    window.dispatchEvent(new Event('online'))
    window.dispatchEvent(new Event('focus'))
  })
  await button('Absagen').waitFor()
  assert.equal(await confirm.count(),0)
  await checkCalendar(true)
  assert.deepEqual(await panel.locator('.plan-slot').allTextContents(),agreed)
  assert.deepEqual(actions.slice(start),['accept','list','list'])
  console.log('Private appointment restored from one fresh read, no repeated acceptance or cancellation')
  await noStoredPlan()
  await revoke('Absagen','decline')
  await capture('plans-cancelled')

  const slot=Math.floor(Date.now()/60000)*60000+600000
  const loadAccepted=async()=>{
    plan={id:version(),revision:version(),host_id:wave.id,distance:60,slots:[slot],slot}
    privateTokens.push(plan.id,plan.revision,String(slot))
    await button('Aktualisieren').click()
    await button('Zum Check-in').waitFor()
    await checkCalendar(false)
  }
  // The host cancels while this appointment is on screen. A denied probe
  // cannot tell us why. Never restore the cached slot while rereading it.
  await loadAccepted()
  revoked=plan
  plan=null
  const beforeReturn=actions.length
  await button('Zum Check-in').click()
  await panel.locator('.plan-check [role=alert]').filter({hasText:/abgelehnt/i}).waitFor()
  held=Promise.withResolvers()
  try {
    await button('Zurück zum Termin').click()
    await panel.locator('.plan-board[aria-busy="true"]').waitFor()
    assert.equal(await panel.locator('.plan-slot, .plan-track, .plan-check').count(),0)
    assert.equal(await button('Zum Check-in').count()+await button('Absagen').count(),0)
  } finally {
    held.resolve('offline')
  }
  await button('Status neu prüfen').waitFor()
  held=undefined
  await checkCalendar(false)
  assert.equal(await panel.locator('.plan-slot, .plan-track, .plan-check, form').count(),0)
  assert.deepEqual(actions.slice(beforeReturn),['list'])
  await capture('check-in-return-offline')
  await button('Status neu prüfen').click()
  await inputs.first().waitFor()
  assert.equal(await button('Zum Check-in').count()+await button('Absagen').count(),0)
  assert.deepEqual(actions.slice(beforeReturn),['list','list'])
  assert.deepEqual(arrivals.splice(0),['probe'])
  await capture('check-in-revoked')
  revoked=undefined

  // A probe that was in flight at disconnect must never reserve an old
  // match. Return to the appointment only after a fresh, read-only list.
  await loadAccepted()
  const interrupted=actions.length
  pendingProbe=Promise.withResolvers()
  try {
    await Promise.all([
      page.waitForRequest(req=>new URL(req.url()).pathname==='/rest/v1/rpc/rival_duel_start'&&req.postDataJSON().p_action==='probe'),
      button('Zum Check-in').click()
    ])
    await page.evaluate(()=>{
      Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
      window.dispatchEvent(new Event('offline'))
    })
    await panel.getByRole('status').filter({hasText:'Offline.'}).waitFor()
    assert.equal(await panel.locator('.plan-slot,.plan-track,.plan-check,form').count(),0)
    assert.equal(await panel.locator('.plan-board button:visible').count(),0)
    assert.ok(!(await panel.innerText()).includes(wave.name))
    await capture('check-in-interrupted')
    await page.evaluate(()=>{
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
      delete navigator.onLine
      window.dispatchEvent(new Event('online'))
      window.dispatchEvent(new Event('focus'))
    })
    assert.deepEqual(actions.slice(interrupted),[])
    plan=null
    held=Promise.withResolvers()
    await Promise.all([
      page.waitForRequest(req=>new URL(req.url()).pathname===plans&&req.postDataJSON().p_action==='list'),
      page.evaluate(()=>{
        window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
        window.dispatchEvent(new Event('online'))
        window.dispatchEvent(new Event('focus'))
      })
    ])
    await panel.locator('.plan-board[aria-busy="true"]').waitFor()
    assert.equal(await panel.locator('.plan-slot,.plan-check').count(),0)
  } finally {
    pendingProbe.resolve()
    pendingProbe=undefined
    held?.resolve()
    held=undefined
  }
  await inputs.first().waitFor()
  assert.equal(await button('Zum Check-in').count()+await button('Absagen').count(),0)
  assert.equal(await panel.getByRole('link',{name:'Zum Duell'}).count(),0)
  assert.equal(await page.evaluate(id=>localStorage.getItem('runnit:active-duel:v1:'+id),owner.user.id),null)
  assert.deepEqual(actions.slice(interrupted),['list'])
  assert.deepEqual(arrivals.splice(0),['probe'])
  await noStoredPlan()
  console.log('Private 60 m appointment retired offline, one list after pageshow and no stale lobby')

  await loadAccepted()
  await button('Zum Check-in').click()
  await button('Ich bin vor Ort').waitFor()
  await checkCalendar(false)
  assert.deepEqual(arrivals,['probe'])
  await capture('check-in',button('Ich bin vor Ort'))
  await button('Ich bin vor Ort').click()
  await button('Check-in prüfen').waitFor()
  assert.deepEqual(arrivals,['probe','arrive'])
  await button('Check-in prüfen').click()
  const leave=button('Check-in zurückziehen')
  const retry=button('Erneut einchecken')
  await retry.waitFor()
  await leave.waitFor()
  assert.deepEqual(arrivals,['probe','arrive','probe'])
  await capture('check-in-delayed',leave)
  await leave.click()
  await button('Ich bin vor Ort').waitFor()
  assert.equal(await leave.count(),0)
  assert.deepEqual(arrivals,['probe','arrive','probe','leave'])
  await button('Ich bin vor Ort').click()
  await button('Check-in prüfen').click()
  await retry.click()
  await button('Check-in prüfen').click()
  await panel.locator('.plan-check .plan-clock').waitFor()
  await leave.waitFor()
  await capture('arrived',leave)
  await leave.click()
  await button('Ich bin vor Ort').waitFor()

  // The hint alone may be unreadable even when pending results are readable.
  // Retry is a probe only. It must not send a new arrival.
  const blocked=arrivals.length
  const blockRead=()=>page.evaluate(owner=>{
    const get=Storage.prototype.getItem
    Storage.prototype.getItem=function(key){
      if(this===localStorage && key==='runnit:active-duel:v1:'+owner)throw new DOMException('Blocked','SecurityError')
      return get.call(this,key)
    }
    window.restoreRead=()=>{Storage.prototype.getItem=get;delete window.restoreRead}
  },owner.user.id)
  await blockRead()
  await button('Ich bin vor Ort').click()
  await panel.locator('.plan-check [role=status]').filter({hasText:'Speicherzugriff'}).waitFor()
  assert.equal(arrivals.length,blocked)
  await page.evaluate(()=>window.restoreRead())
  await button('Check-in prüfen').click()
  await button('Ich bin vor Ort').waitFor()
  assert.deepEqual(arrivals.slice(blocked),['probe'])

  const lost=arrivals.length
  await button('Ich bin vor Ort').click()
  await button('Check-in prüfen').click()
  await panel.locator('.plan-check [role=alert]').filter({hasText:/abgelehnt/i}).waitFor()
  await leave.waitFor()
  assert.equal(await retry.count()+await button('Ich bin vor Ort').count(),0)
  assert.deepEqual(arrivals.slice(lost),['arrive','probe'])
  await noStoredPlan()
  await capture('check-in-denied',leave)
  // checkIn compares both the generation and the original attempt ID.
  await leave.click()
  await button('Ich bin vor Ort').waitFor()
  assert.equal(await leave.count(),0)
  assert.deepEqual(arrivals.slice(lost),['arrive','probe','leave'])
  assert.equal(generation,4)

  await button('Ich bin vor Ort').click()
  await panel.locator('.plan-check .plan-clock').waitFor()
  await leave.waitFor()
  const lobby=panel.getByRole('link',{name:'Zum Duell'})
  await blockRead()
  await panel.locator('.plan-check [role=status]').filter({hasText:'Speicherzugriff'}).waitFor({timeout:12000})
  assert.equal(paired,true)
  assert.equal(await lobby.count()+await leave.count(),0)
  await button('Zurück zum Termin').waitFor()
  await page.evaluate(()=>window.restoreRead())
  assert.equal(await page.evaluate(id=>localStorage.getItem('runnit:active-duel:v1:'+id),owner.user.id),null)
  await button('Check-in prüfen').click()
  await lobby.waitFor()
  await capture('matched',lobby)
  assert.equal(await lobby.getAttribute('href'),'/map?view=list')
  assert.deepEqual(arrivals.filter(a=>a!=='probe'),['arrive','leave','arrive','arrive','leave','arrive','leave','arrive'])
  assert.equal(await page.evaluate(id=>localStorage.getItem('runnit:active-duel:v1:'+id),owner.user.id),duelId)
  await noStoredPlan()
  await chooseAccount(owner)
  await open(wave).click()
  await button('Absagen').waitFor()

  // Switch while another plan is visible so the second account has something
  // private to lose if the contact or previous response leaked across sessions.
  plan={id:version(),revision:version(),host_id:wave.id,distance:100,slots,slot:slots[0]}
  privateTokens.push(plan.id,plan.revision)
  await button('Aktualisieren').click()
  await panel.locator('.plan-board[aria-busy="false"] .plan-track strong').filter({hasText:'100 m'}).waitFor()
  await button('Absagen').waitFor()
  await checkCalendar(true)
  // Follow the saved appointment back to its calendar. A new agreement
  // supersedes it while the calendar is open. Detail must read it again.
  calendarPlan=plan
  const beforeOpen=actions.length,previousArrivals=arrivals.slice()
  await calendar.click()
  await page.waitForURL(origin+'/rivals?tab=calendar')
  const card=page.locator('button.calendar-event').filter({hasText:wave.name})
  await card.waitFor()
  assert.equal(await card.locator('time').getAttribute('datetime'),new Date(plan.slot).toISOString())
  assert.equal(await card.locator('time strong').textContent(),local(plan.slot).slice(-5))
  const imminent=Math.floor(Date.now()/60000)*60000+1800000
  plan={id:version(),revision:version(),host_id:wave.id,distance:60,slots:[imminent],slot:imminent}
  privateTokens.push(plan.id,plan.revision,String(imminent))
  await card.click()
  await button('Zum Check-in').waitFor()
  assert.equal(await panel.locator('.plan-track strong').textContent(),'1v1 · 60 m')
  assert.equal(await panel.locator('.plan-slot time').getAttribute('datetime'),new Date(imminent).toISOString())
  assert.ok((await panel.locator('.plan-slot time').textContent()).includes(local(imminent).slice(-5)))
  assert.deepEqual(actions.slice(beforeOpen),['list'])
  assert.deepEqual(arrivals,previousArrivals)
  await checkCalendar(false)
  await noStoredPlan()
  console.log('Calendar returned to a freshly read 60 m check-in, no automatic arrival')
  await chooseAccount(second)
  await open(other).waitFor()
  assert.equal(await open(wave).count(),0)
  await open(other).click()
  await inputs.first().waitFor()
  await checkCalendar(false)
  assert.doesNotMatch(await panel.textContent(),/WaveRunner|Skyline/)
  assert.equal(await button('Absagen').count()+await accept.count(),0)
  await noStoredPlan()
  await capture('plans-switched')
  assert.deepEqual(actions.filter(action=>action!=='list'),['propose','cancel','accept','decline'])
  await context.close()
  assert.deepEqual(errors,[])
} finally { await browser.close() }
