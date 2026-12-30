import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const target = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173')
assert.equal(target.protocol, 'http:')
assert.equal(target.hostname, '127.0.0.1')
assert.equal(target.href, target.origin + '/')

const playwright = await import(process.env.STREET_QA_PLAYWRIGHT ?? 'playwright')
const sprintDistance=Number(process.env.STREET_QA_DISTANCE||60)
assert.ok([50,60,100].includes(sprintDistance))
const recoverFinish=process.env.STREET_QA_SAVE_EXIT==='recover'
const retireSession = process.env.STREET_QA_SAVE_EXIT === 'retire'
const leaveFinish = retireSession || process.env.STREET_QA_SAVE_EXIT === '1'
const personalGhost=process.env.STREET_QA_PERSONAL_GHOST==='1'
const winGhost = process.env.STREET_QA_WIN_GHOST === '1'
const abortGhost = process.env.STREET_QA_ABORT_GHOST === '1'
const engine = process.env.STREET_QA_ENGINE ?? 'chromium'
assert.ok(['chromium', 'webkit'].includes(engine))
const output = process.env.STREET_QA_OUTPUT ?? await mkdtemp(join(tmpdir(), 'street-qa-browser-'))
await mkdir(output, { recursive: true })
const browser = await playwright[engine].launch({
  executablePath: process.env.STREET_QA_BROWSER,
  args: engine === 'chromium' ? ['--enable-unsafe-swiftshader'] : [],
})
const ports = process.env.STREET_QA_SMOKE === '0' ? [] : [
  [320, 568], [375, 667], [375, 812], [390, 844], [393, 852],
  [402, 874], [414, 896], [430, 932], [440, 956],
]
const requiredPaths = ['/', '/races', '/routes', '/rivals', '/runner', '/intro',
  '/coach', '/leaderboard', '/stats', '/profile', '/map', '/ghost-run']
const errors = []
const external = new Set()

async function context(width, height) {
  const instance = await browser.newContext({
    baseURL: target.origin,
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    timezoneId: 'UTC',
  })
  instance.setDefaultTimeout(5000)
  await instance.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin === target.origin || ['data:', 'blob:'].includes(url.protocol)) return route.continue()
    external.add(url.origin)
    return route.abort('blockedbyclient')
  })
  instance.on('page', page => {
    page.on('pageerror', error => errors.push(page.url() + ': ' + error.message))
  })
  return instance
}

async function register(page, name) {
  const response = await page.goto('/login?register=1')
  assert.equal(response.status(), 200)
  const form = page.locator('form').first()
  await form.locator('input:not([type=password]):visible').first().fill(name)
  await form.locator('input[type=password]:visible').fill('Synthetic-Test-Only')
  const complete = page.waitForResponse(response => response.url().endsWith('/api/street') &&
    response.request().postDataJSON()?.action === 'register')
  await form.getByRole('button', { name: 'Konto erstellen' }).click()
  const registered = await complete
  assert.equal(registered.status(), 200)
  await page.getByRole('dialog', { name: 'Tutorial' }).waitFor()
  const identity = await page.evaluate(async () => {
    const response = await fetch('/api/street', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-runner': 'guest' },
      body: JSON.stringify({ action: 'session', data: {} }),
    })
    return response.json()
  })
  assert.equal(identity.name, name)
  assert.ok(identity.id)
  return identity
}

