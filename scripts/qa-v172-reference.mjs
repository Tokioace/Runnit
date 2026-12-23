// Node 24, installed lockfile dependencies and Playwright. No live services.
// STREET_QA_BROWSER=/usr/bin/chromium node scripts/qa-v172-reference.mjs /tmp/v172-reference
// Add STREET_QA_SOCIAL=1 for the original appointment and Crew screens.
// Add STREET_QA_ROUTES=1 for the original directory and tab-only course.
// Add STREET_QA_STATS=1 for /stats before and after a synthetic legacy run.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const revision = '1a000edaa10e642893cf4a7b80707caffd632c52'
const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const repo = fileURLToPath(new URL('../',import.meta.url))
const output = resolve(process.argv[2] || await mkdtemp(resolve(tmpdir(),'v172-reference-')))
await mkdir(output,{recursive:true})
const app = await mkdtemp(resolve(tmpdir(),'v172-original-'))
const root = resolve(app,'.street-build')
try {
  // Always build the pinned Street entry from the committed sources, even
  // when this script runs in a later worktree with modified native screens.
  const archive = resolve(app,'sources.tar')
  execFileSync('git',['archive','-o',archive,revision,'--','.',':!node_modules',':!dist'],{cwd:repo})
  execFileSync('tar',['-xf',archive,'-C',app])
  await symlink(resolve(process.env.STREET_QA_MODULES || resolve(repo,'node_modules')),resolve(app,'node_modules'),'dir')
  execFileSync(process.execPath,['node_modules/vite/bin/vite.js','build','--mode','street','--config','vite.street.ts'],
    {cwd:app,stdio:['ignore','ignore','pipe']})
  const { database, handler } = await import(pathToFileURL(resolve(app,'server/street.mjs')).href)
  const db = database()
  const api = handler(db)
  const server = createServer((req,res) => api(req,res,() => { res.writeHead(404); res.end() }))
  let browser
  try {
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    const origin = 'http://127.0.0.1:'+server.address().port
    browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
    const context = await browser.newContext({baseURL:origin,isMobile:true,hasTouch:true,deviceScaleFactor:1,
      viewport:{width:390,height:844},timezoneId:'UTC',serviceWorkers:'block',reducedMotion:'reduce'})
    const errors = [], frames = []
    await context.routeWebSocket('**/*', socket => socket.close())
    await context.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url())
      if (url.origin === origin) {
        if (url.pathname === '/api/street' && req.method() === 'POST') return route.continue()
        const file = resolve(root,req.isNavigationRequest() ? 'index.html' : '.'+url.pathname)
        if (req.method() === 'GET' && file.startsWith(root+sep))
          return route.fulfill({path:file}).catch(() => route.abort())
      }
      errors.push('blocked '+url.origin)
      return route.abort('blockedbyclient')
    })
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.message))
    page.on('response', r => { if (r.status()>=400) errors.push(r.status()+' '+new URL(r.url()).pathname) })
    async function capture(scene) {
      for (const [width,height] of [[390,844],[320,568]]) {
        await page.setViewportSize({width,height})
        await page.evaluate(async () => {
          scrollTo(0,0)
          await document.fonts.ready
          // A look switch can replace an in-flight portrait. Only retry when
          // its source actually changed. A broken current asset still fails.
          await Promise.all([...document.images].filter(el=>el.currentSrc).map(async el=>{
            const src=el.currentSrc
            try {await el.decode()} catch (error) {
              if(!el.isConnected)return
              if(el.currentSrc===src)throw error
              await el.decode()
            }
          }))
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
        })
        if (scene.startsWith('creator')) await page.locator('canvas.kit-canvas:visible').waitFor()
        const file = scene+'-'+width+'.png'
        await page.screenshot({path:resolve(output,file),animations:'disabled'})
        assert.deepEqual(errors,[])
        frames.push({file,width,height,path:page.url().slice(origin.length)})
      }
      await page.setViewportSize({width:390,height:844})
      console.log(scene,'ok')
    }
    await page.goto('/intro')
    await page.locator('.run-film.shot-8').waitFor()
    await capture('intro-title')
    await page.goto('/login')
    await page.getByRole('button',{name:'Anmelden',exact:true}).waitFor()
    await capture('login')
    if(process.env.STREET_QA_GUEST==='1'){
      await page.goto('/profile')
      await page.locator('.st-guest').waitFor()
      await capture('guest-profile')
      await page.locator('.st-entry a[href="/runner"]').click()
      await page.getByRole('button',{name:'Look speichern'}).waitFor()
      await capture('creator-guest')
    }
    await page.goto('/login?register=1')
    const form = page.locator('form').first()
    await form.locator('input:not([type=password]):visible').first().fill('AeroPilot')
    await form.locator('input[type=password]:visible').fill('Synthetic-Test-Only')
    await form.getByRole('button',{name:'Konto erstellen'}).click()
    const tutorial = page.getByRole('dialog',{name:'Tutorial'})
    await tutorial.waitFor()
    await capture('tutorial')
    await tutorial.getByRole('button',{name:'Tutorial überspringen'}).click()
    await tutorial.waitFor({state:'hidden'})
    await page.goto('/?distance=60&mode=solo')
    await page.locator('.sr-welcome h1').filter({hasText:'AeroPilot'}).waitFor()
    await page.locator('.sr-welcome progress').waitFor()
    await page.locator('.sr-board-body[aria-busy=false]').waitFor()
    await capture('home')
    for (const mode of ['solo','ghost','live']) {
      await page.goto('/races?distance=60&mode='+mode)
      await page.locator('.sr-race-hero[data-mode='+mode+']').waitFor()
      await capture('races-'+mode)
    }
    await page.goto('/profile')
    await page.locator('.st-entry h1').filter({hasText:'AeroPilot'}).waitFor()
    await page.locator('.st-entry progress').waitFor()
    await capture('profile')
    await page.goto('/settings')
    await page.locator('.run-prefs').waitFor()
    await capture('settings')
    await page.goto('/runner')
    await page.getByRole('button',{name:'Look speichern'}).waitFor()
    await page.locator('canvas.kit-canvas:visible').waitFor()
    await capture('creator')
    await page.getByRole('button',{name:'Frau',exact:true}).click()
    await capture('creator-second')
    await page.goto('/leaderboard?distance=60&all=1')
    await page.locator('.soc-unclaimed').waitFor()
    await capture('rankings-empty')
    if(process.env.STREET_QA_SOCIAL==='1'){
      await page.goto('/rivals')
      await page.getByRole('button',{name:'Termine',exact:true}).click()
      await page.getByText(/Rennanfragen und Crew-Termine/).waitFor()
      await capture('calendar-empty')
      await page.getByRole('button',{name:'Crew',exact:true}).click()
      await page.getByPlaceholder('Crew-Name').waitFor()
      await capture('crews-empty')
    }
    if(process.env.STREET_QA_ROUTES==='1'){
      // Exercise V172's own offline sketch without requesting a tile, GPS or routing.
      await page.addInitScript(()=>{
        if(location.pathname!=='/routes')return
        const getContext=HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext=function(type,...args){
          return /webgl/i.test(type)?null:getContext.call(this,type,...args)
        }
      })
      await page.goto('/routes')
      await page.locator('.rt-first').waitFor()
      await capture('routes-directory')
      await page.getByRole('link',{name:'Neue Strecke erstellen'}).click()
      const sketch=page.getByRole('img',{name:'Streckenskizze ohne Straßen'})
      await page.getByText('Standort oder Koordinaten wählen',{exact:true}).waitFor()
      const button=name=>page.getByRole('button',{name,exact:true})
      await button('Manuell').click()
      const coordinates=page.locator('.rt-manual summary')
      await coordinates.click()
      // Same synthetic polyline as the fast fixture in qa-account-routes.mjs.
      for(const [lon,lat] of [[0,10],[0,10.002],[0.002,10.002]]){
        await page.getByLabel('Breitengrad, Längengrad').fill(lat+', '+lon)
        await button('Wegpunkt hinzufügen').click()
      }
      await coordinates.click()
      await page.getByRole('heading',{name:/3 Punkte/}).waitFor()
      await page.getByLabel('Streckenname').fill('Aero Park')
      await button('Diese Sitzung').click()
      await button('Strecke speichern').click()
      await page.waitForURL(url=>url.pathname==='/routes'&&/^local-/.test(url.searchParams.get('id')))
      await page.getByRole('heading',{name:'Aero Park',exact:true}).waitFor()
      await page.getByText('Diese Sitzung · Street Routes',{exact:true}).waitFor()
      await sketch.waitFor()
      await capture('routes-detail')
    }
    if(process.env.STREET_QA_MAP==='1'){
      const {captureMapStates}=await import('./qa-account-map.mjs')
      const {createDistrict}=await import(pathToFileURL(resolve(app,'scripts/street-qa-district.mjs')).href)
      await captureMapStates(page,origin,capture,createDistrict)
    }
    if(process.env.STREET_QA_FINISH==='1'){
      // V172 ships historical examples only in its isolated City view.
      await page.goto('/city/stats')
      for(const [index,title,scene] of [[0,'Sieg!','duel-win'],[1,'Niederlage','duel-loss'],[3,'Im Ziel','solo']]){
        await page.locator('.st-ledger button').nth(index).click()
        await page.locator('.st-result').getByText(title,{exact:true}).waitFor()
        await capture('city-'+scene)
      }
    }
    if(process.env.STREET_QA_STATS==='1'){
      await page.goto('/stats')
      await page.locator('.st-history .st-debut').waitFor()
      assert.equal(await page.locator('.st-row').count(),0)
      await capture('stats-empty')

      // Seed only the ephemeral V172 database. A retired distance cannot be
      // raced again. Both /stats loads use the original handler and HistoryView.
      // Match AeroPilot in qa-account-upgrade.mjs with a two-endpoint legacy trace.
      const id='20000000-0000-4000-8000-000000000001'
      const created='2026-09-10T12:00:00Z'
      const trace=JSON.stringify([{ms:0,m:0},{ms:12340,m:75}])
      const inserted=db.prepare(`INSERT INTO runs(id,user_id,distance,ms,speed,accel,steps,mode,created,points,eligible)
        SELECT ?,id,75,12340,8,2,36,'solo',?,?,0 FROM users WHERE name='AeroPilot'`)
        .run(id,Date.parse(created),trace)
      assert.equal(inserted.changes,1)
      await page.reload()
      const row=page.locator(`.st-row[data-run="${id}"] .st-keepsake[data-mode="solo"]`)
      await row.waitFor()
      assert.equal(await page.locator('.st-row').count(),1)
      assert.match(await row.innerText(),/12,34\s*s/i)
      assert.equal(await row.locator('time').getAttribute('datetime'),new Date(created).toISOString())
      await page.getByRole('button',{name:'75 m',exact:true}).waitFor()
      await capture('stats-75')
    }
    await context.close()
    assert.deepEqual(errors,[])
    await writeFile(resolve(output,'reference.json'), JSON.stringify({revision,engine:'Chromium '+browser.version(),
      stats:process.env.STREET_QA_STATS==='1'?{empty:'stats-empty',seeded:'stats-75',
        fixture:'V172 in-memory SQLite only. One synthetic private 75 m solo in 12340 ms, 2026-09-10T12:00:00Z, start and finish only.'}:undefined,
      reducedMotion:true,account:'AeroPilot',data:'Empty synthetic Street account, default look. Intro title, login and optional guest screens without an account. Any city-* images show the original isolated City demo history. Any routes-* images use the original no-WebGL fallback and a tab-only manual course with synthetic points.',frames},null,2))
    console.log(frames.length,'frames in',output)
  } finally {
    try { await browser?.close() } finally {
      server.closeAllConnections()
      await new Promise(done=>server.close(done))
      db.close()
    }
  }
} finally {
  await rm(app,{recursive:true,force:true})
}
