// node scripts/qa-account-map.mjs dist /tmp/account-map
// RUNNIT_QA_951_CONTRACT=true checks 60 m admission before and after the server upgrade.
// Offline production entry. Use the same fictional district and sensor sequence
// for both builds. No device position, external tiles or live account service.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'
import { captureFinishLayout as captureStaticLayout, watchBrowserProgress } from './qa-training-progress.mjs'
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'

const center={latitude:48.761,longitude:10.237}
const style='https://tiles.openfreemap.org/styles/liberty'
const backend='https://runnit-preview.invalid'

async function installMapFix(page,legacy){
  await page.addInitScript(({position,legacy})=>{
    if(!['/map','/leaderboard'].includes(location.pathname))return
    const watches=new Map()
    const query=new URLSearchParams(location.search)
    const locatedList=query.get('view')==='list'&&!query.has('distance')
    let requests=0,last=0,accuracy=legacy||location.pathname==='/leaderboard'||locatedList?4:'denied'
    const send=(ok,fail)=>{
      if(accuracy==='denied')return fail({code:1})
      if(accuracy===null)return
      ok({timestamp:Date.now(),coords:{...position,accuracy,altitude:null,altitudeAccuracy:null,heading:null,speed:null}})
    }
    Object.defineProperty(navigator,'geolocation',{value:{
      watchPosition(ok,fail){
        requests++
        const id=++last
        const update=()=>{if(watches.has(id))send(ok,fail)}
        watches.set(id,setInterval(update,500))
        setTimeout(update,0)
        return id
      },
      clearWatch(id){clearInterval(watches.get(id));watches.delete(id)},
      getCurrentPosition(ok,fail){requests++;setTimeout(()=>send(ok,fail),0)}
    }})
    window.qaMapAccuracy=next=>{accuracy=next}
    window.qaMapWatches=()=>[...watches.keys()]
    window.qaLocationRequests=()=>requests
  },{position:center,legacy})
}

async function installMapFixtures(page,origin,factory,legacy,neighborhood=false){
  const createDistrict=factory??(await import('./street-qa-district.mjs')).createDistrict
  const district=createDistrict(origin,center,{overview:!factory,neighborhood})
  const context=page.context()
  const fixture=route=>district.handle(route)
  await context.route(style,fixture)
  await context.route(origin+'/qa/**',fixture)
  await installMapFix(page,legacy)
  return district
}

