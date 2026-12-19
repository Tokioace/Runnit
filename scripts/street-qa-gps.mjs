// Local preview only. Exercise the browser's Geolocation API and the real
// session/duel checks with synthetic device input, never a physical location.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

const target = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173')
assert.equal(target.protocol, 'http:')
assert.equal(target.hostname, '127.0.0.1')
const {chromium} = await import(process.env.STREET_QA_PLAYWRIGHT ?? 'playwright')
const browser = await chromium.launch({
  executablePath: process.env.STREET_QA_BROWSER, args: ['--enable-unsafe-swiftshader']
})
const context = await browser.newContext({
  baseURL: target.origin, viewport: {width: 320, height: 568}, reducedMotion: 'reduce',
  isMobile: true, hasTouch: true, permissions: []
})
const page = await context.newPage()
const errors = []
const locate = accuracy => context.setGeolocation({latitude: 10, longitude: 0, accuracy})
const sensors = page.getByRole('button', {name: /Sensoren freigeben/i})
const state = phase => page.locator('main[data-sprint="' + phase + '"]')
page.setDefaultTimeout(9000)
page.on('pageerror', e => errors.push(e.message))
await page.route('**/*', route =>
  new URL(route.request().url()).origin === target.origin ? route.continue() : route.abort())
let owner = 'guest'
async function call(action, data) {
  const response = await page.request.post('/api/street', {headers: {'X-Runner': owner}, data: {action, data}})
  assert.equal(response.status(), 200)
  return response.json()
}
try {
  owner = (await call('register', {name: 'Gps' + randomUUID().slice(0, 7), password: randomUUID()})).id
  await page.addInitScript(id => {
    localStorage.setItem('runnit:street:v1:' + JSON.stringify([id, 'tour']), 'done')
  }, owner)

  // A denied location must remain actionable, even when tiles also fail.
  const preview=page.getByRole('link',{name:/Rennvorschau.*60 m.*Ohne GPS/})
  const match=Promise.withResolvers(),release=Promise.withResolvers()
  await page.route('**/api/street',async route=>{
    const {action,data}=route.request().postDataJSON()
    if(action==='sprint'&&data.path==='duels'&&data.method==='GET'&&
       new URLSearchParams(data.search).get('status')==='eq.matched'){
      match.resolve()
      await release.promise
    }
    return route.fallback()
  })
  await page.goto('/map?distance=60')
  await page.getByText('GPS nicht verfügbar', {exact: true}).waitFor()
  await page.getByRole('button',{name:'Karte neu laden'}).waitFor()
  await Promise.race([match.promise,page.waitForTimeout(6000).then(()=>assert.fail('no match recovery'))])
  const early=await preview.count()
  release.resolve()
  assert.equal(early,0,'no demo exit before match recovery')
  await preview.waitFor()
  for (const [width,height] of [[568,320],[320,504],[320,568]]) {
    await page.setViewportSize({width,height})
    await preview.tap({trial:true})
    assert.ok(await page.locator('.runnit-map-alerts').evaluate(el=>el.scrollHeight<=el.clientHeight+1),
      'actions must fit at '+width+' × '+height)
    const alerts = page.getByRole('alert')
    for (const name of ['Standort erneut prüfen','Karte neu laden']) {
      const button = alerts.getByRole('button',{name})
      assert.ok(await button.evaluate(el=>{
        const {left,top,width,height}=el.getBoundingClientRect()
        return height>=44 && el.contains(document.elementFromPoint(left+width/2,top+height/2))
      }),name+' must remain tappable at '+width+' × '+height)
    }
  }
  const writes=[]
  const guard=request=>{
    if(request.url()!==target.origin+'/api/street')return
    const {action,data}=request.postDataJSON()
    if(action==='run.save')writes.push(action)
    // Both map queries use POST on remount. Neither is a race submission.
    if(action==='sprint'&&data.method!=='GET'&&
       !['rpc/street_duel_feed','rpc/get_top_ghost_runs'].includes(data.path))writes.push(data.path)
  }
  page.on('request',guard)
  await preview.tap()
  await page.locator('[data-sprint=countdown]').waitFor()
  await page.getByText('DEMO · SPRINT · 60 m',{exact:true}).waitFor()
  assert.equal(new URL(page.url()).search,'?distance=60&view=stadium')
  await page.getByRole('button',{name:'Vorschau schließen'}).tap()
  await page.waitForURL('**/map?distance=60')
  await page.getByText('GPS nicht verfügbar',{exact:true}).waitFor()
  page.off('request',guard)
  assert.deepEqual(writes,[],'preview must not create a challenge or submit a result')
  await context.grantPermissions(['geolocation'], {origin: target.origin})
  await page.getByRole('button', {name: 'Standort erneut prüfen'}).click()
  // The retry requires a sample acquired after the tap. Chromium retains
  // the timestamp of a fix injected before the watch began.
  // Browser emulation may send POSITION_UNAVAILABLE just prior to a
  // successful callback. Either show that pin as provisional or use a
  // fresh fix. street-qa-pin exercises the subsequent confirmed read.
  await page.waitForTimeout(300)
  await locate(4)
  await page.getByText(/^(GPS|Kartenpunkt) ± 4 m$/).waitFor()

  // Simulate a silent watch, leaving the uncached one-shot API intact.
  await page.addInitScript(() => {
    if (location.pathname === '/map' && location.search === '?silent') {
      window.mapWatchCount = 0
      navigator.geolocation.watchPosition = () => 100 + ++window.mapWatchCount
    }
  })
  await page.goto('/map?silent')
  await page.getByText('GPS wird gesucht …').waitFor()
  // Recentring while waiting for permission-granted GPS must not restart
  // the watch or push its five-second fallback further into the future.
  const recenter = page.getByRole('button', {name: 'Meinen Standort anzeigen'})
  await page.waitForTimeout(1500)
  await recenter.tap()
  await page.waitForTimeout(1500)
  await recenter.tap()
  assert.equal(await page.evaluate(() => window.mapWatchCount), 1,
    'two taps during acquisition must keep the original GPS watch')
  await locate(7)
  await page.getByText('GPS ± 7 m', {exact: true}).waitFor({timeout: 4000})
  await page.getByRole('button', {name: 'LISTE', exact: true}).click()
  assert.equal(await page.getByText('GPS ± 7 m').count(), 0)

  const sprint = '/ghost-run?mode=solo&distance=50'
  await page.goto(sprint)
  await context.clearPermissions()
  await context.grantPermissions([], {origin: target.origin})
  await sensors.click()
  await state('error').getByText(/Standort gesperrt.*Website.*Browser-Einstellungen/).waitFor()
  await context.grantPermissions(['geolocation'], {origin: target.origin})
  // GPS activation, motion permission, and having a GPS fix are independent.
  // Some mobile webviews never settle a request, even after its timeout.
  const stuck = await context.newPage()
  await stuck.clock.install()
  const practiceId='local-'+randomUUID()
  await stuck.addInitScript(([id,practiceId]) => {
    localStorage.setItem('runnit:street:v1:' + JSON.stringify([id, 'tour']), 'done')
    Object.defineProperty(window, 'DeviceMotionEvent', {value: {requestPermission: async () => 'granted'}})
    Object.defineProperty(navigator,'userActivation',{value:undefined})
    window.pendingFixes=[]
    window.retired=[]
    navigator.geolocation.watchPosition=ok=>{window.gps=ok;return 501}
    navigator.geolocation.clearWatch=watch=>window.retired.push(watch)
    navigator.geolocation.getCurrentPosition=ok=>window.pendingFixes.push(ok)
    window.sample=(accuracy,latitude=10)=>({timestamp:Date.now(),coords:{latitude,longitude:0,accuracy}})
    sessionStorage.setItem('runnit:practice:v1:'+id,JSON.stringify([{
      owner:id,id:practiceId,points:[[0,10],[0,10.001]],history:[],meters:111,name:'GPS-Test',public:0,
    }]))
  },[owner,practiceId])
  await stuck.route('**/*',route => new URL(route.request().url()).origin===target.origin ? route.continue() : route.abort())
  const activateGps = async () => {
    await stuck.getByRole('button',{name:/Sensoren freigeben/i}).click()
    await stuck.getByRole('button',{name:/GPS aktivieren/i}).click()
    await stuck.getByText('Wartezeit',{exact:true}).waitFor()
    await stuck.getByText('Erlaubt',{exact:true}).waitFor()
  }
  await stuck.goto(sprint)
  await activateGps()
  const retry=stuck.getByRole('button',{name:/GPS erneut prüfen/i})
  await retry.click()
  await stuck.clock.fastForward(9000)
  const count=await stuck.evaluate(()=>window.pendingFixes.length)
  await retry.click()
  assert.equal(await stuck.evaluate(()=>window.pendingFixes.length),count+1)
  await stuck.evaluate(()=>window.pendingFixes[1](window.sample(3)))
  await stuck.locator('[data-sprint=acquiring]').waitFor()
  await stuck.clock.fastForward(23000)
  await stuck.locator('[data-sprint=error]').getByText(/Kein GPS-Signal/).waitFor()
  assert.deepEqual(await stuck.evaluate(()=>window.retired),[501])
  await activateGps()
  await stuck.evaluate(()=>window.pendingFixes.at(-1)(window.sample(4)))
  await stuck.locator('[data-sprint=ready]').getByText('± 4 m',{exact:true}).waitFor()
  // The location watch can stay silent at a stationary start. The fallback
  // must respect point A, retire old samples and stop polling during a run.
  await stuck.goto('/routes?run='+practiceId)
  await stuck.getByLabel('Strecke und Auslauf vor Ort geprüft').check()
  await stuck.getByRole('button',{name:'GPS aktivieren & starten'}).click()
  await stuck.waitForFunction(()=>window.pendingFixes.length>0)
  await stuck.evaluate(()=>window.pendingFixes[0](window.sample(3,10.001)))
  await stuck.getByText(/bis zum Start/).waitFor()
  await stuck.waitForFunction(()=>window.pendingFixes.length>1)
  await stuck.evaluate(()=>window.pendingFixes[1](window.sample(4)))
  await stuck.getByText('LIVE · GPS-ZEIT',{exact:true}).waitFor()
  await stuck.getByRole('button',{name:'Abbrechen',exact:true}).click()
  assert.deepEqual(await stuck.evaluate(()=>window.retired),[501])
  await stuck.close()

  // Keep the timing of the provider interruption and its delayed
  // duplicate deterministic. A retired watch may still send callbacks.
  await page.addInitScript(() => {
    if (!location.search.includes('outage')) return
    window.watches = []
    navigator.geolocation.watchPosition = (fix, fail) => window.watches.push({fix, fail})
    navigator.geolocation.clearWatch = id => { window.watches[id - 1].retired = true }
    navigator.geolocation.getCurrentPosition = () => {}
    window.sample = (accuracy, timestamp = Date.now()) => ({timestamp, coords: {latitude: 10, longitude: 0, accuracy}})
  })
  await page.goto(sprint + '&outage')
  await sensors.click()
  await state('acquiring').waitFor()
  await page.evaluate(() => window.watches[0].fix(window.sample(60)))
  await state('acquiring').getByText(/Genauigkeit über 15 m/).waitFor()
  assert.equal(await page.evaluate(() => {
    const old = window.sample(2)
    window.watches[0].fail({code: 2})
    window.watches[0].fix(window.sample(2))
    window.watches[1].fix(old)
    return window.watches[0].retired
  }), true)
  await state('acquiring').getByText(/GPS kurz unterbrochen/).waitFor()
  await page.evaluate(() => window.watches[1].fix(window.sample(2)))
  await state('ready').waitFor()
  await state('acquiring').getByText(/älter als 3 Sekunden/).waitFor()
  assert.equal(await page.getByRole('button', {name: /Solo starten/i}).count(), 0)

  // A motion dialog that never settles must not prevent GPS preparation.
  await page.addInitScript(() => {
    if (!location.search.includes('hung')) return
    const activation = navigator.userActivation
    // Emulate Safari consuming the initial tap for its motion dialog.
    Object.defineProperty(navigator, 'userActivation', {value: {isActive: false}})
    Object.defineProperty(window, 'DeviceMotionEvent', {value: {requestPermission: () => new Promise(() => {})}})
    // A continuous provider avoids an outage when Playwright replaces its
    // emulated location. Check the activation at the actual watch call.
    navigator.geolocation.watchPosition = success => {
      window.watchActivated = activation.isActive
      return setInterval(() => success({
        timestamp: Date.now(), coords: {latitude: 10, longitude: 0, accuracy: 3}
      }), 500)
    }
    navigator.geolocation.clearWatch = id => clearInterval(id)
  })
  await page.goto(sprint + '&hung')
  await sensors.click()
  await state('checking').waitFor()
  const activate = page.getByRole('button', {name: /GPS aktivieren/i})
  await activate.waitFor({timeout: 20000})
  await locate(3)
  await activate.click()
  await state('ready').getByRole('button', {name: /Solo starten/i}).click()
  await state('countdown').waitFor()
  assert.equal(await page.evaluate(() => window.watchActivated), true)
  await state('running').waitFor({timeout: 15000})
  await page.getByRole('button', {name: /^Lauf abbrechen$/i}).click()
  await state('stopped').waitFor()

  // Keep the expired-session probe on a fresh sprint. The active-duel
  // screen replaces the sensor action with a link back to the race.
  const expired=await context.newPage()
  await expired.route('**/*',route=>new URL(route.request().url()).origin===target.origin?route.continue():route.abort())
  expired.on('pageerror',err=>errors.push(err.message))
  await expired.goto(sprint)
  const retrySensors=expired.getByRole('button',{name:/Sensoren freigeben/i})
  await retrySensors.waitFor()
  await call('sprint', {method: 'POST', path: 'duels', body: {
    host_user_id: owner, target_distance_m: 50, location: 'SRID=4326;POINT(0 10)'
  }})
  await page.goto(sprint)
  await sensors.click()
  await state('error').getByRole('link', {name: /Zum aktiven Duell/i}).waitFor()
  assert.equal(await sensors.count(),0)
  await context.clearCookies()
  await retrySensors.click()
  await expired.getByRole('heading', {name: 'Testsitzung unterbrochen'}).waitFor()
  await expired.getByRole('button', {name: /Anmeldung neu laden/i}).click()
  await expired.waitForURL(/\/login\?next=/)
  assert.deepEqual(errors, [])
  console.log('PASS map retry, silent watch and stalled requests, point A fallback, denied/poor/stale fixes, hung motion, GPS activation, countdown, abort, active duel and expired session')
} catch (error) {
  console.error((await page.locator('body').innerText()).slice(0, 900))
  throw error
} finally {
  await browser.close()
}
