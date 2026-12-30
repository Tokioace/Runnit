// node scripts/qa-account-contacts.mjs dist /tmp/account-contacts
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
const neon=contact(3,'NeonRush')
const sky=contact(4,'Skyline','incoming')
const dash=contact(5,'DashLoop','incoming')
const wave=contact(6,'WaveRunner','accepted')
const roster=[neon,sky,dash,wave]
const otherRoster=[contact(7,'Solaris')]
let viewer=owner
let unavailable=true
let pending
const calls=[]
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
    timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
  const errors = []
  await context.routeWebSocket('**/*', socket=>socket.close())
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    if (isInboxRPC(path)) return unavailableInbox(route, viewer, 'summary', errors)
    if(url.origin===origin&&req.method()==='GET'&&!path.startsWith('/api/')){
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
    }
    if(url.origin==='https://runnit-preview.invalid'&&req.headers().authorization==='Bearer '+viewer.access_token){
      if(req.method()==='GET'){
        if(path==='/auth/v1/user')return route.fulfill({json:viewer.user})
        if(path==='/rest/v1/users')return route.fulfill({json:[{id:viewer.user.id,leaderboard_opt_in:true}]})
        if(path==='/rest/v1/duels'&&url.searchParams.get('or')?.includes(viewer.user.id))return route.fulfill({json:[]})
        if(['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path)&&
          url.searchParams.get('user_id')==='eq.'+viewer.user.id)return route.fulfill({json:[]})
      }
      if(req.method()==='POST'&&path===rpc){
        const args=req.postDataJSON()
        const {peer,action='list',state,loseResponse}=pending??{}
        try {
          assert.deepEqual(args,{p_user_id:viewer.user.id,p_action:action,
            p_peer_id:peer?.id??null,p_version:peer?.version??null})
        } catch {
          errors.push('Unexpected RPC or invalid peer/version: '+args.p_action)
          return route.fulfill({status:400,json:{message:'Unexpected request'}})
        }
        calls.push(action)
        if(unavailable)return route.fulfill({status:404,json:{code:'PGRST202',
          message:'Could not find the function public.rival_contacts(p_action, p_peer_id, p_user_id, p_version) in the schema cache'}})
        if(peer){
          pending=undefined
          peer.state=state
          peer.version=version()
          // The data changed, but the caller never saw the acknowledgement.
          if(loseResponse)return route.abort('connectionreset')
        }
        return route.fulfill({json:{ok:true,contacts:viewer===owner?roster:otherRoster}})
      }
    }
    errors.push(req.method()+' '+url.origin+' '+path+' '+req.resourceType())
    return route.abort()
  })
  const page=await context.newPage()
  page.on('pageerror',err=>errors.push(err.message))
  page.setDefaultTimeout(7500)
  async function capture(scene,target){
    for(const [width,height] of [[390,844],[320,568]]){
      await page.setViewportSize({width,height})
      await page.evaluate(async()=>{
        scrollTo(0,0)
        await document.fonts.ready
        await Promise.all([...document.images].filter(el=>el.currentSrc).map(el=>el.decode()))
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
      })
      if(target)await target.scrollIntoViewIfNeeded()
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await page.screenshot({path:resolve(output,scene+'-'+width+'.png'),animations:'disabled'})
      assert.deepEqual(errors,[])
    }
    await page.setViewportSize({width:390,height:844})
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    console.log(scene,'ok')
  }
  const screen=page.locator('.account-contacts')
  const rows=screen.locator('.ar-contact')
  const person=peer=>rows.filter({hasText:peer.name})
  const button=(label,scope=page)=>scope.getByRole('button',{name:new RegExp('^'+label+'$','i')})
  const action=(peer,label)=>button(label,person(peer))
  const group=async state=>{
    const tabs=screen.locator('.ar-directory-tabs')
    const name=({accepted:/^Kontakte(?: \d+)?$/,incoming:/^Anfragen/,outgoing:/^Anfragen/,
      available:'Kontakte hinzufügen',blocked:'Gesperrte Kontakte'})[state]
    const tab=tabs.getByRole('button',{name})
    await tab.waitFor()
    if(await tab.getAttribute('aria-pressed')!=='true')await tab.click()
    await tabs.locator('button[aria-pressed=true]').and(tab).waitFor()
  }
  const confirm=button('Bestätigen')
  const open=async session=>{
    await page.evaluate(([key,value])=>localStorage.setItem(key,JSON.stringify(value)),[sessionKey,session])
    viewer=session
    await page.goto(origin+'/rivals?tab=contacts')
  }
  const noStoredContacts=async()=>{
    const keys=roster.flatMap(peer=>[peer.id,peer.name,peer.version]).filter(Boolean)
    assert.equal(await page.evaluate(tokens=>[localStorage,sessionStorage].some(store=>
      tokens.some(token=>JSON.stringify(store).includes(token))),keys),false)
  }
  async function change(peer,label,verb,state,nextLabel,{loseResponse=false}={}){
    await group(peer.state)
    const start=calls.length
    if(label==='Entfernen' || label==='Sperren'){
      assert.equal(await action(peer,label).count(),0)
      await person(peer).locator('summary').click()
      assert.equal(calls.length,start,'Expanding actions must not change a contact')
    }
    await action(peer,label).click()
    await confirm.waitFor()
    assert.equal(calls.length,start,'Action must wait for confirmation')
    pending={peer,action:verb,state,loseResponse}
    await confirm.click()
    if(loseResponse)await button('Neu laden').waitFor()
    else {
      await confirm.waitFor({state:'detached'})
      await group(state)
      if(nextLabel)await action(peer,nextLabel).waitFor()
      else await person(peer).locator('summary').waitFor()
    }
    assert.deepEqual(calls.slice(start),[verb])
    assert.deepEqual(errors,[])
  }

  await page.goto(origin+'/?classic=1')
  await page.evaluate(([key,value])=>localStorage.setItem(key,JSON.stringify(value)),[sessionKey,owner])
  await page.goto(origin+'/rivals')
  await page.getByRole('link',{name:/Kontakte/i}).click()
  await screen.getByText(/noch nicht verfügbar/i).waitFor()
  assert.equal(await rows.count(),0)
  assert.equal(new URL(page.url()).searchParams.get('tab'),'contacts')
  // An older server must not strand the chat shortcut or leave an old count.
  await page.getByRole('button',{name:'Chat-Lobby öffnen',exact:true}).waitFor()
  assert.equal(await page.locator('.chat-orb strong, .chat-orb-hint').count(),0)
  await capture('contacts-unavailable')

  unavailable=false
  await button('Neu laden').click()
  await person(wave).waitFor()
  assert.equal(await rows.count(),1)
  assert.doesNotMatch(await screen.textContent(),/Termin|planen|Chat|Postfach|Ungelesen|Aktualisieren/)
  assert.equal(await screen.locator('.rival-nav,.rival-more,.ar-inbox').count(),0)
  await capture('contacts')
  await group('available')
  await action(neon,'Anfragen').waitFor()
  assert.equal(await rows.count(),1)
  assert.equal(await action(neon,'Annehmen').count(),0)
  await group('incoming')
  assert.equal(await rows.count(),2)
  await capture('contacts-requests')
  await action(sky,'Annehmen').click()
  await confirm.waitFor()
  await capture('contacts-confirm')
  await button('Abbrechen').click()
  await confirm.waitFor({state:'hidden'})
  await action(sky,'Annehmen').waitFor()
  assert.ok(calls.every(item=>item==='list'))

  await change(sky,'Annehmen','accept','accepted')
  assert.equal(await rows.count(),2)
  await capture('contacts-accepted')
  await change(sky,'Entfernen','remove','available','Anfragen')
  await change(dash,'Ablehnen','decline','available','Anfragen')
  await change(neon,'Anfragen','request','outgoing','Zurückziehen')
  await change(neon,'Zurückziehen','remove','available','Anfragen')
  await change(wave,'Sperren','block','blocked','Entsperren')
  assert.equal(await person(wave).getByRole('button').count(),1)
  await capture('contacts-blocked',person(wave))
  await change(wave,'Entsperren','unblock','available','Anfragen')

  await change(neon,'Anfragen','request','outgoing',null,{loseResponse:true})
  assert.equal(await rows.count(),0)
  assert.match(await screen.getByRole('alert').textContent(),/nicht bestätigt/)
  await capture('contacts-uncertain')
  const last=calls.length
  await button('Neu laden').click()
  await group('outgoing')
  await action(neon,'Zurückziehen').waitFor()
  assert.deepEqual(calls.slice(last),['list'])
  await capture('contacts-recovered')

  // The other runner accepts. A focus refresh and a resume must both read fresh data.
  Object.assign(neon,{state:'accepted',version:version()})
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await screen.getByText('Keine offenen Kontaktanfragen.').waitFor()
  await group('accepted')
  await person(neon).locator('summary').click()
  await action(neon,'Entfernen').click()
  await confirm.waitFor()
  Object.assign(neon,{state:'available',version:version()})
  await page.evaluate(()=>{
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await rows.first().waitFor({state:'detached'})
  assert.equal(await confirm.count(),0)
  await page.evaluate(()=>{
    delete document.visibilityState
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
  })
  await group('available')
  await action(neon,'Anfragen').waitFor()
  assert.deepEqual(calls.slice(last),['list','list','list'])
  await noStoredContacts()

  await open(second)
  await group('available')
  await person(otherRoster[0]).waitFor()
  assert.equal(await rows.count(),1)
  await noStoredContacts()
  await capture('contacts-switched')
  otherRoster.length=0
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await screen.getByText(/abgeschlossenen Duellen/i).waitFor()
  assert.equal(await rows.count(),0)
  await capture('contacts-empty')
  assert.deepEqual(calls.filter(item=>item!=='list'),['accept','remove','decline','request','remove','block','unblock','request'])
  await context.close()
  assert.deepEqual(errors,[])
} finally { await browser.close() }
