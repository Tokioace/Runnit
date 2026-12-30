// node scripts/qa-account-crews.mjs dist /tmp/account-crews
// Normal app, two synthetic logins and synthetic memberships. No live requests.
import assert from 'node:assert/strict'
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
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
const url=origin+'/rivals?tab=crew'
const sessionKey='sb-runnit-preview-auth-token'
const rpc='/rest/v1/rpc/rival_crews'
const reportRPC='/rest/v1/rpc/report_rival_crew'
const contacts='/rest/v1/rpc/rival_contacts'
const title='Neon Pulse'
const privateData=[title]
let sequence=0
function uuid(){
  const id='10000000-0000-4000-8000-'+String(++sequence).padStart(12,'0')
  privateData.push(id)
  return id
}
function account(display_name){
  const id=uuid()
  privateData.push(display_name)
  const claims=Buffer.from(JSON.stringify({sub:id,session_id:uuid()})).toString('base64url')
  return {access_token:'header.'+claims+'.sig',refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,
    user:{id,user_metadata:{display_name},app_metadata:{provider:'email'},aud:'authenticated'}}
}
const owner=account('AeroPilot'),guest=account('NorthWing')
function contact(name,state='accepted',id=uuid()){
  privateData.push(name)
  return {id,name,state,version:state==='available'?null:uuid()}
}
const north=contact('NorthWing','accepted',guest.user.id)
const wave=contact('WaveRunner'),sky=contact('Skyline')
const blocked=contact('StormEdge','blocked'),pending=contact('LakePilot','incoming')
const available=contact('StreetFox','available')
const roster=[north,wave,sky,blocked,pending,available]
const leader={id:owner.user.id,name:owner.user.user_metadata.display_name,state:'owner'}
let viewer=owner,crew,expected,holdList
let reporting=true
let contactAccess=false,failContacts=false,proofs=0
const calls=[],errors=[]
// Server-only clock. Do not advance the browser, JWT expiry or real timers.
const day=24*60*60*1000
let serverTime=Date.UTC(2026,11,14)
const blockedUntil=new Map()
const pair=id=>leader.id+':'+id