async function tutorial(page) {
  const dialog = page.getByRole('dialog', { name: 'Tutorial' })
  await dialog.getByRole('button', { name: 'Zak', exact: true }).click()
  assert.equal(await dialog.getByRole('button', { name: 'Zak', exact: true }).getAttribute('aria-pressed'), 'true')
  await dialog.getByRole('button', { name: 'Los geht’s' }).click()
  await dialog.getByRole('heading', { name: 'Sprint', exact: true }).waitFor()
  assert.equal(new URL(page.url()).pathname, '/races')
  await dialog.getByRole('button', { name: 'Zurück', exact: true }).click()
  await dialog.getByRole('heading', { name: 'Willkommen', exact: true }).waitFor()
  await dialog.getByRole('button', { name: 'Tutorial überspringen' }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.reload()
  await page.locator('.sr-home').waitFor()
  assert.equal(await dialog.count(), 0)
}

async function avatar(first, second) {
  await first.goto('/runner')
  await first.getByRole('button', { name: 'Singlet', exact: true }).click()
  await first.getByRole('button', { name: 'Look speichern' }).click()
  await first.getByText('Auf diesem Gerät gespeichert.', { exact: true }).waitFor()
  await first.reload()
  const selected = first.getByRole('button', { name: 'Singlet', exact: true })
  await selected.waitFor()
  assert.equal(await selected.getAttribute('aria-pressed'), 'true')
  await second.goto('/runner')
  await first.getByRole('button',{name:'Privates Outfit im Testkonto'}).click()
  await first.getByRole('button',{name:'Look sichern'}).click()
  await first.getByText('Privat im Testkonto gesichert.').waitFor()
  await first.getByRole('button',{name:'Sicherung schließen'}).click()
  await first.getByRole('button',{name:'Team Shirt'}).click()
  await first.getByRole('button',{name:'Privates Outfit im Testkonto'}).click()
  await first.getByRole('button',{name:'Vorschau laden'}).click()
  await first.getByText(/Vorschau aus dem Konto geladen/).waitFor()
  assert.equal(await selected.getAttribute('aria-pressed'),'true')
  await second.getByRole('button',{name:'Privates Outfit im Testkonto'}).click()
  await second.getByRole('button',{name:'Vorschau laden'}).click()
  await second.getByText('Noch kein Look im Testkonto.').waitFor()
  await first.screenshot({path:join(output,'outfit-preview.png'),fullPage:true})
  const separate = second.getByRole('button', { name: 'Singlet', exact: true })
  await separate.waitFor()
  assert.equal(await separate.getAttribute('aria-pressed'), 'false')
}

async function intro(page) {
  await page.goto('/intro')
  await page.getByRole('button', { name: /Start your (run|game)/i }).click()
  await page.waitForURL(target.origin + '/')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  try {
    await page.goto('/intro')
    await page.getByRole('button', { name: 'Überspringen' }).click()
    await page.waitForURL(target.origin + '/')
  } finally {
    await page.emulateMedia({ reducedMotion: 'reduce' })
  }
}

async function sprintEntries(page) {
  await page.goto('/races')
  const distancePicker = page.getByRole('group', { name: 'Sprintdistanz' })
  await distancePicker.waitFor()
  const modePicker = page.getByRole('group', { name: 'Rennmodus' })
  assert.deepEqual(await distancePicker.getByRole('button').allTextContents(), ['50 m', '60 m', '100 m'])
  for (const distance of [50, 60, 100]) {
    await distancePicker.getByRole('button', { name: distance + ' m', exact: true }).click()
    for (const [label, mode] of [['Solo', 'solo'], ['Ghost', 'ghost'], ['1v1', 'live']]) {
      await modePicker.getByRole('button', { name: label, exact: true }).click()
      // These are fresh accounts without a local ghost trace.
      const action = mode === 'live' ? 'Zur Duellkarte' : mode === 'ghost' ? 'Solo für Ghost starten' : 'Solo starten'
      const link = page.getByRole('link', { name: action, exact: true })
      if (mode === 'ghost') await page.getByText('Speichere zuerst einen Solo-Lauf als Ghost.').waitFor()
      assert.equal(await link.getAttribute('href'), mode === 'live' ?
        '/map?distance=' + distance : '/ghost-run?mode=solo&distance=' + distance)
    }
  }
}

async function inspectSprintFinish(page,label){
  const view=page.viewportSize()
  for(const [width,height] of [[320,504],[375,667],[390,844],[440,956],[568,320]]){
    await page.setViewportSize({width,height})
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(120)
    const metrics=await page.evaluate(()=>{
      const box=s=>document.querySelector(s)?.getBoundingClientRect()
      const photo=box('.st-result header'),score=box('.st-verdict')
      const back=box('.runnit-ghost-back'),cta=box('.st-duo')
      return {x:photo.x,y:photo.y,w:photo.width,h:photo.height,score:score.y,buttons:cta.bottom,
        overflow:document.documentElement.scrollWidth>innerWidth,
        back:document.elementFromPoint(back.x+20,back.y+20)?.closest('.runnit-ghost-back')!==null,
        text:document.querySelector('.st-verdict').scrollWidth<=score.width+1}
    })
    console.log(JSON.stringify({label,width,...metrics}))
    assert.equal(metrics.overflow,false)
    assert.ok(metrics.back&&metrics.text)
    assert.ok(metrics.buttons<=height)
    if(height>width)assert.deepEqual([metrics.x,metrics.y,metrics.w],[0,0,width])
    await page.screenshot({path:join(output,label+'-'+width+'.jpg'),quality:92})
  }
  await page.setViewportSize(view)
}

async function syntheticSprint(first, second, shareSolo=false) {
  const blocked=process.env.STREET_QA_LOCK==='blocked'
  if(blocked)await first.addInitScript(()=>Object.defineProperty(navigator,'wakeLock',{
    value:{request:()=>Promise.reject(new DOMException('Denied','NotAllowedError'))}
  }))
  await first.addInitScript(leave => {
    if (location.pathname !== '/ghost-run') return
    if(leave){
      const send=window.fetch
      const wait=new Promise(resolve=>window.releaseWrite=resolve)
      window.reviewRequests=0
      window.fetch=async (url,options)=>{
        const request=typeof options?.body==='string'&&String(url).endsWith('/api/street')?JSON.parse(options.body):null
        if(request?.action==='run.review')window.reviewRequests++
        if(request?.action!=='run.save')return send(url,options)
        window.writeId=request.data.id
        await wait
        try{
          const answer=await send(url,options)
          window.writeStatus=answer.status
          return answer
        }catch(error){window.writeStatus=error.name;throw error}
      }
    }
    window.streetQaLatitude = 10
    window.announcer=[]
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(at,offset,duration){
      if(this.buffer?.duration>12&&this.buffer.duration<13&&offset!==undefined){
        // A clock correction can retire a full countdown before Ready.
        // Count any cue that could have played, even for one audio block.
        const cue={at,offset}
        window.announcer.push(cue)
        const stop=this.stop.bind(this)
        this.stop=when=>{
          const beforeStart=Math.max(this.context.currentTime,when??0)<at
          const result=stop(when)
          if(beforeStart)cue.cancelled=true
          return result
        }
      }
      return start.apply(this,arguments)
    }
    const tone=OscillatorNode.prototype.start
    OscillatorNode.prototype.start=function(at){
      if(this.type==='sawtooth')window.toneAt=at
      return tone.apply(this,arguments)
    }
    // Exercise the file-download path without invoking an operating-system share sheet.
    Object.defineProperty(navigator, 'canShare', { value: () => false })
    const position = () => ({
      coords: { latitude: window.streetQaLatitude, longitude: 0, accuracy: 3,
        altitude: null, altitudeAccuracy: null, heading: null, speed: null },
      timestamp: Date.now(),
    })
    Object.defineProperty(navigator, 'geolocation', { value: {
      getCurrentPosition(callback) {
        setTimeout(() => callback(position()), 0)
      },
      watchPosition(callback) {
        setTimeout(() => callback(position()), 0)
        return setInterval(() => callback(position()), 500)
      },
      clearWatch(id) {
        clearInterval(id)
      },
    } })
  },leaveFinish)
  const solo = '/ghost-run?mode=solo&distance='+sprintDistance
  const ghost = '/ghost-run?mode=ghost&distance='+sprintDistance
  await first.goto(solo)
  await second.goto(ghost)
  await second.getByText('Noch kein Ghost für '+sprintDistance+' m', { exact: false }).waitFor()
  await first.bringToFront()
  async function begin(label) {
    try {
      await first.getByRole('button', { name: /Sensoren freigeben/i }).click()
      await first.getByRole('button', { name: new RegExp(label + ' STARTEN', 'i') }).click({ timeout: 10000 })
      await first.locator('main[data-sprint=countdown]').waitFor()
      await first.screenshot({path:join(output,label+'-countdown.png')})
      await first.locator('main[data-sprint=running]').waitFor({ timeout: 15000 })
      if(engine==='chromium'){
        const {voices,tone}=await first.evaluate(()=>({voices:window.announcer.filter(v=>!v.cancelled),tone:window.toneAt}))
        assert.deepEqual(voices.map(v=>v.offset),[2.6426,3.4322,4.1135])
        assert.equal(voices[2].at,tone)
      }
    } catch (error) {
      const state = await first.locator('main[data-sprint]').getAttribute('data-sprint')
      const notices = await first.getByRole('status').allTextContents()
      throw Error(label + ' stopped in ' + state + ': ' + notices.join(' | '), { cause: error })
    }
  }
  const writes=[]
  let reviews=0
  if(recoverFinish)await first.route('**/api/street',async route=>{
    const {action,data}=route.request().postDataJSON()
    if(action==='run.save'){
      writes.push(data)
      if(writes.length===1){
        // Commit locally but lose the acknowledgement on the way back.
        const reply=await route.fetch()
        assert.equal((await reply.json()).complete,true)
        return route.fulfill({status:503,json:{error:'QA response lost'}})
      }
    }
    if(action==='run.review'&&++reviews===1)return route.fulfill({status:503,json:{error:'QA read failed'}})
    return route.fallback()
  })
  const attachments=[]
  if(personalGhost)first.on('request',req=>{
    if(req.url()!==target.origin+'/api/street'||req.method()!=='POST')return
    const {action,data}=req.postDataJSON()
    if(action==='run.save')attachments.push(data)
  })
  await begin('Solo')
  if(blocked){
    const status=first.locator('.runnit-ghost-running .runnit-ghost-small')
    await first.screenshot({path:join(output,'blocked.png')})
    assert.match(await status.innerText(),/Bildschirm bitte anlassen/)
    assert.doesNotMatch(await status.innerText(),/iOS|Android|Energiespar/)
    await first.getByRole('button',{name:/^Lauf abbrechen$/i}).click()
    await first.getByRole('heading',{name:'LAUF ABGEBROCHEN',exact:true}).waitFor()
    return
  }
  for (let meters = 3; meters <= sprintDistance+18; meters += 3) {
    await delay(500)
    await first.evaluate(latitude => { window.streetQaLatitude = latitude }, 10 + meters / 111195)
    if (await first.locator('main[data-sprint=finished]').count()) break
  }
  try {
    await first.locator('main[data-sprint=finished] .st-result').waitFor()
    await first.getByText('Im Ziel', { exact: true }).waitFor()
  } catch (error) {
    await first.screenshot({ path: join(output, 'synthetic-solo-failure.png') })
    throw Error('Solo finish missing. ' + (await first.locator('main').innerText()).slice(0, 1200), { cause: error })
  }
  await first.getByText('Messzusammenfassung privat im Konto gespeichert.', { exact: false }).waitFor()
  if(process.env.STREET_QA_FINISH==='1')await inspectSprintFinish(first,'solo')
  if(shareSolo)return // Targeted Crew QA needs one saved sprint as the sharing source.
  await first.screenshot({ path: join(output, 'synthetic-solo-finish.png') })
  if(recoverFinish){
    await first.locator('.st-result [role=status]').filter({hasText:'Verlauf'}).first().waitFor()
    await first.screenshot({path:join(output,'recover.jpg')})
    const retry=first.getByRole('button',{name:'Verlauf erneut speichern'})
    await retry.click()
    const reload=first.getByRole('button',{name:'Vergleich erneut laden'})
    await reload.waitFor()
    await first.getByText('Verlauf gespeichert. Vergleich fehlt.').waitFor()
    assert.equal(writes.length,2)
    assert.deepEqual(writes[0],writes[1])
    await first.screenshot({path:join(output,'review.jpg')})
    await reload.click()
    await first.getByText('Erste Zeit über '+sprintDistance+' m').waitFor()
    await first.screenshot({path:join(output,'confirmed.jpg')})
    assert.equal(writes.length,2)
    assert.equal(reviews,2)
    await first.goto('/stats')
    const row=first.locator('[data-run="'+writes[0].id+'"]')
    await row.first().waitFor()
    assert.equal(await row.count(),1)
    console.log({writes:writes.length,reviews,recorded:await row.count()})
    return
  }
  if(leaveFinish){
    await first.waitForFunction(()=>window.writeId)
    await first.getByRole('link',{name:'Nochmal'}).click()
    await first.locator('.st-result').waitFor({state:'detached'})
    if(retireSession){
      // A real session lookup is required. The cross-tab notification alone
      // does not invalidate the runner.
      await first.route('**/api/street',route=>route.request().postDataJSON().action==='session'
        ? route.fulfill({status:200,body:'null',contentType:'application/json'}) : route.fallback())
      await first.evaluate(()=>dispatchEvent(new StorageEvent('storage',{key:'runnit:street:auth-change'})))
      await first.getByRole('heading',{name:'Testsitzung unterbrochen'}).waitFor()
    }
    const id=await first.evaluate(()=>{window.releaseWrite();return window.writeId})
    await first.waitForFunction(()=>window.writeStatus)
    const result=await first.evaluate(()=>[window.writeStatus,window.reviewRequests])
    if(retireSession)await first.unroute('**/api/street')
    await first.goto('/stats')
    await first.locator('.st-ledger .st-row,.st-debut').first().waitFor()
    await first.evaluate(()=>document.fonts.ready)
    await first.waitForTimeout(500)
    await first.screenshot({path:join(output,'archive.png')})
    console.log({result,recorded:await first.locator('[data-run="'+id+'"]').count()})
    assert.deepEqual(result,[retireSession?'AbortError':200,0])
    if(retireSession)assert.equal(await first.locator('[data-run="'+id+'"]').count(),0)
    else await first.locator('[data-run="'+id+'"]').waitFor()
    return
  }
  await first.getByRole('button', { name: 'Replay starten' }).click()
  await first.waitForFunction(() => Number(document.querySelector('[aria-label="Zeit im Replay"]').value) > 0)
  await first.getByRole('button', { name: 'Pause', exact: true }).click()
  const slow = first.getByRole('button',{name:'Zielsprint in Zeitlupe'})
  await slow.click()
  await first.waitForFunction(()=>{
    const input=document.querySelector('[aria-label="Zeit im Replay"]')
    return Number(input.max)-Number(input.value)<=1500 && document.querySelector('[aria-label="Wiedergabetempo"]').textContent==='0,25×'
  })
  await slow.click()
  await first.getByRole('button',{name:'Pause',exact:true}).click()
  await first.screenshot({path:join(output,'slow-finish.png')})
  const share = first.waitForEvent('download', { timeout: 5000 })
  await first.getByRole('button', { name: 'Karte teilen' }).click()
  await first.getByRole('link', {name:'PNG speichern'}).click()
  const card = await share
  assert.equal(card.suggestedFilename(), 'RUNNIT.png')
  await card.saveAs(join(output, 'synthetic-result-card.png'))
  if(winGhost)await first.emulateMedia({reducedMotion:'no-preference'})
  await first.goto(ghost)
  await first.getByText('Dein schnellster Ghost auf diesem Gerät', { exact: false }).waitFor()
  await begin('Ghost')
  await first.screenshot({path:join(output,'Ghost-live.png')})
  if(abortGhost){
    await first.getByRole('button', { name: /^Lauf abbrechen$/i }).click()
    await first.getByRole('heading', { name: 'LAUF ABGEBROCHEN', exact: true }).waitFor()
  }else{
    const stride=winGhost?4.4:2.3
    for(let meters=stride;meters<=sprintDistance+16;meters+=stride){
      await delay(500)
      await first.evaluate(latitude=>{window.streetQaLatitude=latitude},10+meters/111195)
      if(await first.locator('main[data-sprint=finished]').count())break
    }
    await first.getByText(winGhost?'Sieg!':'Niederlage',{exact:true}).waitFor()
    const comparison=first.locator('.st-result .st-lane[data-pair=ghost]')
    await comparison.waitFor()
    assert.equal(await comparison.locator('.st-pair-row').count(),2)
    assert.equal(await comparison.locator('[data-private=true]').count(),0)
    if(winGhost){
      await first.locator('.st-result[data-podium=win]').waitFor()
      await first.getByText('Neue Bestzeit!',{exact:false}).waitFor()
      await first.getByRole('button',{name:'Jubel wiederholen'}).click()
      await first.locator('canvas.sr-confetti[data-event=win]').waitFor()
      await delay(800)
    }else{
      assert.equal(await first.locator('.sr-roar').count(),0)
    }
    await first.getByText('Messzusammenfassung privat im Konto gespeichert.',{exact:false}).waitFor()
    if(engine==='chromium'){
      await first.waitForFunction(offset=>window.announcer.some(line=>line.offset===offset),winGhost?5.1477:6.9856)
    }
    if(personalGhost){
      async function checkIce(panel){
        const lane=panel.locator('.st-lane[data-pair=ghost][data-ice=true]')
        // The compact view can use a baked pose instead of a live canvas.
        const runner=':is(canvas.st-replay-runner[data-live=true],.st-compact-runner:has(img[data-ready=true]))'
        await lane.locator(runner).nth(1).waitFor({timeout:20000})
        assert.ok(await lane.evaluate((el,runner)=>{
          const matrix=el.querySelector('svg filter feColorMatrix')
          const filter=side=>getComputedStyle(el.querySelector('[data-side='+side+'] '+runner)).filter
          const ghost=filter('rival'),own=filter('own')
          return matrix?.parentElement.id && ghost.includes('url(') && ghost.includes('#'+matrix.parentElement.id) &&
            ghost.includes('drop-shadow(') && !own.includes('url(')
        },runner),'Only the personal Ghost should have the ice filter and outline')
      }
      // The new PB must chase the original Solo, even after the record changes.
      await first.waitForFunction(()=>document.querySelector('.st-record')!==null)
      assert.deepEqual(attachments.map(data=>data.mode),['solo','ghost'])
      const [soloRun,ghostRun]=attachments
      assert.ok(ghostRun.ms<soloRun.ms)
      for(const data of attachments){
        assert.deepEqual(Object.keys(data).sort(),['distance','id','mode','ms','points'])
        for(const point of data.points)assert.deepEqual(Object.keys(point).sort(),['m','ms'])
      }
      await first.getByRole('button',{name:'Replay vergrößern'}).click()
      const theater=first.locator('dialog.st-theater[open]')
      const clock=theater.locator('input[aria-label="Zeit im Replay"]')
      assert.equal(await clock.getAttribute('max'),String(soloRun.ms))
      for(const side of ['own','rival']){
        await theater.locator('[data-side='+side+'] canvas[data-live=true][data-team=Zak]').waitFor({timeout:20000})
      }
      await theater.locator('.st-cuts button').nth(2).click()
      const meters=async side=>Number(await theater.locator('[data-side='+side+']').getAttribute('data-m'))
      assert.ok(Math.abs(await meters('own')-30)<.01)
      assert.ok(await meters('rival')<29)
      await checkIce(theater)
      await first.screenshot({path:join(output,'personal-ghost-30.png')})
      for(const [label,time] of [['Du',ghostRun.ms],['Ghost',soloRun.ms]]){
        await theater.getByRole('button',{name:label+' – zum Zieleinlauf springen',exact:true}).click()
        assert.equal(await clock.inputValue(),String(time))
      }
      await theater.getByRole('button',{name:'Replay schließen'}).click()
      await theater.waitFor({state:'hidden'})
      const inline=first.locator('section.st-timeline:has(.st-lane[data-pair=ghost])')
      const smallClock=inline.getByRole('slider',{name:'Zeit im Replay'})
      const ownDistance=inline.getByRole('slider',{name:'Streckenposition im Replay'})
      // Both runners are already at the line. Native End at max normally
      // does nothing, but the first finisher has an earlier timestamp.
      assert.equal(await smallClock.inputValue(),String(soloRun.ms))
      assert.equal(await ownDistance.inputValue(),String(sprintDistance))
      await ownDistance.press('End')
      assert.equal(await smallClock.inputValue(),String(ghostRun.ms))
      await ownDistance.press('Home')
      assert.equal(await smallClock.inputValue(),'0')
      for(const [label,time] of [['Ghost',soloRun.ms],['Du',ghostRun.ms]]){
        const target=inline.getByRole('button',{name:label+' – zum Zieleinlauf springen',exact:true})
        await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
        await target.click()
        assert.equal(await smallClock.inputValue(),String(time))
        assert.equal(await target.getAttribute('aria-current'),'time')
      }
      await checkIce(inline)
      await inline.screenshot({path:join(output,'personal-ghost-inline.png'),animations:'disabled'})
    }
    await first.screenshot({path:join(output,'Ghost-finish.png')})
    if(process.env.STREET_QA_FINISH==='1')await inspectSprintFinish(first,winGhost?'win':'loss')
  }
  await second.reload()
  await second.getByText('Noch kein Ghost für '+sprintDistance+' m', { exact: false }).waitFor()
}

async function routes(first, second, runner, suffix) {
  const name = 'Private QA ' + suffix
  await first.goto('/routes')
  await first.getByRole('link', { name: 'Neue Strecke erstellen' }).click()
  await first.context().grantPermissions(['geolocation'], { origin: target.origin })
  await first.context().setGeolocation({ latitude: 0, longitude: 0, accuracy: 3 })
  await first.getByRole('button',{name:'Manuell',exact:true}).click()
  const canvas = first.locator('.rt-map canvas.maplibregl-canvas')
  await canvas.waitFor()
  await first.getByRole('button', { name: 'Standort zentrieren' }).click()
  await first.getByRole('button', { name: 'Standort zentrieren' }).waitFor()
  await first.waitForFunction(() => !document.querySelector('[aria-label="Standort zentrieren"]').disabled)
  await canvas.click({ position: { x: 55, y: 120 } })
  await canvas.click({ position: { x: 150, y: 120 } })
  await first.getByRole('heading', { name: /2 Punkte/ }).waitFor()
  await first.screenshot({ path: join(output, 'route-editor.png') })
  await first.getByLabel('Streckenname').fill(name)
  await first.getByRole('button', { name: 'Strecke speichern' }).click()
  await first.getByRole('heading', { name, exact: true }).waitFor()
  const privateRoute = new URL(first.url()).searchParams.get('id')
  assert.ok(privateRoute)
  const [longitude, latitude] = await first.evaluate(async ({ id, owner }) => {
    const response = await fetch('/api/street', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-runner': owner },
      body: JSON.stringify({ action: 'routes.detail', data: { id } }),
    })
    if (!response.ok) throw Error('Gespeicherte Teststrecke nicht lesbar.')
    return (await response.json()).points[0]
  }, { id: privateRoute, owner: runner.id })
  await first.goto('/routes')
  await first.getByRole('searchbox', { name: 'Strecken suchen' }).fill(name)
  await first.getByRole('link', { name: new RegExp(name) }).click()
  await first.getByRole('heading', { name, exact: true }).waitFor()
  await first.getByRole('link', { name: 'Solo starten' }).click()
  await first.waitForURL(url => url.searchParams.get('run') === privateRoute)
  await first.context().setGeolocation({ latitude, longitude, accuracy: 3 })
  await first.getByLabel('Strecke und Auslauf vor Ort geprüft').check()
  await first.getByRole('button', { name: 'GPS aktivieren & starten' }).click()
  await first.getByText('LIVE · GPS-ZEIT', { exact: true }).waitFor()
  await first.getByRole('button', { name: 'Abbrechen', exact: true }).click()
  await first.getByText('Abgebrochen. Keine Wertung.', { exact: true }).waitFor()
  await second.goto('/routes?id=' + privateRoute)
  await second.getByRole('alert').getByText('Strecke nicht verfügbar').waitFor()
}

