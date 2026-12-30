// node scripts/qa-account-routes.mjs dist /tmp/routes
// Production entry, synthetic sessions, intercepted HTTP only. No live map or routing service.
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { mkdir, readdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'
import { lengthOf } from '../src/street/geometry.ts'

const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const [dist, output] = process.argv.slice(2)
assert.ok(dist && output, 'Expected offline preview dist and screenshot directory')
await mkdir(output, {recursive:true})
const root = resolve(dist)
// Vite can name the shared MapLibre chunk after another module. Identify the
// runtime by its canvas container, ignoring the eagerly loaded stylesheet.
const mapScripts = new Set()
for (const file of await readdir(resolve(root,'assets'))) {
  if (file.endsWith('.js') && (await readFile(resolve(root,'assets',file),'utf8')).includes('maplibregl-canvas-container'))
    mapScripts.add('/assets/'+file)
}
assert.ok(mapScripts.size, 'Expected a MapLibre runtime in the production bundle')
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
const title = 'Aero Park'
const backend = 'https://runnit-preview.invalid'
const table = '/rest/v1/private_courses'
const legacy = {status:404,json:{code:'PGRST205',message:"Could not find the table 'public.private_courses' in the schema cache"}}
const fields = 'id,user_id,name,points,meters,parent_id,created_at'
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try {
  const sizes=[[390,844],[320,568],[440,956],[844,390],[390,844,true]]
  const offset=process.env.STREET_QA_ROUTES_OFFSET==='1'
  for (const [width,height,enabled=false] of offset?sizes.slice(0,4):sizes) {
    const context = await browser.newContext({viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'})
    const errors = []
    await context.grantPermissions(['geolocation'],{origin})
    await context.addInitScript(()=>{
      window.gps=[]
      Object.defineProperty(navigator,'geolocation',{value:{
        getCurrentPosition:(resolve,reject,options)=>window.gps.push({resolve,reject,options}),
        watchPosition:()=>{throw Error('Unexpected location watch')}
      }})
    })
    let current = owner, requested = false, searches = 0
    let probes = 0, directories = 0, ownerReads = 0, otherReads = 0, writes = 0, deletes = 0
    let row, id, optedIn = false
    const readback = Promise.withResolvers()
    const resumeTile = Promise.withResolvers()
    let tile, terrainLoads=0, allowTerrain=false
    let mapRequested=false
    await context.routeWebSocket('**/*', socket => socket.close())
    await context.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url()), path = url.pathname
      if (url.origin===origin && mapScripts.has(path)) mapRequested=true
      if (allowTerrain && req.method()==='GET' &&
          url.href==='https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/4096/3867.png' &&
          !req.headers().authorization && !req.headers().referer && !req.headers().cookie) {
        const index=++terrainLoads
        if(index===1) {
          await resumeTile.promise
        }
        return route.fulfill({headers:{'access-control-allow-origin':origin},contentType:'image/png',
          body:index===2?Buffer.from('invalid'):tile}).catch(()=>{})
      }
      if (isInboxRPC(path)) return unavailableInbox(route, current, 'summary', errors)
      if (url.origin === backend && req.headers().authorization === 'Bearer '+current.access_token) {
        const query = url.searchParams
        if (req.method()==='GET' && path===table && query.get('user_id')==='eq.'+current.user.id) {
          const owned = row?.user_id===current.user.id
          if (query.get('select')==='id,user_id' && query.get('limit')==='1' && !query.has('id')) {
            probes++
            return route.fulfill(enabled?{json:owned?[{id,user_id:current.user.id}]:[]}:legacy)
          }
          if (query.get('select')===fields && query.get('limit')==='100' && !query.has('id')) {
            directories++
            // Include another version with a closer start than the first row.
            const loop=[[0.003,10.003],[0.005,10.003],[0.005,10.005],[0.003,10.003]]
            const otherCourse={...row,id:'30000000-0000-4000-8000-000000000552',
              created_at:'2026-02-28T10:00:00Z',name:'Küstenrunde',points:loop,meters:lengthOf(loop)}
            return route.fulfill(enabled?{json:owned?[row,otherCourse]:[]}:legacy)
          }
          if (enabled && id && query.get('select')===fields && query.get('id')==='eq.'+id) {
            if (current===owner) {
              ownerReads++
              if (ownerReads===1) await readback.promise
            } else otherReads++
            return route.fulfill({json:owned?[row]:[]})
          }
        }
        if (enabled && req.method()==='POST' && path==='/rest/v1/rpc/shared_courses' &&
            isDeepStrictEqual(req.postDataJSON(),{p_action:'list',p_id:null,p_course:null}))
          return route.fulfill({json:{ok:true,items:[]}})
        if (enabled && req.method()==='POST' && path==='/rest/v1/rpc/shared_courses' &&
            isDeepStrictEqual(req.postDataJSON(),{p_action:'mine',p_id:null,p_course:null}))
          return route.fulfill({status:404,json:{code:'PGRST202',message:'Missing sharing interface'}})
        if (enabled && current===owner && req.method()==='POST' && path==='/rest/v1/rpc/save_private_course') {
          const body = req.postDataJSON()
          if (optedIn && ++writes===1 && /^[a-f0-9-]{36}$/.test(body.p_id) &&
              isDeepStrictEqual(body,{p_id:body.p_id,p_user_id:owner.user.id,p_name:title,p_points:fast,p_parent_id:null})) {
            // Server committed the version. The gateway lost its acknowledgement.
            id = body.p_id
            row = {id,user_id:owner.user.id,name:title,points:fast,parent_id:null,
              meters:lengthOf(fast),created_at:'2026-03-01T10:00:00Z'}
            return route.fulfill({status:502,json:{message:'Bad Gateway'}})
          }
        }
        if (enabled && current===owner && row && req.method()==='POST' && path==='/rest/v1/rpc/delete_private_course' &&
            isDeepStrictEqual(req.postDataJSON(),{p_id:id,p_user_id:owner.user.id})) {
          // A negative acknowledgement requires a fresh read before another attempt.
          if (++deletes===1) return route.fulfill({json:false})
          row = undefined
          return route.fulfill({json:true})
        }
      }
      if (url.origin === backend && path==='/rest/v1/rpc/list_beta_runnit_records' &&
          req.method()==='POST' && req.headers().authorization==='Bearer '+current.access_token)
        return route.fulfill({json:[]})
      if (req.method() === 'GET') {
        if (url.origin === origin && !path.startsWith('/api/')) {
          const file = resolve(root,req.isNavigationRequest() ? 'index.html' : '.'+path)
          if (file.startsWith(root+sep)) return route.fulfill({path:file}).catch(() => route.abort())
        }
        if (url.origin === backend &&
            req.headers().authorization === 'Bearer '+current.access_token) {
          if (path === '/auth/v1/user') return route.fulfill({json:current.user})
          if (path === '/rest/v1/users') return route.fulfill({json:[{id:current.user.id,leaderboard_opt_in:false}]})
          if (path === '/rest/v1/duels' && url.searchParams.get('or')?.includes(current.user.id))
            return route.fulfill({json:[]})
          if (['/rest/v1/duel_results','/rest/v1/ghost_run_sessions'].includes(path) &&
              url.searchParams.get('user_id') === 'eq.'+current.user.id) return route.fulfill({json:[]})
        }
        if (requested && searches === 0 && url.origin === 'https://routing.openstreetmap.de' &&
            path === '/routed-foot/route/v1/driving/'+(offset?[...fast,start]:[start,end])
              .map(p=>p.map(n=>n.toFixed(6)).join(',')).join(';') &&
            url.searchParams.get('alternatives') === 'true' && !req.headers().authorization) {
          searches++
          // The second path takes less time despite being longer.
          return route.fulfill({headers:{'access-control-allow-origin':origin},
            json:{code:'Ok',routes:offset
              ? [walk([...fast,start],420),walk([...fast,[0,10.00027]],240)]
              : [walk(slow,420),walk(fast,240)]}})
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
    const checkStorage = async () => assert.equal(await page.evaluate(() =>
      [localStorage,sessionStorage].some(storage => Object.keys(storage).some(key =>
        key.startsWith('runnit:practice:') || /Aero Park|10[.]002/.test(storage.getItem(key))))),false)
    const trace = page.locator('svg[aria-label="Streckenskizze ohne Straßen"] polyline').last()
    async function capture(name) {
      if (width>height && (name==='editor'||name==='detail')) {
        const header=page.locator('.rt-titlebar')
        const controls=header.locator(':scope > a,:scope > button')
        assert.equal(await controls.count(),2)
        for(const control of await controls.all())await control.click({trial:true,timeout:2000})
        assert.ok(await header.evaluate(el=>el.getBoundingClientRect().width<innerWidth*.6),
          'Title bar overlaps the other column in '+name)
      }
      if (enabled) name='private-'+name
      await page.evaluate(async () => { await document.fonts.ready })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),name+' overflow at '+width)
      await page.screenshot({path:resolve(output,name+'-'+width+'.png'),animations:'disabled'})
      assert.deepEqual(errors,[])
    }
    await page.goto(origin+'/?classic=1')
    await switchSession(owner,origin+'/home')
    await page.locator('h1').filter({hasText:'AeroPilot'}).waitFor()
    await page.locator('.sr-home[aria-busy=false]').waitFor()
    await page.getByRole('button',{name:'Tutorial überspringen'}).click()
    await capture('home')
    await link(/Street Routes/i).click()
    await page.waitForURL(origin+'/routes')
    await link('Neue Strecke erstellen').waitFor()
    const emptyPrivate = page.getByText(/Wähle beim Speichern.*Privat/)
    if (enabled) await emptyPrivate.waitFor()
    else await page.getByText('Privater Speicher ist noch nicht verfügbar.',{exact:true}).waitFor()
    await capture('directory')
    assert.equal(mapRequested,false,'Home and the route directory must open without MapLibre')
    if (enabled) {
      await link('Community-Strecken').click()
      await page.getByRole('heading',{name:'Community-Strecken'}).waitFor()
      assert.equal(mapRequested,false,'The community directory must open without MapLibre')
      await link('Meine Strecken').click()
      await emptyPrivate.waitFor()
    }
    await link('Neue Strecke erstellen').click()
    await page.getByText('Lokale Skizze',{exact:true}).waitFor()
    assert.equal(mapRequested,true,'The editor needs MapLibre for local projection')
    await capture('new')
    await page.getByText('Wegpunkt per Koordinaten').click()
    for (const [lon,lat] of (offset?[...fast,start]:[start,end])) {
      await page.getByLabel('Breitengrad, Längengrad').fill(lat+', '+lon)
      await button('Wegpunkt hinzufügen').click()
    }
    await page.getByText('Wegpunkt per Koordinaten').click()
    await page.getByText(/FOSSGIS erhält/).waitFor()
    assert.equal(await page.locator('.rt-commit button').count(),0)
    assert.equal(searches,0)
    assert.deepEqual(errors,[])
    requested = true
    await button('Schnellsten Fußweg suchen').click()
    await page.getByText('Schnellster Fußweg',{exact:true}).waitFor()
    requested = false
    assert.match(await page.locator('.rt-choices [aria-pressed=true]').innerText(),/4 min/)
    if(offset){
      const name=page.getByLabel('Streckenname')
      await page.locator('.rt-summary').evaluate(el=>el.scrollIntoView({block:'start'}))
      await capture('offset')
      assert.match(await name.getAttribute('placeholder'),/^Street Run · /)
      await page.getByText(/Dieser Fußweg hat ein separates Ziel B/).waitFor()
      await page.locator('.rt-choices button').nth(1).click()
      assert.match(await name.getAttribute('placeholder'),/^Rundkurs · /)
      assert.equal(await page.getByText(/Dieser Fußweg hat ein separates Ziel B/).count(),0)
      await page.locator('.rt-choices button').first().click()
      const selected=await name.getAttribute('placeholder')
      assert.match(selected,/^Street Run · /)
      await button('Nur vorübergehend behalten').click()
      await page.getByRole('heading',{name:selected,exact:true}).waitFor()
      await page.getByText('A → B',{exact:true}).waitFor()
      await capture('offset-detail')
      const badges=await page.locator('svg[aria-label="Streckenskizze ohne Straßen"] g:has(text) circle')
        .evaluateAll(els=>els.map(el=>{const {x,y,width,height}=el.getBoundingClientRect();return {x,y,width,height}}))
      assert.equal(badges.length,2)
      const [a,b]=badges
      assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>a.width,'Start and finish badges overlap')
      assert.equal(searches,1)
      assert.equal(writes,0)
      await checkStorage()
      await context.close()
      console.log(width,'ok: separate B and closed alternative with the same requested stops')
      continue
    }
    await page.getByLabel('Streckenname').fill(title)
    await page.getByText('Privater Speicher wird geprüft …').waitFor({state:'hidden'})
    assert.ok(probes>0 && directories>0)
    assert.equal(await button('Öffentlich').count(),0)
    if (enabled) {
      await button('Privat').waitFor()
      assert.equal(await button('Diese Sitzung').getAttribute('aria-pressed'),'true')
      assert.equal(await button('Privat').getAttribute('aria-pressed'),'false')
      assert.equal(writes,0)
      await button('Privat').click()
      assert.equal(await button('Privat').getAttribute('aria-pressed'),'true')
      assert.equal(writes,0)
      optedIn=true
    } else {
      assert.equal(await button('Privat').count(),0)
      assert.equal(await page.locator('.rt-editor [role=alert]').count(),0)
    }
    await page.evaluate(() => window.scrollTo(0,0))
    await capture('editor')
    if (!enabled && width>=390 && height>530) {
      const save=await button('Nur vorübergehend behalten').boundingBox()
      const dock=await page.locator('.runnit-game-dock,.aero-dock').boundingBox()
      assert.ok(save.y+save.height<=dock.y,'Save hidden by dock at '+width)
    }
    if (enabled) {
      const editor = page.url()
      const exactRead = page.waitForRequest(req=>{
        const url=new URL(req.url())
        return id && req.method()==='GET' && url.origin===backend && url.pathname===table &&
          url.searchParams.get('id')==='eq.'+id && url.searchParams.get('user_id')==='eq.'+owner.user.id
      })
      try {
        await Promise.all([button('Privat speichern').click(),exactRead])
        assert.equal(page.url(),editor,'Must await readback before leaving editor')
        assert.equal(writes,1)
        await page.locator('.rt-titlebar a').click()
        assert.equal(page.url(),editor)
        assert.equal(await page.locator('.rt-exit[open]').count(),0)
      } finally { readback.resolve() }
      const detail=origin+'/routes?id='+id
      const heading=page.getByRole('heading',{name:title,exact:true})
      await page.waitForURL(detail)
      await heading.waitFor()
      assert.equal((await trace.getAttribute('points')).trim().split(' ').length,3)
      await capture('detail')
      // Synthetic Terrarium samples. The tile contains no location metadata.
      tile=Buffer.from(await page.evaluate(()=>{
        const canvas=document.createElement('canvas')
        canvas.width=canvas.height=256
        const ctx=canvas.getContext('2d')
        for(let y=0;y<256;y++) {
          ctx.fillStyle='rgb(128,'+(255-y)+',0)'
          ctx.fillRect(0,y,256,1)
        }
        return canvas.toDataURL().split(',')[1]
      }),'base64')
      const section=page.locator('.sr-height')
      await section.locator('summary').click()
      await section.getByText(/Amazon Web Services/).waitFor()
      assert.equal(terrainLoads,0)
      const load=button('Höhen von AWS laden')
      allowTerrain=true
      try {
        await Promise.all([page.waitForRequest("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/4096/3867.png"), load.click()])
        await button('Laden abbrechen').click()
        await load.waitFor()
      } finally { resumeTile.resolve() }
      await load.click()
      await section.getByText(/Keine vollständigen Höhendaten/).waitFor()
      assert.equal(await section.locator('output').count(),0)
      await load.click()
      const heightSlider=page.getByRole('slider',{name:'Stelle auf der Strecke'})
      await heightSlider.waitFor()
      allowTerrain=false
      assert.equal(terrainLoads,3)
      const first=await heightSlider.getAttribute('aria-valuetext')
      assert.match(first,/^0 m ab Start/)
      await heightSlider.press('End')
      const last=await heightSlider.getAttribute('aria-valuetext')
      assert.match(last,/^441 m ab Start/)
      assert.notEqual(last.split('ca. ')[1],first.split('ca. ')[1])
      await section.evaluate(el=>el.scrollIntoView({block:'center'}))
      await capture('height')
      await checkStorage()
      mapRequested=false
      await page.goto(origin+'/routes')
      await link(/Aero Park/).waitFor()
      await capture('saved')
      assert.equal(mapRequested,false,'Saved course sketches must not load MapLibre')
      const search=page.getByRole('searchbox',{name:'Strecken suchen'})
      const cards=page.locator('.rt-directory .rt-course')
      const near=button('Nach Nähe sortieren')
      assert.equal(await page.evaluate(()=>window.gps.length),0)
      assert.equal(await cards.count(),2)
      const single=page.locator('.rt-course[data-single]')
      assert.equal(await single.count(),0)
      const cdp=await context.newCDPSession(page)
      try{
        await search.fill('Aero Park')
        await single.waitFor()
        assert.match(await single.innerText(),/441 m · A → B/)
        await single.getByText('Strecke prüfen').waitFor()
        for(const [w,h,top,bottom] of [[320,568,0,0],[375,812,44,34],[390,844,47,34],[402,874,62,34],[440,956,62,34],[844,390,0,0]]){
          await page.setViewportSize({width:w,height:h})
          await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,bottom,left:0,right:0}})
          await page.evaluate(async()=>{
            scrollTo(0,0)
            await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
          })
          const layout=await single.evaluate(el=>{
            const dock=document.querySelector('.aero-base').getBoundingClientRect()
            const box=el.getBoundingClientRect()
            const corners=[box.left+14,box.right-14].every(x=>[box.top+14,box.bottom-14]
              .every(y=>el.contains(document.elementFromPoint(x,y))))
            const community=document.querySelector('.rt-discover').getBoundingClientRect()
            const tip=document.querySelector('.run-tip')?.getBoundingClientRect()
            const heading=document.querySelector('.rt-heading').getBoundingClientRect()
            return {clear:!tip || tip.bottom<=Math.min(community.top,heading.top),
              gap:dock.top-Math.max(box.bottom,community.bottom),overflow:document.documentElement.scrollWidth-innerWidth,
              corners,sketch:el.querySelector('.rt-sketch').getBoundingClientRect().width}
          })
          assert.ok(layout.overflow<=0,'Horizontal overflow at '+w)
          assert.ok(layout.clear,'Coach covers directory at '+w)
          assert.ok(layout.corners,'Corners must open the route at '+w)
          assert.ok(layout.gap>=6,'Single result covered by dock at '+w+' gap '+layout.gap)
          if(h>=812){
            assert.ok(layout.sketch>=125,'Sketch too small at '+w)
          }
          assert.equal(await page.evaluate(()=>window.gps.length),0)
          await page.screenshot({path:resolve(output,'single-'+w+'.png'),animations:'disabled'})
        }
      }finally{
        await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{}})
        await cdp.detach()
        await page.setViewportSize({width,height})
        await search.fill('')
      }
      assert.match(await cards.first().innerText(),/Aero Park/)
      await search.fill('  KU\u0308sTE ')
      assert.equal(await cards.count(),1)
      assert.match(await cards.first().innerText(),/Küstenrunde/)
      assert.match(await single.innerText(),/Rundkurs/)
      await search.fill('Kein Treffer')
      await page.getByText('Keine passende Strecke gefunden.').waitFor()
      assert.equal(await single.count(),0)
      await button('Rundkurse').click()
      assert.equal(await search.inputValue(),'')
      assert.equal(await cards.count(),1)
      assert.match(await cards.first().innerText(),/Küstenrunde/)
      await button('Meine Strecken').click()
      assert.equal(await page.evaluate(()=>window.gps.length),0)
      const reads=directories
      await near.click()
      await button('Standortsuche abbrechen').click()
      const fix=i=>page.evaluate(index=>{
        const {options,resolve}=window.gps[index]
        resolve({coords:{longitude:0.0031,latitude:10.0031,accuracy:8},timestamp:Date.now()})
        return options.maximumAge
      },i)
      assert.equal(await fix(0),0)
      await near.click()
      assert.equal(await fix(1),0)
      await page.getByText('Luftlinie zum Start · GPS ± 8 m').waitFor()
      assert.match(await cards.first().innerText(),/Küstenrunde/)
      assert.match(await cards.first().innerText(),/16 m entfernt/)
      await capture('nearby')
      await button('Entfernung ausblenden').click()
      assert.match(await cards.first().innerText(),/Aero Park/)
      assert.equal(await page.getByText(/m entfernt/).count(),0)
      assert.equal(page.url(),origin+'/routes')
      assert.equal(directories,reads)
      assert.equal(await page.evaluate(()=>[localStorage,sessionStorage].some(storage=>
        Object.values(storage).some(value=>String(value).includes('10.0031')))),false)
      await checkStorage()
      await link(/Aero Park/).click()
      await heading.waitFor()
      await section.locator('summary').waitFor()
      assert.equal((await trace.getAttribute('points')).trim().split(' ').length,3)
      assert.equal(mapRequested,true,'Opening a saved route must load its map')
      assert.equal(terrainLoads,3,'Opening a saved route must not request elevation tiles')
      await switchSession(other,detail)
      await page.getByText(/Strecke nicht verfügbar/).first().waitFor()
      assert.ok(otherReads>0)
      assert.doesNotMatch(await page.locator('body').innerText(),/Aero Park/)
      assert.equal(await link(/Neue Version/).count(),0)
      assert.equal(await button('Version löschen').count(),0)
      await checkStorage()
      await switchSession(owner,detail)
      await heading.waitFor()
      assert.ok(ownerReads>=2)
      assert.equal(await section.locator('output').count(),0)
      assert.equal(await section.getAttribute('open'),null)
      assert.equal(terrainLoads,3)
      await button('Version löschen').click()
      await button('Behalten').click()
      assert.equal(deletes,0)
      await button('Version löschen').click()
      await button('Endgültig löschen').click()
      await page.getByText(/Löschung nicht bestätigt/).waitFor()
      assert.equal(page.url(),detail)
      assert.equal(deletes,1)
      assert.equal(await heading.count(),0)
      assert.equal(await button('Endgültig löschen').count(),0)
      const beforeRecheck=ownerReads
      await button('Strecke erneut prüfen').click()
      await heading.waitFor()
      assert.equal(ownerReads,beforeRecheck+1)
      assert.equal(deletes,1)
      await button('Version löschen').click()
      await button('Endgültig löschen').click()
      await page.waitForURL(origin+'/routes')
      await emptyPrivate.waitFor()
      assert.equal(await link(/Aero Park/).count(),0)
      await page.goto(detail)
      await page.getByText(/Strecke nicht verfügbar/).first().waitFor()
      assert.equal(deletes,2)
      assert.equal(writes,1)
      assert.equal(searches,1)
      await checkStorage()
      assert.deepEqual(errors,[])
      await context.close()
      console.log(width,'ok: private opt-in, lost acknowledgement, owner readback, account switch and delete')
      continue
    }
    await button('Nur vorübergehend behalten').click()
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
    await button('Nur vorübergehend behalten').click()
    await page.locator('h1').filter({hasText:title+' Loop'}).waitFor()
    const version = new URL(page.url()).searchParams.get('id')
    assert.match(version,/^local-[a-f0-9-]+$/)
    assert.notEqual(version,original)
    await checkStorage()
    const vertices = (await trace.getAttribute('points')).trim().split(' ')
    assert.equal(vertices.length,4)
    assert.equal(vertices.at(-1),vertices[0])
    await page.getByText('Rundkurs',{exact:true}).waitFor()
    await page.getByText('Version',{exact:true}).waitFor()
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
    // Changing the name alone is an edit. Discard it without creating a
    // second version, then leave the unchanged original without prompting.
    await link(/Neue Version/).click()
    await page.getByLabel('Streckenname').fill('Aero Park Test')
    await page.locator('.rt-titlebar a').click()
    await button('Änderungen verwerfen').click()
    await page.waitForURL(origin+'/routes')
    assert.equal(await link(/Aero Park Test/).count(),0)
    await link(/Aero Park/).click()
    await link(/Neue Version/).click()
    await page.getByLabel('Streckenname').waitFor()
    await page.locator('.rt-titlebar a').click()
    await page.waitForURL(origin+'/routes')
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
