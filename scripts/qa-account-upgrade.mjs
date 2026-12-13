// Exercise the normal production entry, with all network traffic intercepted.
// Use only the offline preview build. No live credentials, devices or backend.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const [previous, candidate, output] = process.argv.slice(2)
assert(previous && candidate && output, 'Expected 951 dist, candidate dist and screenshot directory')
await mkdir(output, {recursive:true})
const origin = 'http://127.0.0.1:4173'
const sessionKey = 'sb-runnit-preview-auth-token'
function account(n, display_name, elapsed_ms) {
  const id = '10000000-0000-4000-8000-00000000000' + n
  return {
    session: { access_token:'synthetic-'+n, refresh_token:'fixture-'+n, expires_at:Math.floor(Date.now()/1000)+3600,
      user:{id, user_metadata:{display_name}, app_metadata:{provider:'email'}, aud:'authenticated'} },
    run:{id:'20000000-0000-4000-8000-00000000000'+n, user_id:id, created_at:'2026-09-10T12:00:00Z',
      target_distance_m:75, run_state:'finished', elapsed_ms, observed_distance_m:75, steps_count:36,
      motion_permission:'granted', motion_samples:300, motion_gaps:0, interrupted:false, max_speed_mps:8, max_accel_mps2:2},
  }
}
const a = account(1,'AeroPilot',12340), b = account(2,'NeonRush',14560)
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try {
  const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
  let root = resolve(previous), current = a
  const errors = []
  context.on('page', p => p.on('pageerror', e => errors.push(e.message)))
  await context.routeWebSocket('**/*', socket => socket.close())
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname
    if (url.origin === origin && !path.startsWith('/api/')) {
      const file = resolve(root, req.isNavigationRequest() ? 'index.html' : '.'+path)
      if (file.startsWith(root+sep)) return route.fulfill({path:file}).catch(() => route.abort())
    }
    if (url.origin === 'https://runnit-preview.invalid' && req.method() === 'GET' &&
        req.headers().authorization === 'Bearer '+current.session.access_token) {
      if (path === '/auth/v1/user') return route.fulfill({json:current.session.user})
      if (path === '/rest/v1/users') return route.fulfill({json:[{id:current.session.user.id,leaderboard_opt_in:false}]})
      if (['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path) &&
          url.searchParams.get('user_id') === 'eq.'+current.session.user.id)
        return route.fulfill({json:path.endsWith('sessions') ? [current.run] : []})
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
    await page.screenshot({path:resolve(output,name+'.png'), animations:'disabled'})
  }
  for(const phase of ['951','upgrade','restart','switch','return']) {
    if (phase === 'upgrade') root = resolve(candidate)
    if (phase === 'switch' || phase === 'return') await switchSession(phase === 'switch' ? b : a)
    await page.close()
    page = await context.newPage()
    page.setDefaultTimeout(5000)
    await page.goto(origin+'/home')
    const name = current.session.user.user_metadata.display_name
    await page.getByText(name,{exact:true}).first().waitFor()
    await capture(phase+'-home')
    await page.goto(origin+'/ghost-run')
    const rows = page.locator('.runnit-ghost-metric').filter({hasText:/75 M/i})
    await rows.first().waitFor()
    assert.equal(await rows.count(),1)
    assert.ok((await rows.innerText()).includes((current.run.elapsed_ms/1000).toFixed(2)))
    if (phase !== '951') {
      assert.match(await rows.innerText(),/Archiv/i)
      assert.deepEqual(await page.locator('.runnit-ghost-targets button').evaluateAll(nodes=>nodes.map(el=>parseInt(el.textContent))),[50,60,100])
    }
    await capture(phase+'-sprint')
    assert.equal(await page.evaluate(()=>localStorage.getItem('runnit:sfx-volume')),'0.37')
    assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).user.id,sessionKey),current.session.user.id)
    assert.deepEqual(errors,[])
    console.log(phase,'ok')
  }
} finally { await browser.close() }
