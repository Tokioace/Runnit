import {checkChatTimes,holdToReport} from './qa-chat-times.mjs'
// node scripts/qa-account-chat.mjs dist /tmp/account-chat [--audio|--receipts|--clip]
// Production entry, synthetic sessions, intercepted HTTP only. No live services.
import { inboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const [dist, output] = process.argv.slice(2)
const audioOnly=process.argv.includes('--audio')
const receiptsOnly=process.argv.includes('--receipts')
const clipOnly=process.argv.includes('--clip')
assert.ok([audioOnly,receiptsOnly,clipOnly].filter(Boolean).length<=1,'Choose one chat scenario')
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
const uuid=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0')
const peer={id:uuid(1),name:'Skyline',version:uuid(2),state:'accepted'}
const pending={id:uuid(3),name:'NeonRush',version:uuid(4),state:'incoming'}
const me=owner.user.id
const rpc='/rest/v1/rpc/rival_messages'
const receiptRPC='/rest/v1/rpc/rival_chat_receipts'
const receipts=[]
let openedAt,confirm='sent',holdReceipt
const sends=[],reads=[],history=[],reports=[]
const first=clipOnly?'Sprint um 18 Uhr?\nTreffpunkt am Stadiontor.':'Freitag am Stadion?'
const latest='Treffen wir uns vor dem Nordtor?'
const replies=['Klar, ich bin dabei!','Dann um 18 Uhr?','Ja, das passt. 🏃']
function append(text,sender_id=peer.id,client_id=uuid(100+history.length)){
  const id=history.length+1
  const date=new Date()
  const midnight=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate())
  const day=id>=14?Math.max(midnight,date.getTime()-(16-id)*60000):midnight+(16*60+id)*60000
  const sent_at=new Date(receiptsOnly?day-(id<=11?8:id<=13?1:0)*86400000:Date.UTC(2026,11,13,16,id)).toISOString()
  const item={id,sender_id,client_id,text,sent_at}
  history.push(item)
  return item
}
append(first)
if(clipOnly){
  // Only the first item is incoming. Enough own replies below it let the
  // log clip its text naturally without another incoming post in view.
  for(let i=1;i<=21;i++)append('Runde '+i+' geschafft!',me)
}else if(receiptsOnly){
  // The first incoming row is loaded but offscreen. Two recent ones
  // are fully readable so a single "through" cursor is insufficient.
  for(let i=1;i<=8;i++)append('Training '+i+' geschafft!',me)
  append('Hab gerade meine Bestzeit geknackt!',me)
  append('8,09 s auf 60 m 🔥',me)
  append('Lust auf eine Revanche?',me)
  append('Freitag hätte ich Zeit.',me)
  append('Wie wäre es um 18 Uhr?')
}else{
  append('Gerne, ich bringe Wasser mit.',me)
  for(let i=1;i<=26;i++)append('Training '+i+' geschafft!',i%2?peer.id:me)
  append('Eine Runde zum Aufwärmen?')
  append('Gute Idee!',me)
  append('Danach starten wir mit 60 m.',me)
}
if(!clipOnly)append(latest)

