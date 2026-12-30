import {checkChatTimes,holdToReport} from './qa-chat-times.mjs'
// node scripts/qa-account-crew-chat.mjs dist /tmp/account-crew-chat [--lobby]
// Regular account entry. Synthetic identities and a closed HTTP/WebSocket fixture.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'
import { captureFinishLayout as captureStaticLayout } from './qa-training-progress.mjs'
import { inboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'

const { chromium }=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const [dist,output]=process.argv.slice(2)
const lobby=process.argv.includes('--lobby')
const badgeRecovery=process.argv.includes('--badge-recovery')
let crewInboxMissing=false
assert.ok(dist&&output,'Expected offline build and screenshot directory')
await mkdir(output,{recursive:true})
const root=resolve(dist)
const origin='http://127.0.0.1:4173'
const backend='https://runnit-preview.invalid'
const url=origin+'/rivals?tab=crew'
const lobbyURL=url+'&open=inbox'
const chatURL=lobbyURL+'&chat=1'
const sessionKey='sb-runnit-preview-auth-token'
const crewsRPC='/rest/v1/rpc/rival_crews'
const crewInboxRPC='/rest/v1/rpc/rival_crew_inbox'
const receiptRPC='/rest/v1/rpc/rival_chat_receipts'
const chatRPC='/rest/v1/rpc/rival_crew_messages'
const reportRPC='/rest/v1/rpc/report_rival_crew_message'
const title='Neon Pulse'
const uuid=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0')
function account(n,display_name){
  const id=uuid(n)
  const payload=Buffer.from(JSON.stringify({sub:id,session_id:uuid(10+n)})).toString('base64url')
  return {access_token:'header.'+payload+'.sig',refresh_token:'fixture-'+n,expires_at:Math.floor(Date.now()/1000)+3600,
    user:{id,user_metadata:{display_name},app_metadata:{provider:'email'},aud:'authenticated'}}
}
const owner=account(1,'AeroPilot'),runner=account(2,'NorthWing'),guest=account(3,'Skyline')
const leader={id:owner.user.id,name:'AeroPilot',state:'owner'}
const me={id:runner.user.id,name:'NorthWing',state:'member'}
const peer={id:uuid(4),name:'WaveRunner',state:'member'}
const invited={id:guest.user.id,name:'Skyline',state:'invited'}
const crewId=uuid(5)
let revision=uuid(6)
const replies=['Treffen wir uns am Park?','Ja, ich komme mit. 🏃']
const draft='Noch nicht abschicken'
const history=[],retired=[],reads=[],sends=[],reports=[],calls=[],errors=[]
function append(sender_id,text,client_id=uuid(100+history.length)){
  const id=history.length+1
  const row={id,sender_id,client_id,text,sent_at:new Date(Date.UTC(2026,11,13,12,id)).toISOString()}
  history.push(row)
  return row
}
const first=append(leader.id,'Freitag zur Crew-Runde?')
append(peer.id,'Klar, ich bin dabei.')
for(let n=1;n<=26;n++)append([leader,me,peer][n%3].id,'Training '+n+' geschafft!')
append(leader.id,'Wärmen wir uns zusammen auf?')
append(me.id,'Eine lockere Runde zuerst.')
append(leader.id,'Danach starten wir mit 60 m.')
let latest=append(peer.id,'Um 18 Uhr vor dem Nordtor?')

// Two active crews, an invitation for the viewer, and a solo crew whose
// pending invitation must not count as a second active member.
const manager={...me,state:'owner'}
const neon={id:crewId,revision,title,role:'member',members:[leader,me,peer],can_report:true}
const aero={id:uuid(20),revision:uuid(21),title:'Aero Striders',role:'owner',members:[manager,peer,{...leader,state:'member'},invited]}
const invitation={id:uuid(22),revision:uuid(23),title:'Private Crew',role:'invited',members:[leader]}
const solo={id:uuid(24),revision:uuid(25),title:'Solar Drift',role:'owner',members:[manager,invited]}
const directory=[aero,invitation,solo,neon]
// Two short incoming posts fit together in the narrow log. The second
// crew also has an outgoing post, which cannot advance a read counter.
const conversations=new Map([
  [neon,history.slice(-2).map((post,i)=>({...post,text:i?'Bahn 3 ist frei!':'18 Uhr, 60 m?'}))],
  [aero,['Morgen zum Fluss?','Ja, um acht am Steg.'].map((text,index)=>({
    id:41+index,sender_id:index===0?me.id:peer.id,client_id:uuid(210+index),text,
    sent_at:new Date(Date.UTC(2026,10,index?10:8,16,index)).toISOString()
  }))]
])
let chosen,receiving,reading,polling,failRead
const unread=new Map(),receipts=[]
const incoming=crew=>conversations.get(crew).findLast(post=>post.sender_id!==me.id)

async function crewInbox(route,args,p_user_id){
  assert.deepEqual(args,{p_user_id,p_action:'list',p_delivery:[]})
  if(!lobby||crewInboxMissing){
    return route.fulfill({status:404,json:{code:'PGRST202',
      message:'Could not find the function public.rival_crew_inbox(p_action, p_delivery, p_user_id) in the schema cache'}})
  }
  calls.push('crew-counts')
  const crews=[...unread].map(([crew,count])=>({
    crew_id:crew.id,revision:crew.revision,unread:count,latest_us:Date.parse(incoming(crew).sent_at)*1000
  }))
  return route.fulfill({json:{ok:true,crews,delivery:[]}})
}

async function chatReceipts(route,args,p_user_id){
  const {p_sent,p_received,p_read}=args
  for(const ids of [p_sent,p_received,p_read]){
    assert.ok(Array.isArray(ids) && ids.length===new Set(ids).size)
  }
  if(!lobby){
    // Older servers lack this optional RPC. Validate the selected crew
    // and ID ownership before returning an actual PostgREST missing RPC.
    assert.ok(allowChat && !alone && !revoked && viewer!==guest && reads.length)
    assert.deepEqual(args,{p_user_id,p_peer_id:null,p_crew_id:crewId,p_revision:revision,p_sent,p_received,p_read})
    for(const id of p_sent)assert.ok(history.some(m=>m.id===id && m.sender_id===p_user_id))
    for(const id of p_received)assert.ok(history.some(m=>m.id===id && m.sender_id!==p_user_id))
    for(const id of p_read)assert.ok(p_received.includes(id))
    return route.fulfill({status:404,json:{code:'PGRST202',
      message:'Could not find the function public.rival_chat_receipts(p_crew_id, p_peer_id, p_read, p_received, p_revision, p_sent, p_user_id) in the schema cache'}})
  }
  const crew=p_read.length?reading:receiving
  assert.ok(crew,'Receipt before selection, after exit or duplicate')
  assert.deepEqual(args,{p_user_id,p_crew_id:crew.id,p_peer_id:null,p_revision:crew.revision,p_received,p_read,p_sent})
  const posts=conversations.get(crew)
  const theirs=posts.filter(m=>m.sender_id!==p_user_id)
  const own=posts.filter(m=>m.sender_id===p_user_id)
  const sorted=ids=>ids.slice().sort((a,b)=>a-b)
  assert.deepEqual(sorted(p_received),theirs.map(post=>post.id))
  assert.deepEqual(sorted(p_sent),own.map(post=>post.id))
  if(!p_read.length){
    receiving=undefined
    calls.push(polling?'crew-refresh':'crew-received')
  }else{
    assert.deepEqual(sorted(p_read),theirs.map(post=>post.id))
    const ages=await route.request().frame().evaluate(texts=>window.crewVisibleFor(texts),theirs.map(post=>post.text))
    // Both incoming posts must independently satisfy the real reading delay.
    // Allow a single frame of observation lag in the measured ages.
    assert.ok(ages.every(age=>age>=1200-17),'Early or hidden crew receipt: '+ages+' ms')
    assert.equal(unread.get(crew),p_read.length)
    if(failRead){
      failRead=false
      calls.push('crew-read-failed')
      return route.fulfill({status:503,json:{message:'Temporary receipt failure'}})
    }
    unread.delete(crew)
    reading=undefined
    receipts.push({crew,ages:ages.map(Math.round)})
    calls.push('crew-read')
  }
  const statuses=p_sent.map(id=>({id,total:2,delivered:2,read:1}))
  return route.fulfill({json:{ok:true,statuses}})
}

let viewer=owner,alone=true,revoked=false,allowChat=false,proofs=0
let expectedSend,expectedReport,hold,invalidSender=false
function roster(){
  if(viewer===runner&&revoked)return []
  const role=viewer===owner?'owner':viewer===runner?'member':'invited'
  const members=role==='invited'?[leader]:role==='member'?[leader,me,peer]:
    alone?[leader,invited]:[leader,me,peer,invited]
  return [{id:crewId,revision:alone?uuid(7):revision,title:role==='invited'?'Private Crew':title,
    members,role,...(role==='member'?{can_report:true}:{})}]
}
async function intercept(route){
  const req=route.request(),target=new URL(req.url()),path=target.pathname
  if(req.method()==='GET'&&target.origin===origin&&!path.startsWith('/api/')){
    const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
    if(file.startsWith(root+sep))return route.fulfill({path:file})
  }
  assert.equal(target.origin,backend)
  assert.equal(target.search,'')
  assert.ok(req.headers().authorization==='Bearer '+viewer.access_token)
  if(req.method()==='GET'&&path==='/auth/v1/user'){
    proofs++
    return route.fulfill({json:viewer.user})
  }
  assert.equal(req.method(),'POST')
  assert.ok(proofs>0)
  proofs--
  const args=req.postDataJSON(),p_user_id=viewer.user.id
  if(path===inboxRPC)return unavailableInbox(route,viewer,'summary',errors)
  if(path===crewInboxRPC)return crewInbox(route,args,p_user_id)
  if(path===receiptRPC)return chatReceipts(route,args,p_user_id)
  if(path===crewsRPC){
    assert.deepEqual(args,{p_user_id,p_action:'list',p_crew_id:null,p_revision:null,p_peer_id:null,p_version:null,p_title:null})
    calls.push('crews')
    if(hold)await hold.promise
    return route.fulfill({json:{ok:true,crews:lobby?directory:roster()}})
  }
  if(lobby){
    // Allow background polls only while testing gestures inside the selected chat.
    assert.equal(path,chatRPC)
    const target=chosen??polling
    assert.ok(target)
    assert.deepEqual(args,{p_user_id,p_crew_id:target.id,p_revision:target.revision,
      p_action:'list',p_before:null,p_client_id:null,p_text:null})
    const messages=conversations.get(target).slice().reverse()
    receiving=target
    chosen=undefined
    calls.push(polling?'poll':'list')
    return route.fulfill({json:{ok:true,messages,more:false}})
  }
  if(path==='/rest/v1/rpc/rival_contacts'){
    assert.equal(viewer,owner)
    assert.deepEqual(args,{p_user_id,p_action:'list',p_peer_id:null,p_version:null})
    calls.push('contacts')
    return route.fulfill({json:{ok:true,contacts:[]}})
  }
  assert.ok(allowChat&&!alone&&viewer!==guest)
  const scope={p_user_id,p_crew_id:crewId,p_revision:revision}
  if(path===reportRPC){
    assert.equal(viewer,runner)
    assert.ok(expectedReport&&!revoked)
    assert.deepEqual(args,{...scope,p_sender_id:latest.sender_id,p_message_id:latest.client_id,p_reason:expectedReport})
    reports.push(expectedReport)
    expectedReport=undefined
    calls.push('report')
    revoked=true
    return route.fulfill({json:true})
  }
  assert.equal(path,chatRPC)
  if(args.p_action==='list'){
    const before=args.p_before
    assert.deepEqual(args,{...scope,p_action:'list',p_before:before,p_client_id:null,p_text:null})
    assert.ok(before===null||Number.isSafeInteger(before)&&before>0)
    calls.push('list')
    reads.push(before)
    if(hold)await hold.promise
    if(revoked)return route.fulfill({json:{ok:false,messages:[],more:false}})
    const items=history.filter(row=>before===null||row.id<before).reverse()
    const messages=items.slice(0,30)
    if(invalidSender)messages[0]={...messages[0],sender_id:invited.id}
    return route.fulfill({json:{ok:true,messages,more:items.length>30}})
  }
  assert.equal(viewer,runner)
  assert.ok(expectedSend&&!revoked)
  const client=args.p_client_id
  assert.match(client,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
  assert.ok(!history.some(item=>item.client_id===client))
  assert.deepEqual(args,{...scope,p_action:'send',p_before:null,p_client_id:client,p_text:expectedSend.text})
  const {text,lost}=expectedSend
  expectedSend=undefined
  calls.push('send')
  sends.push(client)
  const row=append(me.id,text,client)
  if(lost)return route.abort('connectionreset')
  return route.fulfill({json:{ok:true,messages:[row],more:false}})
}

async function exerciseLobby(page){
  viewer=runner
  const messages=[...conversations.values()].flat()
  const tokens=[...directory.flatMap(c=>[c.id,c.revision,c.title,...c.members.flatMap(m=>[m.id,m.name])]),
    ...messages.flatMap(m=>[m.text,m.client_id])]
  await page.addInitScript(({key,session,tokens})=>{
    localStorage.setItem(key,JSON.stringify(session))
    // Inspect even transient router entries without recording their contents.
    let clean=true
    const inspect=()=>{
      const entry=decodeURIComponent((location.href+' '+JSON.stringify(history.state)).replace(/\+/g,' '))
      if(tokens.some(token=>entry.includes(token)))clean=false
    }
    for(const method of ['pushState','replaceState']){
      const original=history[method]
      history[method]=function(...args){
        const result=original.apply(this,args)
        inspect()
        return result
      }
    }
    window.addEventListener('popstate',inspect)
    window.cleanCrewHistory=()=>{inspect();return clean}
    // Observe actual incoming text, including clipping by the log, on the
    // browser clock. No component state, app callbacks or mocked timers.
    const visible=new Map()
    const observe=()=>{
      const rows=document.querySelectorAll('.account-crew-chat .soc-log .soc-post:not(.own) .soc-message')
      for(const row of visible.keys())if(!row.isConnected)visible.delete(row)
      for(const row of rows){
        const box=row.getBoundingClientRect()
        const shown=box.width && box.height && document.hasFocus() && !document.hidden &&
          row.contains(document.elementFromPoint(box.left+box.width/2,box.bottom-Math.min(8,box.height/2)))
        if(!shown)visible.delete(row)
        else if(!visible.has(row))visible.set(row,performance.now())
      }
    }
    new MutationObserver(observe).observe(document,{subtree:true,childList:true})
    for(const event of ['scroll','resize','visibilitychange','focus','blur'])window.addEventListener(event,observe,true)
    window.crewVisibleFor=texts=>{
      observe()
      return texts.map(text=>{
        const row=[...visible.keys()].find(el=>el.querySelector('.chat-body').textContent===text)
        return row?performance.now()-visible.get(row):-1
      })
    }
  },{key:sessionKey,session:viewer,tokens})
  const room=page.locator('.chat-lobby')
  const rows=room.locator('button.chat-lobby-crew')
  const row=crew=>rows.filter({has:page.locator('bdi').filter({hasText:crew.title})})
  const thread=page.locator('.account-crew-chat')
  const exit=thread.getByRole('button',{name:'Zur Lobby',exact:true})
  const header=thread.locator('[aria-label="Zurück"]')
  const posts=thread.locator('.soc-post .chat-body')
  const check=async()=>{
    assert.ok(await page.evaluate(()=>window.cleanCrewHistory()),'Crew metadata in URL or history state')
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow')
    assert.deepEqual(errors,[])
  }
  const capture=async(name,width)=>{
    const prepare=async()=>{
      await page.evaluate(async()=>{
        await document.fonts.ready
        await Promise.all([...document.images].filter(el=>el.currentSrc).map(el=>el.decode()))
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      })
      await check()
    }
    await captureStaticLayout(prepare,()=>page.screenshot({
      path:resolve(output,name+'-'+width+'.png'),animations:'disabled'
    }))
  }
  const menu=async(neonCount,aeroCount,restored=false)=>{
    await row(neon).waitFor()
    await row(aero).waitFor()
    // Also let a deferred auto-open or background RPC fail this check.
    await page.waitForTimeout(380)
    assert.ok(page.url()===lobbyURL || (restored && page.url()===chatURL))
    assert.equal(await thread.count(),0)
    assert.equal(await page.locator('.chat-orb').count(),0)
    assert.equal(await rows.count(),2)
    assert.match(await row(neon).locator('small').textContent(),/^3 Runner.*AeroPilot/)
    assert.match(await row(aero).locator('small').textContent(),/^3 Runner.*Du leitest/)
    for(const [crew,count] of [[neon,neonCount],[aero,aeroCount]]){
      const pills=row(crew).getByText(/^\d+ neu$/)
      if(count)await pills.waitFor()
      assert.deepEqual(await pills.allTextContents(),count?[count+' neu']:[],crew.title)
      assert.equal(unread.get(crew)??0,count)
    }
    const content=await room.textContent()
    assert.ok(![solo.title,invitation.title,invited.name,...messages.map(m=>m.text)].some(token=>content.includes(token)))
    await room.locator('a[href="/rivals?tab=contacts&open=inbox"]').waitFor()
    await room.locator('a[href="/rivals?tab=crew&open=inbox"][aria-current="page"]').waitFor()
    await room.locator('a[href="/rivals?tab=crew"]').waitFor()
    await check()
  }
  const enter=async crew=>{
    const at=calls.length
    chosen=crew
    const [delivery]=await Promise.all([
      page.waitForResponse(res=>res.url()===backend+receiptRPC && res.request().postDataJSON().p_read.length===0),
      row(crew).tap()
    ])
    assert.equal(delivery.status(),200)
    await delivery.finished()
    await exit.waitFor()
    await header.waitFor()
    await posts.last().waitFor()
    assert.equal(page.url(),chatURL)
    assert.equal(await room.count(),0)
    assert.deepEqual(await posts.allTextContents(),conversations.get(crew).map(m=>m.text))
    assert.deepEqual(calls.slice(at).filter(call=>call!=='crews' && call!=='crew-counts'),['list','crew-received'])
    assert.equal(chosen,undefined)
    assert.equal(receiving,undefined)
    await check()
  }
  const read=async crew=>{
    await enter(crew)
    reading=crew
    const retry=failRead=crew===neon
    const sent=calls.length
    const match=res=>res.url()===backend+receiptRPC && res.request().postDataJSON().p_read.length>0
    const [receipt]=await Promise.all([
      page.waitForResponse(res=>match(res)&&res.status()===200,{timeout:4600}),
      posts.last().scrollIntoViewIfNeeded()
    ])
    assert.equal(receipt.status(),200)
    await receipt.finished()
    assert.equal(receipts.at(-1)?.crew,crew)
    assert.equal(reading,undefined)
    assert.deepEqual(calls.slice(sent).filter(event=>event!=='crew-counts'&&event!=='crews'),
      retry?['crew-read-failed','crew-read']:['crew-read'])
    if(retry)assert.ok(receipts.at(-1).ages.every(age=>age>=2400-17),'Expected another full reading delay')
    await check()
  }
  for(const [width,height] of [[390,844],[320,568]]){
    await page.setViewportSize({width,height})
    unread.set(neon,2)
    unread.set(aero,1)
    receipts.length=0
    // A missing private inbox must not suppress the crew badge on menus.
    const privateUnavailable=page.waitForResponse(r=>r.url()===backend+inboxRPC && r.status()===404)
    await page.goto(url)
    await privateUnavailable
    await page.locator('.chat-orb strong').filter({hasText:/^3$/}).waitFor()
    await page.locator('.account-crews form button').waitFor()
    assert.ok(await page.locator('.chat-orb').evaluate(orb=>{
      const b=orb.getBoundingClientRect()
      return [...document.querySelectorAll('.account-crews :is(a,button,input,h1)')].every(el=>{
        const c=el.getBoundingClientRect()
        return c.bottom<b.top-6 || c.top>b.bottom+4 || c.right<b.left-4 || c.left>b.right+5
      })
    }),'Crew badge covered the title, tabs or creation controls')
    assert.equal(receipts.length,0)
    await capture('crew-only-badge',width)
    if(badgeRecovery&&width===390){
      // The private inbox is already absent. Losing the crew endpoint
      // must retire the stale "3" without opening or reading a thread.
      const badge=page.locator('.chat-orb strong')
      crewInboxMissing=true
      const reply=page.waitForResponse(r=>r.url()===backend+crewInboxRPC&&r.status()===404)
      await page.evaluate(()=>window.dispatchEvent(new Event('online')))
      await reply
      await badge.filter({hasText:/^3$/}).waitFor({state:'detached'})
      assert.equal(receipts.length,0)
      // A missing RPC remains disabled for this login. Use a fresh page
      // lifetime before expecting the newly available endpoint to be read.
      crewInboxMissing=false
      await page.reload()
      await badge.filter({hasText:/^3$/}).waitFor()
      assert.equal(receipts.length,0)
      console.log('Crew badge cleared on unavailable inbox and recovered on reload without reading messages')
    }
    const at=calls.length
    if(width===320){
      await page.locator('.chat-orb').tap()
      await page.waitForURL(lobbyURL)
      await page.locator('.orb-passage').waitFor({state:'detached'})
    }else await page.goto(lobbyURL)
    await menu(2,1)
    assert.deepEqual(calls.slice(at).sort(),['crew-counts','crews'])
    await capture('crew-lobby',width)
    for(const crew of [aero,neon]){
      await row(crew).scrollIntoViewIfNeeded()
      assert.ok(await row(crew).evaluate(el=>{
        const box=el.getBoundingClientRect()
        return box.height>=44 && box.width>=44 && el.scrollWidth<=el.clientWidth+1 &&
          el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
      }),'Crew not reachable at '+width)
    }
    await enter(neon)
    await exit.tap()
    await page.waitForTimeout(1400)
    await menu(2,1)
    assert.equal(receipts.length,0)
    await read(neon)
    await capture('crew-lobby-neon-pulse',width)
    await exit.tap()
    await menu(0,1)
    await capture('crew-lobby-after-neon',width)
    await read(aero)
    await capture('crew-lobby-aero-striders',width)
    assert.deepEqual(await thread.locator('.chat-day').allTextContents(),['So., 8. Nov. 2026','Di., 10. Nov. 2026'])
    const mark=thread.locator('.chat-receipt[data-state=delivered]')
    assert.equal(await mark.count(),1)
    assert.equal(await mark.evaluate(el=>!!el.closest('.soc-message') && !el.closest('button,a') && el.tabIndex<0),true)
    assert.equal(await thread.locator('dialog').count(),0)
    polling=aero
    await checkChatTimes(page,output,'crew')
    polling=undefined
    if(width===390){
      assert.ok(calls.slice(at).includes('crew-refresh'))
      assert.equal(await mark.count(),1)
    }
    await header.tap()
    await menu(0,0)
    await capture('crew-lobby-all-read',width)

    await enter(neon)
    await page.goBack()
    await menu(0,0)
    // Same-document navigations can return null from Playwright. Confirm
    // that Forward actually traversed history before checking the fallback.
    await Promise.all([page.waitForEvent('framenavigated',frame=>frame.url()===chatURL),page.goForward()])
    await menu(0,0,true)
    await enter(aero)
    await page.reload()
    await menu(0,0,true)
    assert.equal(calls.slice(at).filter(call=>call==='list').length,5)
    assert.equal(calls.slice(at).filter(call=>call==='crew-received').length,5)
    assert.deepEqual(receipts.map(item=>item.crew),[neon,aero])
    console.log('Crew lobby',width,'OK: quick exit unchanged, two independent reads after',
      receipts.map(item=>item.ages),'ms, safe back/forward and reload')
  }
}

async function run(browser){
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
    timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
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
  page.on('pageerror',error=>errors.push(error.name))
  page.setDefaultTimeout(9000)
  if(lobby){
    try{await exerciseLobby(page)}
    catch(error){
      await page.screenshot({path:resolve(output,'crew-lobby-failure.png')}).catch(()=>{})
      console.error({calls,errors})
      throw error
    }finally{await context.close()}
    return
  }
  const panel=page.locator('.account-crews')
  const entry=panel.locator('button.crew-entry')
  const empty=panel.getByRole('textbox',{name:'Crew-Name',exact:true})
  const thread=page.locator('.account-crew-chat')
  const button=(name,area=thread)=>area.getByRole('button',{name,exact:true})
  const start=button('Crew-Chat',panel)
  const back=button('Alle Crews')
  const posts=thread.locator('.soc-post')
  const texts=posts.locator('.chat-body')
  const message=text=>texts.filter({hasText:text})
  const input=thread.getByLabel('Nachricht',{exact:true})
  const send=button('Senden')
  const older=button('Ältere Nachrichten')
  const reason=thread.getByRole('combobox',{name:'Meldegrund',exact:true})
  const report=()=>button('Nachricht melden',posts.filter({hasText:latest.text}))
  const submit=button('Melden und sperren')
  const alert=thread.getByRole('alert')
  const nextList=req=>req.url()===backend+chatRPC&&req.postDataJSON()?.p_action==='list'
  const frame=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  async function recheck(event,cursor=null){
    const at=calls.length
    await Promise.all([
      page.waitForResponse(response=>nextList(response.request())),
      page.evaluate(type=>window.dispatchEvent(new Event(type)),event)
    ])
    await frame()
    assert.deepEqual(calls.slice(at),['list'])
    assert.equal(reads.at(-1),cursor)
    assert.equal(await panel.count(),0)
    await privateOnly()
  }
  async function privateOnly(){
    assert.equal(page.url(),url)
    const tokens=[title,crewId,uuid(6),uuid(7),revision,draft,...retired,...history.flatMap(m=>[m.text,m.client_id])]
    const leak=await page.evaluate(({tokens,key})=>{
      const data=JSON.stringify([location.href,history.state,sessionStorage,
        Object.entries(localStorage).filter(([name])=>name!==key)])
      return tokens.some(token=>data.includes(token))
    },{tokens,key:sessionKey})
    assert.equal(leak,false,'Private crew data in browser storage or navigation')
    assert.deepEqual(errors,[])
  }
  async function hidden(){
    assert.equal(await posts.count()+await reason.count()+await button('Nachricht melden').count(),0)
    assert.equal(await page.evaluate(tokens=>{
      const content=document.body.textContent
      const fields=[...document.querySelectorAll('textarea,input')].map(el=>el.value)
      return tokens.some(token=>content.includes(token)||fields.some(value=>value.includes(token)))
    },[draft,...retired,...history.map(row=>row.text)]),false,'Message, quotation or draft after access loss')
    await privateOnly()
  }
  async function capture(name,target){
    const writes=[sends.length,reports.length]
    for(const [width,height] of [[390,844],[320,568],[844,390]]){
      await page.setViewportSize({width,height})
      // Only a stalled frame can be repeated. Never re-enter the user
      // action (send, report or revoke) to recreate a screenshot.
      const prepare=async()=>{
        await page.evaluate(async()=>{scrollTo(0,0);await document.fonts.ready})
        await frame()
        await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
        assert.ok(await target.isVisible(),name+' missing target '+width)
        assert.ok(await page.evaluate(([w,h])=>innerWidth===w && innerHeight===h &&
          document.documentElement.scrollWidth<=w,[width,height]),name+' viewport '+width)
        assert.deepEqual([sends.length,reports.length],writes)
        if(name==='crew-chat-revoked'||name==='crew-chat-reported')await hidden()
        else await privateOnly()
      }
      const shot=()=>page.screenshot({path:resolve(output,name+'-'+width+'.png'),animations:'disabled'})
      const png=await captureStaticLayout(prepare,shot,()=>console.log('Retry screenshot',name,width))
      assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[width,height])
      assert.deepEqual([sends.length,reports.length],writes)
      await privateOnly()
    }
    await page.setViewportSize({width:390,height:844})
    console.log(name,'ok')
  }
  async function login(session){
    allowChat=false
    viewer=session
    proofs=0
    const at=calls.length
    await page.evaluate(([key,value])=>localStorage.setItem(key,JSON.stringify(value)),[sessionKey,session])
    await page.goto(url)
    await entry.waitFor()
    assert.deepEqual(calls.slice(at),['crews'])
    await hidden()
  }
  async function detail(){
    const at=calls.length
    await entry.click()
    await panel.locator('.crew-runner').first().waitFor()
    if(viewer===owner)await panel.getByRole('status').filter({hasText:'Kontakte laden'}).waitFor({state:'hidden'})
    assert.deepEqual(calls.slice(at),viewer===owner?['contacts']:[])
    assert.equal(await start.count(),viewer===guest||alone?0:1)
    if(viewer===guest)assert.ok(!(await panel.textContent()).includes(title))
    await hidden()
  }
  async function current(){
    await message(history.at(-1).text).waitFor()
    const visible=history.slice(-30)
    assert.deepEqual(await texts.allTextContents(),visible.map(row=>row.text))
    const members=roster()[0].members
    assert.deepEqual(await posts.locator('.ar-author bdi').allTextContents(),visible.filter((row,i)=>
      row.sender_id!==viewer.user.id && visible[i-1]?.sender_id!==row.sender_id)
      .map(row=>members.find(m=>m.id===row.sender_id).name))
    assert.deepEqual(await posts.evaluateAll(items=>items.map(item=>
      item.querySelectorAll('button[aria-label="Nachricht melden"]').length)),
      visible.map(row=>row.sender_id===viewer.user.id?0:1))
    assert.equal(reads.at(-1),null)
    await privateOnly()
  }
  async function open(){
    await detail()
    allowChat=true
    const before=reads.length
    await start.click()
    await current()
    assert.ok(reads.length>before)
    assert.equal(await panel.count(),0)
    assert.equal(await input.inputValue(),'')
    assert.ok(await send.isDisabled())
  }
  async function leave(){
    allowChat=false
    const at=calls.length
    await back.click()
    await (revoked?empty:entry).waitFor()
    assert.deepEqual(calls.slice(at),['crews'])
    assert.equal(await entry.count(),revoked?0:1)
    await hidden()
  }
  async function review(method='avatar'){
    const post=posts.filter({hasText:latest.text})
    if(method==='hold')await holdToReport(page,post)
    else if(method==='name')await post.locator('.ar-author button').tap()
    else await report().tap()
    await reason.waitFor()
    assert.equal(await reason.inputValue(),'')
    assert.deepEqual(await reason.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value).filter(Boolean).sort()),
      ['abuse','other','spam','threat'])
    assert.ok(await submit.isDisabled())
    assert.equal(await thread.locator('blockquote').textContent(),latest.text)
    assert.equal(await thread.locator('.ar-report bdi').textContent(),peer.name)
    assert.equal(await thread.locator('.ar-report time').getAttribute('datetime'),latest.sent_at)
    await reason.selectOption('abuse')
    assert.ok(await submit.isEnabled())
  }
  async function sendOnce(index,lost){
    const text=replies[index]
    await input.fill('  '+text+'  ')
    expectedSend={text,lost}
    await send.click()
    if(lost){
      await alert.waitFor()
      assert.match(await alert.textContent(),/Versand nicht bestätigt/)
      assert.equal(await posts.count()+await button('Nachricht melden').count(),0)
      await capture('crew-chat-uncertain',alert)
      await recheck('online')
    }
    await posts.filter({hasText:text}).locator('.chat-receipt[data-state=sent]').waitFor()
    assert.equal(await message(text).count(),1)
    assert.equal(await button('Erneut senden').count(),0)
    assert.equal(await button('Nachricht melden',posts.filter({hasText:text})).count(),0)
    assert.equal(sends.length,index+1)
    assert.equal(history.filter(m=>m.text===text).length,1)
    await privateOnly()
  }
  try{
    await page.goto(origin+'/?classic=1')
    await login(owner)
    await detail() // The invitation is not a second active member.
    await login(guest)
    await detail()
    assert.equal(reads.length,0)
    alone=false
    await login(owner)
    await open()
    await leave()
    await login(runner)
    await open()
    await capture('crew-chat',message(latest.text))
    await older.click()
    await message(first.text).waitFor()
    assert.equal(reads.at(-1),3)
    assert.deepEqual(await texts.allTextContents(),history.map(m=>m.text))
    await capture('crew-chat-older',message(first.text))
    await page.waitForResponse(res=>nextList(res.request()),{timeout:22000})
    await frame()
    assert.equal(reads.at(-1),first.id)
    assert.deepEqual(await texts.allTextContents(),history.map(m=>m.text))
    await recheck('online',first.id)
    assert.deepEqual(await texts.allTextContents(),history.map(m=>m.text))
    // A background poll must preserve the older window. Re-enter at the
    // latest page, then let an actual poll deliver an arriving post without
    // any refresh button or fabricated focus/reconnect event.
    await leave()
    await open()
    hold=Promise.withResolvers()
    try{
      const request=await page.waitForRequest(nextList,{timeout:22000})
      assert.equal(request.postDataJSON().p_before,null)
      assert.ok(await input.isEditable())
      await input.fill(draft)
      latest=append(peer.id,'Die Bahn ist frei. Seid ihr bereit?')
      const at=calls.length
      await page.evaluate(()=>window.dispatchEvent(new Event('online')))
      await frame()
      assert.deepEqual(calls.slice(at),[])
      await privateOnly()
    }finally{hold.resolve();hold=undefined}
    await message(latest.text).waitFor()
    assert.equal(await message(first.text).count(),0)
    await current()
    assert.equal(await input.inputValue(),draft)
    assert.ok(await input.evaluate(el=>document.activeElement===el))
    // Keep following the newest post for the independent focus/online checks.
    await thread.getByRole('log').evaluate(log=>{log.scrollTop=log.scrollHeight})
    await frame()
    // Neither event by itself implies a page suspension or a new identity.
    for(const event of ['focus','online']){
      await recheck(event)
      await current()
      assert.equal(await input.inputValue(),draft)
      assert.ok(await input.evaluate(el=>document.activeElement===el))
      assert.equal(sends.length,0)
    }
    await sendOnce(0,false)
    await sendOnce(1,true)
    await current()
    await capture('crew-chat-sent',input)
    await review('hold')
    await button('Abbrechen').click()
    await report().waitFor()
    assert.equal(reports.length,0)
    assert.equal(sends.length,2)

    // A draft and all text disappear on suspension, including while the
    // authoritative roster is still being revalidated on foregrounding.
    await input.fill(draft)
    allowChat=false
    await page.evaluate(()=>{
      Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'})
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await thread.waitFor({state:'detached'})
    await hidden()
    const before=calls.length
    hold=Promise.withResolvers()
    try{
      await Promise.all([page.waitForRequest(backend+crewsRPC),page.evaluate(()=>{
        delete document.visibilityState
        document.dispatchEvent(new Event('visibilitychange'))
        window.dispatchEvent(new Event('focus'))
      })])
      await hidden()
      assert.equal(await entry.count(),0)
    }finally{hold.resolve();hold=undefined}
    await entry.waitFor()
    assert.deepEqual(calls.slice(before),['crews'])
    await hidden()
    await open()

    // pagehide may arrive while visibilityState still reports visible.
    await input.fill(draft)
    allowChat=false
    const away=calls.length
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')))
    await thread.waitFor({state:'detached'})
    await page.evaluate(()=>window.dispatchEvent(new Event('online')))
    await frame()
    await hidden()
    assert.deepEqual(calls.slice(away),[])
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow')))
    await entry.waitFor()
    assert.deepEqual(calls.slice(away),['crews'])
    await open()

    // A message attributed to a pending invitation invalidates the page.
    invalidSender=true
    await page.waitForResponse(res=>nextList(res.request()),{timeout:22000})
    await alert.waitFor()
    await hidden()
    await leave()
    invalidSender=false
    await open()

    // Access is withdrawn at the server while the thread is visible.
    await input.fill(draft)
    await review()
    revoked=true
    await recheck('online',latest.id)
    await alert.waitFor()
    assert.equal(await thread.locator('blockquote').count(),0)
    assert.equal(reports.length,0)
    await hidden()
    await capture('crew-chat-revoked',alert)
    await leave()
    await login(guest)
    await detail()

    // Independent restored membership. Only the selected incoming post
    // and its verified sender may be reported, never the typed draft.
    revoked=false
    revision=uuid(8)
    retired.push(...history.splice(0).flatMap(m=>[m.text,m.client_id]))
    append(leader.id,'Neue Runde, neues Team.',uuid(300))
    latest=append(peer.id,'Treffen wir uns morgen?',uuid(301))
    await login(runner)
    await open()
    await review('name')
    await recheck('online',latest.id)
    assert.equal(await reason.inputValue(),'abuse')
    assert.equal(await thread.locator('blockquote').textContent(),latest.text)
    assert.equal(reports.length,0)
    await capture('crew-chat-report',submit)
    expectedReport='abuse'
    await submit.click()
    const receipt=thread.getByText('Nachricht gemeldet. Der Kontakt ist gesperrt.',{exact:true})
    await receipt.waitFor()
    await hidden()
    await capture('crew-chat-reported',receipt)
    await leave()
    assert.equal(sends.length,2)
    assert.deepEqual(reports,['abuse'])
    assert.equal(expectedSend,undefined)
    assert.equal(expectedReport,undefined)
    await context.close()
    assert.deepEqual(errors,[])
  }catch(error){
    await page.screenshot({path:resolve(output,'crew-chat-failure.png')}).catch(()=>{})
    console.error({calls,errors})
    throw error
  }
}
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{await run(browser)}finally{await browser.close()}