// The caller sees their own role projection. Never send the hidden roster to
// an invitee, even when another account has already loaded the full detail.
function snapshot(){
  const role=crew?.members.find(row=>row.id===viewer.user.id)?.state
  if(!role)return {ok:true,crews:[]}
  const order={owner:0,member:1,invited:2}
  const members=crew.members.filter(row=>role==='owner'||row.state==='owner'||
    (role==='member'&&row.state==='member')).sort((a,b)=>order[a.state]-order[b.state]||a.id.localeCompare(b.id))
  const masked=role==='invited'||(role==='member'&&!reporting)
  return {ok:true,crews:[{...crew,title:masked?'Private Crew':crew.title,role,members,
    ...(role==='member'?{can_report:reporting}:{})}]}
}
function membership(host){
  crew={id:uuid(),revision:uuid(),title,members:[
    {id:host.id,name:host.name,state:'owner'},{id:north.id,name:north.name,state:'member'}
  ]}
}
function change(action,peer){
  if(action==='create'){
    assert.equal(crew,undefined)
    crew={id:uuid(),revision:uuid(),title,members:[leader]}
    return
  }
  if(action==='disband'){crew=undefined;return}
  if(action==='invite'){
    assert.equal(peer.state,'accepted')
    assert.ok(!crew.members.some(row=>row.id===peer.id))
    crew.members.push({id:peer.id,name:peer.name,state:'invited'})
  }else{
    const row=crew.members.find(row=>row.id===(peer?.id??viewer.user.id))
    assert.ok(row && row.state!=='owner')
    if(action==='accept'){
      assert.equal(row.state,'invited')
      row.state='member'
    }else{
      assert.ok(['decline','leave','remove'].includes(action))
      if(action!=='remove')assert.equal(row.state,action==='leave'?'member':'invited')
      blockedUntil.set(pair(row.id),serverTime+day)
      crew.members=crew.members.filter(member=>member!==row)
    }
  }
  crew.revision=uuid()
}
async function intercept(route){
  const request=route.request(),target=new URL(request.url()),path=target.pathname
  if(request.method()==='GET'&&target.origin===origin&&!path.startsWith('/api/')){
    const file=resolve(root,request.isNavigationRequest()?'index.html':'.'+path)
    if(file.startsWith(root+sep))return route.fulfill({path:file})
  }
  assert.equal(target.origin,backend)
  assert.equal(target.search,'')
  assert.ok(request.headers().authorization==='Bearer '+viewer.access_token)
  if(request.method()==='GET'&&path==='/auth/v1/user'){
    proofs++
    return route.fulfill({json:viewer.user})
  }
  assert.equal(request.method(),'POST')
  assert.ok(proofs>0)
  proofs--
  const args=request.postDataJSON(),p_user_id=viewer.user.id
  if(isInboxRPC(path))return unavailableInbox(route,viewer,'summary',errors)
  if(path===contacts){
    assert.ok(contactAccess && viewer===owner)
    assert.deepEqual(args,{p_user_id,p_action:'list',p_peer_id:null,p_version:null})
    calls.push('contacts')
    return route.fulfill({json:failContacts?{ok:false}:{ok:true,contacts:roster}})
  }
  const {action='list',peer,fault}=expected??{}
  if(path===reportRPC){
    assert.equal(action,'report')
    assert.equal(viewer,guest)
    assert.equal(snapshot().crews[0].can_report,true)
    assert.deepEqual(args,{p_user_id,p_crew_id:crew.id,p_revision:crew.revision,p_reason:expected.reason})
    calls.push(action)
    expected=undefined
    if(fault==='denied')return route.fulfill({json:false})
    // Blocking removes this membership even if the response is lost.
    crew.members=crew.members.filter(m=>m.id!==p_user_id)
    crew.revision=uuid()
    return fault==='lost'?route.abort('connectionreset'):route.fulfill({json:true})
  }
  assert.equal(path,rpc)
  const input={p_user_id,p_action:action,p_crew_id:null,p_revision:null,p_title:null,p_peer_id:null,p_version:null}
  if(action==='create')input.p_title=title
  else if(action!=='list'){
    assert.equal(viewer===owner,['remove','invite','disband'].includes(action))
    input.p_crew_id=crew.id
    input.p_revision=crew.revision
    if(peer)input.p_peer_id=peer.id
    if(action==='invite')input.p_version=peer.version
  }
  assert.deepEqual(args,input)
  expected=undefined
  calls.push(action)
  if(action==='invite'&&serverTime<(blockedUntil.get(pair(peer.id))??0)){
    assert.equal(fault,'cooldown')
    return route.fulfill({json:{ok:false}})
  }
  assert.notEqual(fault,'cooldown')
  if(fault==='denied')return route.fulfill({json:{ok:false}})
  if(fault==='leaked-title'||fault==='missing-gate'){
    const json=snapshot()
    const member=json.crews[0]
    assert.equal(member.role,'member')
    assert.equal(member.can_report,false)
    member.title=crew.title
    if(fault==='missing-gate')delete member.can_report
    return route.fulfill({json})
  }
  if(fault==='leaked-roster'){
    assert.equal(viewer,guest)
    const json=snapshot()
    assert.equal(json.crews[0].role,'invited')
    json.crews[0].members=crew.members
    return route.fulfill({json})
  }
  if(action!=='list')change(action,peer)
  // Commit once, then lose the acknowledgement. Recovery may only read.
  if(fault==='lost')return route.abort('connectionreset')
  if(action==='list'&&holdList)await holdList.promise
  return route.fulfill({json:snapshot()})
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
  page.on('pageerror',error=>errors.push(error.name))
  const panel=page.locator('.account-crews')
  const button=(name,scope=panel)=>scope.getByRole('button',{name,exact:true})
  const input=panel.getByRole('textbox',{name:'Crew-Name',exact:true})
  const open=panel.locator('button.crew-entry')
  const back=button('Alle Crews')
  const rows=panel.locator('.crew-runner')
  const row=peer=>rows.filter({hasText:peer.name})
  const invite=peer=>button('Einladen',row(peer))
  const remove=peer=>button('Entfernen',row(peer))
  const confirm=button('Bestätigen')
  const retry=button('Neu laden')
  const report=button('Crew-Namen melden')
  const reason=panel.getByRole('combobox',{name:'Meldegrund',exact:true})
  const send=button('Melden und sperren')
  const writes=()=>calls.filter(action=>action!=='list'&&action!=='contacts')
  async function privateOnly(){
    assert.equal(page.url(),url)
    const leak=await page.evaluate(({tokens,key,self,name})=>{
      const navigation=JSON.stringify([location.href,history.state])
      const data=JSON.stringify([sessionStorage,Object.entries(localStorage).filter(([k])=>k!==key)])
      return tokens.some(token=>navigation.includes(token)||(token!==self&&token!==name&&data.includes(token)))
    },{tokens:privateData,key:sessionKey,self:viewer.user.id,name:viewer.user.user_metadata.display_name})
    assert.equal(leak,false,'Crew identity in navigation or browser storage')
    assert.deepEqual(errors,[])
  }
  async function capture(scene,target){
    for(const [width,height] of [[390,844],[320,568],[844,390]]){
      await page.setViewportSize({width,height})
      await page.evaluate(async()=>{
        scrollTo(0,0)
        await document.fonts.ready
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
      })
      if(target)await target.scrollIntoViewIfNeeded()
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),scene+' overflow '+width)
      if(scene==='crew-invited' || scene==='crew-owner' || scene==='crew-member'){
        assert.ok(await rows.first().evaluate(el=>{
          const r=el.getBoundingClientRect()
          return r.top>=0 && r.bottom<=innerHeight && el.contains(document.elementFromPoint(r.left+15,r.bottom-6))
        }),scene+' leader row covered at '+width)
      }
      await page.screenshot({path:resolve(output,scene+'-'+width+'.png'),animations:'disabled'})
      await privateOnly()
    }
    await page.setViewportSize({width:390,height:844})
    console.log(scene,'ok')
  }
  async function login(session,fault){
    contactAccess=false
    const start=calls.length
    await page.evaluate(([key,value])=>localStorage.setItem(key,JSON.stringify(value)),[sessionKey,session])
    viewer=session
    proofs=0
    if(fault)expected={action:'list',fault}
    await page.goto(url)
    if(fault){
      await retry.waitFor()
      assert.equal(await rows.count()+await open.count(),0)
      assert.doesNotMatch(await panel.textContent(),/WaveRunner|Skyline|AeroPilot|Neon Pulse/)
      assert.deepEqual(calls.slice(start),['list'])
      await privateOnly()
      await retry.click()
    }
    await (snapshot().crews.length?open:input).waitFor()
    assert.deepEqual(calls.slice(start),fault?['list','list']:['list'])
    assert.equal(await rows.count(),0)
    assert.equal(await report.count(),0)
    if(snapshot().crews.length){
      assert.equal(await open.locator('bdi').textContent(),snapshot().crews[0].title)
      if(snapshot().crews[0].title!==title)assert.ok(!(await panel.textContent()).includes(title))
    }
    await privateOnly()
  }
  async function ownerRoster(){
    // A member may already be visible before the owner-only contacts return.
    // Also wait for the contact refresh after a confirmation remounts detail.
    await panel.getByRole('status').filter({hasText:'Kontakte laden'}).waitFor({state:'hidden'})
    for(const peer of [leader,north,wave,sky])assert.equal(await row(peer).count(),1)
    assert.equal(await rows.count(),4)
    assert.equal(await remove(leader).count(),0)
    for(const peer of [blocked,pending,available])assert.equal(await row(peer).count(),0)
  }
  async function detail(){
    const start=calls.length
    contactAccess=viewer===owner
    await open.click()
    await back.waitFor()
    if(viewer===owner){
      if(failContacts)await panel.getByRole('alert').waitFor()
      else await ownerRoster()
      assert.deepEqual(calls.slice(start),['contacts'])
    }else{
      await row(crew.members.find(m=>m.state==='owner')).waitFor()
      assert.deepEqual(calls.slice(start),[])
      assert.equal(await button('Auflösen').count()+await button('Einladen').count()+await button('Entfernen').count(),0)
    }
    assert.equal(await report.count(),snapshot().crews[0].can_report?1:0)
    await privateOnly()
  }
  async function ask(control){
    const start=calls.length
    await control.click()
    await confirm.waitFor()
    assert.deepEqual(calls.slice(start),[])
    assert.equal(await rows.count(),0)
  }
  async function perform(control,action,peer,fault){
    await ask(control)
    const count=writes().length
    expected={action,peer,fault}
    await Promise.all([page.waitForRequest(backend+rpc),confirm.click()])
    await confirm.waitFor({state:'hidden'})
    if(fault){
      contactAccess=false
      await retry.waitFor()
      assert.equal(await rows.count(),0)
      assert.ok(!(await panel.textContent()).includes(title))
      if(fault==='lost')await capture('crew-uncertain')
      const before=calls.length
      await retry.click()
      await open.waitFor()
      assert.deepEqual(calls.slice(before),['list'])
    }else if(['leave','decline','disband'].includes(action)){
      contactAccess=false
      await input.waitFor()
      assert.equal(await open.count(),0)
    }else{
      await back.waitFor()
      if(viewer===owner)await ownerRoster()
      if(action==='invite')await remove(peer).waitFor()
      if(action==='remove')await invite(peer).waitFor()
      if(action==='accept')await button('Verlassen').waitFor()
    }
    assert.deepEqual(writes().slice(count),[action])
    await privateOnly()
  }
  async function checkCooldown(peer,advance=true){
    const revision=crew.revision
    assert.equal(blockedUntil.get(pair(peer.id)),serverTime+day)
    await perform(invite(peer),'invite',peer,'cooldown')
    assert.equal(crew.revision,revision)
    assert.ok(!crew.members.some(member=>member.id===peer.id))
    if(advance)serverTime+=day+1
    await detail()
  }
  async function reportCrew(value,fault){
    const before=calls.length
    await report.click()
    await reason.waitFor()
    assert.equal(await reason.inputValue(),'')
    assert.ok(await send.isDisabled())
    assert.deepEqual(await reason.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value).filter(Boolean).sort()),
      ['abuse','other','spam','threat'])
    await reason.selectOption(value)
    assert.ok(await send.isEnabled())
    assert.deepEqual(calls.slice(before),[])
    if(fault==='cancel'){
      await capture('crew-report',send)
      await button('Abbrechen').click()
      await report.waitFor()
      assert.deepEqual(calls.slice(before),[])
      return
    }
    expected={action:'report',reason:value,fault}
    await Promise.all([page.waitForRequest(backend+reportRPC),send.click()])
    if(fault){
      await panel.getByRole('alert').waitFor()
      await retry.waitFor()
    }else{
      await panel.getByText('Crew-Name gemeldet. Die Leitung ist gesperrt.',{exact:true}).waitFor()
      await back.waitFor()
    }
    assert.equal(await rows.count()+await open.count()+await reason.count()+await send.count()+await report.count(),0)
    assert.doesNotMatch(await panel.textContent(),/Neon Pulse|WaveRunner|Skyline|AeroPilot/)
    if(fault!=='denied')await capture(fault?'crew-report-uncertain':'crew-reported')
    assert.deepEqual(calls.slice(before),['report'])
    await (fault?retry:back).click()
    await (fault==='denied'?open:input).waitFor()
    assert.equal(await open.count(),fault==='denied'?1:0)
    assert.deepEqual(calls.slice(before),['report','list'])
    await privateOnly()
  }
  try{
    await page.goto(origin+'/?classic=1')
    await login(owner)
    assert.equal(await panel.getByRole('link',{name:'Meine DNA',exact:true}).getAttribute('href'),'/dna')
    assert.equal(await panel.getByRole('link',{name:'Termine',exact:true}).getAttribute('href'),'/rivals?tab=calendar')
    await capture('crew-empty')
    await input.fill('  '+title+'  ')
    await capture('crew-create',input)
    assert.deepEqual(writes(),[])
    expected={action:'create'}
    await button('Erstellen').click()
    await open.waitFor()
    assert.deepEqual(calls,['list','create'])
    await capture('crew-list')
    failContacts=true
    await detail()
    assert.equal(await button('Einladen').count(),0)
    await back.click()
    await open.waitFor()
    failContacts=false
    await detail()
    await ask(invite(wave))
    await capture('crew-confirm',confirm)
    await button('Abbrechen').click()
    await invite(wave).waitFor()
    assert.deepEqual(writes(),['create'])
    await perform(invite(wave),'invite',wave)
    await perform(remove(wave),'remove',wave)
    await perform(invite(north),'invite',north,'lost')
    await detail()
    await remove(north).waitFor()
    await checkCooldown(wave)
    await perform(invite(wave),'invite',wave)
    await perform(invite(sky),'invite',sky)
    await capture('crew-owner')

    // Another runner accepts while the app is hidden. Retire the old
    // confirmation, fetch a fresh revision and never retry the pending removal.
    await ask(remove(wave))
    const before=calls.length
    contactAccess=false
    await page.evaluate(()=>{
      Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'})
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await confirm.waitFor({state:'hidden'})
    assert.ok(!(await panel.textContent()).includes(title))
    crew.members.find(m=>m.id===wave.id).state='member'
    crew.revision=uuid()
    holdList=Promise.withResolvers()
    try{
      await Promise.all([page.waitForRequest(backend+rpc),page.evaluate(()=>{
        delete document.visibilityState
        document.dispatchEvent(new Event('visibilitychange'))
        window.dispatchEvent(new Event('focus'))
      })])
      assert.equal(await rows.count()+await open.count(),0)
      assert.ok(!(await panel.textContent()).includes(title))
    }finally{holdList.resolve();holdList=undefined}
    await open.waitFor()
    assert.deepEqual(calls.slice(before),['list'])
    await detail()
    await remove(wave).waitFor()
    await login(guest,'leaked-roster')
    await detail()
    await button('Annehmen').waitFor()
    assert.equal(await rows.count(),1)
    assert.doesNotMatch(await panel.textContent(),/Neon Pulse|WaveRunner|Skyline/)
    await capture('crew-invited')
    await perform(button('Ablehnen'),'decline')
    // A newly accepted contact relation has a different version. Only a
    // newly loaded roster can supply the revision for the next invitation.
    north.version=uuid()
    await login(owner)
    await detail()
    await checkCooldown(north)
    await perform(invite(north),'invite',north)
    await login(guest)
    await detail()
    await perform(button('Annehmen'),'accept')
    await row(north).waitFor()
    await row(wave).waitFor()
    assert.equal(await rows.count(),3)
    assert.doesNotMatch(await panel.textContent(),/Skyline/)
    assert.equal(await button('Entfernen').count()+await button('Einladen').count()+await button('Auflösen').count(),0)
    assert.ok((await panel.textContent()).includes(title))
    await report.waitFor()
    await capture('crew-member')
    await perform(button('Verlassen'),'leave')
    await login(owner)
    await detail()
    await checkCooldown(north,false)
    await perform(remove(wave),'remove',wave,'denied')
    await detail()
    await perform(remove(wave),'remove',wave)
    await perform(button('Auflösen'),'disband')
    assert.equal(crew,undefined)
    assert.deepEqual(writes(),['create','invite','remove','invite','invite','invite','invite','decline',
      'invite','invite','accept','leave','invite','remove','remove','disband'])

    // Independent memberships. A blocked leader cannot invite the guest
    // back just to exercise a second reporting response.
    membership(wave)
    reporting=false
    await login(guest,'missing-gate')
    await login(guest,'leaked-title')
    await detail()
    assert.ok((await panel.textContent()).includes('Private Crew'))
    assert.ok(!(await panel.textContent()).includes(title))
    await button('Verlassen').waitFor()
    await capture('crew-member-private')
    reporting=true
    await login(guest)
    await detail()
    assert.ok((await panel.textContent()).includes(title))
    await reportCrew('spam','cancel')
    await reportCrew('abuse','denied')
    await detail()
    await reportCrew('threat','lost')
    membership(sky)
    await login(guest)
    await detail()
    await reportCrew('other')
    assert.equal(calls.filter(action=>action==='report').length,3)
    assert.equal(expected,undefined)
    await context.close()
    assert.deepEqual(errors,[])
  }catch(error){
    await page.screenshot({path:resolve(output,'crew-failure.png')}).catch(()=>{})
    console.error({calls,errors})
    throw error
  }
}finally{await browser.close()}