// The pinned reference harness can pass its archived district factory, which
// resolves the vector-tile libraries from the isolated lockfile installation.
export async function captureMapStates(page,origin,capture,factory,legacy=false,delays) {
  const district=await installMapFixtures(page,origin,factory,legacy)

  const button=name=>page.getByRole('button',{name,exact:true})
  const fix=accuracy=>page.evaluate(value=>window.qaMapAccuracy(value),accuracy)
  const status=text=>page.getByText(text,{exact:true}).first().waitFor()
  const marker=page.locator('.runnit-gl-gps')
  const choose=button('Startpunkt wählen')
  const mapLayers=async visible=>{
    // The pinned historical build keeps its original layout.
    if(factory)return
    const map=page.locator('[data-street-map] > .runnit-gl-canvas')
    const canvas=map.locator('.maplibregl-canvas')
    const credits=map.locator('.maplibregl-ctrl-attrib').filter({hasText:'Synthetische Vektorkarte'}).first()
    for(const node of [map,canvas,credits]){
      await node.waitFor({state:'attached'})
      assert.equal(await node.isVisible(),visible,'Map and credits must follow the map/list switch')
    }
    if(!visible)assert.equal(await canvas.evaluate(el=>{
      el.focus({preventScroll:true})
      return document.activeElement===el
    }),false,'The map behind the race list took keyboard focus')
  }
  const feed=backend+'/rest/v1/rpc/get_duels_nearby'
  const own=url=>url.origin===backend && url.pathname==='/rest/v1/duels' &&
    url.searchParams.get('status')==='eq.open' && url.searchParams.has('host_user_id')
  const mutations=[],mapRequests=[]
  const guard=req=>{
    const url=new URL(req.url())
    if(url.hostname.endsWith('.openfreemap.org') || url.pathname.startsWith('/qa/') ||
      /\/assets\/(ArcadeMapLibreView|maplibre-gl)-[^/]+\.js$/.test(url.pathname))mapRequests.push(url.href)
    if(req.method()==='GET')return
    if(url.origin===origin && url.pathname==='/api/street'){
      const {action,data}=req.postDataJSON()
      if(action==='run.save'||(action==='sprint'&&data.method!=='GET'&&
         !['rpc/street_duel_feed','rpc/get_duels_nearby','rpc/get_top_ghost_runs'].includes(data.path)))mutations.push(action)
    }
    if(legacy && url.origin===backend && url.pathname==='/rest/v1/rpc/runnit_sprint_capability' && req.method()==='POST')return
    // Both account handlers validate the exact read-only inbox payloads.
    if(!factory && url.origin===backend && isInboxRPC(url.pathname) && req.method()==='POST')return
    if(url.origin===backend && !['/rest/v1/rpc/get_duels_nearby','/rest/v1/rpc/get_top_ghost_runs',
      '/rest/v1/rpc/duel_server_clock'].includes(url.pathname))mutations.push(req.method())
  }
  const pending=async()=>{
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    assert.equal(await page.locator('.st-discovery-badge[data-state=loading]').count(),1)
    assert.equal(await page.getByText('NOCH KEINE RENNEN').count(),0)
    assert.equal(await page.getByText('0 angezeigt').count(),0)
  }
  page.on('request',guard)
  try {
    if(legacy){
      await page.goto(origin+'/map?distance=60',{waitUntil:'domcontentloaded'})
      await status('GPS ± 4 m')
      await choose.click()
      await page.getByRole('button',{name:/Startpunkt übernehmen/}).click()
      const host=page.locator('.runnit-host-setup-panel')
      const options=host.locator('.runnit-host-setup-distances')
      const selected=options.locator('[aria-pressed=true] strong')
      const reason=host.locator('#runnit-training-only[role=status]')
      const locked=host.locator('.runnit-host-setup-create[data-training-only]')
      const retry=locked.and(host.locator('button:enabled'))
      const sixty=options.getByRole('button',{name:'60 m · 1v1 nicht bestätigt'})
      const create=host.getByRole('button',{name:/Challenge erstellen/i})
      const probeURL=backend+'/rest/v1/rpc/runnit_sprint_capability'
      await reason.waitFor()
      assert.equal(await reason.textContent(),'Der Server hat 1v1 für 60 m noch nicht bestätigt.')
      assert.equal(await selected.textContent(),'60')
      await retry.filter({hasText:'Server prüfen'}).waitFor()
      assert.ok(await sixty.isEnabled())
      assert.equal(await locked.getAttribute('aria-describedby'),'runnit-training-only')
      assert.match(await locked.textContent(),/60 m · Server prüfen/i)
      await capture('legacy-host')
      for(const meters of ['50','100']){
        await options.getByRole('button',{name:new RegExp('^'+meters+'\\s*m$','i')}).tap()
        assert.equal(await selected.textContent(),meters)
        assert.equal(await reason.count(),0)
        assert.equal(await locked.count(),0)
        assert.ok(await create.isEnabled())
        assert.equal(await create.getAttribute('aria-describedby'),null)
        await sixty.tap()
        await retry.waitFor()
        assert.equal(await selected.textContent(),'60')
        assert.equal(await create.count(),0)
      }
      await Promise.all([page.waitForResponse(probeURL),retry.tap()])
      await reason.filter({hasText:'60 m sind weiterhin nicht bestätigt.'}).waitFor()
      assert.equal(await create.count(),0)
      await capture('legacy-retry')
      // Neither leaving the distance nor leaving the dialog changes the URL.
      // A late positive reply must not apply to a later draft or to the list.
      for(const leave of ['distance','dialog']){
        const gate=Promise.withResolvers()
        delays.probe=gate.promise
        let pendingProbe
        try{
          const [request]=await Promise.all([page.waitForRequest(probeURL),retry.tap()])
          pendingProbe=request
          await locked.and(host.locator('button:disabled')).waitFor()
          if(leave==='distance'){
            await options.getByRole('button',{name:/^50\s*m$/i}).tap()
            await create.waitFor()
          }else{
            await button('Rennen-Dialog schließen').click()
            await host.waitFor({state:'detached'})
          }
        }finally{
          delete delays.probe
          gate.resolve()
        }
        await pendingProbe.response()
        if(leave==='distance'){
          await sixty.tap()
          await retry.waitFor()
          assert.equal(await create.count(),0)
          assert.deepEqual(mutations,[])
        }
      }
      await button('LISTE').click()
      const offers=page.getByRole('article',{name:/^1v1-Duell,/})
      const stale=page.getByRole('article',{name:'1v1-Duell, 60 Meter'})
      await stale.getByText('1v1 nicht bestätigt',{exact:true}).waitFor()
      assert.equal(await offers.count(),1)
      assert.equal(await stale.getByRole('button').count(),0)
      const review=page.getByRole('link',{name:'60 m · Server prüfen',exact:true})
      await review.waitFor()
      assert.equal(await review.getAttribute('href'),'/leaderboard?distance=60')
      assert.deepEqual(mutations,[],'Legacy host setup and stale offer must not create or join a duel')
      // Retry in the same document. Even an immediate second activation
      // of the replacement button must not publish the challenge.
      await button('KARTE').click()
      await status('GPS ± 4 m')
      await choose.click()
      await page.getByRole('button',{name:/Startpunkt übernehmen/}).click()
      // Observe the first render in-page, independent of CI round-trip time.
      await retry.filter({hasText:'Server prüfen'}).waitFor()
      await host.evaluate(panel=>{
        const observer=new MutationObserver(()=>{
          const next=panel.querySelector('.runnit-host-setup-create:not([data-training-only])')
          if(!next || !/Challenge erstellen/i.test(next.textContent))return
          observer.disconnect()
          panel.dataset.qaDoubleTap=String(next.disabled)
          next.click()
        })
        observer.observe(panel,{childList:true,subtree:true,attributes:true})
      })
      await retry.tap()
      await create.and(host.locator('button:enabled')).waitFor()
      assert.equal(await host.getAttribute('data-qa-double-tap'),'true','Missing double-tap protection')
      assert.equal(await selected.textContent(),'60')
      assert.ok(await options.locator('[aria-pressed=true]').isEnabled())
      assert.equal(await locked.count(),0)
      assert.equal(await reason.count(),0)
      assert.ok(await create.isEnabled())
      await capture('active-host')
      await button('Rennen-Dialog schließen').click()
      await button('LISTE').click()
      const join=stale.getByRole('button',{name:/Beitreten/i})
      await join.waitFor()
      assert.ok(await join.isEnabled())
      assert.equal(await offers.count(),1)
      assert.equal(await review.count(),0)
      await capture('active-join')
      assert.deepEqual(mutations,[],'Opening 60 m actions cannot submit a challenge or join one')
      const userId='10000000-0000-4000-8000-000000000001'
      const exactRead=id=>page.waitForResponse(response=>{
        const url=new URL(response.url())
        return url.origin===backend && url.pathname==='/rest/v1/duels' && url.searchParams.get('id')==='eq.'+id
      })
      // Only the active race key fails. Both finish slots and the SDK
      // session remain readable. The user must be able to retry in place.
      const activeKey='runnit:active-duel:v1:'+userId
      const prior='40000000-0000-4000-8000-000000000008'
      await join.evaluate((el,{activeKey,prior})=>{
        el.click()
        localStorage.setItem(activeKey,prior)
        const get=Storage.prototype.getItem
        Storage.prototype.getItem=function(key){
          if(this===localStorage&&key===activeKey)throw new DOMException('locked','SecurityError')
          return get.call(this,key)
        }
        window.unlockDuelHint=()=>{Storage.prototype.getItem=get}
      },{activeKey,prior})
      const retryStorage=button('Speicher erneut prüfen')
      await retryStorage.waitFor()
      await stale.getByText('Erst Speicher prüfen',{exact:true}).waitFor()
      assert.equal(await join.count(),0)
      await capture('join-hint-locked')
      const priorRead=exactRead(prior)
      await retryStorage.evaluate(el=>el.addEventListener('click',window.unlockDuelHint,{once:true}))
      await retryStorage.click()
      assert.ok((await priorRead).ok())
      await join.waitFor()
      assert.equal(await page.evaluate(key=>localStorage.getItem(key),activeKey),prior)
      assert.deepEqual(mutations,[],'Unlocking the active race must not submit or retry the 60 m join')
      console.log('Locked active duel with both finish slots empty. Exact prior status read on unlock, no join.')
      // Restore an older receipt in the same task as the tap, after the
      // synchronous check and before the SDK can finish authorization.
      const duelId='40000000-0000-4000-8000-000000000009'
      const key='runnit:pending-finish:v1:'+userId
      const saved=JSON.stringify({userId,duelId,targetDistanceM:100,startedAt:Date.now()-30000,timeMs:12910})
      const exact=exactRead(duelId)
      await join.evaluate((el,{key,saved})=>{
        el.click()
        localStorage.setItem(key,saved)
      },{key,saved})
      assert.ok((await exact).ok())
      await stale.getByText('Erst Zielzeit prüfen',{exact:true}).waitFor()
      assert.equal(await join.count(),0)
      assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),saved)
      assert.equal(await page.evaluate(key=>localStorage.getItem(key),activeKey),prior)
      await capture('join-finish-recovery')
      assert.deepEqual(mutations,[],'A restored 100 m finish must block the 60 m join before dispatch')
      console.log('100 m receipt restored during 60 m join authorization. Exact read only, no join or result write.')
      return
    }
    if(!factory){
      // Enter the list cold. Both account reads and live GPS must work before
      // any renderer, worker, map style or tile is requested.
      // Either read may finish first. Hold only the intercepted response.
      // Let the faster response settle before checking the loading indicator.
      for(const [slower,faster] of [[feed,own],[own,feed]]){
        const gate=Promise.withResolvers()
        const key=slower===feed?'feed':'host'
        delays[key]=gate.promise
        try{
          const [,response]=await Promise.all([
            page.waitForRequest(req=>slower===feed?req.url()===feed:own(new URL(req.url()))),
            page.waitForResponse(res=>faster===feed?res.url()===feed:own(new URL(res.url()))),
            page.goto(origin+'/map?view=list',{waitUntil:'domcontentloaded'})
          ])
          assert.ok(response.ok())
          await response.finished()
          await pending()
        }finally{
          gate.resolve()
          delete delays[key]
        }
        await status('NOCH KEINE RENNEN')
      }
      assert.equal(await button('LISTE').getAttribute('aria-pressed'),'true')
      const watches=await page.evaluate(()=>window.qaMapWatches())
      assert.equal(watches.length,1)
      assert.equal(await page.locator('.runnit-gl-canvas').count(),0)
      assert.deepEqual(mapRequests,[],'Cold list loaded map assets')

      await button('Zur Karte').click()
      await status('GPS ± 4 m')
      await choose.waitFor()
      await mapLayers(true)
      assert.ok(mapRequests.some(href=>href===style) && district.buildings>0,'Missing map after list entry')
      const canvas=await page.locator('.maplibregl-canvas').elementHandle()
      await button('Zur flachen 2D-Karte wechseln').click()
      const flat=button('Zur schrägen 3D-Karte wechseln')
      await flat.waitFor()
      await button('LISTE').click()
      await mapLayers(false)
      await button('KARTE').click()
      await mapLayers(true)
      await flat.waitFor()
      assert.ok(await canvas.evaluate(node=>node===document.querySelector('.maplibregl-canvas')),'Map was recreated')
      assert.deepEqual(await page.evaluate(()=>window.qaMapWatches()),watches,'List switch restarted GPS')
    }
    const {coasts,buildings,tiles}=district
    await page.goto(origin+'/map?distance=60',{waitUntil:'domcontentloaded'})
    await status('GPS nicht verfügbar')
    await button('Standort erneut prüfen').waitFor()
    await page.locator('.maplibregl-canvas').waitFor()
    await page.locator('.maplibregl-ctrl-attrib').filter({hasText:'Synthetische Vektorkarte'}).first().waitFor({state:'attached'})
    assert.equal(await marker.count(),0)
    assert.equal(await choose.count(),0)
    if(!factory){
      const deadline=Date.now()+8000
      while(district.coasts===coasts && Date.now()<deadline)await page.waitForTimeout(100)
      assert.ok(district.coasts>coasts,'Missing synthetic world-view tiles')
      assert.equal(await page.locator('.st-map-preview').getAttribute('href'),'/demo?distance=60&view=stadium')
    }
    await capture('map-missing')
    if(!factory){
      // A runner who switched away from the list expects the same map
      // after closing the unranked GPS-free preview, even on Back.
      await page.goto(origin+'/map?view=list&distance=60',{waitUntil:'domcontentloaded'})
      await status('STANDORT FEHLT')
      await button('KARTE').click()
      const demo=page.locator('.st-map-preview')
      await demo.click()
      await page.waitForURL(origin+'/demo?distance=60&view=stadium')
      await button('Vorschau schließen').click()
      await page.waitForURL(origin+'/map?distance=60')
      await demo.waitFor()
      assert.equal(await button('KARTE').getAttribute('aria-pressed'),'true')
      assert.equal(await demo.getAttribute('href'),'/demo?distance=60&view=stadium')
      assert.deepEqual(mutations,[],'No duel writes from the preview round trip')
      await mapLayers(true)
    }

    await fix(38)
    await button('Standort erneut prüfen').click()
    await status('GPS ungenau')
    await page.locator('.runnit-gl-gps[data-warning="weak"]').waitFor()
    // Let the camera and tile requests settle before comparing 3D geometry.
    const deadline=Date.now()+10000
    while(district.buildings===buildings && Date.now()<deadline)await page.waitForTimeout(100)
    await page.waitForTimeout(1000)
    assert.ok(district.tiles>tiles && district.buildings>buildings,'Missing synthetic building footprints')
    await capture('map-poor')

    await fix(4)
    await status('GPS ± 4 m')
    await fix(null)
    await status('Letzter Standort')
    await page.locator('.runnit-gl-gps[data-warning="stale"]').waitFor()
    await capture('map-stale')
    if(!factory){
      // Planning is local. The server action must remain unavailable until
      // the same watch has supplied fresh, precise evidence.
      await choose.click()
      await page.getByRole('button',{name:/Startpunkt übernehmen/}).click()
      const create=page.locator('.runnit-host-setup-create')
      await create.waitFor()
      assert.equal(await create.isDisabled(),true)
      await fix(38)
      await page.locator('.runnit-host-setup-panel').getByRole('button',{name:/GPS ungenau/}).waitFor()
      assert.equal(await create.isDisabled(),true)
      await fix(4)
      await page.locator('.runnit-host-setup-create:enabled').waitFor()
      await button('Rennen-Dialog schließen').click()
    }

    await fix(4)
    await status('GPS ± 4 m')
    await page.locator('.runnit-gl-gps:not([data-warning])').waitFor()
    await choose.waitFor()
    assert.equal(await page.locator('.runnit-tile-alert').count(),0)
    await mapLayers(true)
    if(!factory)assert.equal(await page.locator('.st-map-preview').count(),0)
    await capture('map-ready')
    await button('LISTE').click()
    await page.locator('.runnit-arcade-map-empty').waitFor()
    assert.equal(await button('LISTE').getAttribute('aria-pressed'),'true')
    assert.equal(await choose.count(),0)
    await mapLayers(false)
    await capture('map-list')
    await button('KARTE').click()
    await mapLayers(true)
    await choose.click()
    await page.locator('.st-aim').waitFor()
    await page.getByRole('button',{name:/Startpunkt übernehmen/}).click()
    const host=page.locator('.runnit-host-setup-panel')
    await host.waitFor()
    const options=host.locator('.runnit-host-setup-distances')
    assert.deepEqual(await options.locator('strong').allTextContents(),['50','60','100'])
    assert.equal(await options.locator('[aria-pressed=true] strong').textContent(),'60')
    await capture('map-host')
    await options.locator('button').last().click()
    assert.equal(await options.locator('[aria-pressed=true] strong').textContent(),'100')
    await button('Rennen-Dialog schließen').click()
    await host.waitFor({state:'hidden'})
    await choose.waitFor()
    if(!factory){
      // Old bookmarks must use the same Street map and privacy rules.
      // Leave the archived V172 comparison and its sensor sequence intact.
      const active=page.locator('[data-street-map] .aero-dock a[aria-current=page]')
      for(const [suffix,meters] of [['',50],['&distance=60',60]]){
        await page.goto(origin+'/map?classic=1'+suffix,{waitUntil:'domcontentloaded'})
        await status('GPS nicht verfügbar')
        assert.equal(await active.getAttribute('aria-label'),'Karte')
        assert.equal(await active.getAttribute('href'),'/map?distance='+meters)
        assert.equal(await page.locator('.st-map-preview').getAttribute('href'),'/demo?distance='+meters+'&view=stadium')
        assert.equal(await marker.count(),0)
        assert.equal(await choose.count(),0)
        if(!suffix){
          await mapLayers(true)
          await capture('map-classic-denied')
        }
      }
      await button('LISTE').click()
      await status('STANDORT FEHLT')
      await button('Zur Karte').click()
      const unavailable=route=>route.fulfill({status:503,json:{message:'Offline fixture'}})
      await page.route(feed,unavailable)
      await page.route(own,unavailable)
      await page.evaluate(()=>window.dispatchEvent(new Event('online')))
      await fix(4)
      await button('Standort erneut prüfen').click()
      await status('GPS ± 4 m')
      await choose.waitFor()
      assert.equal(await active.getAttribute('href'),'/map?distance=60')
      await page.locator('.st-feed-warning').waitFor()
      const warning=button('LISTE').locator('.st-feed-label')
      await warning.waitFor()
      assert.equal(await warning.textContent(),'Ladefehler')
      assert.ok(await warning.evaluate(el=>{
        const box=el.getBoundingClientRect(),tab=el.closest('button').getBoundingClientRect()
        return box.top>=tab.top && box.bottom<=tab.bottom && el.scrollWidth<=el.clientWidth
      }))
      await page.locator('#map-feed-error').filter({hasText:'Eigene Rennen und Rennen in deiner Nähe'}).waitFor({state:'attached'})
      await capture('map-classic-ready')
      await button('LISTE').click()
      await button('Rennen erneut suchen').waitFor()
      assert.equal(await page.getByText('NOCH KEINE RENNEN').count(),0)
      await mapLayers(false)
      await capture('map-retry')
      await page.unroute(feed,unavailable)
      const retried=page.waitForResponse(response=>response.url()===feed && response.ok())
      await button('Rennen erneut suchen').click()
      await retried
      await status('Deine eigenen offenen Rennen konnten nicht aktualisiert werden.')
      await page.unroute(own,unavailable)
      const retry=Promise.withResolvers()
      delays.host=retry.promise
      try{
        await Promise.all([page.waitForRequest(req=>own(new URL(req.url()))),button('Rennen erneut suchen').click()])
        await pending()
        assert.ok(await button('Suche läuft …').isDisabled())
      }finally{
        retry.resolve()
        delete delays.host
      }
      await status('NOCH KEINE RENNEN')
      assert.equal(await page.locator('.st-feed-warning').count(),0)
      await button('Zur Karte').click()
      await choose.click()
      await page.getByRole('button',{name:/Startpunkt übernehmen/}).click()
      assert.equal(await options.locator('[aria-pressed=true] strong').textContent(),'60')
      await button('Rennen-Dialog schließen').click()
      await host.waitFor({state:'hidden'})
    }
    assert.deepEqual(mutations,[],'Map selection or dismissal must not write a duel')
  } finally {
    page.off('request',guard)
  }
}