async function chat(first, second, recipient) {
  await first.goto('/rivals')
  await first.getByRole('button', { name: 'Runner', exact: true }).click()
  await first.getByRole('searchbox', { name: 'Runner-Name' }).fill(recipient.name)
  await first.getByRole('button', { name: 'Suchen' }).click()
  await first.getByRole('button', { name: 'Chat anfragen oder öffnen' }).click()
  await first.getByText('Anfrage gesendet.', { exact: false }).waitFor()
  assert.equal(await first.getByRole('textbox', { name: 'Nachricht', exact: true }).count(), 0)
  await second.goto('/rivals')
  await second.getByRole('button', { name: 'Annehmen', exact: true }).click()
  await second.getByRole('textbox', { name: 'Nachricht', exact: true }).waitFor()
  const message = 'Synthetische Browser-Prüfung'
  await second.getByRole('textbox', { name: 'Nachricht', exact: true }).fill(message)
  await second.getByRole('button', { name: 'Senden', exact: true }).click()
  await first.getByRole('log').getByText(message, { exact: true }).waitFor({ timeout: 10000 })

  await first.getByRole('button', { name: 'Rennen planen' }).click()
  const time = new Date(Date.now() + 86400000).toISOString().slice(0, 16)
  await first.getByLabel('Startzeit 1').fill(time)
  const sendPlan=first.getByRole('button',{name:'Anfrage senden'})
  const interrupted=process.env.STREET_QA_CHAT_RETRY==='1'
  const attempts=[]
  if(interrupted){
    await first.route('**/api/street',async r=>{
      const {action,data}=r.request().postDataJSON()
      if(action==='social.receipt'&&data.nonce===attempts[0])return r.abort('failed')
      if(action!=='social.send'||data.kind!=='plan')return r.fallback()
      attempts.push(data.nonce)
      if(attempts.length!==1)return r.fallback()
      // The room receives the plan. Only the sender loses the response.
      const res=await r.fetch()
      assert.equal(res.status(),200)
      return r.abort('failed')
    })
  }
  await sendPlan.click()
  if(interrupted){
    await first.getByRole('alert').filter({hasText:'Verbindung'}).waitFor()
    await sendPlan.click()
    await first.getByRole('log').waitFor()
    await second.reload()
    await second.locator('.soc-poll').first().waitFor()
    await second.evaluate(()=>document.fonts.ready)
    await second.screenshot({path:join(output,'plans.jpg'),quality:94})
    const count=await second.locator('.soc-poll').count()
    console.log({attempts:attempts.length,ids:new Set(attempts).size,polls:count})
    assert.equal(count,1)
    assert.equal(attempts.length,2)
    assert.equal(attempts[0],attempts[1])
  }
  if(interrupted){
    const text='Auf zum Sprint!'
    const draft=first.getByRole('textbox',{name:'Nachricht',exact:true})
    const ids=[]
    await first.route('**/api/street',async r=>{
      const {action,data}=r.request().postDataJSON()
      if(action!=='social.send'||data.kind!=='text')return r.fallback()
      ids.push(data.nonce)
      if(ids.length===1)return r.abort('failed')
      return r.fallback()
    })
    for(const value of ['Entwurf',text,text]){
      await draft.fill(value)
      await first.getByRole('button',{name:'Senden',exact:true}).click()
      if(value!==text)await first.getByRole('alert').filter({hasText:'Verbindung'}).waitFor()
      else await first.waitForFunction(()=>document.querySelector('.soc-compact input')?.value==='')
    }
    await second.getByRole('log').getByText(text,{exact:true}).nth(1).waitFor({timeout:10000})
    assert.equal(new Set(ids).size,3)
  }
  const plan = second.getByRole('article').filter({ hasText: '60 m' })
  const slot = plan.getByRole('button', { pressed: false }).filter({ has: second.locator('time') })
  await slot.click({ timeout: 10000 })
  await plan.getByRole('button', { pressed: true }).filter({ has: second.locator('time') }).waitFor()
  await first.getByText(recipient.name + ' · ', { exact: false }).first().waitFor()
  await first.screenshot({path:join(output,'chat-plan.png')})
  await first.getByRole('button', { name: 'Absagen', exact: true }).click()
  await plan.getByText(/60 m.*Abgesagt/).waitFor({ timeout: 10000 })

  await first.goto('/rivals')
  await first.getByRole('button', { name: 'Crew', exact: true }).click()
  await first.getByRole('textbox', { name: 'Crew-Name' }).fill('QA Crew')
  await first.getByRole('button', { name: 'Erstellen', exact: true }).click()
  await first.getByRole('button', { name: 'Freunde einladen' }).click()
  await first.getByRole('searchbox', { name: 'Runner-Name' }).fill(recipient.name)
  await first.getByRole('button', { name: 'Suchen', exact: true }).click()
  await first.getByRole('button', { name: recipient.name + ' einladen' }).click()
  await first.getByText(recipient.name + ' · eingeladen', { exact: true }).waitFor()
  await second.goto('/rivals')
  await second.getByRole('button', { name: 'Annehmen', exact: true }).click()
  await second.getByRole('heading', { name: 'QA Crew', exact: true }).waitFor()
  const crewMessage = 'Synthetische Crew-Nachricht'
  await second.getByRole('textbox', { name: 'Nachricht', exact: true }).fill(crewMessage)
  await second.getByRole('button', { name: 'Senden', exact: true }).click()
  await first.getByRole('button', { name: 'Chat', exact: true }).click()
  await first.getByRole('log').getByText(crewMessage, { exact: true }).waitFor({ timeout: 10000 })
}

