// node scripts/qa-account-inbox.mjs dist /tmp/account-inbox [--rivals [--film] | --legacy-1500 | --lobby | --private-return | --replace --reconnect [--film] [--crews]]
// Regular offline web build, synthetic account. Intercept all HTTP and sockets.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'

const [dist,output]=process.argv.slice(2)
const rivals=process.argv.includes('--rivals')
const legacy=process.argv.includes('--legacy-1500')
const replace=process.argv.includes('--replace')
const dismissal=replace || process.argv.includes('--dismiss')
const gestures=process.argv.includes('--gestures')
const soap=dismissal || process.argv.includes('--soap')
const reconnect=soap && process.argv.includes('--reconnect')
const film=process.argv.includes('--film')
const crews=process.argv.includes('--crews')
if(crews)assert.ok(replace && reconnect,'Use --crews with --replace --reconnect')
const recovery=process.argv.includes('--recovery')
const lobby=process.argv.includes('--lobby')
const privateReturn=process.argv.includes('--private-return')
const bubble=legacy||lobby||soap||recovery||gestures||process.argv.includes('--bubble')
const summary=legacy?'summary':bubble?'activity_preview':'activity'
assert.ok(dist && output,'Expected offline preview dist and screenshot directory')
if(film)assert.ok((rivals || replace && reconnect) && !resolve(output).startsWith(process.cwd()+sep) &&
  resolve(output)!==process.cwd(),'Use --film with --rivals or --replace --reconnect and a temporary output outside the project')
await mkdir(output,{recursive:true})
const root=resolve(dist)
const origin='http://127.0.0.1:4173'
const service='https://runnit-preview.invalid'
const home='/home?distance=60&mode=solo'
const contacts='/rivals?tab=contacts'
const inboxURL=origin+contacts+'&open=inbox'
const identity='10000000-0000-4000-8000-000000000001'
const session_id='20000000-0000-4000-8000-000000000001'
const payload=Buffer.from(JSON.stringify({sub:identity,session_id})).toString('base64url')
const session={access_token:'header.'+payload+'.sig',refresh_token:'qa-refresh-inbox',
  expires_at:Math.floor(Date.now()/1000)+3600,
  user:{id:identity,user_metadata:{display_name:'AeroPilot'},app_metadata:{provider:'email'},aud:'authenticated'}}
const uuid=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0')
const peer={id:uuid(1),name:'Skyline',version:uuid(2),state:'accepted'}
const incoming={id:uuid(3),name:'NeonRush',version:uuid(4),state:'incoming'}
const previousPeer={id:uuid(5),name:'Orbit',version:uuid(6),state:'accepted'}
const member={id:identity,name:'AeroPilot',state:'member'}
const captain={id:previousPeer.id,name:previousPeer.name,state:'owner'}
const group={id:uuid(90),revision:uuid(91),title:'Neon Pulse',role:'member',can_report:true,
  members:[captain,member,{id:peer.id,name:peer.name,state:'member'}]}
const secondCrew={id:uuid(92),revision:uuid(93),title:'Aero Striders',role:'owner',
  members:[{...member,state:'owner'},{...captain,state:'member'}]}
const post={id:15,sender_id:captain.id,client_id:uuid(94),sent_at:'2026-11-13T16:01:00.000Z',
  text:'Um 18 Uhr vor dem Nordtor?'}
const messages=[2,1].map(id=>({id,sender_id:peer.id,client_id:uuid(10+id),
  sent_at:new Date(Date.UTC(2026,11,13,16,id)).toISOString(),
  text:id===2?'Bis gleich am Stadion!':'Heute eine Runde?'}))
const pair={p_user_id:identity,p_peer_id:peer.id,p_version:peer.version}
const inbox='/rest/v1/rpc/rival_inbox'
const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  for(const [width,height] of [[390,844],[320,568]])await exercise(width,height)
} finally { await browser.close() }

// Optional evidence from the running app. Keep compositor timestamps and
// actual source starts on the same epoch clock, including pauses between frames.
async function recordFilm(context,page,width){
  const cdp=await context.newCDPSession(page)
  const dir=resolve(output,'frames-'+width)
  await mkdir(dir,{recursive:true})
  const frames=[]
  cdp.on('Page.screencastFrame',({sessionId,data,metadata})=>{
    void cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
    frames.push({at:metadata.timestamp,data})
  })
  await page.evaluate(()=>{
    const now=()=>(performance.timeOrigin+performance.now())/1000
    const tape=window.orbTape={sounds:[],events:[],now}
    const recordTouches=!!document.querySelector('.rival-nav')
    for(const type of ['pointerdown','pointerup','click'])document.addEventListener(type,event=>{
      if(recordTouches && event.type==='pointerdown')tape.events.push({at:now(),type:'touch',x:event.clientX,y:event.clientY})
      const el=event.target.closest('.chat-orb,.chat-lobby-row,.lobby-tabs a,.crew-chat-tools button')
      if(el)tape.events.push({at:now(),type,target:el.matches('.chat-orb')?'orb':
        el.matches('.chat-lobby-crew')?'crew':el.matches('.crew-chat-tools button')?'back':
        el.matches('a')?el.search.includes('tab=crew')?'crews':'private':'row'})
    },true)
    const links=new WeakMap()
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(...args){
      links.set(this,args[0])
      return connect.apply(this,args)
    }
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      const at=now()
      const result=start.apply(this,args)
      const sample=this.buffer
      const kind=sample && ({150:'dismiss',309:'incoming',238:'tap'})[Math.round(sample.duration*1000)]
      if(kind && sample.numberOfChannels===2 && this.context.state==='running'){
        const gain=links.get(this)?.gain?.value
        const left=sample.getChannelData(0),right=sample.getChannelData(1)
        const pcm=new DataView(new ArrayBuffer(sample.length*8))
        for(let i=0;i<sample.length;i++){
          pcm.setFloat32(i*8,left[i]*gain,true)
          pcm.setFloat32(i*8+4,right[i]*gain,true)
        }
        const bytes=new Uint8Array(pcm.buffer)
        let raw=''
        for(let i=0;i<bytes.length;i+=4096)raw+=String.fromCharCode(...bytes.subarray(i,i+4096))
        tape.sounds.push({at,kind,duration:sample.duration,rate:sample.sampleRate,gainApplied:gain,pcm:btoa(raw)})
      }
      return result
    }
  })
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:96,everyNthFrame:1})
  await page.waitForTimeout(650)
  return async()=>{
    const {events,sounds,end}=await page.evaluate(()=>({
      events:window.orbTape.events,sounds:window.orbTape.sounds,end:window.orbTape.now()
    }))
    await cdp.send('Page.stopScreencast')
    await cdp.detach()
    assert.ok(frames.length>1)
    frames.sort((a,b)=>a.at-b.at)
    const zero=frames[0].at
    const timeline={duration:end-zero,frames:[],events:events.map(e=>({...e,at:e.at-zero})),sounds:[]}
    for(const [i,{at,data}] of frames.entries()){
      const file=String(i).padStart(5,'0')+'.jpg'
      await writeFile(resolve(dir,file),Buffer.from(data,'base64'))
      timeline.frames.push({at:at-zero,file})
    }
    for(const {at,kind,pcm,...details} of sounds){
      const file=kind+'.f32le'
      assert.ok(details.gainApplied>0 && at>=zero)
      await writeFile(resolve(dir,file),Buffer.from(pcm,'base64'))
      timeline.sounds.push({at:at-zero,kind,file,channels:2,format:'f32le',...details})
    }
    await writeFile(resolve(dir,'timeline.json'),JSON.stringify(timeline,null,2))
    assert.deepEqual(sounds.map(s=>s.kind),rivals?['dismiss']:['dismiss','incoming','tap'])
    console.log('Film',dir,frames.length,'frames and',sounds.length,'bubble sounds with gain applied')
  }
}