// Simulate a committed insert whose response was lost. Keep the owner
// snapshot offline until the user deliberately asks to check the list.
async function checkHostRecovery(page,origin,capture,session){
  const owner=session.user.id
  const table=url=>url.origin===backend && url.pathname==='/rest/v1/duels'
  const attempts=[]
  const cancellations=[]
  let owned,online=false
  const intercept=async route=>{
    const request=route.request()
    const params=new URL(request.url()).searchParams
    if(request.headers().authorization!=='Bearer '+session.access_token)return route.fallback()
    if(request.method()==='POST'){
      const input=request.postDataJSON()
      attempts.push(input.target_distance_m)
      assert.equal(input.host_user_id,owner)
      assert.equal(input.status,'open')
      owned={...input,id:'40000000-0000-4000-8000-000000000010',
        created_at:new Date().toISOString(),expires_at:new Date(Date.now()+3600000).toISOString()}
      return route.fulfill({status:503,json:{message:'unconfirmed fixture'}})
    }
    if(owned && request.method()==='PATCH'){
      cancellations.push(request.postDataJSON())
      assert.equal(params.get('id'),'eq.'+owned.id)
      assert.equal(params.get('host_user_id'),'eq.'+owner)
      assert.equal(params.get('status'),'eq.open')
      assert.equal(params.get('challenger_user_id'),'is.null')
      const id=owned.id
      owned=undefined
      return route.fulfill({json:[{id,status:'cancelled'}]})
    }
    if(owned && request.method()==='GET' && params.get('status')==='eq.open' &&
       params.get('host_user_id')==='eq.'+owner && params.get('challenger_user_id')==='is.null'){
      if(!online)return route.fulfill({status:400,json:{message:'snapshot unavailable'}})
      return route.fulfill({json:[owned]})
    }
    return route.fallback()
  }
  await page.route(table,intercept)
  try{
    await page.goto(origin+'/map?distance=100',{waitUntil:'domcontentloaded'})
    await page.getByText('GPS ± 4 m',{exact:true}).first().waitFor()
    await page.getByRole('button',{name:'Startpunkt wählen',exact:true}).click()
    await page.getByRole('button',{name:/Startpunkt übernehmen/}).click()
    const host=page.locator('.runnit-host-setup-panel')
    const submit=host.getByRole('button',{name:/Challenge erstellen/i})
    const unavailable=page.waitForResponse(r=>table(new URL(r.url())) && r.status()===400)
    await submit.click()
    await unavailable
    await host.getByRole('alert').filter({hasText:'Bestätigung fehlt'}).waitFor()
    assert.equal(await submit.count(),0)
    assert.equal(await host.locator('.runnit-host-setup-distances button:disabled').count(),3)
    const review=host.getByRole('button',{name:/Offene Rennen prüfen/i})
    await review.waitFor()
    await capture('host-unconfirmed')
    assert.deepEqual(attempts,[100])
    online=true
    await review.click()
    await host.waitFor({state:'hidden'})
    const card=page.getByRole('article',{name:'1v1-Duell, 100 Meter',exact:true})
    await card.getByText('Dein Duell ist offen',{exact:true}).waitFor()
    await card.getByRole('button',{name:/Absagen/i}).waitFor()
    assert.equal(await card.count(),1)
    await capture('host-restored')
    // Both entry points must put the confirmation above the regular app's
    // map/list layers. Merely finding the confirmation text missed this bug.
    const dialog=page.getByRole('dialog',{name:'Rennen wirklich absagen?'})
    const checkConfirmation=async()=>{
      await dialog.waitFor()
      assert.ok(await dialog.evaluate(el=>el.matches(':modal') &&
        el.querySelector('.runnit-cancel-keep')===document.activeElement &&
        [...el.querySelectorAll('button')].every(button=>{
          const box=button.getBoundingClientRect()
          return button.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
        })))
      assert.deepEqual(cancellations,[])
    }
    await card.getByRole('button',{name:/Absagen/i}).tap()
    await checkConfirmation()
    await dialog.getByRole('button',{name:/Rennen behalten/i}).tap()
    await dialog.waitFor({state:'detached'})
    await card.waitFor()
    await page.getByRole('button',{name:'KARTE',exact:true}).tap({timeout:30000})
    const marker=page.locator('.runnit-gl-run.is-own')
    await marker.tap({timeout:30000})
    await page.locator('.runnit-gl-run-cta.is-cancel').tap()
    await checkConfirmation()
    await dialog.getByRole('button',{name:/Ja, Rennen absagen/i}).tap()
    await dialog.waitFor({state:'detached'})
    await page.getByText('Dein Rennen wurde erfolgreich abgesagt.',{exact:true}).waitFor()
    await marker.waitFor({state:'detached'})
    assert.deepEqual(cancellations,[{status:'cancelled'}])
    assert.deepEqual(attempts,[100])
    console.log('100 m public host recovered after lost response and failed owner read. One insert only.')
  }finally{
    await page.unroute(table,intercept)
  }
}