async function challenge(first,second,runner){
  for(const page of [first,second]){
    await page.goto('/rivals')
    await page.getByRole('link',{name:/QA Crew/}).first().click()
    await page.getByRole('log').waitFor()
  }
  const interrupted=process.env.STREET_QA_CHAT_RETRY==='1'
  const ids=[],receipts=[]
  if(interrupted){
    await first.route('**/api/street',async r=>{
      const {action,data}=r.request().postDataJSON()
      if(action==='social.receipt'){
        assert.deepEqual(Object.keys(data).sort(),['nonce','room'])
        receipts.push(data.nonce)
      }
      if(action!=='social.send'||data.kind!=='challenge')return r.fallback()
      ids.push(data.nonce)
      if(ids.length!==1)return r.fallback()
      const res=await r.fetch()
      assert.equal(res.status(),200)
      return r.abort('failed')
    })
  }
  await first.getByText('Sprachnachricht, Profil oder Ergebnis').click()
  await first.getByRole('button',{name:'Sprint-Ghost teilen'}).click()
  await first.getByRole('dialog').getByRole('button',{name:'Ghost freigeben'}).click()
  await second.getByRole('link',{name:new RegExp('Ghost · '+sprintDistance+' m')}).click({timeout:10000})
  await first.locator('.soc-share-ghost').waitFor({timeout:10000})
  assert.equal(await first.locator('.soc-conversation details[open]').count(),0)
  await first.screenshot({path:join(output,'crew-ghost.png'),fullPage:true})
  if(interrupted){
    assert.deepEqual(receipts,[ids[0]])
    assert.equal(ids.length,1)
    assert.equal(await first.getByRole('alert').count(),0)
  }
  const url=second.url()
  await second.getByText('Ghost von '+runner.name,{exact:false}).waitFor()
  assert.ok(await second.getByRole('button',{name:sprintDistance===100?'50 M':'100 M',exact:true}).isDisabled())
  await first.getByRole('button',{name:'Freigabe zurückziehen'}).click()
  await first.getByText('Ghost zurückgezogen').waitFor()
  await second.goto(url)
  await second.getByText('Ghost nicht mehr verfügbar.').waitFor()
  if(interrupted){
    await first.getByText('Sprachnachricht, Profil oder Ergebnis').click()
    await first.getByRole('button',{name:'Sprint-Ghost teilen'}).click()
    await first.getByRole('dialog').getByRole('button',{name:'Ghost freigeben'}).click()
    await first.getByRole('button',{name:'Freigabe zurückziehen'}).waitFor()
    assert.equal(new Set(ids).size,2)
    await second.reload()
    await second.getByText('Ghost nicht mehr verfügbar.').waitFor()
    console.log('PASS new Ghost consent, old link still revoked')
  }
}