async function exercise(width,height){
  const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,
    timezoneId:'UTC',reducedMotion:soap||recovery||film?'no-preference':'reduce',serviceWorkers:'block'})
  let hasResults=false
  const created_at=new Date(Date.now()-86400000).toISOString()
  const rivalId=uuid(812)
  let arrived=false
  let failNextRead=recovery
  const errors=[], calls=[]
  // Older incoming messages remain reachable behind a full page of the
  // reader's own replies. Loading those replies must leave the badge alone.
  const replies=Array.from({length:30},(_,i)=>({
    id:32-i,sender_id:identity,client_id:uuid(43-i),
    sent_at:new Date(Date.UTC(2026,11,13,16,32-i)).toISOString(),text:'Antwort '+(32-i)
  }))
  const older=!bubble && !privateReturn && width===320
  let stage='home',reporting=false,acknowledged=false,seenAge
  let homeTotals
  // Only the aggregate changes on Home. Neither sender nor text is part
  // of the 1500 summary, even after switching to a different unread thread.
  let legacyThreads=[{peer_id:previousPeer.id,version:previousPeer.version,unread:1,plan:false},
    {peer_id:peer.id,version:peer.version,unread:0,plan:true}]
  const page=await context.newPage()
  page.setDefaultTimeout(10000)
  page.on('pageerror',error=>errors.push(error.name))
  await context.routeWebSocket('**/*',socket=>socket.close())
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    const send=json=>route.fulfill({json})
    if(url.origin===origin && req.method()==='GET' && !path.startsWith('/api/')){
      if(path==='/qa-session')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixture</title>'})
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
    }
    if(url.origin===service && req.headers().authorization==='Bearer '+session.access_token){
      if(req.method()==='GET'){
        if(hasResults && path==='/rest/v1/duel_results')return send([{duel_id:rivalId,user_id:identity,time_ms:8700,steps_count:30,distance_m:60,created_at,duels:{target_distance_m:60}}])
        if(hasResults && path==='/rest/v1/duels' && url.searchParams.has('id'))return send([{id:rivalId,status:'completed',target_distance_m:60,host_user_id:identity,challenger_user_id:peer.id,created_at}])
        if(path==='/auth/v1/user')return send(session.user)
        if(path==='/rest/v1/users')return send([{id:identity,leaderboard_opt_in:false}])
        if(path==='/rest/v1/duels' && url.searchParams.get('or')?.includes(identity))return send([])
        if(['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path) &&
          url.searchParams.get('user_id')==='eq.'+identity){
          if(reconnect)await new Promise(resolve=>setTimeout(resolve,240))
          return send([])
        }
      }
      if(req.method()==='POST' && !url.search){
        try {
          const args=req.postDataJSON()
          if(path==='/rest/v1/rpc/get_duel_results' && hasResults && args.p_duel_id===rivalId)return send([{user_id:identity,time_ms:8700,username:'AeroPilot'},{user_id:peer.id,time_ms:8890,username:'Skyline'}])
          if(path==='/rest/v1/rpc/rival_crew_inbox'){
            assert.deepEqual(args,{p_user_id:identity,p_action:'list',p_delivery:[]})
            return send({ok:true,crews:[],delivery:[]})
          }
          if(path==='/rest/v1/rpc/rival_chat_receipts'){
            assert.equal(args.p_user_id,identity)
            assert.ok(['chosen-group','chat'].includes(stage))
            if(privateReturn)assert.deepEqual(args.p_read,[],'A quick exit cannot mark messages read')
            return route.fulfill({status:404,json:{code:'PGRST202',message:'Missing rival_chat_receipts'}})
          }
          if((crews || rivals) && path==='/rest/v1/rpc/rival_crews'){
            assert.equal(stage,'groups')
            assert.deepEqual(args,{p_user_id:identity,p_action:'list',p_crew_id:null,p_revision:null,
              p_peer_id:null,p_version:null,p_title:null})
            calls.push('groups:list')
            return send({ok:true,crews:[secondCrew,group]})
          }
          if(crews && path==='/rest/v1/rpc/rival_crew_messages'){
            assert.equal(stage,'chosen-group')
            assert.deepEqual(args,{p_user_id:identity,p_crew_id:group.id,p_revision:group.revision,
              p_action:'list',p_before:null,p_client_id:null,p_text:null})
            calls.push('groups:messages')
            return send({ok:true,messages:[post],more:false})
          }
          if(path==='/rest/v1/rpc/list_beta_runnit_records'){
            assert.equal(args.p_metric,'times')
            assert.ok([50,60,100].includes(args.p_distance_m))
            return send([])
          }
          if(path==='/rest/v1/rpc/rival_contacts'){
            assert.ok(stage==='contacts'||stage==='back')
            if(soap)await new Promise(resolve=>setTimeout(resolve,130))
            assert.deepEqual(args,{p_user_id:identity,p_action:'list',p_peer_id:null,p_version:null})
            calls.push(stage+':contacts')
            if(failNextRead){
              failNextRead=false
              return route.fulfill({status:403,json:{message:'Contacts unavailable'}})
            }
            return send({ok:true,contacts:legacy||lobby||soap||rivals?[previousPeer,incoming,peer]:[peer,incoming]})
          }
          if(path==='/rest/v1/rpc/rival_reporting_available'){
            assert.equal(stage,'chat')
            assert.deepEqual(args,{})
            reporting=true
            return send(true)
          }
          if(path==='/rest/v1/rpc/rival_messages'){
            assert.ok(stage==='chat' && reporting)
            if(older && args.p_before===null){
              assert.deepEqual(args,{...pair,p_action:'list',p_before:null,p_text:null,p_client_id:null})
              calls.push('chat:own')
              return send({ok:true,messages:replies,more:true})
            }
            assert.deepEqual(args,{...pair,p_action:'list',p_before:older?3:null,p_text:null,p_client_id:null})
            calls.push('chat:messages')
            if(soap)await new Promise(resolve=>setTimeout(resolve,150))
            return send({ok:true,messages,more:false})
          }
          if(path===inbox){
            // c6266bfd returns HTTP 200 and just {ok:false} for unknown actions.
            if(legacy && ['activity','activity_preview','preview'].includes(args.p_action)){
              assert.deepEqual(args,{p_user_id:identity,p_action:args.p_action,p_peer_id:null,p_version:null,p_through:null})
              calls.push(stage+':'+args.p_action)
              return send({ok:false})
            }
            if(args.p_action==='seen'){
              assert.equal(stage,'chat')
              assert.ok(!acknowledged && calls.includes('chat:messages'))
              assert.deepEqual(args,{...pair,p_action:'seen',p_through:2})
              seenAge=await page.evaluate(()=>window.inboxVisibleFor())
              // Allow timer/render scheduling variance, never an immediate
              // receipt on mount or on delivery of the RPC response.
              assert.ok(seenAge>=1100,'Latest incoming message not visible for the reading delay')
              acknowledged=true
              if(legacy)legacyThreads=[{peer_id:peer.id,version:peer.version,unread:0,plan:true}]
              calls.push('chat:seen')
              return send({ok:true})
            }
            // The movable bubble polls the short projection even on the
            // contacts screen, independently of the validated list below.
            const menu=(stage==='contacts'||stage==='back') && args.p_action===summary
            const action=stage==='home'||stage==='updated'||menu?summary:'list'
            assert.notEqual(stage,'chat')
            assert.deepEqual(args,{p_user_id:identity,p_action:action,p_peer_id:null,p_version:null,p_through:null})
            if(action==='list')assert.ok(calls.includes(stage+':contacts'))
            calls.push(stage+':'+action)
            if(homeTotals && (stage==='updated' || (rivals && stage==='home')))return send({ok:true,...homeTotals,threads:[],
              latest_us:homeTotals.unread?1798560000000000:null})
            if(legacy)return send({ok:true,requests:1,plans:1,
              unread:legacyThreads.reduce((n,t)=>n+t.unread,0),threads:action==='list'?legacyThreads:[]})
            // In the replacement case the previous message was read on
            // another device. Its successor has identical text and count.
            const skyline=acknowledged?0:soap?Number(arrived||replace):
              lobby && (width===320 ? arrived : !arrived && action==='list') ? 0 : 2
            const orbit=lobby && arrived && width===390 ? 3 : 0
            const unread=skyline+orbit
            const threads=[{peer_id:peer.id,version:peer.version,unread:skyline,plan:true}]
            if(orbit)threads.unshift({peer_id:previousPeer.id,version:previousPeer.version,unread:orbit,plan:false})
            return send({ok:true,requests:1,plans:1,unread,
              ...(action!=='list'?{latest_us:unread?1798560000000000+Number(arrived):null}:{}),
              ...(action==='activity_preview'?{preview:unread?messages[0].text:null}:{}),
              threads:action==='list'?threads:[]})
          }
        } catch(error) {
          errors.push(stage+' '+path+' '+error.name)
          return route.fulfill({status:400,json:{message:'Unexpected inbox contract'}})
        }
      }
    }
    errors.push(stage+' unexpected '+req.method()+' '+req.resourceType())
    return route.abort()
  })

  const privateFields=[identity,session_id,session.access_token,session.refresh_token,session.user.user_metadata.display_name,
    group.id,group.title,group.revision,secondCrew.id,secondCrew.title,secondCrew.revision,post.text,post.client_id,
    previousPeer.id,previousPeer.version,previousPeer.name,
    peer.id,peer.version,peer.name,incoming.id,incoming.version,incoming.name,...messages.flatMap(m=>[m.text,m.client_id])]
  await page.addInitScript(tokens=>{
    // Audit even intermediate router entries. Only the non-identifying
    // tab and chat flags belong in the URL. Keep no copy of visited states.
    let leaked=false
    function inspect(){
      const entry=decodeURIComponent(location.href.replace(/\+/g,' '))+' '+JSON.stringify(history.state)
      if(tokens.some(token=>entry.includes(token)))leaked=true
    }
    for(const method of ['pushState','replaceState']){
      const original=history[method]
      history[method]=function(...args){
        const value=original.apply(this,args)
        inspect()
        return value
      }
    }
    window.addEventListener('popstate',inspect)
    window.inboxHistoryClean=()=>{inspect();return !leaked}
    // Observe the actual rendered incoming text, including the log's own
    // scroll clip. No app callbacks, component state or fake timers.
    let since
    function observe(){
      const log=document.querySelector('.account-chat .soc-log')
      const row=log?.querySelectorAll('.soc-post:not(.own) .soc-message')
      const latest=row?.[row.length-1]
      const box=latest?.getBoundingClientRect(),clip=log?.getBoundingClientRect()
      const visible=!document.hidden && box && box.width>0 && box.height>0 &&
        box.top>=Math.max(0,clip.top)-1 && box.bottom<=Math.min(innerHeight,clip.bottom)+1 &&
        box.left>=0 && box.right<=innerWidth+1 && latest.checkVisibility()
      if(visible)since??=performance.now()
      else since=undefined
    }
    new MutationObserver(observe).observe(document,{childList:true,subtree:true})
    window.addEventListener('scroll',observe,true)
    document.addEventListener('visibilitychange',observe)
    window.inboxVisibleFor=()=>{observe();return since===undefined?-1:performance.now()-since}
  },privateFields)

  const bell=n=>page.getByRole('link',{name:n===0?'Meldungen':n===1?'1 neue Meldung':n+' neue Meldungen',exact:true})
  const directory=page.locator('.account-contacts')
  const directoryBack=directory.locator('.soc-head > a[aria-label="Zurück"]')
  const tabs=directory.locator('.ar-directory-tabs')
  const requests=tabs.getByRole('button',{name:/^Anfragen/})
  const contactsTab=tabs.getByRole('button',{name:/^Kontakte(?:\s*\d+)?$/})
  const accepted=page.locator('.ar-contact[data-state=accepted]').filter({hasText:peer.name})
  const pending=page.locator('.ar-contact[data-state=incoming]').filter({hasText:incoming.name})
  const thread=page.locator('.account-chat')
  const capture=async (target,scene=stage)=>{
    await page.evaluate(async()=>{
      await document.fonts.ready
      await Promise.all([...document.images].filter(el=>el.currentSrc).map(el=>el.decode()))
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
    })
    if(target)await target.scrollIntoViewIfNeeded()
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    assert.ok(await page.evaluate(()=>window.inboxHistoryClean()))
    if(stage!=='chat' && (legacy || !(bubble && stage==='home'))){
      const text=await page.locator('body').textContent()
      assert.ok(messages.every(row=>!text.includes(row.text)))
    }
    assert.deepEqual(errors,[])
    await page.screenshot({path:resolve(output,scene+'-'+width+'.png'),animations:film?'allow':'disabled'})
  }
  const checkHome=async (count,target='/rivals')=>{
    await page.goto(origin+home)
    await page.locator('.sr-welcome h1').filter({hasText:'AeroPilot'}).waitFor()
    await page.locator('.sr-board-body[aria-busy=false]').waitFor()
    await bell(count).waitFor()
    assert.equal(await bell(count).getAttribute('href'),target)
    assert.equal(await page.locator('.sr-rivals').getAttribute('href'),count?target:'/rivals?tab=calendar')
    if(count)assert.equal(await bell(count).textContent(),String(count))
    assert.ok(calls.includes(stage+':'+summary))
    if(!homeTotals)await capture()
  }
  const centre=async locator=>locator.evaluate(el=>{
    const b=el.getBoundingClientRect()
    return {x:b.x+b.width/2,y:b.y+b.height/2}
  })
  const assertSpawn=async orb=>{
    const p=await centre(orb)
    assert.ok(p.x>width*.85 && p.y>height*.43 && p.y<height*.51,'Unexpected spawn '+JSON.stringify(p))
    return p
  }
  const finger=async orb=>{
    const cdp=await context.newCDPSession(page)
    const touch=(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p?[p]:[]})
    const target=page.locator('.orb-drop')
    let start
    return {
      async down(hold){
        start=await centre(orb)
        await touch('touchStart',start)
        if(hold){
          await page.locator('.chat-orb-area[data-dismiss=ready] .orb-drop').waitFor()
          await page.waitForTimeout(320)
          return centre(target)
        }
      },
      async move(p,steps=8,wait=10){
        for(let i=1;i<=steps;i++){
          const t=(1-Math.cos(Math.PI*i/steps))/2
          await touch('touchMove',{x:start.x+(p.x-start.x)*t,y:start.y+(p.y-start.y)*t})
          await page.waitForTimeout(wait)
        }
        start=p
      },
      end:()=>touch('touchEnd'),cancel:()=>touch('touchCancel'),
      close:()=>cdp.detach()
    }
  }
  const checkDirectory=async (showRequests=false)=>{
    await page.waitForURL(origin+contacts+(showRequests?'&filter=requests':''))
    if(showRequests){
      await pending.getByRole('button',{name:'Annehmen',exact:true}).waitFor()
      assert.equal(await pending.getByRole('button',{name:'Ablehnen',exact:true}).count(),1)
      assert.equal(await accepted.count(),0)
    }else{
      await accepted.locator('.ar-options summary').waitFor()
      assert.equal(await pending.count(),0)
      assert.equal(page.url(),origin+contacts)
    }
    assert.ok(calls.includes(stage+':contacts'))
    assert.equal(await directory.locator('h1').textContent(),'Kontakte')
    assert.equal(await directoryBack.getAttribute('href'),'/rivals')
    assert.equal(await tabs.getByRole('button').count(),3)
    assert.equal(await tabs.getByRole('button',{name:'Kontakte hinzufügen',exact:true}).count(),1)
    assert.equal(await (showRequests?requests:contactsTab).getAttribute('aria-pressed'),'true')
    assert.equal(await directory.getByRole('button',{name:'Aktualisieren',exact:true}).count(),0)
    assert.equal(await requests.count(),1)
    assert.equal(await contactsTab.count(),1)
    assert.equal(await page.locator('.rival-nav,.rival-more,.ar-inbox,.chat-lobby,.account-chat,[aria-label="Postfach filtern"],[aria-label="Weitere Ziele"]').count(),0)
    assert.equal(await directory.getByRole('button',{name:/^(Chat|Termin öffnen|1v1 planen|Ungelesen|Termine)$/i}).count(),0)
    assert.equal(await directory.locator('a:not([href="/rivals"])').count(),0)
    assert.deepEqual(errors,[])
  }
  const room=page.locator('.chat-lobby[data-inbox-ready]')
  const rows=room.locator('button.chat-lobby-row')
  const byName=person=>rows.filter({has:page.locator('bdi').filter({hasText:person.name})})
  const untouched=async()=>{
    assert.ok(!reporting && !acknowledged && !calls.some(name=>name.startsWith('chat:')))
    assert.equal(await thread.count(),0)
    assert.deepEqual(errors,[])
  }
  const checkLobby=async(scene,skyline,orbit)=>{
    await page.waitForURL(inboxURL)
    // Both tabs can be ready. History may change before React replaces
    // the crew directory with the freshly confirmed private list.
    await room.locator('a[href="/rivals?tab=contacts&open=inbox"][aria-current="page"]').waitFor()
    await page.locator('.orb-passage').waitFor({state:'detached'})
    assert.equal(await page.locator('.chat-orb').count(),0)
    assert.ok(calls.includes('contacts:list'))
    assert.equal(await rows.count(),orbit===undefined?1:2)
    assert.equal(await byName(incoming).count(),0)
    for(const [person,count] of [[peer,skyline],[previousPeer,orbit]]){
      if(count===undefined)continue
      const row=byName(person)
      assert.equal(await row.count(),1,person.name)
      assert.deepEqual(await row.locator('strong').allTextContents(),count?[count+' neu']:[])
      assert.ok(await row.evaluate(el=>{
        const r=el.getBoundingClientRect()
        return r.height>=44 && r.width>=44 && el.scrollWidth<=el.clientWidth+1 &&
          el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }),'Unreachable lobby row at '+width)
    }
    // Let even a mistakenly mounted conversation exceed its receipt delay.
    await page.waitForTimeout(1450)
    assert.equal(page.url(),inboxURL)
    await untouched()
    await capture(undefined,scene)
  }
  const chooseSkyline=async()=>{
    await untouched()
    stage='chat'
    await byName(peer).tap()
    await thread.locator('.soc-message').filter({hasText:messages[0].text}).waitFor()
    assert.equal(page.url(),origin+contacts+'&chat=1')
    assert.equal(await room.count(),0)
    assert.ok(reporting && calls.includes('chat:messages'))
    assert.equal(acknowledged,false)
  }
  try {
    await page.goto(origin+'/qa-session')
    await page.evaluate(value=>localStorage.setItem('sb-runnit-preview-auth-token',JSON.stringify(value)),session)
    if(privateReturn){
      const orb=page.locator('.chat-orb')
      const chatURL=origin+contacts+'&chat=1'
      const verifyDirectory=async(scene,explicitReads)=>{
        await checkDirectory()
        await page.waitForTimeout(1450)
        assert.deepEqual(errors,[])
        assert.equal(await thread.count(),0)
        assert.equal(calls.filter(item=>item==='chat:messages').length,explicitReads)
        assert.ok(!acknowledged && !reporting)
        assert.equal(await orb.count(),1,'Orphaned private-chat URL suppressed the contacts bubble')
        assert.equal(await orb.locator('strong').textContent(),'2')
        assert.equal(page.url(),origin+contacts)
        await capture(undefined,scene)
      }
      await checkHome(4)
      stage='contacts'
      await orb.tap()
      await checkLobby('private-return-lobby',2)
      // Exit before the reading delay, after the optional receipt RPC
      // has had its first response. The user's selection must be discarded.
      await Promise.all([
        page.waitForResponse(res=>res.url()===service+'/rest/v1/rpc/rival_chat_receipts'),
        chooseSkyline()
      ])
      stage='back'
      reporting=false
      await thread.locator('[aria-label="Zurück"]').tap()
      await page.waitForURL(inboxURL)
      await byName(peer).getByText('2 neu',{exact:true}).waitFor()
      await Promise.all([page.waitForEvent('framenavigated',frame=>frame.url()===chatURL),page.goForward()])
      await verifyDirectory('private-return-forward',1)
      // A hard reload also loses the in-memory target. A URL may not
      // restore it, advance the read counter or leave notifications disabled.
      await orb.tap()
      await page.waitForURL(inboxURL)
      await byName(peer).getByText('2 neu',{exact:true}).waitFor()
      await page.locator('.orb-passage').waitFor({state:'detached'})
      assert.equal(calls.filter(item=>item==='chat:messages').length,1)
      assert.ok(!acknowledged && !reporting)
      stage='chat'
      // A missing receipt endpoint is cached for this login. The second
      // deliberate opening only needs to wait for the message itself.
      await byName(peer).tap()
      await thread.locator('.chat-body').filter({hasText:messages[0].text}).waitFor()
      assert.equal(page.url(),chatURL)
      assert.ok(await page.evaluate(()=>window.inboxHistoryClean()))
      stage='back'
      reporting=false
      await page.reload()
      await verifyDirectory('private-return-reload',2)
      console.log('Private return',width,'OK: forward and reload restored contacts and bubble without reopening or reading')
      return
    }
    if(rivals){
      await page.evaluate(id=>{
        for(const r of ['/rivals','/home'])localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tip:'+r]),'seen')
      },identity)
      const nav=page.locator('.rival-nav')
      const orb=page.locator('.chat-orb')
      const contactsLink=nav.getByRole('link',{name:'Kontakte',exact:true})
      const calendarLink=nav.getByRole('link',{name:'Termine',exact:true})
      const checkCounts=async (requests,plans)=>{
        assert.equal(await contactsLink.getAttribute('href'),contacts)
        assert.equal(await calendarLink.getAttribute('href'),'/rivals?tab=calendar')
        for(const [link,slot,value] of [[contactsLink,'request',requests],[calendarLink,'plan',plans]]){
          const badge=link.locator('.rival-'+slot+'-count > strong')
          if(value)await badge.waitFor()
          assert.deepEqual(await badge.allTextContents(),value?[String(value)]:[])
          const label=slot==='request'?'Kontaktanfrage':'Terminanfrage'
          const description=await link.evaluate(el=>document.getElementById(el.getAttribute('aria-describedby'))?.querySelector('.sr-only')?.textContent)
          assert.equal(description,value?value+' '+label+(value===1?'':'n'):undefined)
        }
      }
      const checkBar=async()=>{
        const links=nav.getByRole('link')
        assert.equal(await links.count(),4)
        for(const [i,name] of ['Chat-Lobby','Kontakte','Crews','Termine'].entries()){
          assert.ok(await links.nth(i).and(nav.getByRole('link',{name})).isVisible(),name)
        }
        assert.ok(await nav.locator('a').evaluateAll(links=>links.every(link=>{
          const b=link.getBoundingClientRect()
          return b.width>=44 && b.height>=44 && link.scrollWidth<=link.clientWidth &&
            link.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
        })),'Missing or covered navigation target')
        if(await orb.count())assert.ok(await orb.evaluate(el=>{
          const b=el.getBoundingClientRect()
          return [...document.querySelectorAll('main :is(h1,a,button)')].every(item=>{
            const c=item.getBoundingClientRect()
            return !c.width || c.bottom<b.top-6 || c.top>b.bottom+4 || c.right<b.left-4 || c.left>b.right+5
          })
        }),'Default orb covers a menu control or title')
      }
      const pause=async()=>{if(film)await page.waitForTimeout(1400)}
      if(!film){
        // Distinct values catch interchanged badges. Home and Rivals must
        // each use their existing summary, with no thread or contact list.
        homeTotals={requests:1,plans:3,unread:2}
        await checkHome(6)
        const posts=[]
        const watch=req=>{
          if(req.method()==='POST')posts.push(new URL(req.url()).pathname.split('/').pop()+':'+req.postDataJSON().p_action)
        }
        page.on('request',watch)
        await bell(6).tap()
        await page.waitForURL(origin+'/rivals')
        await page.locator('.account-rivals').getByText(/Nach deinem ersten/).waitFor()
        await checkCounts(1,3)
        await orb.locator('strong').filter({hasText:/^2$/}).waitFor()
        await capture(null,'Rivalen-gemischt')
        await checkBar()
        page.off('request',watch)
        assert.deepEqual(posts.sort(),['rival_crew_inbox:list','rival_inbox:activity'])
        await untouched()
        // A fresh summary after reconnect must retire both badges without
        // changing either destination. The chat count remains independent.
        await context.setOffline(true)
        await orb.locator('strong').waitFor({state:'detached'})
        homeTotals={requests:0,plans:0,unread:2}
        await context.setOffline(false)
        await orb.locator('strong').filter({hasText:/^2$/}).waitFor()
        await checkCounts(0,0)
        await capture(null,'Rivalen-ohne-Hinweise')
        await untouched()
        homeTotals=undefined
      }
      await page.goto(origin+home)
      await page.locator('.aero-dock a[href="/rivals"]').tap()
      await page.locator('.account-rivals').getByText(/Nach deinem ersten/).waitFor()
      await capture(null,'Rivalen')
      await checkBar()
      hasResults=true
      await page.reload()
      await page.locator('.ar-opponent').waitFor()
      await orb.locator('strong').filter({hasText:/^2$/}).waitFor()
      await capture(null,'Rivalen-1v1')
      if(!film){
        await page.setViewportSize({width:height,height:width})
        await capture(null,'Rivalen-quer')
        await checkBar()
        await page.setViewportSize({width,height})
        await capture(null,'Rivalen-zurueck')
        await checkBar()
        stage='contacts'
        await contactsLink.tap()
        await checkDirectory()
        await orb.locator('strong').filter({hasText:/^2$/}).waitFor()
        await capture(null,'Kontakte-mit-Blase')
        stage='home'
        await directoryBack.tap()
        await page.locator('.ar-opponent').waitFor()
        await orb.locator('strong').waitFor()
      }
      const finish=film?await recordFilm(context,page,width):undefined
      await pause()
      const f=await finger(orb)
      try{
        const target=await f.down(true)
        await f.move(target)
        await page.locator('[data-dismiss=over]').waitFor()
        await page.waitForTimeout(240)
        await f.end()
      }finally{await f.close()}
      await orb.waitFor({state:'detached'})
      await nav.locator('.rival-inbox-count strong').filter({hasText:/^2$/}).waitFor()
      await capture(null,'Rivalen-ohne-Blase')
      await checkBar()
      await pause()
      stage='contacts'
      await nav.getByRole('link',{name:'Chat-Lobby'}).tap()
      await room.locator('.chat-lobby-row').first().waitFor()
      await capture(null,'Lobby')
      assert.equal(await page.locator('.account-contacts,.account-chat,.chat-orb').count(),0)
      await pause()
      stage='groups'
      await room.locator('.lobby-tabs a').last().tap()
      await room.locator('.chat-lobby-crew').first().waitFor()
      await capture(null,'Crew-Lobby')
      await pause()
      stage='home'
      await room.getByRole('button',{name:'Zurück'}).tap()
      await page.locator('.ar-opponent').waitFor()
      assert.equal(page.url(),origin+'/rivals')
      assert.equal(await orb.count(),0)
      await pause()
      stage='contacts'
      await contactsLink.tap()
      await checkDirectory()
      await capture(null,'Kontakte')
      assert.equal(await orb.count(),0)
      await pause()
      // The global activity counter can poll independently of the directory.
      const contentReads=()=>calls.filter(call=>/:(contacts|list|messages|seen)$/.test(call))
      const beforeFilter=contentReads()
      await requests.tap()
      await checkDirectory(true)
      await capture(null,'Kontaktanfragen')
      await pause()
      await contactsTab.tap()
      await checkDirectory()
      assert.deepEqual(contentReads(),beforeFilter,'Contact groups must not reload the directory or open the inbox')
      await pause()
      stage='home'
      await directoryBack.tap()
      await page.locator('.ar-opponent').waitFor()
      await nav.locator('.rival-inbox-count strong').filter({hasText:/^2$/}).waitFor()
      await checkBar()
      await pause()
      stage='contacts'
      await nav.getByRole('link',{name:'Chat-Lobby'}).tap()
      await room.locator('.chat-lobby-row').first().waitFor()
      await pause()
      stage='home'
      await room.getByRole('button',{name:'Zurück'}).tap()
      await page.locator('.ar-opponent').waitFor()
      assert.equal(page.url(),origin+'/rivals')
      await nav.locator('.rival-inbox-count strong').filter({hasText:/^2$/}).waitFor()
      await pause()
      await finish?.()
      assert.equal(acknowledged,false)
      assert.ok(!calls.includes('chat:messages'))
      assert.deepEqual(errors,[])
      console.log('Rivals',width,'ok. Separate contacts and lobby, hidden orb, Crew switch, no chat read.')
      return
    }
    if(bubble && (!legacy || width===390))await page.evaluate(id=>localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'chatPreview']),'on'),identity)
    if(legacy){
      await checkHome(3)
      const orb=page.locator('.chat-orb')
      assert.equal(await orb.locator('strong').textContent(),'1')
      assert.equal(await orb.locator('bdi').count(),0)
      const initial=width===390?['home:activity_preview','home:preview','home:summary']:['home:activity','home:summary']
      assert.deepEqual(calls,initial)
      const f=await finger(orb)
      try{
        const target=await f.down(true)
        await f.move(target)
        await page.locator('[data-dismiss=over]').waitFor()
        await page.waitForTimeout(240)
        await f.end()
      }finally{await f.close()}
      await orb.waitFor({state:'detached'})
      const reconnectWith=async unread=>{
        await context.setOffline(true)
        await bell(3).waitFor({state:'detached'})
        legacyThreads=[{peer_id:peer.id,version:peer.version,unread,plan:true}]
        await context.setOffline(false)
        await bell(2+unread).waitFor()
      }
      // Another device reads Orbit. Skyline sends one message in the same gap.
      await reconnectWith(1)
      await capture(undefined,'legacy-same-count')
      assert.equal(await orb.count(),0,'An unchanged summary cannot identify the new sender')
      await reconnectWith(2)
      await orb.locator('strong').waitFor()
      assert.equal(await orb.locator('strong').textContent(),'2')
      assert.equal(await orb.locator('bdi').count(),0)
      await assertSpawn(orb)
      await capture(undefined,'legacy-arrival')
      assert.deepEqual(calls,[...initial,'home:summary','home:summary'])
      assert.ok(!reporting && !acknowledged)
      stage='contacts'
      await orb.tap()
      await checkLobby('legacy-lobby',2,0)
      const seen=page.waitForResponse(r=>r.url()===service+inbox && r.request().postDataJSON().p_action==='seen')
      await chooseSkyline()
      assert.equal((await seen).status(),200)
      assert.equal(calls.filter(item=>item==='chat:seen').length,1)
      await capture(undefined,'legacy-chat')
      console.log('Legacy 1500',width,'OK: equal count stayed hidden, increase restored badge without text, lobby then Skyline, one receipt after',Math.round(seenAge),'ms')
      return
    }
    if(lobby){
      // Contacts only consumes the bubble's summary. Opening the lobby
      // must resolve the latest senders (390) or a read elsewhere (320).
      stage='contacts'
      await page.goto(origin+contacts)
      await checkDirectory()
      const orb=page.locator('.chat-orb')
      await orb.locator('strong').waitFor()
      assert.equal(await orb.locator('strong').textContent(),'2')
      const reads=()=>calls.filter(call=>call==='contacts:list').length
      assert.equal(reads(),0,'The contact directory fetched private inbox data')
      arrived=true
      await orb.tap()
      const many=width===390
      await checkLobby('lobby',many?2:0,many?3:0)
      assert.ok(reads()>0,'A tap in Contacts reused the summary instead of loading the lobby')
      const filter=room.getByRole('group',{name:'Chats filtern'})
      await filter.getByRole('button',{name:/^Ungelesen/}).tap()
      assert.equal(await rows.count(),many?2:0)
      if(!many)await room.getByText('Keine ungelesenen Nachrichten.',{exact:true}).waitFor()
      await filter.getByRole('button',{name:'Alle',exact:true}).tap()
      assert.equal(await rows.count(),2)
      await untouched()
      const before=reads()
      await room.locator('[aria-label="Zurück"]').tap()
      await page.waitForURL(origin+contacts)
      await checkDirectory()
      await orb.waitFor()
      if(many)await orb.locator('strong').filter({hasText:'5'}).waitFor()
      else assert.equal(await orb.locator('strong').count(),0)
      await untouched()
      // Reopen on a confirmed zero or two-sender badge. Only a deliberate
      // selection of Skyline may open a chat, regardless of Orbit's count.
      assert.equal(reads(),before,'Returning to Contacts fetched a private inbox list')
      await orb.tap()
      await checkLobby('lobby-reopened',many?2:0,many?3:0)
      assert.ok(reads()>before)
      if(many){
        await chooseSkyline()
        await page.waitForTimeout(1450)
        assert.equal(calls.filter(item=>item==='chat:seen').length,1)
        await capture()
      }
      assert.deepEqual(errors,[])
      console.log('Lobby',width,'fresh list after tap and unread-safe exit,',many?'explicit Skyline choice':'zero badge without private reads')
      return
    }
    if(recovery){
      await checkHome(4)
      const orb=page.locator('.chat-orb')
      await orb.tap()
      await page.locator('.orb-passage').waitFor({state:'attached'})
      await page.evaluate(()=>document.dispatchEvent(new Event('pause')))
      await page.locator('.orb-passage').waitFor({state:'detached'})
      await page.evaluate(()=>document.dispatchEvent(new Event('resume')))
      await page.waitForTimeout(800)
      assert.equal(page.url(),origin+home)
      await orb.locator('strong').waitFor()
      stage='contacts'
      await orb.tap()
      await page.locator('.chat-lobby').getByRole('alert').waitFor()
      await page.waitForURL(inboxURL)
      await page.locator('.orb-passage').waitFor({state:'detached'})
      assert.equal(await page.locator('.chat-lobby').getByRole('button',{name:/Neu laden|Aktualisieren/}).count(),0)
      await byName(peer).locator('strong').waitFor()
      await checkLobby('lobby-recovery',2)
      console.log('Recovery',width,'pause and retry stayed out of private chat')
      return
    }
    if(gestures){
      await checkHome(4)
      const orb=page.locator('.chat-orb'),drop=page.locator('.orb-drop')
      await assertSpawn(orb)
      const f=await finger(orb)
      const target=await f.down(true)
      await f.end()
      await drop.waitFor({state:'hidden'})
      await f.down(false)
      await f.move(target)
      await page.waitForTimeout(530)
      assert.equal(await drop.count(),0,'An ordinary drag cannot arm removal')
      await f.end()
      await f.down(false)
      const saved={x:width*.46,y:height*.4}
      await f.move(saved)
      await f.end()
      await f.down(true)
      await f.move(target)
      await page.locator('[data-dismiss=over]').waitFor()
      // The WebView may deliver only resume before a late pointer-up.
      await page.evaluate(()=>document.dispatchEvent(new Event('resume')))
      await drop.waitFor({state:'hidden'})
      await f.end()
      assert.ok(Math.abs((await centre(orb)).y-saved.y)<2)
      await f.down(true)
      await f.move(target)
      await page.locator('[data-dismiss=over]').waitFor()
      await f.cancel()
      await drop.waitFor({state:'hidden'})
      assert.ok(Math.abs((await centre(orb)).y-saved.y)<2)
      await f.down(true)
      await f.move(target)
      await f.move(saved)
      await f.end()
      await drop.waitFor({state:'hidden'})
      assert.ok(Math.abs((await centre(orb)).x-saved.x)<2)
      if(process.argv.includes('--short-drop')){
        // A normal drag parks the bubble almost on top of the hidden cross.
        await f.down(false)
        await f.move({x:target.x,y:target.y-5})
        await f.end()
        const parked=await centre(orb)
        assert.ok(Math.abs(Math.hypot(target.x-parked.x,target.y-parked.y)-5)<1)
        await f.down(true)
        await f.move({x:parked.x,y:parked.y+1},1)
        await f.end()
        await drop.waitFor({state:'hidden'})
        assert.equal(await orb.count(),1,'One pixel of jitter cannot dismiss a parked bubble')
        console.log('Short drop',width,'five pixels to cross')
      }
      await f.down(true)
      await f.move(target)
      await page.locator('[data-dismiss=over]').waitFor()
      // Release a stationary finger over the cross, not a synthetic fling.
      await page.waitForTimeout(240)
      await f.end()
      await f.close()
      await orb.waitFor({state:'detached'})
      assert.equal(page.url(),origin+home)
      await page.locator('.aero-dock a[aria-label="Profil"]').tap()
      await page.locator('.st-identity .st-records').waitFor()
      await page.waitForTimeout(350)
      assert.equal(await orb.count(),0)
      await page.locator('.aero-dock a[aria-label="Home"]').tap()
      await bell(4).waitFor()
      assert.equal(await orb.count(),0,'The same unread messages cannot reopen a dismissed orb')
      assert.ok(!acknowledged && !calls.includes('chat:messages'))
      assert.deepEqual(errors,[])
      console.log('Gestures',width,'hold, move, cancel, leave target, dismiss, menu switch and unread count OK')
      return
    }
    if(soap){
      await checkHome(replace?3:2)
      if(reconnect){
        const level=await page.locator('.sr-welcome').getByText(/Level .*XP/).elementHandle()
        const response=page.waitForResponse(r=>r.url().startsWith(service+'/rest/v1/ghost_run_sessions?'))
        await page.evaluate(()=>window.dispatchEvent(new Event('online')))
        await response
        assert.ok(await level.evaluate(el=>el.isConnected),'Home level disappeared on refresh')
      }
      const orb=page.locator('.chat-orb')
      await page.locator('.aero-dock a[aria-label="Profil"]').tap()
      await page.locator('.st-identity .st-records').waitFor()
      await orb.waitFor()
      await page.evaluate(()=>document.fonts.ready)
      await page.waitForTimeout(650)
      assert.equal(await orb.locator('strong').count(),Number(replace))
      const finishFilm=film?await recordFilm(context,page,width):undefined
      if(dismissal){
        await assertSpawn(orb)
        const f=await finger(orb)
        const target=await f.down(true)
        assert.ok(target.y>height*.7 && Math.abs(target.x-width/2)<3)
        await page.waitForTimeout(280)
        await f.move(target,34,16)
        await page.locator('[data-dismiss=over]').waitFor()
        await page.waitForTimeout(350)
        await f.end()
        await f.close()
        await orb.waitFor({state:'detached'})
        await page.locator('.orb-drop').waitFor({state:'hidden'})
        assert.ok(!acknowledged && !calls.includes('chat:messages'))
        assert.equal(page.url(),origin+'/profile')
      }
      await page.evaluate(()=>{
        window.orbTrace=[]
        const entry=document.querySelector('.st-entry')
        const records=entry.querySelector('.st-records')
        const profile=()=>[entry.innerText,...['.st-identity-band','.st-records','.st-entry .aero-cta'].map(selector=>{
          const box=document.querySelector(selector)?.getBoundingClientRect()
          return box && [box.x,box.y,box.width,box.height].join(',')
        })].join('|')
        const initial=profile()
        window.profileShift=false
        let active=true
        const check=()=>{
          const overlay=document.querySelector('.orb-passage')
          if(overlay){
            const glass=overlay.querySelector('.orb-film').getBoundingClientRect()
            const covered=overlay.classList.contains('orb-covered')
            const ready=!!document.querySelector('.chat-lobby[data-inbox-ready] button.chat-lobby-row')
            const revealing=overlay.classList.contains('orb-reveal')
            const wrongScreen=document.querySelector('.ar-contact-list,.account-chat,.account-contacts:not(:has(.chat-lobby))')
            const exposingList=!!wrongScreen && (!covered || getComputedStyle(overlay).opacity!=='1')
            window.orbTrace.push({width:glass.width,covered,ready,exposingList,revealing})
          }else if(window.orbTrace.length)active=false
          else if(!records.isConnected || profile()!==initial)window.profileShift=true
          if(active)requestAnimationFrame(check)
        }
        requestAnimationFrame(check)
      })
      // Default to the real 30s poll. Separately reproduce the original
      // reconnect while the slower history refresh is still pending.
      if(film)await page.waitForTimeout(700)
      arrived=true
      if(reconnect)await page.evaluate(()=>{
        window.dispatchEvent(new Event('offline'))
        window.dispatchEvent(new Event('online'))
      })
      await orb.locator('bdi').filter({hasText:messages[0].text}).waitFor({timeout:38000})
      assert.equal(await orb.locator('strong').textContent(),'1')
      if(dismissal)await assertSpawn(orb)
      await page.waitForTimeout(1500)
      assert.equal(await page.evaluate(()=>window.profileShift),false,'Profile moved or disappeared on arrival')
      await page.screenshot({path:resolve(output,'arrival-'+width+'.png')})
      assert.ok(!acknowledged)
      stage='contacts'
      await orb.tap()
      await page.locator('.orb-passage').waitFor({state:'attached'})
      await checkLobby('arrival-lobby',1,0)
      const trace=await page.evaluate(()=>window.orbTrace)
      assert.ok(trace.some(p=>p.width>height && p.covered && p.ready))
      assert.ok(!trace.some(p=>p.exposingList))
      assert.ok(trace.some(p=>p.revealing) && !trace.some(p=>p.revealing && !p.ready))
      if(crews){
        const from=calls.length
        const crew=room.locator('.chat-lobby-crew').filter({hasText:group.title})
        stage='groups'
        await room.getByRole('link',{name:'Crews',exact:true}).tap()
        await crew.waitFor()
        await page.waitForTimeout(1400)
        assert.deepEqual(calls.slice(from),['groups:list'])
        await untouched()
        await capture(undefined,'crews-from-bubble')
        stage='chosen-group'
        await crew.tap()
        await thread.locator('.soc-message').filter({hasText:post.text}).waitFor()
        await page.waitForTimeout(1350)
        await capture(undefined,'chosen-group')
        stage='groups'
        await thread.getByRole('button',{name:'Zur Lobby',exact:true}).tap()
        await crew.waitFor()
        await page.waitForTimeout(800)
        assert.deepEqual(calls.slice(from),['groups:list','groups:messages','groups:list'])
        stage='contacts'
        await room.getByRole('link',{name:'Privat',exact:true}).tap()
        await checkLobby('still-unread',1,0)
      }
      await chooseSkyline()
      await page.waitForTimeout(1450)
      assert.equal(acknowledged,true)
      await capture()
      await finishFilm?.()
      console.log('Soap',width,reconnect?'reconnect':'poll','steady profile, frames',trace.length,'no contacts flash, verified receipt after lobby selection')
      return
    }
    await checkHome(4)
    const orb=page.locator('.chat-orb')
    assert.equal(await orb.locator('strong').textContent(),'2')
    assert.ok(await page.locator('.sr-lights').evaluate(el=>{
      const r=el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }),'Reaktionsstart must remain reachable')
    if(bubble) {
      assert.equal(await orb.locator('bdi').textContent(),messages[0].text)
      if(width===390) {
        const cdp=await context.newCDPSession(page)
        const move=async(x,y)=>{
          const b=await orb.boundingBox()
          const start={x:b.x+b.width/2,y:b.y+b.height/2}
          const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
          await touch('touchStart',[start])
          for(let n=1;n<=19;n++){
            await page.waitForTimeout(30)
            await touch('touchMove',[{x:start.x+(x-start.x)*n/19,y:start.y+(y-start.y)*n/19}])
          }
          await touch('touchEnd',[])
          await page.waitForTimeout(500)
          const after=await orb.boundingBox()
          assert.ok(Math.abs(after.x+after.width/2-x)<3 && Math.abs(after.y+after.height/2-y)<3)
        }
        await move(165,359)
        assert.equal(page.url(),origin+home)
        await move(336,111)
        await page.locator('.aero-dock a[aria-label="Profil"]').tap()
        await page.waitForURL(origin+'/profile')
        await page.locator('.st-identity').waitFor({timeout:25000})
        await orb.locator('strong').waitFor()
        const saved=await orb.boundingBox()
        assert.ok(Math.abs(saved.x+saved.width/2-336)<3 && Math.abs(saved.y+saved.height/2-111)<3)
        assert.equal(await orb.locator('bdi').count(),0)
        await move(60,273)
        assert.equal(new URL(page.url()).pathname,'/profile')
        await page.screenshot({path:resolve(output,'profile-'+width+'.png'),animations:'disabled'})
      }
      assert.ok(!acknowledged)
      stage='contacts'
      await orb.tap()
      await checkLobby('bubble-lobby',2)
      await chooseSkyline()
      await capture()
      console.log('Bubble',width,'thread opened after lobby selection, history and ranking actions clean')
      return
    }
    // A private count must disappear while disconnected. Neither an early
    // network event nor a visible cached view authorizes a fresh read.
    const summaries=()=>calls.filter(item=>item==='home:'+summary).length
    const initial=summaries()
    await page.evaluate(()=>{
      Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
      window.dispatchEvent(new Event('offline'))
    })
    await page.getByRole('link',{name:'Meldungen',exact:true}).waitFor()
    assert.equal(await bell(4).count(),0)
    await page.evaluate(()=>{
      document.dispatchEvent(new Event('pause'))
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
      delete navigator.onLine
      window.dispatchEvent(new Event('online'))
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
    })
    const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    await settle()
    assert.equal(summaries(),initial)
    await page.evaluate(()=>{
      window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
      window.dispatchEvent(new Event('online'))
    })
    await page.locator('dialog.runnit-session-check').waitFor({state:'hidden'})
    await settle()
    assert.equal(summaries(),initial)
    assert.equal(await bell(4).count(),0)
    await page.evaluate(()=>document.dispatchEvent(new Event('resume')))
    await bell(4).waitFor()
    await settle()
    assert.equal(summaries(),initial+1)
    assert.deepEqual(errors,[])
    console.log('Inbox',width,'offline count cleared, one summary after session check and simulated Capacitor resume')
    // Mixed notices lead to Rivals. The contacts directory is not an inbox.
    await page.evaluate(id=>localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tip:/rivals']),'seen'),identity)
    await bell(4).tap()
    await page.waitForURL(origin+'/rivals')
    const destinations=page.locator('.rival-nav')
    await destinations.waitFor()
    assert.equal(await destinations.getByRole('link').count(),4)
    stage='contacts'
    await destinations.getByRole('link',{name:'Kontakte'}).tap()
    await checkDirectory()
    await orb.locator('strong').filter({hasText:/^2$/}).waitFor()
    await capture()
    await untouched()
    // Changing the local view must not fetch a thread, mark messages read,
    // send a reply to an invitation or persist a contact identifier.
    await tabs.scrollIntoViewIfNeeded()
    assert.ok(await tabs.locator('button').evaluateAll(nodes=>nodes.length===3 && nodes.every(el=>{
      const r=el.getBoundingClientRect()
      return r.width>=44 && r.height>=44 && el.scrollWidth<=el.clientWidth+1 &&
        el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    })), 'Contact tabs not reachable at '+width)
    const before=calls.slice()
    await requests.tap()
    await checkDirectory(true)
    await capture(pending,'contact-requests')
    await pending.getByRole('button',{name:'Annehmen',exact:true}).click()
    assert.ok(await contactsTab.isDisabled())
    await pending.getByRole('button',{name:'Abbrechen',exact:true}).click()
    await contactsTab.tap()
    await checkDirectory()
    await accepted.locator('.ar-options summary').tap()
    await accepted.getByRole('button',{name:'Sperren',exact:true}).waitFor()
    await accepted.getByRole('button',{name:'Entfernen',exact:true}).tap()
    assert.ok(await requests.isDisabled())
    await accepted.getByRole('button',{name:'Abbrechen',exact:true}).tap()
    await checkDirectory()
    assert.deepEqual(calls,before)
    assert.ok(!calls.includes('contacts:list'))
    await untouched()
    await orb.tap()
    await checkLobby('inbox-lobby',2)
    stage='chat'
    const seen=page.waitForResponse(response=>response.url()===service+inbox &&
      response.request().postDataJSON()?.p_action==='seen')
    const [receipt]=await Promise.all([seen, (async()=>{
      await byName(peer).tap()
      if(older){
        const previous=thread.getByRole('button',{name:/Frühere Nachrichten/i})
        await previous.waitFor()
        await page.waitForTimeout(1500)
        assert.ok(calls.includes('chat:own') && !acknowledged)
        assert.equal(await thread.locator('.soc-post.own').count(),30)
        await previous.click()
      }
      const posts=thread.locator('.soc-post:not(.own) .soc-message')
      await posts.filter({hasText:messages[0].text}).waitFor()
      assert.equal(page.url(),origin+contacts+'&chat=1')
      assert.deepEqual(await posts.locator('.chat-body').allTextContents(),messages.map(m=>m.text).reverse())
      await posts.last().scrollIntoViewIfNeeded()
    })()])
    assert.deepEqual(errors,[])
    assert.equal(receipt.status(),200)
    await receipt.finished()
    await capture()
    assert.ok(acknowledged)
    stage='back'
    await thread.locator('[aria-label="Zurück"]').tap()
    await page.waitForURL(inboxURL)
    await byName(peer).waitFor()
    assert.equal(await byName(peer).locator('strong').count(),0)
    await room.getByRole('button',{name:/^Ungelesen/}).tap()
    await room.getByText('Keine ungelesenen Nachrichten.',{exact:true}).waitFor()
    await capture(undefined,'inbox-after-reading')
    await room.locator('a[href="'+contacts+'"]').tap()
    await checkDirectory()
    await orb.waitFor()
    assert.equal(await orb.locator('strong').count(),0)
    await capture()
    assert.equal(await page.evaluate(tokens=>[localStorage,sessionStorage].some(store=>
      tokens.some(token=>JSON.stringify(store).includes(token))),
      [peer.id,peer.version,peer.name,incoming.id,incoming.version,...messages.flatMap(m=>[m.text,m.client_id])]),false)
    stage='updated'
    await checkHome(2)
    for(const [requests,plans,unread,target] of [[0,0,0,'/rivals'],[0,1,0,'/rivals?tab=calendar'],
      [0,0,2,contacts+'&open=inbox'],[1,0,0,contacts+'&filter=requests']]){
      homeTotals={requests,plans,unread}
      const before=calls.length
      await checkHome(requests+plans+unread,target)
      assert.ok(calls.slice(before).includes('updated:'+summary))
      if(unread){
        // Returning from chat on Home should never take a detour via contacts.
        stage='contacts'
        await (width===390?bell(unread):page.locator('.sr-rivals')).tap()
        await byName(peer).waitFor()
        assert.equal(await directory.count(),0)
        stage='updated'
        await room.getByRole('button',{name:'Zurück'}).tap()
        await page.waitForURL(origin+home)
        await bell(unread).waitFor()
        assert.equal(await directory.count(),0)
      }
    }
    stage='contacts'
    await bell(1).tap()
    await checkDirectory(true)
    await capture(undefined,'requests-from-home')
    assert.equal(calls.filter(item=>item==='chat:seen').length,1)
    assert.deepEqual(errors,[])
    console.log('Inbox',width,'ok; one private acknowledgement after',Math.round(seenAge),'ms')
  } finally { await context.close() }
}