// Two independent account stores. The challenger sees a committed offer
// while the host's POST is still waiting for its original open response.
async function checkPairDuringCreation(host,origin,root,output,session){
  const peerId='10000000-0000-4000-8000-000000000002'
  const claims=Buffer.from(JSON.stringify({sub:peerId,session_id:'20000000-0000-4000-8000-000000000002'})).toString('base64url')
  const peer={...session,access_token:'header.'+claims+'.fixture',refresh_token:'peer-fixture',
    user:{...session.user,id:peerId,user_metadata:{display_name:'NeonRush'}}}
  const players=[{id:session.user.id,username:'AeroPilot'},{id:peerId,username:'NeonRush'}]
  const context=await host.context().browser().newContext({viewport:{width:390,height:844},serviceWorkers:'block',
    isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
  const errors=[],writes=[]
  const inserted=Promise.withResolvers(),release=Promise.withResolvers()
  const replyAfterReturn=Promise.withResolvers()
  const inspectMiss=Promise.withResolvers(),inspectCommit=Promise.withResolvers()
  const starts=new Map()
  let offer,match,failedHost=false
  let restoringLobby=false,afterRestart=false
  const restartReads=[]
  const table=backend+'/rest/v1/duels'
  const feed=backend+'/rest/v1/rpc/get_duels_nearby'
  const scope=url=>url.origin===backend
  const api=account=>async route=>{
    const req=route.request(),url=new URL(req.url()),q=url.searchParams
    const send=json=>route.fulfill({json})
    const owner=account===session
    if(isInboxRPC(url.pathname))return unavailableInbox(route,account,'summary',errors)
    if(req.headers().authorization!=='Bearer '+account.access_token){
      errors.push('Wrong account '+url.pathname)
      return route.abort()
    }
    if(req.method()==='GET'){
      if(url.pathname==='/auth/v1/user')return send(account.user)
      if(url.pathname==='/rest/v1/users')return send(players.filter(p=>
        q.get('id')?.startsWith('in.(')?q.get('id').includes(p.id):p.id===account.user.id))
      if(url.pathname==='/rest/v1/duels'){
        if(owner && afterRestart && q.get('select')?.split(',').includes('host_ready')){
          if(q.get('status')==='eq.matched'){
            restartReads.push('list')
            return route.fulfill({status:503,json:{message:'unavailable'}})
          }
          if(q.has('id'))restartReads.push(q.get('id'))
        }
        if(q.get('status')==='eq.matched'){
          const actor=account.user.id
          assert.equal(q.get('or'),'(host_user_id.eq.'+actor+',challenger_user_id.eq.'+actor+')')
          // Never let an unscoped list release the test's exact-read barrier.
          return send(match && !match.start_at?[match]:[])
        }
        if(match && q.get('id')==='eq.'+match.id){
          const snapshot={...match}
          // Each new map may read the stored ID once to rebuild the lobby.
          // Block the following Ready verification until the manual check.
          if(owner && failedHost && !snapshot.host_ready){
            if(restoringLobby)restoringLobby=false
            else await inspectMiss.promise
          }
          if(!owner && snapshot.start_at)await inspectCommit.promise
          if(snapshot.start_at)starts.set(account.user.id,snapshot.start_at)
          return send([snapshot])
        }
        return send([])
      }
    }
    if(req.method()==='POST'){
      if(url.pathname==='/rest/v1/rpc/runnit_sprint_capability')return send('runnit/sprint-60-v1')
      if(url.pathname==='/rest/v1/rpc/duel_server_clock')return send(Date.now())
      if(url.href===feed){
        if(owner)return send([])
        await inserted.promise
        return send(offer&&!match?[offer]:[])
      }
      if(owner && url.pathname==='/rest/v1/duels'){
        writes.push('create')
        const row=req.postDataJSON()
        assert.equal(row.host_user_id,session.user.id)
        assert.equal(row.target_distance_m,60)
        assert.equal(row.status,'open')
        offer={...row,id:'40000000-0000-4000-8000-000000000011',
          created_at:new Date().toISOString(),expires_at:new Date(Date.now()+3600000).toISOString()}
        inserted.resolve()
        await release.promise
        return send(offer)
      }
      if(url.pathname==='/rest/v1/rpc/ready_for_duel'){
        assert.deepEqual(req.postDataJSON(),{p_duel_id:match.id})
        writes.push(owner?'host-ready':'guest-ready')
        if(owner && !failedHost){
          // The first host request never reached the database.
          failedHost=true
          await replyAfterReturn.promise
          return route.fulfill({status:502,json:{message:'gateway'}})
        }
        if(owner){
          match={...match,host_ready:true}
          return send(match)
        }
        // The guest's request did commit. Both accounts must read one
        // server start, even without a websocket or a successful reply.
        assert.equal(match.host_ready,true)
        match={...match,challenger_ready:true,start_at:new Date(Date.now()+10000).toISOString()}
        return route.fulfill({status:502,json:{message:'gateway'}})
      }
      if(!owner && url.pathname==='/rest/v1/rpc/join_duel'){
        writes.push('join')
        assert.deepEqual(req.postDataJSON(),{duel_id:offer.id})
        match={...offer,status:'matched',challenger_user_id:peerId,host_ready:false,challenger_ready:false,start_at:null}
        return send(match)
      }
    }
    errors.push(req.method()+' '+url.pathname)
    return route.abort()
  }
  const hostAPI=api(session)
  await host.route(scope,hostAPI)
  try{
    await context.routeWebSocket('**/*',socket=>socket.close())
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url())
      if(req.method()==='GET' && url.origin===origin){
        const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+url.pathname)
        if(file.startsWith(root+sep))return route.fulfill({path:file})
      }
      errors.push('Unexpected request '+url.pathname)
      return route.abort()
    })
    await context.route(scope,api(peer))
    await context.addInitScript(({account,center})=>{
      localStorage.setItem('sb-runnit-preview-auth-token',JSON.stringify(account))
      localStorage.setItem('runnit:street:v1:'+JSON.stringify([account.user.id,'tour']),'done')
      const fix=cb=>cb({timestamp:Date.now(),coords:{...center,accuracy:4,altitude:null,altitudeAccuracy:null,heading:null,speed:null}})
      Object.defineProperty(navigator,'geolocation',{value:{
        getCurrentPosition(cb){setTimeout(()=>fix(cb),0)},
        watchPosition(cb){setTimeout(()=>fix(cb),0);return setInterval(()=>fix(cb),500)},
        clearWatch(id){clearInterval(id)}
      }})
    },{account:peer,center})
    const guest=await context.newPage()
    guest.on('pageerror',err=>errors.push(err.name))
    guest.setDefaultTimeout(12000)
    await host.goto(origin+'/map?distance=60',{waitUntil:'domcontentloaded'})
    await host.getByText('GPS ± 4 m',{exact:true}).first().waitFor()
    await host.getByRole('button',{name:'Startpunkt wählen',exact:true}).click()
    await host.getByRole('button',{name:/Startpunkt übernehmen/}).click()
    const dialog=host.locator('.runnit-host-setup-panel')
    const create=dialog.getByRole('button',{name:/Challenge erstellen/i})
    await create.waitFor()
    await Promise.all([guest.waitForRequest(feed),guest.goto(origin+'/map?view=list',{waitUntil:'domcontentloaded'})])
    await create.click()
    await guest.getByRole('article',{name:'1v1-Duell, 60 Meter',exact:true}).getByRole('button',{name:/Beitreten/i}).click()
    const lobby=page=>page.locator('.race-arcade-lobby')
    await lobby(guest).waitFor()
    await host.evaluate(()=>window.dispatchEvent(new Event('online')))
    await lobby(host).waitFor()
    // The full-screen creation dialog must already have relinquished focus.
    assert.equal(await dialog.count(),0)
    await lobby(host).locator('.race-arcade-primary:enabled').tap({trial:true})
    assert.deepEqual(writes,['create','join'])
    const reply=host.waitForResponse(r=>r.url().startsWith(table+'?')&&r.request().method()==='POST')
    release.resolve()
    assert.ok((await reply).ok())
    for(const [page,account,rival,role] of [[host,session,'NeonRush','host'],[guest,peer,'AeroPilot','peer']]){
      const panel=lobby(page)
      await panel.getByText(rival,{exact:true}).waitFor()
      const ready=panel.locator('.race-arcade-primary:enabled')
      for(const [width,height] of [[390,844],[320,568]]){
        await page.setViewportSize({width,height})
        const check=async()=>{
          await page.evaluate(()=>document.fonts.ready.then(()=>true))
          await ready.tap({trial:true})
          assert.ok(await ready.evaluate(el=>{
            const box=el.getBoundingClientRect()
            return box.height>=44 && box.top>=0 && box.bottom<=innerHeight &&
              el.scrollWidth<=el.clientWidth+1 && el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
          }),role+' ready button at '+width)
          assert.equal(await panel.locator('#arcade-lobby-title b').textContent(),'1v1 · 60 m')
          assert.equal(await panel.locator('.race-arcade-help strong').textContent(),'0 / 2 bereit')
          assert.equal(await page.evaluate(id=>localStorage.getItem('runnit:active-duel:v1:'+id),account.user.id),offer.id)
          assert.equal(await page.locator('.runnit-host-setup-panel,[data-waiting=true]').count(),0)
          assert.deepEqual(writes,['create','join'])
          assert.deepEqual(errors,[])
        }
        const path=resolve(output,'paired-'+role+'-'+width+'.png')
        const shot=()=>page.screenshot({path,animations:'disabled'})
        const png=await captureStaticLayout(check,shot,()=>console.log('Retry paired screenshot',role,width))
        assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[width,height])
      }
    }
    assert.deepEqual(writes,['create','join'])
    assert.deepEqual(errors,[])
    console.log('60 m pair before host acknowledgement. Same race on both accounts, no stale offer or duplicate write.')

    const ready=page=>lobby(page).locator('.race-arcade-primary')
    const verifyHold=async page=>{
      await lobby(page).getByRole('alert').filter({hasText:'Bereitschaft noch nicht bestätigt'}).waitFor()
      assert.equal(await ready(page).isDisabled(),true)
      assert.match(await ready(page).innerText(),/Status wird geprüft/i)
      await ready(page).evaluate(button=>button.click())
      assert.equal(await page.locator('.race-arcade-countdown,.race-arcade-live').count(),0)
    }
    const captureReady=async (name,disabled)=>{
      const box=ready(host)
      for(const [width,height] of [[320,568],[390,844]]){
        await host.setViewportSize({width,height})
        const check=async()=>{
          await host.evaluate(()=>document.fonts.ready.then(()=>true))
          assert.equal(await box.isDisabled(),disabled)
          assert.ok(await box.evaluate(button=>{
            const r=button.getBoundingClientRect()
            return r.height>=44 && r.top>=0 && r.bottom<=innerHeight &&
              button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
          }),'Ready control outside the visible lobby at '+width)
        }
        const path=resolve(output,'ready-'+name+'-'+width+'.png')
        await captureStaticLayout(check,()=>host.screenshot({path,animations:'disabled'}),
          ()=>console.log('Retry Ready screenshot',name,width))
      }
    }
    const revisitMap=async()=>{
      await lobby(host).getByRole('button',{name:/Zur Karte.*Lobby bleibt aktiv/i}).tap()
      await host.locator('.aero-dock [aria-label=Rennen]').tap()
      await host.locator('main.sr-races .sr-race-hero').waitFor()
      assert.equal(await host.locator('[data-street-map]').count(),0)
      restoringLobby=true
      await host.locator('.aero-dock [aria-label=Karte]').tap()
      await lobby(host).getByText('NeonRush',{exact:true}).waitFor()
      assert.equal(await lobby(host).locator('#arcade-lobby-title b').textContent(),'1v1 · 60 m')
      assert.equal(restoringLobby,false)
      assert.equal(await ready(host).isDisabled(),true)
      assert.deepEqual(writes,['create','join','host-ready'])
    }
    await Promise.all([host.waitForRequest(backend+'/rest/v1/rpc/ready_for_duel'),ready(host).tap()])
    await revisitMap()
    assert.match(await ready(host).innerText(),/READY WIRD BESTÄTIGT/i)
    replyAfterReturn.resolve()
    await verifyHold(host)
    await revisitMap()
    await verifyHold(host)
    console.log('60 m Ready stayed locked across two map visits, during dispatch and after lost acknowledgement.')
    await captureReady('checking',true)
    assert.deepEqual(writes,['create','join','host-ready'])
    inspectMiss.resolve()
    await lobby(host).locator('.race-arcade-primary:enabled').waitFor()
    await lobby(host).getByText('Noch nicht bereit. Bitte erneut tippen.',{exact:true}).waitFor()
    await captureReady('retry',false)
    assert.deepEqual(writes,['create','join','host-ready'])
    await ready(host).tap()
    await lobby(host).getByText('1 / 2 bereit',{exact:true}).waitFor()
    assert.ok(await ready(host).isDisabled())
    // Discard the whole host document. Start a new app instance on the map
    // without supplying a distance, a new credential or an in-memory lobby.
    const empty=origin+'/qa-idle'
    await host.route(empty,route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}),{times:1})
    await host.goto(empty)
    await host.evaluate(()=>{window.name='restart-with-saved-account'})
    afterRestart=true
    await host.goto(origin+'/map',{waitUntil:'domcontentloaded'})
    await lobby(host).getByText('NeonRush',{exact:true}).waitFor()
    await lobby(host).getByText('1 / 2 bereit',{exact:true}).waitFor()
    assert.equal(await lobby(host).locator('#arcade-lobby-title b').textContent(),'1v1 · 60 m')
    assert.ok(await ready(host).isDisabled())
    assert.match(await ready(host).innerText(),/DU BIST READY/i)
    assert.equal(await host.evaluate(id=>localStorage.getItem('runnit:active-duel:v1:'+id),session.user.id),match.id)
    assert.equal(await host.evaluate(()=>window.qaRestoredWithoutSeed),true)
    assert.equal(restartReads[0],'eq.'+match.id)
    assert.deepEqual(writes,['create','join','host-ready','host-ready'])
    assert.deepEqual(errors,[])
    console.log('60 m host reloaded from stored account. Exact duel first, Ready preserved without a new write.')
    await ready(guest).tap()
    await verifyHold(guest)
    inspectCommit.resolve()
    await Promise.all([host,guest].map(page=>page.locator('.race-arcade-countdown').waitFor()))
    for(const id of [session.user.id,peerId])assert.equal(starts.get(id),match.start_at)
    await Promise.all([host,guest].map(page=>page.locator('.race-arcade-live').waitFor({timeout:15000})))
    assert.deepEqual(writes,['create','join','host-ready','host-ready','guest-ready'])
    assert.deepEqual(errors,[])
    console.log('60 m pair through GO. Host retry only after negative read, guest commit recovered once, same server start.')
  }finally{
    replyAfterReturn.resolve()
    inspectMiss.resolve()
    inspectCommit.resolve()
    inserted.resolve()
    release.resolve()
    await context.close()
    await host.unroute(scope,hostAPI)
  }
}