async function logout(page, name) {
  await page.goto('/profile')
  await page.getByRole('heading', { name, exact: true }).waitFor()
  await page.getByRole('button', { name: 'Abmelden', exact: true }).click()
  await page.waitForURL(target.origin + '/')
  await page.goto('/profile')
  await page.getByRole('heading', { name: 'Gast', exact: true }).waitFor()
  await page.goto('/login?next=%2Fprofile')
  await page.getByLabel('Runner-Name').fill(name)
  await page.getByLabel('Testpasswort').fill('Synthetic-Test-Only')
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  await page.getByRole('heading', { name, exact: true }).waitFor()
}

async function offlineRetry(page) {
  const request = '**/api/street'
  const disconnect = route => route.abort('internetdisconnected')
  await page.route(request, disconnect)
  try {
    await page.goto('/profile')
    await page.getByText('Testserver nicht erreichbar.', { exact: true }).waitFor()
  } finally {
    await page.unroute(request, disconnect)
  }
  await page.getByRole('button', { name: 'Erneut versuchen', exact: true }).click()
  await page.getByRole('button', { name: 'Abmelden', exact: true }).waitFor()
}

async function inspect(page, path, width, height) {
  const response = await page.goto(path, { waitUntil: 'domcontentloaded' })
  assert.equal(response.status(), 200)
  const root = path === '/map' ? '.runnit-map-arcade' : path === '/coach' ? 'dialog[open]' : 'main:not(.st-center)'
  await page.locator(root).first().waitFor({ state: 'visible' })
  if (path !== '/coach') assert.equal(new URL(page.url()).pathname, path)
  await page.evaluate(() => document.fonts.ready)
  const metrics = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    clientHeight: document.documentElement.clientHeight,
    scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    title: document.querySelector('h1, dialog[open] h2')?.textContent?.trim() || null,
    userText: document.body.innerText.trim().length,
  }))
  assert.ok(metrics.userText > 0, 'Blank route ' + path)
  assert.equal(metrics.width, width, 'Viewport width for ' + path)
  if (width === 320 || width === 440) {
    await page.screenshot({
      path: join(output, (path.replaceAll('/', '_') || '_') + '-' + width + '.png'),
      timeout: 10000,
    })
  }
  console.log(JSON.stringify({ kind: 'viewport', path, width, height, ...metrics }))
  if (path === '/coach') await page.getByRole('button', { name: 'Tutorial überspringen' }).click()
  return metrics.scroll <= width + 1
}

