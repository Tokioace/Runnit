// node scripts/qa-account-routes.mjs dist /tmp/routes
// Production entry, synthetic sessions, intercepted HTTP only. No live map or routing service.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'
import { lengthOf } from '../src/street/geometry.ts'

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
const owner = account(1, 'AeroPilot'), other = account(2, 'NeonRush')
const start = [0,10], end = [0.002,10.002]
const fast = [start,[0,10.002],end]
const slow = [start,[0.0014,10.001],end]
const walk = (coordinates,duration) => ({
  geometry:{type:'LineString',coordinates}, distance:lengthOf(coordinates), duration
})
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try {
  for (const [width,height] of [[390,844],[320,568],[440,956],[844,390]]) {
    const context = await browser.newContext({viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'})
    const errors = []
    let current = owner, requested = false, searches = 0
    await context.routeWebSocket('**/*', socket => socket.close())
    await context.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url()), path = url.pathname
      if (url.origin === 'https://runnit-preview.invalid' && path==='/rest/v1/rpc/list_beta_runnit_records' &&
          req.method()==='POST' && req.headers().authorization==='Bearer '+current.access_token)
        return route.fulfill({json:[]})
      if (req.method() === 'GET') {
        if (url.origin === origin && !path.startsWith('/api/')) {
          const file = resolve(root,req.isNavigationRequest() ? 'index.html' : '.'+path)
          if (file.startsWith(root+sep)) return route.fulfill({path:file}).catch(() => route.abort())
        }
        if (url.origin === 'https://runnit-preview.invalid' &&
            req.headers().authorization === 'Bearer '+current.access_token) {
          if (path === '/auth/v1/user') return route.fulfill({json:current.user})
          if (path === '/rest/v1/users') return route.fulfill({json:[{id:current.user.id,leaderboard_opt_in:false}]})
          if (path === '/rest/v1/duels' && url.searchParams.get('or')?.includes(current.user.id))
            return route.fulfill({json:[]})
          if (['/rest/v1/duel_results','/rest/v1/ghost_run_sessions'].includes(path) &&
              url.searchParams.get('user_id') === 'eq.'+current.user.id) return route.fulfill({json:[]})
        }
        if (requested && searches === 0 && url.origin === 'https://routing.openstreetmap.de' &&
            path === '/routed-foot/route/v1/driving/0.000000,10.000000;0.002000,10.002000' &&
            url.searchParams.get('alternatives') === 'true' && !req.headers().authorization) {
          searches++
          // The second path takes less time despite being longer.
          return route.fulfill({headers:{'access-control-allow-origin':origin},
            json:{code:'Ok',routes:[walk(slow,420),walk(fast,240)]}})
        }
      }
      errors.push(req.method()+' '+url.origin+' '+req.resourceType())
      return route.abort()
    })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(7500)
    const button = name => page.getByRole('button',{name,exact:true})
    const link = name => page.getByRole('link',{name})
    async function switchSession(next, url) {
      current = next
      await page.evaluate(([key, session]) => localStorage.setItem(key,JSON.stringify(session)), [sessionKey,next])
      await page.goto(url)
    }
    async function capture(name) {
      await page.evaluate(async () => { await document.fonts.ready })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),name+' overflow at '+width)
      await page.screenshot({path:resolve(output,name+'-'+width+'.png'),animations:'disabled'})
      assert.deepEqual(errors,[])
    }
    await page.goto(origin)
    await switchSession(owner,origin+'/home')
    await page.locator('h1').filter({hasText:'AeroPilot'}).waitFor()
    await page.locator('.sr-home[aria-busy=false]').waitFor()
    await capture('home')
    await link(/Street Routes/i).click()
    await page.waitForURL(origin+'/routes')
    await link('Neue Strecke erstellen').waitFor()
    await capture('directory')
    await link('Neue Strecke erstellen').click()
    await page.getByText('Lokale Skizze',{exact:true}).waitFor()
    await capture('new')
    await page.getByText('Wegpunkt per Koordinaten').click()
    for (const [lon,lat] of [start,end]) {
      await page.getByLabel('Breitengrad, Längengrad').fill(lat+', '+lon)
      await button('Wegpunkt hinzufügen').click()
    }
    await page.getByText('Wegpunkt per Koordinaten').click()
    await page.getByText(/FOSSGIS erhält/).waitFor()
    assert.equal(await button('Strecke speichern').count(),0)
    assert.equal(searches,0)
    assert.deepEqual(errors,[])
    requested = true
    await button('Schnellsten Fußweg suchen').click()
    await page.getByText('Schnellster Fußweg',{exact:true}).waitFor()
    requested = false
    assert.match(await page.locator('.rt-choices [aria-pressed=true]').innerText(),/4 min/)
    const title = 'Aero Park'
    await page.getByLabel('Streckenname').fill(title)
    await page.evaluate(() => window.scrollTo(0,0))
    await capture('editor')
    if (width>=390 && height>530) {
      const save=await button('Strecke speichern').boundingBox()
      const dock=await page.locator('.runnit-game-dock').boundingBox()
      assert.ok(save.y+save.height<=dock.y,'Save hidden by dock at '+width)
    }
    await button('Strecke speichern').click()
    await page.waitForURL(/^http:\/\/127\.0\.0\.1:4173\/routes\?id=local-[a-f0-9-]+$/)
    const detail = page.url()
    const original = new URL(detail).searchParams.get('id')
    await page.locator('h1').filter({hasText:title}).waitFor()
    await page.getByText('Lokale Skizze',{exact:true}).waitFor()
    await capture('detail')
    await link(/Neue Version/).click()
    await page.getByRole('heading',{name:'Neue Version',exact:true}).waitFor()
    if (await button('Manuell').getAttribute('aria-pressed') !== 'true') await button('Manuell').click()
    await button('Rundkurs schließen').click()
    await page.getByRole('heading',{name:/4 Punkte/}).waitFor()
    await page.getByLabel('Streckenname').fill(title+' Loop')
    await button('Strecke speichern').click()
    await page.locator('h1').filter({hasText:title+' Loop'}).waitFor()
    const version = new URL(page.url()).searchParams.get('id')
    assert.match(version,/^local-[a-f0-9-]+$/)
    assert.notEqual(version,original)
    const checkStorage = async () => assert.equal(await page.evaluate(() =>
      [localStorage,sessionStorage].some(storage => Object.keys(storage).some(key =>
        key.startsWith('runnit:practice:') || storage.getItem(key)?.includes('Aero Park')))),false)
    await checkStorage()
    const trace = page.locator('svg[aria-label="Streckenskizze ohne Straßen"] polyline').last()
    const vertices = (await trace.getAttribute('points')).trim().split(' ')
    assert.equal(vertices.length,4)
    assert.equal(vertices.at(-1),vertices[0])
    await capture('loop')
    await button('Entwurf löschen').click()
    await button('Behalten').click()
    await page.getByRole('heading',{name:title+' Loop',exact:true}).waitFor()
    await button('Entwurf löschen').click()
    await button('Endgültig löschen').click()
    await link('Neue Strecke erstellen').waitFor()
    assert.equal(await link(/Aero Park Loop/).count(),0)
    await link(/Aero Park/).waitFor()
    await link(/Aero Park/).click()
    await page.waitForURL(detail)
    assert.equal((await trace.getAttribute('points')).trim().split(' ').length,3)
    await checkStorage()
    // Reload with another account. No geometry may survive in Web Storage.
    await switchSession(other,detail)
    await page.getByText(/Strecke nicht verfügbar/).first().waitFor()
    assert.doesNotMatch(await page.locator('body').innerText(),/Aero Park/)
    assert.equal(await link(/Neue Version/).count(),0)
    await switchSession(owner,detail)
    await page.getByText(/Strecke nicht verfügbar/).first().waitFor()
    await checkStorage()
    assert.equal(searches,1)
    assert.deepEqual(errors,[])
    await context.close()
    console.log(width,'ok: synthetic footway, local loop, original version and account isolation')
  }
} finally { await browser.close() }