// Exercise the regular client router and SDK with no preloaded account.
// Empty and populated public boards both lead back to the chosen distance.
async function checkGuestDuel(page,origin,capture,session) {
  const board=backend+'/rest/v1/rpc/list_beta_runnit_records'
  const login=backend+'/auth/v1/token?grant_type=password'
  const calls=[]
  const scores=[{rank_position:1,user_id:'10000000-0000-4000-8000-000000000002',
    username:'NeonRush',metric_value:8100,races_count:1,wins_count:1}]
  let empty=true
  await page.route(board,route=>{
    const req=route.request()
    assert.equal(req.method(),'POST')
    assert.equal(req.headers().authorization,'Bearer preview-not-a-real-key')
    assert.deepEqual(req.postDataJSON(),{p_distance_m:60,p_metric:'times',p_limit:100})
    calls.push('board')
    return route.fulfill({json:empty?[]:scores})
  })
  await page.route(login,route=>{
    const req=route.request(),body=req.postDataJSON()
    assert.equal(req.method(),'POST')
    assert.equal(body.email,'runner@example.invalid')
    assert.equal(body.password,'synthetic-only')
    calls.push('password')
    return route.fulfill({json:{...session,expires_in:3600,token_type:'bearer'}})
  })
  for(const state of ['empty','listed']){
    empty=state==='empty'
    await page.goto(origin+'/leaderboard?distance=60&invite=discard')
    await page.locator(empty?'.soc-unclaimed':'.soc-row').first().waitFor()
    const options=page.locator('.ranking-more summary')
    await options.tap()
    const action=page.locator(empty?'.soc-unclaimed a':'.ranking-duel')
    const next='/login?next=%2Fmap%3Fdistance%3D60'
    assert.equal(await action.getAttribute('href'),next)
    const rankingLogin=page.getByRole('link',{name:'Ranglisten-Login',exact:true})
    assert.equal(await rankingLogin.getAttribute('href'),'/login?next=%2Fleaderboard%3Fdistance%3D60')
    await capture('guest-'+state)
    if(empty)await options.tap()
    await action.tap()
    await page.waitForURL(origin+next)
    assert.deepEqual(await page.evaluate(()=>window.qaMapWatches()),[])
    assert.equal(await page.evaluate(()=>window.qaLocationRequests()),0)
    await page.locator('#account-email').fill('runner@example.invalid')
    await page.locator('#account-password').fill('synthetic-only')
    await page.locator('form button[type=submit]').click()
    await page.waitForURL(origin+'/map?distance=60')
    await page.getByText('GPS ± 4 m',{exact:true}).first().waitFor()
    await page.getByRole('button',{name:'Startpunkt wählen',exact:true}).click()
    await page.getByRole('button',{name:/Startpunkt übernehmen/}).click()
    const host=page.locator('.runnit-host-setup-panel')
    await host.waitFor()
    assert.equal(await host.locator('.runnit-host-setup-distances [aria-pressed=true] strong').textContent(),'60')
    await capture('guest-host-'+state)
    await page.getByRole('button',{name:'Rennen-Dialog schließen',exact:true}).click()
    await host.waitFor({state:'hidden'})
  }
  assert.deepEqual(calls,['board','password','board','password'])
}

