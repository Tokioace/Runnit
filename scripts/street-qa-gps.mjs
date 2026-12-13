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
const page = await browser.newPage({
  baseURL: target.origin, viewport: {width: 320, height: 568}, reducedMotion: 'reduce',
  isMobile: true, hasTouch: true, permissions: []
})
const context = page.context()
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
  await page.goto('/map')
  await page.getByText('GPS nicht verfügbar', {exact: true}).waitFor()
  await context.grantPermissions(['geolocation'], {origin: target.origin})
  await locate(4)
  await page.getByRole('button', {name: 'Standort erneut prüfen'}).click()
  await page.getByText('GPS ± 4 m', {exact: true}).waitFor()

  // Simulate a silent watch, leaving the uncached one-shot API intact.
  await page.addInitScript(() => {
    if (location.pathname === '/map' && location.search === '?silent')
      navigator.geolocation.watchPosition = () => 101
  })
  await page.goto('/map?silent')
  await page.getByText('GPS wird gesucht …').waitFor()
  await locate(7)
  await page.getByText('GPS ± 7 m', {exact: true}).waitFor()
  await page.getByRole('button', {name: 'LISTE', exact: true}).click()
  assert.equal(await page.getByText('GPS ± 7 m').count(), 0)

  const sprint = '/ghost-run?mode=solo&distance=50'
  await page.goto(sprint)
  await context.clearPermissions()
  await context.grantPermissions([], {origin: target.origin})
  await sensors.click()
  await state('error').getByText(/Standort gesperrt/).waitFor()
  await context.grantPermissions(['geolocation'], {origin: target.origin})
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

  await call('sprint', {method: 'POST', path: 'duels', body: {
    host_user_id: owner, target_distance_m: 50, location: 'SRID=4326;POINT(0 10)'
  }})
  await page.goto(sprint)
  await sensors.click()
  await state('error').getByRole('link', {name: /Zum aktiven Duell/i}).waitFor()
  await context.clearCookies()
  await sensors.click()
  await state('error').getByRole('button', {name: /Anmeldung neu laden/i}).click()
  await page.waitForURL(/\/login\?next=/)
  assert.deepEqual(errors, [])
  console.log('PASS map retry, silent watch, denied/poor/stale fixes, hung motion, GPS activation, countdown, abort, active duel and expired session')
} catch (error) {
  console.error((await page.locator('body').innerText()).slice(0, 900))
  throw error
} finally {
  await browser.close()
}