let fault,hold,holdSend,denied=false,reporting=false,gateReady,expectedReport
const blocked={...peer,version:uuid(5),state:'blocked'}
async function visibleIncoming(frame){
  assert.ok(gateReady && !denied && !reports.length && reads.length)
  const before=reads.at(-1)
  const incomingPage=history.filter(row=>before===null || row.id<before).slice(-30)
    .filter(row=>row.sender_id===peer.id).reverse()
  const index=await frame.evaluate(texts=>{
    const posts=Array.from(document.querySelectorAll('.soc-post:not(.own) .soc-message')).reverse()
    if(posts.length!==texts.length || document.visibilityState!=='visible' || !document.hasFocus())return -1
    return posts.findIndex((post,i)=>{
      const box=post.getBoundingClientRect()
      return post.querySelector('.chat-body').textContent===texts[i] &&
        post.contains(document.elementFromPoint(box.left+box.width/2,box.bottom-Math.min(8,box.height/2)))
    })
  },incomingPage.map(row=>row.text))
  assert.ok(index>=0)
  const incoming=incomingPage[index]
  return {peer,through:incoming.id}
}
async function chat(route,args){
  assert.equal(gateReady,true,'Messages requested before the reporting check')
  assert.equal(reports.length,0,'Messages requested after blocking')
  const pair={p_user_id:me,p_peer_id:peer.id,p_version:peer.version}
  if(args.p_action==='list'){
    const before=args.p_before
    assert.deepEqual(args,{...pair,p_action:'list',p_text:null,p_client_id:null,p_before:before})
    assert.ok(before===null || Number.isSafeInteger(before)&&before>0)
    reads.push(before)
    openedAt??=performance.now()
    if(hold)await hold.promise
    if(denied)return route.fulfill({json:{ok:false,messages:[],more:false}})
    const items=history.filter(row=>before===null||row.id<before).reverse()
    return route.fulfill({json:{ok:true,messages:items.slice(0,30),more:items.length>30}})
  }
  const client=args.p_client_id
  assert.match(client,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  const text=replies[Math.min(sends.length,2)]
  assert.deepEqual(args,{...pair,p_action:'send',p_text:text,p_client_id:client,p_before:null})
  sends.push(client)
  if(holdSend)await holdSend.promise
  const lost=fault
  fault=undefined
  if(lost==='before')return route.abort('connectionreset')
  const row=history.find(item=>item.client_id===client)??append(text,me,client)
  if(lost==='after')return route.abort('connectionreset')
  return route.fulfill({json:{ok:true,messages:[row],more:false}})
}
async function chatReceipts(route,args){
  const {p_sent,p_received,p_read}=args
  assert.equal(gateReady,true,'Receipts before chat authorization')
  assert.deepEqual(args,{p_user_id:me,p_peer_id:peer.id,p_revision:peer.version,p_crew_id:null,p_sent,p_received,p_read})
  if(!receiptsOnly&&!clipOnly)return route.fulfill({status:404,json:{code:'PGRST202',message:'Missing rival_chat_receipts'}})
  const sorted=ids=>[...ids].sort((a,b)=>a-b)
  const idsFor=user=>history.filter(row=>row.sender_id===user).map(row=>row.id)
  assert.deepEqual(sorted(p_sent),idsFor(me))
  assert.deepEqual(sorted(p_received),idsFor(peer.id))
  assert.ok(p_read.every(id=>(clipOnly||id!==history[0].id)&&p_received.includes(id)),'Marked a hidden or outgoing message as read')
  receipts.push({read:sorted(p_read),ms:performance.now()-openedAt,state:confirm})
  const statuses=p_sent.map(id=>{
    const state=id===history.at(-1).id?confirm:'read'
    return {id,total:1,delivered:Number(state!=='sent'),read:Number(state==='read')}
  })
  if(holdReceipt&&reads.length>holdReceipt.after)await holdReceipt.promise
  return route.fulfill({json:{ok:true,statuses}})
}
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
async function run(){
  const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
    timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
  const errors = []
  await context.routeWebSocket('**/*', socket=>socket.close())
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    if (path===inboxRPC) return unavailableInbox(route, owner, 'list', errors, visibleIncoming)
    if(url.origin===origin&&req.method()==='GET'&&!path.startsWith('/api/')){
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
    }
    if(url.origin==='https://runnit-preview.invalid'&&req.headers().authorization==='Bearer '+owner.access_token){
      if(req.method()==='GET'){
        if(path==='/auth/v1/user')return route.fulfill({json:owner.user})
      }
      if(req.method()==='POST'){
        const args=req.postDataJSON()
        try {
          if(path==='/rest/v1/rpc/rival_contacts'){
            assert.deepEqual(args,{p_user_id:me,p_action:'list',p_peer_id:null,p_version:null})
            return route.fulfill({json:{ok:true,contacts:[reports.length?blocked:peer,pending]}})
          }
          if(path==='/rest/v1/rpc/rival_crew_inbox'){
            assert.deepEqual(args,{p_user_id:me,p_action:'list',p_delivery:[]})
            return route.fulfill({json:{ok:true,crews:[],delivery:[]}})
          }
          if(path===receiptRPC)return await chatReceipts(route,args)
          if(path==='/rest/v1/rpc/rival_reporting_available'){
            assert.deepEqual(args,{})
            gateReady=reporting
            return route.fulfill({json:reporting})
          }
          if(path==='/rest/v1/rpc/report_rival_message'){
            assert.equal(gateReady,true)
            assert.deepEqual(args,expectedReport)
            reports.push(args)
            // The first report blocked the rival. Its acknowledgement was lost.
            if(reports.length===1)return route.abort('connectionreset')
            return route.fulfill({json:true})
          }
          if(path===rpc)return await chat(route,args)
        } catch (error) {
          errors.push(error.message)
          return route.fulfill({status:400,json:{message:'Unexpected chat request'}})
        }
      }
    }
    errors.push(req.method()+' '+url.origin+' '+path+' '+req.resourceType())
    return route.abort()
  })
  const page=await context.newPage()
  page.on('pageerror',err=>errors.push(err.message))
  page.setDefaultTimeout(7500)
  if(audioOnly)await page.addInitScript(()=>{
    // Observe the actual two-channel, 309 ms incoming effect in bubbleSound.
    // Leave the original start, output, context state and sound settings intact.
    const start=AudioBufferSourceNode.prototype.start
    const log=window.chatAudio={starts:0,ends:0,running:true}
    AudioBufferSourceNode.prototype.start=function(...args){
      const result=start.apply(this,args)
      const audio=this.buffer
      if(audio?.numberOfChannels===2 && audio.length===Math.ceil(audio.sampleRate*.309)){
        log.starts++
        log.running&&=this.context.state==='running'
        this.addEventListener('ended',()=>log.ends++,{once:true})
      }
      return result
    }
  })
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
  const thread=page.locator('.account-chat')
  const posts=thread.locator('.soc-log .soc-post')
  const message=text=>posts.locator('.soc-message').filter({hasText:text})
  const input=thread.getByLabel('Nachricht',{exact:true})
  const lobbyURL=origin+'/rivals?tab=contacts&open=inbox'
  // The missing RPC cannot set data-inbox-ready. Wait for the accepted
  // directory and the glass fallback to lift, not an unavailable count.
  const lobby=page.locator('.chat-lobby')
  const lobbyRows=lobby.locator('button.chat-lobby-row')
  const lobbyRow=lobbyRows.filter({has:page.locator('bdi').filter({hasText:peer.name})})
  const button=label=>thread.getByRole('button',{name:new RegExp('^'+label+'$','i')})
  const orb=page.locator('.chat-orb')
  const contactsLink=lobby.getByRole('link',{name:'Kontakte verwalten'})
  const checkContacts=async()=>{
    await page.locator('.ar-contact[data-state=accepted]').filter({hasText:peer.name}).locator('.ar-options summary').waitFor()
    assert.equal(await page.locator('.ar-contact').filter({hasText:pending.name}).count(),0)
    assert.equal(await page.locator('.rival-nav,.rival-more,.ar-inbox,.chat-lobby,.account-chat').count(),0)
    assert.equal(await page.locator('.account-contacts').getByRole('button',{name:/^(Chat|Termin öffnen|1v1 planen)$/i}).count(),0)
  }
  const openLobby=async()=>{
    await orb.tap()
    await page.waitForURL(lobbyURL)
    await lobbyRow.waitFor()
    await page.locator('.orb-passage').waitFor({state:'detached'})
    assert.equal(await page.locator('.ar-contact,.chat-orb,.account-chat').count(),0)
    assert.equal(await lobbyRows.count(),1)
  }
  const back=async()=>{
    await thread.getByRole('link',{name:'Zurück zur Lobby',exact:true}).tap()
    await page.waitForURL(lobbyURL)
    await contactsLink.waitFor()
    assert.equal(await thread.count(),0)
  }
  const enter=async()=>{
    gateReady=undefined
    await lobbyRow.tap()
    await thread.waitFor()
    assert.equal(page.url(),origin+'/rivals?tab=contacts&chat=1')
    assert.equal(await thread.locator('a:not([href="/rivals?tab=contacts&open=inbox"])').count(),0)
  }
  await page.goto(origin+'/?classic=1')
  await page.evaluate(([key,value])=>localStorage.setItem(key,JSON.stringify(value)),[sessionKey,owner])
  await page.goto(origin+'/rivals?tab=contacts')
  await checkContacts()
  await orb.waitFor()
  assert.equal(await orb.locator('strong').count(),0)
  await openLobby()
  if(clipOnly){
    const marks=[]
    const kind=req=>{
      const path=new URL(req.url()).pathname
      if(path===receiptRPC && req.postDataJSON().p_read?.length)return 'read'
      if(path===inboxRPC && req.postDataJSON().p_action==='seen')return 'seen'
    }
    page.on('request',req=>{
      const type=kind(req)
      if(type)marks.push({type,at:Date.now(),ids:type==='read'?
        req.postDataJSON().p_read:[req.postDataJSON().p_through]})
    })
    reporting=true
    await enter()
    const incoming=thread.locator('.soc-post:not(.own) .soc-message')
    await incoming.waitFor()
    await page.evaluate(()=>document.fonts.ready)
    // Find a genuine wrap of the reserved time slot across mobile widths.
    // Do not change the styles, text nodes, hit testing or browser timers.
    let width
    for(let w=320;w<=432;w+=8){
      await page.setViewportSize({width:w,height:700})
      const gap=await incoming.evaluate(el=>el.getBoundingClientRect().bottom-
        el.querySelector('.chat-body').getBoundingClientRect().bottom)
      if(gap>=21){width=w;break}
    }
    assert.ok(width,'No mobile width placed the timestamp below the incoming text')
    const clipped=()=>incoming.evaluate(el=>{
      const log=el.closest('.soc-log')
      const edge=log.getBoundingClientRect().top+log.clientTop
      const box=el.getBoundingClientRect()
      const text=el.querySelector('.chat-body').getBoundingClientRect()
      const time=el.querySelector('.chat-meta').getBoundingClientRect()
      // Reproduce the old false-positive sample at the bottom of the bubble.
      return text.bottom<=edge && time.bottom>edge &&
        el.contains(document.elementFromPoint(box.left+box.width/2,box.bottom-8))
    })
    await incoming.evaluate(el=>{
      const log=el.closest('.soc-log')
      const edge=log.getBoundingClientRect().top+log.clientTop
      log.scrollTop+=el.getBoundingClientRect().bottom-edge-19
    })
    assert.ok(await clipped(),'Expected only the timestamp and lower edge in view')
    await page.waitForTimeout(1450)
    assert.ok(await clipped(),'Clipped text moved during the dwell')
    assert.deepEqual(errors,[])
    assert.ok(receipts.length && receipts.every(call=>!call.read.length))
    assert.deepEqual(marks,[],'Timestamp alone advanced a receipt or the private inbox cursor')
    await page.screenshot({path:resolve(output,'chat-clipped-time-'+width+'.png')})
    // Cover the last line briefly without a scroll, focus or layout event.
    // A check only at 0 and 1200 ms would count time behind the overlay.
    let start
    const [read,seen]=await Promise.all([
      page.waitForResponse(res=>kind(res.request())==='read',{timeout:4400}),
      page.waitForResponse(res=>kind(res.request())==='seen',{timeout:4400}),
      incoming.evaluate(async el=>{
        el.scrollIntoView({block:'center',behavior:'instant'})
        const body=el.querySelector('.chat-body')
        const log=el.closest('.soc-log').getBoundingClientRect()
        const box=body.getBoundingClientRect()
        if(box.top<log.top || box.bottom>log.bottom ||
          ![...body.getClientRects()].some(r=>r.width>0 &&
            body.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))))
          throw Error('Incoming text was not revealed')
        const last=[...body.getClientRects()].filter(r=>r.width>0 && r.height>0).at(-1)
        const hit=()=>body.contains(document.elementFromPoint(last.left+last.width/2,last.top+last.height/2))
        await new Promise(resolve=>setTimeout(resolve,350))
        if(!hit())throw Error('Expected visible text before cover')
        const cover=document.createElement('div')
        cover.style.cssText='position:fixed;inset:0;background:#075488;z-index:2147483647'
        document.body.appendChild(cover)
        await new Promise(resolve=>setTimeout(resolve,350))
        if(hit()||!document.hasFocus())throw Error('Temporary cover must obscure the text without taking focus')
        const revealedAt=Date.now()
        cover.remove()
        if(!hit())throw Error('Expected visible text after cover')
        return revealedAt
      }).then(at=>{start=at})
    ]).catch(error=>{
      console.error('Marks after uncovering the message',marks.map(m=>[m.type,m.at-start]))
      throw error
    })
    assert.equal(read.status(),200)
    assert.equal(seen.status(),404) // Existing legacy inbox fixture validates the request.
    assert.deepEqual(marks.map(mark=>mark.type).sort(),['read','seen'])
    for(const mark of marks){
      assert.deepEqual(mark.ids,[history[0].id])
      assert.ok(mark.at-start>=1200,mark.type+' counted time while covered. Visible for '+Math.round(mark.at-start)+' ms')
    }
    await page.screenshot({path:resolve(output,'chat-revealed-text-'+width+'.png')})
    await context.close()
    assert.deepEqual(errors,[])
    console.log('Private clipping OK',width,'timestamp only for 1450 ms, after reveal',
      marks.map(mark=>mark.type+' '+Math.round(mark.at-start)+' ms'))
    return
  }
  // With the optional inbox RPC missing there is no unread projection.
  // An ordinary accepted contact can still be chosen explicitly. The
  // reporting gate, private messages and receipts must stay idle until then.
  await page.waitForTimeout(1450)
  assert.equal(await lobbyRows.count(),1)
  assert.equal(await lobbyRows.locator('strong').count(),0)
  assert.equal(await thread.count(),0)
  assert.equal(gateReady,undefined)
  assert.equal(reads.length+sends.length,0)
  assert.deepEqual(errors,[])
  if(!audioOnly&&!receiptsOnly)await capture('chat-lobby-no-inbox',lobbyRow)
  reporting=audioOnly||receiptsOnly
  const firstSeen=receiptsOnly&&page.waitForResponse(response=>new URL(response.url()).pathname===receiptRPC&&
    response.request().postDataJSON().p_read?.length>0)
  await enter()
  if(receiptsOnly){
    await message(latest).waitFor()
    await firstSeen
    assert.deepEqual(errors,[])
    assert.deepEqual(receipts[0].read,[])
    const seen=receipts.find(call=>call.read.length)
    assert.deepEqual(seen.read,history.slice(-2).map(row=>row.id))
    assert.ok(seen.ms>=1180,'Visible IDs were acknowledged before the 1.2 s dwell')
    assert.equal(await thread.locator('.soc-post:not(.own) .chat-receipt').count(),0)

    const outgoing=posts.filter({hasText:replies[0]})
    const status=outgoing.locator('.chat-receipt')
    const expectState=async state=>{
      await outgoing.locator('.chat-receipt[data-state="'+state+'"]').waitFor()
      assert.equal(await outgoing.count(),1)
      assert.equal(await status.count(),1)
      assert.ok(await status.evaluate(el=>!!el.closest('.soc-message') && !el.closest('button,a') && el.tabIndex<0))
      assert.equal(await thread.locator('dialog').count(),0)
      assert.deepEqual(errors,[])
    }
    holdSend=Promise.withResolvers()
    try{
      await input.fill(replies[0])
      await button('Senden').tap()
      await expectState('pending')
      await capture('chat-pending',status)
      assert.equal(sends.length,1)
      assert.ok(!history.some(row=>row.text===replies[0]))
    }finally{
      holdSend.resolve()
      holdSend=undefined
    }
    await expectState('sent')
    assert.equal(history.at(-1).client_id,sends[0])
    const sentId=history.at(-1).id
    const forReply=req=>new URL(req.url()).pathname===receiptRPC&&req.postDataJSON().p_sent.includes(sentId)
    await capture('chat-sent',status)
    for(const [prior,state] of [['sent','delivered'],['delivered','read']]){
      // Avoid coalescing two synthetic focus events on a fast machine.
      await page.waitForTimeout(280)
      confirm=state
      holdReceipt={...Promise.withResolvers(),after:reads.length}
      try{
        await Promise.all([
          page.waitForRequest(req=>reads.length>holdReceipt.after&&forReply(req)),
          page.evaluate(()=>window.dispatchEvent(new Event('focus')))
        ])
        await expectState(prior)
      }finally{
        holdReceipt.resolve()
        holdReceipt=undefined
      }
      await expectState(state)
      assert.ok(receipts.some(call=>call.state===state))
      await capture('chat-'+state,status)
    }

    // Let an ordinary automatic poll happen without focus or other
    // interaction. Keep its confirmation pending across multiple paints.
    await status.evaluate(el=>{
      let frames=0,glitches=0,raf
      const sample=()=>{
        const box=el.getBoundingClientRect()
        if(!el.isConnected||el.dataset.state!=='read'||!el.checkVisibility({opacityProperty:true,visibilityProperty:true})||
           box.bottom<=0||box.top>=innerHeight||!box.width||!box.height)glitches++
        frames++
        raf=requestAnimationFrame(sample)
      }
      sample()
      window.endPollCheck=()=>{cancelAnimationFrame(raf);return {frames,glitches}}
    })
    holdReceipt={...Promise.withResolvers(),after:reads.length}
    let resumed
    try{
      const request=await page.waitForRequest(req=>reads.length>holdReceipt.after&&forReply(req),{timeout:16000})
      resumed=request.response()
      await page.waitForTimeout(300)
    }finally{
      holdReceipt.resolve()
      holdReceipt=undefined
    }
    assert.ok((await resumed)?.ok(),'Automatic receipt refresh was not answered')
    await page.waitForTimeout(200)
    const check=await page.evaluate(()=>window.endPollCheck())
    assert.ok(check.frames>=3)
    assert.equal(check.glitches,0,'Read receipt vanished or regressed during automatic polling')
    await expectState('read')
    assert.equal(await posts.locator('.ar-author').count(),0)
    const days=await posts.locator('.chat-day').allTextContents()
    assert.equal(days.length,3)
    assert.match(days[0],/\d{4}$/)
    assert.deepEqual(days.slice(1),['Gestern','Heute'])
    for(const [width,height] of [[390,844],[320,568]]){
      await page.setViewportSize({width,height})
      await checkChatTimes(page,output,'private')
    }
    assert.equal(sends.length,1)
    await context.close()
    assert.deepEqual(errors,[])
    console.log('Private receipts OK, 2 visible incoming, 1 offscreen, pending → sent → delivered → read',check)
    return
  }
  if(audioOnly){
    await message(latest).waitFor()
    const check=async(count,phase)=>{
      if(count)await page.waitForFunction(n=>window.chatAudio.ends>=n,count)
      assert.deepEqual(await page.evaluate(()=>window.chatAudio),{starts:count,ends:count,running:true},phase)
      assert.deepEqual(errors,[])
    }
    const incoming='Morgen um acht am Stadion?'
    const reconnect=async(addMessage)=>{
      await context.setOffline(true)
      await thread.getByRole('status').filter({hasText:'Offline.'}).waitFor()
      assert.equal(await posts.count(),0)
      if(addMessage)append(incoming)
      gateReady=undefined
      await context.setOffline(false)
      await message(incoming).last().waitFor()
      assert.equal(gateReady,true)
    }
    await check(0,'first page')
    await reconnect(true)
    await check(1,'new message during network loss')
    await capture('chat-audio-reconnect',message(incoming))
    await reconnect(false)
    await check(1,'unchanged thread on reconnect')
    await input.fill(replies[0])
    await button('Senden').tap()
    await message(replies[0]).waitFor()
    await check(1,'own reply')
    await reconnect(true)
    assert.equal(await message(incoming).count(),2)
    await check(2,'same text with a new incoming ID')
    assert.equal(sends.length,1)
    await context.close()
    assert.deepEqual(errors,[])
    console.log('Direct chat audio OK: 2 incoming starts, none for first load, duplicate or own reply')
    return
  }
  await thread.getByText('Chat noch nicht verfügbar',{exact:true}).waitFor()
  assert.equal(gateReady,false)
  assert.equal(reads.length+sends.length,0)
  assert.equal(await input.count(),0)
  await capture('chat-unavailable')
  await thread.locator('[aria-label="Zurück"]').tap()
  await page.waitForURL(lobbyURL)
  await lobbyRow.waitFor()
  await contactsLink.tap()
  await checkContacts()
  await openLobby()
  assert.equal(reads.length+sends.length,0)
  reporting=true
  // Keep the viewport fixed while the offline fixture checks the visible
  // incoming row. Resizing mid-request changes which row is under the pointer.
  const cursor=page.waitForResponse(res=>new URL(res.url()).pathname===inboxRPC &&
    res.request().postDataJSON().p_action==='seen')
  await enter()
  await message(latest).waitFor()
  assert.equal((await cursor).status(),404)
  assert.equal(await posts.count(),30)
  assert.deepEqual(await posts.locator('.chat-body').allTextContents(),history.slice(-30).map(item=>item.text))
  assert.deepEqual(await posts.evaluateAll(rows=>rows.map(row=>
    row.querySelectorAll('button[aria-label="Nachricht melden"]').length)),
    history.slice(-30).map(item=>item.sender_id===me?0:1))
  assert.equal(await message(first).count(),0)
  assert.equal(await button('Senden').isDisabled(),true)
  await capture('chat')
  await button('Frühere Nachrichten').click()
  await message(first).waitFor()
  assert.equal(reads.at(-1),3)
  assert.equal(await posts.count(),2)
  assert.equal(await input.count(),0)
  await capture('chat-older')
  await button('Zum aktuellen Chat').click()
  await message(latest).waitFor()
  assert.equal(reads.at(-1),null)

  const submit=async(index,loss)=>{
    fault=loss
    await input.fill(replies[index])
    if(loss)holdSend=Promise.withResolvers()
    try {
      await button('Senden').click()
      if(loss){
        // While the POST is unresolved, no retry control should appear.
        await posts.filter({hasText:replies[index]}).locator('.chat-receipt[data-state=pending]').waitFor()
        assert.equal(await button('Status neu prüfen').count(),0)
        assert.equal(await button('Erneut senden').count(),0)
      }
    } finally {
      holdSend?.resolve()
      holdSend=undefined
    }
    if(loss){
      await thread.getByRole('alert').filter({hasText:'Versand nicht bestätigt'}).waitFor()
      assert.equal(await button('Status neu prüfen').isEnabled(),true)
      assert.equal(await button('Erneut senden').count(),0)
    } else await posts.filter({hasText:replies[index]}).locator('.chat-receipt[data-state=sent]').waitFor()
    assert.deepEqual(errors,[])
    assert.equal(sends.length,index+1)
    assert.equal(history.filter(row=>row.sender_id===me&&row.text===replies[index]).length,loss==='before'?0:1)
  }
  await submit(0)
  await submit(1,'after')
  await capture('chat-uncertain')
  await button('Status neu prüfen').click()
  await message(replies[1]).waitFor()
  assert.equal(sends.length,2)
  assert.equal(await message(replies[1]).count(),1)
  assert.equal(await button('Erneut senden').count(),0)

  await submit(2,'before')
  await button('Status neu prüfen').click()
  await button('Erneut senden').waitFor()
  assert.equal(sends.length,3)
  assert.equal(await message(replies[2]).count(),0)
  await posts.filter({hasText:latest}).locator('button[aria-label="Nachricht melden"]').click()
  await button('Abbrechen').click()
  await button('Erneut senden').waitFor()
  assert.equal(sends.length,3)
  assert.equal(reports.length,0)
  await capture('chat-retry')
  await button('Erneut senden').click()
  await posts.filter({hasText:replies[2]}).locator('.chat-receipt[data-state=sent]').waitFor()
  assert.equal(sends[2],sends[3])
  assert.equal(new Set(sends).size,3)
  assert.equal(await message(replies[2]).count(),1)
  await capture('chat-sent')

  await page.evaluate(()=>{
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await posts.first().waitFor({state:'detached'})
  assert.doesNotMatch(await page.locator('body').textContent(),/Nordtor|18 Uhr/)
  const returned=append('Bis Freitag!')
  gateReady=undefined
  hold=Promise.withResolvers()
  try {
    await Promise.all([
      page.waitForRequest(req=>new URL(req.url()).pathname===rpc&&req.postDataJSON().p_action==='list'),
      page.evaluate(()=>{
        delete document.visibilityState
        document.dispatchEvent(new Event('visibilitychange'))
        window.dispatchEvent(new Event('focus'))
      })
    ])
    assert.equal(await posts.count(),0)
  } finally {
    hold.resolve()
    hold=undefined
  }
  await message(returned.text).waitFor()
  assert.equal(sends.length,4)
  assert.equal(await page.evaluate(tokens=>[localStorage,sessionStorage].some(store=>
    tokens.some(token=>JSON.stringify(store).includes(token))),[latest,...replies,...sends]),false)
  await capture('chat-resumed')
  // A quoted post also disappears when membership is withdrawn during review.
  await posts.filter({hasText:returned.text}).locator('button[aria-label="Nachricht melden"]').click()
  await thread.locator('blockquote').waitFor()
  denied=true
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await thread.getByText('Chat nicht verfügbar',{exact:true}).waitFor()
  assert.equal(await posts.count(),0)
  assert.equal(await input.count(),0)
  assert.equal(sends.length,4)
  assert.equal(await thread.locator('blockquote').count(),0)
  assert.doesNotMatch(await thread.textContent(),/Bis Freitag/)
  await capture('chat-revoked')

  // Reopen after restored access. Cancelling never transmits a reason or a post.
  await back()
  denied=false
  await enter()
  await message(returned.text).waitFor()
  const report=posts.filter({hasText:returned.text}).locator('button[aria-label="Nachricht melden"]')
  const reason=thread.locator('select[aria-label="Meldegrund"]')
  const sendReport=button('Melden und sperren')
  await holdToReport(page,posts.filter({hasText:returned.text}))
  await reason.waitFor()
  assert.deepEqual(await reason.locator('option').evaluateAll(options=>options.map(o=>o.value).filter(Boolean).sort()),
    ['abuse','other','spam','threat'])
  assert.ok(!await sendReport.count()||await sendReport.isDisabled())
  await reason.selectOption('abuse')
  await button('Abbrechen').click()
  await report.waitFor()
  assert.equal(reports.length,0)
  await report.tap()
  assert.equal(await reason.inputValue(),'')
  await reason.selectOption('spam')
  await capture('chat-report',sendReport)
  expectedReport={p_rival_id:peer.id,p_revision:peer.version,p_message_id:returned.client_id,p_reason:'spam'}
  await sendReport.click()
  await thread.getByText(/Meldung nicht bestätigt/i).first().waitFor()
  assert.equal(await input.count(),0)
  await capture('chat-report-uncertain')
  assert.deepEqual(reports,[expectedReport])
  await button('Erneut prüfen').click()
  await thread.getByText(/Meldung eingegangen/i).first().waitFor()
  assert.deepEqual(reports,[expectedReport,expectedReport])
  assert.equal(await posts.count()+await input.count(),0)
  await capture('chat-reported')
  await back()
  await lobby.getByText('Sobald ihr Kontakte seid, könnt ihr hier schreiben.',{exact:true}).waitFor()
  assert.equal(await lobbyRows.count(),0)
  await contactsLink.tap()
  await page.getByRole('button',{name:'Gesperrte Kontakte',exact:true}).tap()
  await page.locator('.ar-contact').filter({hasText:peer.name}).getByRole('button',{name:/^Entsperren$/i}).waitFor()
  assert.equal(await page.locator('.ar-contact[data-state=accepted]').count(),0)
  assert.equal(sends.length,4)
  assert.equal(await page.evaluate(tokens=>[localStorage,sessionStorage].some(store=>
    tokens.some(token=>JSON.stringify(store).includes(token))),[returned.client_id,returned.text,peer.version]),false)
  await capture('chat-blocked')
  await context.close()
  assert.deepEqual(errors,[])
}
try { await run() } finally { await browser.close() }
