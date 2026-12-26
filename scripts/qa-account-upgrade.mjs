// Exercise the normal production entry, with all network traffic intercepted.
// Use only the offline preview build. No live credentials, devices or backend.
import { inboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
import assert from 'node:assert/strict'
import { inspectAccountReplay } from './qa-account-duel.mjs'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const [previous, candidate, output, meters = '60'] = process.argv.slice(2)
assert.ok(['50','60','100'].includes(meters), 'Select an active sprint distance')
const distance = Number(meters)
assert(previous && candidate && output, 'Expected 951 dist, candidate dist and screenshot directory')
await mkdir(output, {recursive:true})
const origin = 'http://127.0.0.1:4173'
const sessionKey = 'sb-runnit-preview-auth-token'
function account(n, display_name, elapsed_ms) {
  const id = '10000000-0000-4000-8000-00000000000' + n
  const claims = {sub:id,session_id:'30000000-0000-4000-8000-00000000000'+n}
  const token = 'header.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.fixture'
  return {
    session: { access_token:token, refresh_token:'fixture-'+n, expires_at:Math.floor(Date.now()/1000)+3600,
      user:{id, user_metadata:{display_name}, app_metadata:{provider:'email'}, aud:'authenticated'} },
    run:{id:'20000000-0000-4000-8000-00000000000'+n, user_id:id, created_at:'2026-09-10T12:00:00Z',
      target_distance_m:75, run_state:'finished', elapsed_ms, observed_distance_m:75, steps_count:36,
      motion_permission:'granted', motion_samples:300, motion_gaps:0, interrupted:false, max_speed_mps:8, max_accel_mps2:2},
  }
}
const a = account(1,'AeroPilot',12340), b = account(2,'NeonRush',14560)
// Keep the old win in storage. It must not change the active runner's balance.
const legacyDuel = {id:'40000000-0000-4000-8000-000000000001',status:'completed',target_distance_m:75,
  host_user_id:a.session.user.id,challenger_user_id:'10000000-0000-4000-8000-000000000003',created_at:'2026-09-09T12:00:00Z'}
const legacyResult = {duel_id:legacyDuel.id,user_id:a.session.user.id,time_ms:12500,distance_m:75,
  steps_count:37,created_at:legacyDuel.created_at}
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try {
  const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
  let root = resolve(previous), current = a
  const errors = [], writes = []
  let confirmed = 0
  context.on('page', p => p.on('pageerror', e => errors.push(e.message)))
  await context.routeWebSocket('**/*', socket => socket.close())
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname
    if (root===resolve(candidate) && url.origin==='https://runnit-preview.invalid' &&
        path.startsWith('/rest/v1/') && req.method()!=='OPTIONS' &&
        req.headers()['x-client-info']!=='runnit/sprint-60-v1') {
      errors.push('Missing compatibility header after upgrade')
      return route.abort()
    }
    if (path===inboxRPC) return unavailableInbox(route, root===resolve(candidate) ? current.session : undefined, 'summary', errors)
    if (url.origin === origin && !path.startsWith('/api/')) {
      const file = resolve(root, req.isNavigationRequest() ? 'index.html' : '.'+path)
      if (file.startsWith(root+sep)) return route.fulfill({path:file}).catch(() => route.abort())
    }
    if (url.origin === 'https://runnit-preview.invalid' && path==='/rest/v1/rpc/list_beta_runnit_records' &&
        req.headers().authorization === 'Bearer '+current.session.access_token && req.method()==='POST' &&
        [50,60,100].includes(req.postDataJSON().p_distance_m)) return route.fulfill({json:[]})
    if (url.origin === 'https://runnit-preview.invalid' && req.method() === 'POST' &&
        path === '/rest/v1/rpc/get_duel_results' && current === a &&
        req.headers().authorization === 'Bearer '+a.session.access_token && req.postDataJSON().p_duel_id===legacyDuel.id)
      return route.fulfill({json:[{user_id:a.session.user.id,time_ms:legacyResult.time_ms},
        {user_id:legacyDuel.challenger_user_id,time_ms:13000}]})
    if (url.origin === 'https://runnit-preview.invalid' && req.method() === 'POST' &&
        path === '/rest/v1/ghost_run_sessions' && current === a && root === resolve(candidate) &&
        req.headers().authorization === 'Bearer '+current.session.access_token) {
      writes.push({...req.postDataJSON(),created_at:new Date().toISOString()})
      // An accepted insert followed by a gateway failure must be read back once.
      return writes.length === 1 ? route.fulfill({status:502,json:{message:'gateway'}}) : route.fulfill({status:201,body:''})
    }
    if (url.origin === 'https://runnit-preview.invalid' && req.method() === 'GET' &&
        req.headers().authorization === 'Bearer '+current.session.access_token) {
      if (path === '/rest/v1/duels' && url.searchParams.get('or')?.includes(current.session.user.id))
        return route.fulfill({json:[]})
      if (current===a && path==='/rest/v1/duels' && url.searchParams.get('id')==='in.('+legacyDuel.id+')')
        return route.fulfill({json:[legacyDuel]})
      if (path === '/auth/v1/user') return route.fulfill({json:current.session.user})
      if (path === '/rest/v1/users') return route.fulfill({json:[{id:current.session.user.id,leaderboard_opt_in:false}]})
      if (['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path) &&
          url.searchParams.get('user_id') === 'eq.'+current.session.user.id)
      {
        if (path.endsWith('results')) return route.fulfill({json:current===a?[legacyResult]:[]})
        const id = url.searchParams.get('id')
        const rows = [...writes.toReversed(),current.run].filter(row=>row.user_id === current.session.user.id)
        if (id) confirmed++
        return route.fulfill({json:id ? rows.filter(row=>'eq.'+row.id === id) : rows})
      }
    }
    errors.push(req.method()+' '+path)
    return route.abort()
  })
  let page = await context.newPage()
  await page.goto(origin)
  async function switchSession(next) {
    current = next
    await page.evaluate(([key, session]) => localStorage.setItem(key,JSON.stringify(session)), [sessionKey,next.session])
  }
  await switchSession(a)
  await page.evaluate(() => localStorage.setItem('runnit:sfx-volume','0.37'))
  const capture = async name => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, name)
    await page.screenshot({path:resolve(output,name+'.png'), animations:'disabled',timeout:20000})
  }
  async function inspectSettings(width) {
    const trigger=page.getByRole('button',{name:'Kontoeinstellungen öffnen'})
    await trigger.press('Enter')
    const dialog=page.locator('dialog.rp-modal-backdrop')
    const settings=dialog.locator('.rp-modal')
    await settings.waitFor()
    assert.ok(await dialog.evaluate(el=>el.matches(':modal') && el.getAttribute('aria-labelledby')==='rp-modal-title'))
    await page.getByRole('dialog',{name:/Konto & Einstellungen/i}).waitFor()
    const close=settings.getByRole('button',{name:'Dialog schließen'})
    assert.ok(await close.evaluate(el=>el===document.activeElement),'Close should receive initial focus')
    const privacyEntry=settings.getByRole('button',{name:/Ranglisten-Datenschutz/i})
    assert.ok(await privacyEntry.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.top>=0 && r.bottom<=innerHeight && [r.top+5,r.bottom-5].every(y=>
        el.contains(document.elementFromPoint(r.left+r.width/2,y)))
    }),'Privacy entry hidden before scrolling at '+width)
    await capture('account-dialog-'+width)
    await page.keyboard.press('Tab')
    assert.ok(await privacyEntry.evaluate(el=>el===document.activeElement))
    await page.keyboard.press('Shift+Tab')
    if(width===390){
      await page.keyboard.press('Shift+Tab')
      assert.ok(await dialog.evaluate(el=>el.contains(document.activeElement)),'Focus escaped the modal')
      await page.keyboard.press('Tab')
      assert.ok(await close.evaluate(el=>el===document.activeElement),'Tab should cycle back to the close button')
      await privacyEntry.click()
      const privacy=page.getByRole('dialog',{name:/Privatsphäre/i})
      await privacy.waitFor()
      await page.waitForFunction(()=>document.querySelector('dialog input[type=checkbox]:enabled'))
      assert.equal(await privacy.getByRole('checkbox').isChecked(),false)
      await page.keyboard.press('Escape')
    }else{
      await settings.getByRole('button',{name:'Passwort ändern'}).click()
      const save=settings.getByRole('button',{name:'Passwort speichern'})
      await save.scrollIntoViewIfNeeded()
      const cancel=settings.getByRole('button',{name:'Abbrechen'})
      for(const action of [save,cancel]){
        assert.ok(await action.evaluate(el=>{
          const r=el.getBoundingClientRect()
          return el.scrollWidth<=el.clientWidth+1 && [r.left+4,r.right-4].every(x=>
            el.contains(document.elementFromPoint(x,r.y+r.height/2)))
        }),'Password action clipped or covered')
      }
      await capture('account-password-'+width)
      await cancel.click()
      await close.click()
    }
    await dialog.waitFor({state:'hidden'})
    assert.ok(await trigger.evaluate(el=>el===document.activeElement),'Focus should return to account settings')
  }
  async function noRetiredSprint(){
    const root=await page.locator('#root').textContent()
    assert.doesNotMatch(root,/75\s*m\b|Archiv/i)
    // An active, sensor-timed run can coincidentally have the same finish.
    if(!writes.length)assert.doesNotMatch(root,/(?:12[,.](?:34|50)|14[,.]56)\s*s/i)
    assert.equal(await page.locator('a[href*="distance=75"]').count(),0)
  }
  async function emptyProfile(){
    await page.locator('.st-records.st-first-time[href="/races?mode=solo&distance=60"]').waitFor()
    assert.equal(await page.locator('.st-last').count(),0)
    await noRetiredSprint()
  }
  async function inspectAccount() {
    const back=page.locator('.rp-hub-topbar a')
    assert.equal(await back.getAttribute('href'),'/profile')
    assert.match(await page.locator('.rp-hub-heading').innerText(),/^Konto$/i)
    await page.locator('.rp-hub-hero svg[aria-label="Persönlicher Runner"]').waitFor()
    const active=page.locator('.aero-base a[aria-current=page]')
    assert.equal(await active.getAttribute('href'),'/profile')
    assert.equal(await page.locator('.aero-base a[aria-label=Home]').getAttribute('href'),'/home')
    const cdp=await context.newCDPSession(page)
    try {
      for(const [width,height,top,bottom,side] of [[320,568,0,0,0],[390,844,47,34,0],[440,956,62,34,0],[844,390,0,21,47]]){
        await page.setViewportSize({width,height})
        await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,bottom,left:side,right:side}})
        await page.evaluate(()=>window.scrollTo(0,0))
        await capture('profile-'+width)
        const blocked=await page.locator('.rp-hub-top-action,.aero-base a').evaluateAll((controls,{top,bottom,side})=>
          controls.filter(el=>{
            const r=el.getBoundingClientRect()
            return r.top<top || r.bottom>innerHeight-bottom || r.left<side || r.right>innerWidth-side ||
              !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
          }).map(el=>el.getAttribute('aria-label')),{top,bottom,side})
        assert.deepEqual(blocked,[],'Account controls outside safe area or covered at '+width)
        if(width===320 || width===390)await inspectSettings(width)
      }
    } finally {
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{}})
      await cdp.detach()
      await page.setViewportSize({width:390,height:844})
    }
    const tab=page.getByRole('tab',{selected:true})
    await tab.focus()
    for(const [key,id] of [['ArrowRight','style'],['ArrowRight','dna'],['End','badges'],['ArrowLeft','training'],['Home','identity']]){
      await page.keyboard.press(key)
      assert.equal(await tab.evaluate(el=>el===document.activeElement && el.id),'rp-hub-tab-'+id)
      assert.equal(await page.getByRole('tabpanel').getAttribute('aria-labelledby'),'rp-hub-tab-'+id)
    }
    assert.equal(await page.locator('.profile-recent-sprint').count(),0)
    await noRetiredSprint()
    await back.click()
    await page.waitForURL(origin+'/profile')
    await emptyProfile()
    assert.equal(await active.getAttribute('href'),'/profile')
  }
  for(const phase of ['951','upgrade','restart','switch','return']) {
    if (phase === 'switch' || phase === 'return') await switchSession(phase === 'switch' ? b : a)
    await page.close()
    if (phase === 'upgrade') root = resolve(candidate)
    page = await context.newPage()
    page.setDefaultTimeout(5000)
    await page.goto(origin+'/home')
    const name = current.session.user.user_metadata.display_name
    await page.locator('h1').filter({hasText:name}).first().waitFor()
    await page.locator('[aria-busy=false]').first().waitFor()
    if (phase === 'upgrade' || phase === 'switch') {
      const tutorial = page.getByRole('dialog',{name:'Tutorial'})
      await tutorial.waitFor()
      if (phase === 'upgrade') await capture('welcome')
      await tutorial.getByRole('button',{name:'Tutorial überspringen'}).click()
      await tutorial.waitFor({state:'hidden'})
    }
    if (phase === 'restart' || phase === 'return')
      assert.equal(await page.getByRole('dialog',{name:'Tutorial'}).count(),0)
    await capture(phase+'-home')
    if (phase === 'upgrade') {
      await page.locator('.sr-welcome progress').waitFor()
      assert.equal(await page.locator('.sr-dna small').count(),0,'Archive win shown for a current sprint')
      await page.getByRole('button',{name:'60 Meter',exact:true}).click()
      await page.locator('.sr-action a[href*="distance=60"]').waitFor()
      await page.locator('.aero-dock a[href="/profile"]').click()
      await page.locator('.st-identity h1').filter({hasText:name}).waitFor()
      await emptyProfile()
      await capture('street-profile')
      await page.getByRole('link',{name:'Konto & Datenschutz'}).click()
      await page.locator('.rp-hub-name').filter({hasText:name}).waitFor()
      await page.locator('.rp-hub-hero svg[aria-label="Persönlicher Runner"]').waitFor()
      await noRetiredSprint()
      await capture('profile')
      await inspectAccount()
    }
    const [response]=await Promise.all([
      page.waitForResponse(r=>r.ok() && new URL(r.url()).pathname==='/rest/v1/ghost_run_sessions' &&
        new URL(r.url()).searchParams.get('user_id')==='eq.'+current.session.user.id),
      page.goto(origin+'/ghost-run')
    ])
    // Prove the account still receives its original row, even when the new
    // screen has no active runs and therefore no history element to wait for.
    const raw=await response.json()
    assert.deepEqual(raw.map(run=>[run.target_distance_m,run.elapsed_ms]),[[75,current.run.elapsed_ms]])
    const rows = page.locator('.runnit-ghost-metric').filter({hasText:/75 M/i})
    if(phase==='951'){
      await rows.first().waitFor()
      assert.equal(await rows.count(),1)
      assert.ok((await rows.innerText()).includes((current.run.elapsed_ms/1000).toFixed(2)))
    }else{
      await page.locator('.runnit-ghost-targets button').first().waitFor()
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
      assert.equal(await rows.count(),0)
      await noRetiredSprint()
      assert.deepEqual(await page.locator('.runnit-ghost-targets button').evaluateAll(nodes=>nodes.map(el=>parseInt(el.textContent))),[50,60,100])
    }
    await capture(phase+'-sprint')
    assert.equal(await page.evaluate(()=>localStorage.getItem('runnit:sfx-volume')),'0.37')
    assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).user.id,sessionKey),current.session.user.id)
    assert.deepEqual(errors,[])
    console.log(phase,'ok')
  }
  async function raceMenu(mode) {
    await page.getByLabel('Rennmodus',{exact:true}).selectOption(mode)
    await page.locator('.sr-action .aero-cta').click()
    await page.locator('.sr-race-hero[data-mode='+mode+']').waitFor()
    return page.locator('.sr-race-setup a.aero-cta')
  }
  async function finishShots(name){
    for (const [width,height] of [[320,568],[390,844]]) {
      await page.setViewportSize({width,height})
      await page.evaluate(async()=>{
        await document.fonts.ready
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
      })
      await capture(name+'-'+width)
    }
  }
  async function download(link){
    const [file]=await Promise.all([page.waitForEvent('download'),link.click()])
    assert.equal(await file.failure(),null)
    return {name:file.suggestedFilename(),bytes:await readFile(await file.path())}
  }
  async function inspectFinish(mode,row){
    const result=page.locator('[data-sprint=finished] .st-result')
    await result.waitFor()
    const ms=row.elapsed_ms
    const solo=writes[0].elapsed_ms
    const difference=mode==='ghost'?ms-solo:0
    const precise=mode==='solo' ? ms%10!==0 : difference!==0 && (Math.abs(difference)<10 ||
      Math.abs(Math.round(ms/10)-Math.round(solo/10))!==Math.round(Math.abs(difference)/10))
    const clock=value=>(precise
      ? (value/1000).toFixed(3) : (Math.round(value/10)/100).toFixed(2)).replace('.',',')+' s'
    const verdict=mode==='solo'?'Im Ziel':difference<0?'Sieg!':difference>0?'Niederlage':'Gleichstand'
    const badge=page.locator('[data-sprint=finished] .runnit-ghost-top .runnit-ghost-beta')
    assert.ok(await badge.isVisible())
    assert.equal(await badge.innerText(),mode.toUpperCase())
    assert.ok((await result.locator('header > small').innerText()).toLowerCase().includes(meters+' m · training'))
    assert.equal(await result.locator('.st-verdict h2').textContent(),verdict)
    assert.equal(await result.locator('.st-verdict b').textContent(),clock(ms))
    const splits=result.locator('.st-race-pair .st-split')
    assert.equal(await splits.count(),mode==='ghost'?2:0)
    if(mode==='ghost'){
      assert.deepEqual(await splits.locator('b').allTextContents(),[clock(ms),clock(solo)])
      assert.match(await splits.first().textContent(),/Du/)
      assert.match(await splits.last().textContent(),/Ghost/)
      const delta=Math.abs(difference)
      const gap=delta<10?delta+' ms':clock(delta)
      assert.equal(await result.locator('.st-gap').textContent(),delta===0?'Auf die Millisekunde gleich':
        gap+(difference<0?' Vorsprung':' Rückstand'))
    }
    assert.equal(await result.locator('.st-metrics').getAttribute('href'),'/dna?distance='+meters)
    if(distance===60){
      assert.ok(row.motion_samples>=2 && row.motion_gaps>0)
      assert.doesNotMatch(await result.locator('.st-metrics').textContent(),/Schritte/)
      const details=page.locator('.account-fixes')
      assert.match(await details.locator('summary').innerText(),/Schrittzählung unvollständig/)
      await details.locator('summary').click()
      assert.match(await details.innerText(),/Schritte? erfasst .*Messlücke/)
      await details.locator('summary').click()
    }
    await finishShots(mode+'-finish')
    // Inspect the three text draws made to the exported square canvas, not
    // just the screen reader description. Forward each call to the renderer.
    await page.evaluate(()=>{window.qaCardLabels=[]})
    await result.getByRole('button',{name:/Karte teilen/i}).click()
    const dialog=page.getByRole('dialog',{name:/Zeitkarte/i})
    const image=dialog.locator('img')
    await image.waitFor()
    assert.deepEqual(await page.evaluate(()=>window.qaCardLabels),[
      mode.toUpperCase()+'  /  '+meters+' M',clock(ms),'Persönliche Laufzeit  ·  Training  ·  ungeprüft'
    ])
    const alt=await image.getAttribute('alt')
    assert.ok(alt.includes(clock(ms))&&alt.toLowerCase().includes(meters+' m'))
    assert.match(alt,/Training, ungeprüft/)
    assert.ok(alt.toLowerCase().includes(mode))
    assert.doesNotMatch(alt,/AeroPilot|NeonRush|latitude|longitude|https?:/i)
    assert.deepEqual(await image.evaluate(async img=>{
      await img.decode()
      return [img.naturalWidth,img.naturalHeight]
    }),[1080,1080])
    const link=dialog.locator('a[download]')
    await dialog.getByRole('button',{name:/^Teilen$/i}).waitFor()
    assert.equal(await link.getAttribute('href'),await image.getAttribute('src'))
    await finishShots(mode+'-card')
    const png=await download(link)
    assert.match(png.name,/\.png$/i)
    assert.equal(png.bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
    assert.deepEqual([png.bytes.readUInt32BE(16),png.bytes.readUInt32BE(20)],[1080,1080])
    await dialog.getByRole('button',{name:/Zeitkarte schließen/i}).click()
    await dialog.waitFor({state:'hidden'})
    assert.equal(await page.evaluate(()=>window.shareCalls),0)

    const report=await download(page.getByRole('button',{name:/Diagnose exportieren/i}))
    assert.equal(report.name,'runnit-ghost-run-'+meters+'m.json')
    const diagnostic=JSON.parse(report.bytes.toString('utf8'))
    assert.equal(diagnostic.schema,'runnit-ghost-diagnostic-v1')
    assert.equal(diagnostic.raw_location_included,false)
    assert.equal(diagnostic.run_state,'finished')
    assert.equal(diagnostic.elapsed_ms,ms)
    assert.equal(diagnostic.target_distance_m,distance)
    assert.ok(diagnostic.gps.some(sample=>sample.decision==='accepted'))
    assert.doesNotMatch(JSON.stringify(diagnostic),/latitude|longitude|user_id|AeroPilot/i)
    if(mode==='solo')return clock(ms)
  }
  await page.goto(origin+'/home')
  await page.locator('.sr-home[aria-busy=false]').waitFor()
  for (const [width,height] of [[320,568],[440,956],[568,320],[390,844]]) {
    await page.setViewportSize({width,height})
    await page.getByRole('button',{name:meters+' Meter',exact:true}).click()
    const [headerBottom,pickerTop] = await page.evaluate(()=>[
      document.querySelector('.sr-greeting').getBoundingClientRect().bottom,
      document.querySelector('.sr-sprint').getBoundingClientRect().top
    ])
    assert.ok(headerBottom<=pickerTop+1,'Home header overlaps sprint selection at '+width)
    await capture('home-'+width)
    const fallback=await raceMenu('ghost')
    assert.equal(await fallback.getAttribute('href'),'/ghost-run?mode=solo&distance='+meters)
    await page.getByText('Zum Solo-Lauf').waitFor()
    await capture('ghost-'+width)
    await page.getByRole('link',{name:'Zur Startseite'}).click()
    await page.locator('.sr-home[aria-busy=false]').waitFor()
  }
  await page.evaluate(() => {
    // Offer native file sharing without ever opening the system share sheet.
    window.shareCalls=0
    const draw=CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText=function(...args){
      if(this.canvas.width===1080 && this.canvas.height===1080)window.qaCardLabels?.push(args[0])
      return draw.apply(this,args)
    }
    Object.defineProperties(navigator,{
      canShare:{value:({files})=>files?.length===1&&files[0].type==='image/png'},
      share:{value:async()=>{window.shareCalls++}}
    })
    const fix = () => ({timestamp:Date.now(),coords:{latitude:10+(window.meters||0)/111195, longitude:0,accuracy:3,
      altitude:null,altitudeAccuracy:null,heading:null,speed:null}})
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(callback){setTimeout(()=>callback(fix()),0)},
      watchPosition(callback){return setInterval(()=>callback(fix()),500)},
      clearWatch(id){clearInterval(id)}
    }})
  })
  for (const mode of ['solo','ghost']) {
    await page.evaluate(()=>{window.meters=0})
    await page.getByRole('button',{name:meters+' Meter',exact:true}).click()
    const start=await raceMenu(mode)
    assert.equal(await start.getAttribute('href'),'/ghost-run?mode='+mode+'&distance='+meters)
    await start.click()
    if (mode === 'ghost') await page.getByText(/Dein schnellster Ghost/).waitFor()
    await page.getByRole('button',{name:/Sensoren freigeben/i}).click()
    await page.getByRole('button',{name:new RegExp(mode+' starten','i')}).click({timeout:11000})
    await page.locator('[data-sprint=countdown]').waitFor()
    await capture(mode+'-countdown')
    await page.locator('[data-sprint=running]').waitFor({timeout:15000})
    for (let m=3; m<=distance+18; m+=3) {
      await page.waitForTimeout(500)
      await page.evaluate(m=>{window.meters=m},m)
      // Isolated samples with an intentional gap. Keep the 50 and 100 m
      // controls without motion input to cover the missing-sensor case.
      if(distance===60 && (m===6||m===12))await page.evaluate(()=>{
        const motion=new Event('devicemotion')
        Object.defineProperty(motion,'acceleration',{value:{x:1,y:2,z:3}})
        window.dispatchEvent(motion)
      })
      if (m===30) await capture(mode+'-live')
      if (await page.locator('[data-sprint=finished]').count()) break
    }
    await page.getByText(/Messzusammenfassung privat im Konto gespeichert.*Keine Ranglistenwertung/).waitFor()
    await page.getByRole('button',{name:'Replay starten'}).waitFor()
    await capture(mode+'-finish')
    const row = writes.at(-1)
    assert.equal(row.user_id,a.session.user.id)
    assert.equal(row.target_distance_m,distance)
    assert.equal(row.run_state,'finished')
    assert.ok(row.elapsed_ms>0)
    assert.doesNotMatch(JSON.stringify(row),/latitude|longitude|gps_trace/)
    assert.equal(confirmed,1)
    const saved=writes.length
    assert.equal(saved,mode==='solo'?1:2)
    const soloTime=await inspectFinish(mode,row)
    assert.equal(writes.length,saved,'Preview and export must not resubmit the run')
    await inspectAccountReplay(page,row.elapsed_ms,distance,name=>capture(mode+'-'+name),false,undefined,undefined,soloTime)
    assert.equal(writes.length,saved,'Playback must not resubmit a training run')
    assert.equal(confirmed,1)
    assert.deepEqual(errors,[])
    const profile=page.locator('.runnit-ghost-finish a[href="/profile"]')
    await profile.waitFor()
    const again=page.getByRole('button',{name:/^Nochmal$/i})
    await again.waitFor()
    if(mode==='solo')await profile.click()
    else {
      await again.click()
      await page.locator('[data-sprint=idle]').waitFor()
      await page.getByRole('button',{name:/Sensoren freigeben/i}).waitFor()
      assert.equal(await page.locator('.sprint-mode [aria-pressed=true]').textContent(),'Ghost')
      assert.equal(parseInt(await page.locator('.runnit-ghost-targets [aria-pressed=true]').textContent()),distance)
      assert.equal(await page.locator('.st-result,section.account-replay').count(),0)
      assert.equal(writes.length,saved)
      await page.getByRole('link',{name:'Zur Startseite'}).click()
      await page.locator('.sr-home[aria-busy=false]').waitFor()
      await page.locator('.sr-portrait[href="/profile"]').click()
    }
    await page.locator('.st-identity h1').filter({hasText:'AeroPilot'}).waitFor()
    await page.locator('.st-last a').first().filter({hasText:meters+' m'}).waitFor()
    const precise=mode==='ghost' && Math.abs(writes[0].elapsed_ms-row.elapsed_ms)%10!==0
    const profileTime=ms=>(precise?(ms/1000).toFixed(3):(Math.round(ms/10)/100).toFixed(2)).replace('.',',')+' s'
    assert.equal(await page.locator('.st-last a strong').first().textContent(),profileTime(row.elapsed_ms))
    const recordCard=page.locator('.st-records')
    assert.equal(await recordCard.getAttribute('href'),'/dna?distance='+meters+'&tab=form')
    assert.equal(await recordCard.locator('dt').first().textContent(),'Bestzeit · '+meters+' m')
    assert.equal(await recordCard.locator('dl>div').filter({hasText:'1v1-Siege'}).locator('dd').textContent(),'Offen')
    const best=Math.min(...writes.map(run=>run.elapsed_ms))
    assert.equal(await recordCard.locator('dd').first().textContent(),profileTime(best))
    if(mode==='ghost'){
      assert.equal(await page.locator('.st-last a strong').nth(1).textContent(),profileTime(writes[0].elapsed_ms))
      await page.locator('.st-form').filter({hasText:'Form · '+meters+' m'}).waitFor()
      assert.equal(await page.locator('.st-form').getAttribute('href'),'/dna?distance='+meters+'&tab=form')
    }
    assert.equal(await page.locator('.st-last a').count(),writes.length)
    await noRetiredSprint()
    await capture(mode+'-profile')
    await page.locator('.st-sign a[aria-label=Home]').click()
    await page.locator('.sr-home[aria-busy=false]').waitFor()
    console.log(mode,'ok')
  }
  assert.equal(writes.length,2)
  assert.equal(new Set(writes.map(r=>r.id)).size,2)
  await page.goto(origin+'/dna?distance='+meters)
  await page.locator('.soc-records').filter({hasText:meters+' m'}).waitFor()
  assert.deepEqual(await page.getByRole('group',{name:'Sprintdistanz'}).locator('button').allTextContents(),['50 m','60 m','100 m'])
  await capture('dna')
  const profileTab = name=>page.getByRole('group',{name:'Profilansicht'}).getByRole('button',{name,exact:true}).click()
  await profileTab('Form')
  await page.locator('.soc-review').waitFor()
  assert.equal(await page.locator('.soc-power dl>div').filter({hasText:'Duellsiege'}).locator('dd').textContent(),'Offen')
  await capture('form')
  await profileTab('Verlauf')
  await page.locator('.soc-best a[href="/stats?distance='+meters+'"]').waitFor()
  assert.deepEqual(await page.locator('.soc-best dt').allTextContents(),['50 m','60 m','100 m'])
  assert.deepEqual(await page.locator('.soc-recent .soc-line b').allTextContents(),Array(2).fill('Training · '+meters+' m'))
  await noRetiredSprint()
  await capture('history')
  await profileTab('Belohnungen')
  const pin = page.getByRole('button',{name:'GHOST RUNNER im Profil'})
  await pin.click()
  assert.equal(await pin.getAttribute('aria-pressed'),'true')
  await capture('medals')
  await page.goto(origin+'/profile')
  await page.locator('.st-award').filter({hasText:'GHOST RUNNER'}).waitFor()
  await switchSession(b)
  await page.goto(origin+'/profile')
  await page.locator('.st-entry progress').waitFor()
  assert.equal(await page.locator('.st-award').filter({hasText:'GHOST RUNNER'}).count(),0)
  await page.goto(origin+'/ghost-run?mode=ghost&distance='+meters)
  await page.getByText('Noch kein Ghost für '+meters+' m').waitFor()
  assert.equal(await page.locator('section.account-replay').count(),0)
  assert.deepEqual(errors,[])
} finally { await browser.close() }