async function runScenario(scenario){
  let capabilities=0
  const legacy=process.env.RUNNIT_QA_951_CONTRACT==='true'
  const { chromium }=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
  const [dist,output]=process.argv.slice(2)
  assert.ok(dist&&output,'Expected offline preview dist and output directory')
  const root=resolve(dist)
  await mkdir(output,{recursive:true})
  const origin='http://127.0.0.1:4173'
  const id='10000000-0000-4000-8000-000000000001'
  const claims=Buffer.from(JSON.stringify({sub:id,session_id:'20000000-0000-4000-8000-000000000001'})).toString('base64url')
  const session={
    access_token:'header.'+claims+'.fixture', refresh_token:'synthetic-refresh',expires_at:Math.floor(Date.now()/1000)+3600,
    user:{id,user_metadata:{display_name:'AeroPilot'},app_metadata:{provider:'email'},aud:'authenticated'}
  }
  const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
  try {
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
      timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
    const errors=[],delays={}
    let nearby=0,lookups=0,hostQueries=0
    await context.routeWebSocket('**/*',socket=>socket.close())
    await context.addInitScript(account=>{
      if(location.pathname==='/qa-idle')return
      if(window.name==='restart-with-saved-account'){
        window.qaRestoredWithoutSeed=true
        return
      }
      if(location.pathname==='/leaderboard'||location.pathname==='/login'){
        localStorage.removeItem('sb-runnit-preview-auth-token')
        return
      }
      localStorage.setItem('sb-runnit-preview-auth-token',JSON.stringify(account))
      localStorage.setItem('runnit:street:v1:'+JSON.stringify([account.user.id,'tour']),'done')
    },session)
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname
      if(req.method()==='GET'&&url.origin===origin&&!path.startsWith('/api/')){
        const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
        if(file.startsWith(root+sep))return route.fulfill({path:file})
      }
      if(url.origin===backend && req.headers().authorization==='Bearer '+session.access_token){
        if(isInboxRPC(path))return unavailableInbox(route,session,'summary',errors)
        if(req.method()==='GET'){
          if(path==='/auth/v1/user')return route.fulfill({json:session.user})
          if(path==='/rest/v1/users'){
            const ids=url.searchParams.get('id')
            if(legacy&&ids?.startsWith('in.(')){
              assert.equal(ids,'in.(10000000-0000-4000-8000-000000000002)',
                'Never request nicknames for invalid or retired sprint offers')
              hostQueries++
            }
            return route.fulfill({json:[{id,username:'AeroPilot'}]})
          }
          if(path==='/rest/v1/duels'){
            if(url.searchParams.get('select')?.startsWith('id,location,expires_at'))
              assert.equal(url.searchParams.get('target_distance_m'),'in.(50,60,100)')
            if(delays.host&&url.searchParams.get('status')==='eq.open'&&url.searchParams.has('host_user_id'))await delays.host
            return route.fulfill({json:[]})
          }
        }
        if(req.method()==='POST'){
          if(legacy && path==='/rest/v1/rpc/runnit_sprint_capability'){
            assert.deepEqual(req.postDataJSON(),{})
            assert.equal(req.headers()['x-client-info'],'runnit/sprint-60-v1')
            capabilities++
            if(delays.probe)await delays.probe
            if(scenario!=='join'||capabilities>=3)return route.fulfill({json:'runnit/sprint-60-v1'})
            return route.fulfill({status:404,json:{code:'PGRST202',message:'Missing capability'}})
          }
          if(path==='/rest/v1/rpc/get_duels_nearby'){
            nearby++
            if(delays.feed)await delays.feed
            // A search radius is never a sprint target. Include malformed
            // and retired rows beside the only valid, versioned 60 m offer.
            if(legacy)return route.fulfill({json:[60,75,null,0,undefined,'50'].map((target_distance_m,i)=>({
              id:'30000000-0000-4000-8000-00000000000'+(i+1),
              host_user_id:'10000000-0000-4000-8000-00000000000'+(i+2),
              status:'open',target_distance_m,max_distance_km:[1,1,.05,.06,.10,1][i],
              location:{type:'Point',coordinates:[center.longitude,center.latitude+.01+i*.001]},
              expires_at:new Date(Date.now()+3600000).toISOString()
            }))})
            return route.fulfill({json:[]})
          }
          if(path==='/rest/v1/rpc/get_top_ghost_runs'){
            lookups++
            return route.fulfill({json:[]})
          }
          if(path==='/rest/v1/rpc/duel_server_clock')return route.fulfill({json:Date.now()})
        }
      }
      if(req.method()==='GET'&&!req.headers().authorization&&
        (url.href==='https://ipapi.co/json/'||(url.origin==='https://nominatim.openstreetmap.org'&&path==='/reverse'))){
        lookups++
        return route.fulfill({json:{}})
      }
      errors.push(req.method()+' '+url.origin+' '+req.resourceType())
      return route.abort()
    })
    const page=await context.newPage()
    page.setDefaultTimeout(15000)
    page.on('pageerror',err=>errors.push(err.name))
    const fixStyles=new Map()
    const lockedStyles=new Map()
    const capture=scene=>watchBrowserProgress('map',scene,async step=>{
      const list=scene==='map-list'||scene==='map-retry'
      const sizes=[[390,844],[320,568]]
      if(list)sizes.push([844,390])
      for(const [width,height] of sizes){
        if(list)step(scene+' '+width+' resize')
        await page.setViewportSize({width,height})
        if(list && width>height){
          // The viewport can rotate before MapLibre's throttled resize
          // has updated the backing buffer. Keep the real hidden canvas.
          await page.waitForFunction(()=>{
            const canvas=document.querySelector('.runnit-gl-canvas .maplibregl-canvas')
            return canvas && canvas.clientWidth>0 && canvas.clientHeight>0 &&
              Math.abs(canvas.width-canvas.clientWidth*devicePixelRatio)<=1 &&
              Math.abs(canvas.height-canvas.clientHeight*devicePixelRatio)<=1 &&
              getComputedStyle(canvas).visibility==='hidden'
          },null,{timeout:5000})
          // Let one synthetic position tick pass in the rotated layout.
          await page.waitForTimeout(500)
        }
        await page.evaluate(async()=>{
          await document.fonts.ready
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
        })
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),scene+' overflow at '+width)
        if(scene==='guest-empty'||scene==='guest-listed'){
          assert.ok(await page.getByRole('link',{name:'Ranglisten-Login',exact:true}).evaluate(el=>{
            const links=[...el.closest('.ranking-tools').querySelectorAll('a')]
            return links.length===4 && links.every(link=>{
              const r=link.getBoundingClientRect()
              return r.height>=44 && link.scrollWidth<=link.clientWidth+1 &&
                r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight &&
                link.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
            })
          }),'Both login destinations, records and routes must be reachable in the open menu')
        }
        if(['map-poor','map-stale','map-ready'].includes(scene)){
          // Check both sizes after layout. Even with weak GPS a runner
          // can still plan a start and can reach the refresh action.
          const styles=await page.evaluate(()=>{
            const fill=selector=>{
              const el=document.querySelector(selector)
              if(!el)return null
              const r=el.getBoundingClientRect()
              if(r.height<44 || r.left<0 || r.right>innerWidth || r.top<0 || r.bottom>innerHeight ||
                 !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
                throw Error(selector+' obscured at '+innerWidth)
              return getComputedStyle(el).backgroundImage
            }
            return {refresh:fill('.st-gps-refresh'),plan:fill('.st-spot-pick[aria-disabled=false]')}
          })
          if(scene==='map-poor'){
            assert.ok(styles.refresh && styles.refresh!=='none' && styles.plan && styles.plan!=='none')
            assert.notEqual(styles.refresh,styles.plan)
            fixStyles.set(width,styles)
          }else if(scene==='map-stale')assert.deepEqual(styles,fixStyles.get(width))
          else assert.deepEqual(styles,{refresh:null,plan:fixStyles.get(width).refresh})
        }
        if(['legacy-host','legacy-retry','active-host'].includes(scene)){
          const choice=page.locator('.runnit-host-setup-distances button[aria-pressed=true]')
          const {lock,fill,enabled}=await choice.evaluate(el=>({
            lock:!!el.querySelector('svg'),fill:getComputedStyle(el).backgroundImage,enabled:!el.disabled
          }))
          assert.ok(enabled && fill!=='none','Missing selected 60 m control at '+width)
          assert.equal(lock,scene!=='active-host')
          if(scene==='legacy-host')lockedStyles.set(width,fill)
          else if(scene==='legacy-retry')assert.equal(fill,lockedStyles.get(width))
          else assert.notEqual(fill,lockedStyles.get(width),'Unconfirmed 60 m looks ready at '+width)
        }
        if(scene==='active-host'||scene==='active-join'){
          const action=page.getByRole('button',{name:scene==='active-host'?/Challenge erstellen/i:/Beitreten/i})
          assert.ok(await action.evaluate(el=>{
            const r=el.getBoundingClientRect()
            return !el.disabled && r.width>=44 && r.height>=44 && r.left>=0 && r.right<=innerWidth &&
              r.top>=0 && r.bottom<=innerHeight &&
              el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
          }),scene+' action obscured at '+width)
        }
        if(scene==='legacy-host'||scene==='legacy-retry'){
          const check=page.locator('.runnit-host-setup-create[data-training-only]')
          assert.ok(await check.evaluate(el=>{
            const box=el.getBoundingClientRect(),icon=el.querySelector('svg')?.getBoundingClientRect()
            return !el.disabled && box.height>=44 && el.scrollWidth<=el.clientWidth+1 && icon &&
              Math.abs(icon.top+icon.height/2-box.top-box.height/2)<2
          }),'Misaligned or unreachable server check at '+width)
          const controls=page.locator('.runnit-host-setup-distances button,#runnit-training-only,.runnit-host-setup-create[data-training-only]')
          assert.ok(await controls.evaluateAll(nodes=>nodes.length===5&&nodes.every(el=>{
            const r=el.getBoundingClientRect()
            return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight &&
              (!el.matches('button') || r.height>=44) &&
              el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
          })),'Legacy setup or reason obscured at '+width)
        }
        if(scene==='map-missing'||scene==='map-classic-denied'){
          const retry=page.getByRole('button',{name:'Standort erneut prüfen',exact:true})
          const preview=page.locator('.st-map-preview')
          const credits=page.locator('.maplibregl-ctrl-attrib').filter({hasText:'Synthetische Vektorkarte'}).first()
          for(const action of [retry,preview]){
            assert.ok(await action.evaluate(el=>{
              const r=el.getBoundingClientRect()
              return r.height>=44 && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
            }),scene+' action obscured at '+width)
          }
          const [a,b,c]=await Promise.all([retry,preview,credits].map(el=>el.boundingBox()))
          assert.ok(b.y>=a.y+a.height+5 && b.y+b.height<c.y,'GPS / preview / attribution overlap at '+width)
          assert.ok(width===320?b.height<=70:b.height>=98,'Unexpected preview size at '+width)
          assert.ok(c.y-b.y-b.height>=(width===320?80:240),'Leave the map accessible below preview at '+width)
          assert.ok(await page.evaluate(y=>document.elementFromPoint(innerWidth/2,y)?.matches('.maplibregl-canvas'),
            (b.y+b.height+c.y)/2),'Map gestures are blocked at '+width)
          assert.equal(await page.locator('.runnit-community-map-legend').count(),0)
        }
        const path=resolve(output,scene+'-'+width+'.png')
        const screenshot=()=>page.screenshot({path,animations:'disabled'})
        if(list){
          // Only repeat a static list frame. The same state and action must
          // still be visible and reachable before Chromium gets another try.
          const checkList=async(scroll)=>{
            assert.deepEqual(errors,[])
            assert.ok(await page.evaluate(([w,h])=>innerWidth===w && innerHeight===h &&
              document.documentElement.scrollWidth<=w,[width,height]),scene+' viewport at '+width)
            const badge=page.locator('.st-discovery-badge')
            assert.equal(await badge.getAttribute('data-state'),scene==='map-list'?'empty':'retry')
            assert.equal(await badge.getAttribute('aria-hidden'),'true')
            const action=page.locator('.runnit-arcade-map-empty button')
            // The map stays mounted behind the list. An already accessible
            // action needs no Playwright scroll or wait for compositor frames.
            const rect=await action.evaluate((el,scroll)=>{
              const box=el.getBoundingClientRect()
              if(scroll && (box.top<0 || box.bottom>innerHeight || box.left<0 || box.right>innerWidth))
                el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})
              const r=el.getBoundingClientRect()
              if(el.disabled || r.height<44 || r.width<44 ||
                  !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))return null
              return [r.x,r.y,r.width,r.height]
            },scroll)
            assert.ok(rect,scene+' action obscured at '+width)
            return rect
          }
          // The page stopped responding during a landscape screenshot.
          // Capture the reduced-motion viewport directly, without changing
          // animations on the hidden WebGL map.
          let before,retry=false
          const png=await captureStaticLayout(async()=>{
            step(scene+' '+width+(retry?' recheck':' check'))
            before=await checkList(true)
            if(!retry){
              // Scrolling the action into view can schedule another paint.
              await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
              assert.deepEqual(await checkList(false),before,scene+' moved before capture at '+width)
            }
          },async()=>{
            step(scene+' '+width+(retry?' retry screenshot':' Chromium capture'))
            if(retry)return page.screenshot({path,animations:'allow'})
            const session=await context.newCDPSession(page)
            let timer
            try{
              const timeout=new Promise((_,reject)=>{
                timer=setTimeout(()=>reject(Object.assign(Error('Map frame timed out'),{name:'TimeoutError'})),15000)
              })
              const {data}=await Promise.race([
                session.send('Page.captureScreenshot',{format:'png',fromSurface:width<=height,captureBeyondViewport:false}),timeout
              ])
              const frame=Buffer.from(data,'base64')
              await writeFile(path,frame)
              return frame
            }finally{
              clearTimeout(timer)
              step(scene+' '+width+' detach')
              await session.detach()
            }
          },()=>{retry=true})
          step(scene+' '+width+' compare')
          assert.deepEqual(await checkList(false),before,scene+' action moved during capture at '+width)
          assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[width,height])
        }else await screenshot()
        assert.deepEqual(errors,[])
      }
      if(list)step(scene+' restore portrait')
      await page.setViewportSize({width:390,height:844})
      console.log(scene,'ok')
    })
    try {
      if(scenario==='join'){
        await captureMapStates(page,origin,capture,undefined,legacy,delays)
        if(!legacy)await checkGuestDuel(page,origin,capture,session)
        assert.equal(capabilities,legacy?5:0)
        if(legacy)assert.ok(hostQueries>0,'Missing host nickname query')
      }else{
        await installMapFixtures(page,origin,undefined,legacy,true)
        if(scenario==='host')await checkHostRecovery(page,origin,capture,session)
        else await checkPairDuringCreation(page,origin,root,output,session)
      }
      assert.equal(lookups,0,'Map entry must not query IP geolocation, reverse geocoding or city rankings')
      // The paired scenario installs its own feed for both accounts.
      if(scenario!=='pair')assert.ok(nearby>0,'Missing intercepted duel discovery')
    } catch (error) {
      if(error.code!=='BROWSER_STALLED')await page.screenshot({path:resolve(output,'map-failure.png'),timeout:5000}).catch(()=>{})
      console.error(errors)
      throw error
    }
    // Keep interception active until the last map document has closed.
    await page.close()
    await context.close()
    assert.deepEqual(errors,[])
    console.log('Offline map and host setup. Intercepted optional location lookups:',lookups)
  } finally { await browser.close() }
}

if(import.meta.main){
  // Independent owners start with empty storage. Retire the entire WebGL
  // process between scenarios. Keep reloads within each scenario intact.
  await runScenario('join')
  if(process.env.RUNNIT_QA_951_CONTRACT==='true'){
    await runScenario('host')
    await runScenario('pair')
  }
}