async function runBrowserTests(){
  const alpha = await context(375, 667)
  const bravo = await context(440, 956)
  const first = await alpha.newPage()
  const second = await bravo.newPage()
  const suffix = Date.now().toString(36)
  const runnerA = await register(first, 'QA Alpha ' + suffix)
  const runnerB = await register(second, 'QA Bravo ' + suffix)
  assert.notEqual(runnerA.id, runnerB.id)
  assert.ok((await alpha.cookies()).some(cookie => cookie.name === 'street' && cookie.httpOnly))
  assert.ok((await bravo.cookies()).some(cookie => cookie.name === 'street' && cookie.httpOnly))
  console.log(JSON.stringify({ kind: 'registered', accounts: 2 }))
  if(process.env.STREET_QA_CHAT==='1'){
    for(const page of [first,second])await page.getByRole('button',{name:'Tutorial überspringen'}).click()
    await chat(first,second,runnerB)
    if(process.env.STREET_QA_CHAT_GHOST==='1'){
      await syntheticSprint(first,second,true)
      await challenge(first,second,runnerA)
    }
    assert.deepEqual(errors,[])
    console.log('PASS chat, vote, cancellation, crew invitation and crew message')
    return
  }
  if(personalGhost||leaveFinish||recoverFinish||process.env.STREET_QA_FINISH==='1'||process.env.STREET_QA_LOCK==='blocked'){
    for(const page of [first,second])await page.getByRole('button',{name:'Tutorial überspringen'}).click()
    await syntheticSprint(first,second)
    assert.deepEqual(errors,[])
    return
  }
  const failures = []
  for (const [flow, run] of [
    ['tutorial', () => tutorial(first)],
    ['second-account-tutorial-skipped', () => second.getByRole('button', { name: 'Tutorial überspringen' }).click()],
    ['intro-and-reduced-motion', () => intro(first)],
    ['avatar', () => avatar(first, second)],
    ['sprint-entry-modes', () => sprintEntries(first)],
    ['chat-and-crew', () => chat(first, second, runnerB)],
    ['draw-save-reopen-start-abort-private-route', () => routes(first, second, runnerA, suffix)],
    ['synthetic-solo-'+sprintDistance+'-ghost-'+(abortGhost?'abort':'finish'), () => syntheticSprint(first, second)],
    ['explicit-crew-ghost-and-revoke',()=>challenge(first,second,runnerA)],
  ]) {
    try {
      await run()
      console.log(JSON.stringify({ kind: 'flow', flow, passed: true }))
    } catch (error) {
      failures.push(flow + ': ' + error.message)
    }
  }
  const cases = requiredPaths.concat('/community-profile/' + runnerB.id)
  for (const [width, height] of ports) {
    await second.setViewportSize({ width, height })
    for (const path of cases) {
      try {
        if (!await inspect(second, path, width, height)) failures.push(`${path} ${width}×${height}: horizontal overflow`)
      } catch (error) {
        failures.push(`${path} ${width}×${height}: ${error.message}`)
      }
    }
  }
  try {
    await logout(first, runnerA.name)
    await second.goto('/profile')
    await second.getByRole('heading', { name: runnerB.name, exact: true }).waitFor()
    console.log(JSON.stringify({ kind: 'flow', flow: 'isolated-logout-and-login', passed: true }))
  } catch (error) {
    failures.push('logout: ' + error.message)
  }
  try {
    await offlineRetry(second)
    console.log(JSON.stringify({ kind: 'flow', flow: 'auth-offline-error-and-retry', passed: true }))
  } catch (error) {
    failures.push('offline: ' + error.message)
  }
  console.log(JSON.stringify({ kind: 'external-blocked', origins: [...external].sort() }))
  console.log(JSON.stringify({ kind: 'screenshots', directory: output }))
  assert.deepEqual([...new Set([...failures, ...errors])], [])
}

try {
  await runBrowserTests()
} finally {
  await browser.close()
}
