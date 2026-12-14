// node scripts/qa-route-training.mjs dist /tmp/route-training
// Regular offline build. All identities, GPS observations and HTTP responses
// are synthetic. No network, mapping service, physical sensor or race writes.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'
import { lengthOf } from '../src/street/geometry.ts'
import { MAX_LIVE_FIX_AGE_MS } from '../src/lib/sprintGps.ts'

const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const [dist, output] = process.argv.slice(2)
assert.ok(dist && output, 'Expected offline preview dist and screenshot directory')
await mkdir(output,{recursive:true})
const root = resolve(dist)
const origin = 'http://127.0.0.1:4173'
const backend = 'https://runnit-preview.invalid'
const owner = '10000000-0000-4000-8000-000000000001'
const session_id = '20000000-0000-4000-8000-000000000001'
const id = '30000000-0000-4000-8000-000000000001'
const duel = '40000000-0000-4000-8000-000000000001'
const token = Buffer.from(JSON.stringify({sub:owner,session_id})).toString('base64url')
const session = {
  access_token:'header.'+token+'.sig', refresh_token:'fixture', expires_at:Math.floor(Date.now()/1000)+3600,
  user:{id:owner,user_metadata:{display_name:'AeroPilot'},app_metadata:{provider:'email'},aud:'authenticated'}
}
const points = [[0,0],[.001,0]]
const course = {id,user_id:owner,name:'Aero Park',points,parent_id:null,meters:lengthOf(points),created_at:'2026-03-01T10:00:00Z'}
const slotUrl = backend+'/rest/v1/rpc/route_training_slot'
const generation = 8
const preflight = ['identity','duel','identity']
const sent = action => req => req.url()===slotUrl && req.method()==='POST' && req.postDataJSON().p_action===action
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try {
  for (const scenario of ['finish','duel','missing-slot','claim-denied','renew-denied','expired-slot','lost','cancel','background']) {
    const page = await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',
      isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
    page.setDefaultTimeout(7500)
    const errors = [], checks = []
    let reads = 0, attempt
    const claimGate=Promise.withResolvers()
    page.on('pageerror',()=>errors.push('page error'))
    await page.routeWebSocket('**/*',socket=>socket.close())
    await page.route('**/*', async route=>{
      const req=route.request(), url=new URL(req.url()), path=url.pathname, query=url.searchParams
      if (req.method()==='POST' && url.href===slotUrl && req.headers().authorization==='Bearer '+session.access_token) {
        const body=req.postDataJSON()
        const action=body.p_action
        if(action==='claim' && attempt===undefined)attempt=body.p_attempt_id
        const probing=action==='probe'
        if(!['probe','claim','renew','release'].includes(action) ||
           (!probing && !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(attempt)) ||
           !isDeepStrictEqual(body,{p_action:action,p_user_id:owner,p_attempt_id:probing?null:attempt,p_generation:probing?null:generation})){
          errors.push('Invalid slot request or leaked route data')
          return route.abort()
        }
        checks.push(action)
        if(probing && scenario==='missing-slot')
          return route.fulfill({status:404,json:{code:'PGRST202',message:'Function unavailable'}})
        if(action==='claim' && scenario==='finish')await claimGate.promise
        if((action==='claim' && scenario==='claim-denied') || (action==='renew' && scenario==='renew-denied'))
          return route.fulfill({json:{ok:false,generation:null,ttl_ms:0}})
        const ttl_ms=probing || action==='release' ? 0 : scenario==='expired-slot' ? 7500 : 60000
        return route.fulfill({json:{ok:true,generation,ttl_ms}})
      }
      if (req.method()==='GET') {
        if (url.origin===origin && !path.startsWith('/api/')) {
          const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
          if (file.startsWith(root+sep)) return route.fulfill({path:file}).catch(()=>route.abort())
        }
        if (url.origin===backend && req.headers().authorization==='Bearer '+session.access_token) {
          if (path==='/rest/v1/private_courses' && query.get('id')==='eq.'+id && query.get('user_id')==='eq.'+owner) {
            reads++
            return route.fulfill({json:[course]})
          }
          if (path==='/auth/v1/user') {
            checks.push('identity')
            return route.fulfill({json:session.user})
          }
          if (path==='/rest/v1/duels' && query.get('select')==='id' && query.get('limit')==='1' &&
              query.get('or')==='(host_user_id.eq.'+owner+',challenger_user_id.eq.'+owner+')' &&
              query.get('status')==='in.(open,matched)') {
            checks.push('duel')
            return route.fulfill({json:scenario==='duel'?[{id:duel}]:[]})
          }
        }
      }
      errors.push(req.method()+' '+req.resourceType())
      return route.abort()
    })
    await page.addInitScript(session=>{
      localStorage.setItem('sb-runnit-preview-auth-token',JSON.stringify(session))
      const calls=window.gpsCalls={watch:0,clear:[],single:0}
      Object.defineProperty(navigator,'geolocation',{value:{
        getCurrentPosition(ok,fail){ calls.single++; window.expireOneShot=()=>fail({code:3}) },
        watchPosition(ok,fail,options){
          calls.watch++
          calls.maximumAge=options?.maximumAge
          window.fix = (step,lag=0)=>ok({timestamp:Date.now()-lag,coords:{
            longitude:step/12000,latitude:0,accuracy:3,altitude:null,altitudeAccuracy:null,heading:null,speed:null
          }})
          // Zero is a valid watch identifier. Retain the callback after
          // clearWatch to simulate delivery of an already queued sample.
          return 0
        },
        clearWatch(id){calls.clear.push(id)}
      }})
    },session)
    const now=Date.now()
    await page.clock.install({time:new Date(now)})
    await page.clock.pauseAt(new Date(now+10000))
    const panel=page.locator('.rt-run')
    const phase=name=>page.locator('.rt-run[data-phase='+name+']').waitFor()
    const calls=()=>page.evaluate(()=>window.gpsCalls)
    const button=name=>page.getByRole('button',{name,exact:true})
    const start=button('GPS aktivieren & starten')
    const back=page.getByRole('link',{name:'Zur Strecke',exact:true})
    const fix=async step=>{
      await page.clock.fastForward(1000)
      await page.evaluate(n=>window.fix(n),step)
    }
    async function capture(name) {
      await page.evaluate(async()=>{await document.fonts.ready})
      const {width}=page.viewportSize()
      assert.equal(await page.locator('.aero-dock,.runnit-game-dock').count(),0)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow at '+width)
      await page.screenshot({path:resolve(output,name+'-'+width+'.png'),animations:'disabled'})
      assert.deepEqual(errors,[])
    }

    await page.goto(origin+'/routes?run='+id)
    await phase('idle')
    assert.ok(reads>0)
    assert.ok(await start.isDisabled())
    if (scenario==='finish') await capture('ready')
    await page.getByLabel('Strecke und Auslauf vor Ort geprüft').check()
    assert.deepEqual(await calls(),{watch:0,clear:[],single:0})
    assert.equal(checks.length,0,'No admission before explicit consent and start')
    if(scenario==='finish'){
      try {
        await Promise.all([page.waitForRequest(sent('claim')),start.click()])
        await phase('checking')
        assert.deepEqual(await calls(),{watch:0,clear:[],single:0},'GPS must wait for claim confirmation')
      } finally { claimGate.resolve() }
    }else await start.click()
    if (scenario==='duel') {
      await phase('error')
      await page.getByRole('link',{name:'Zur Duellkarte'}).waitFor()
      assert.deepEqual(checks,['identity','duel'])
      assert.deepEqual(await calls(),{watch:0,clear:[],single:0})
      await capture('duel')
    } else if (scenario==='missing-slot' || scenario==='claim-denied') {
      await phase('error')
      assert.match(await panel.innerText(),/Trainingsplatz/)
      assert.deepEqual(await calls(),{watch:0,clear:[],single:0})
      assert.ok(await start.isDisabled())
      await capture(scenario)
    } else {
      await phase('waiting')
      assert.deepEqual(checks,[...preflight,'probe','claim'])
      assert.equal((await calls()).maximumAge,0)
      await page.evaluate(()=>window.fix(0,10000))
      await phase('waiting')
      await fix(3)
      await panel.getByText(/bis Start A/).waitFor()
      if (scenario==='finish') {
        await capture('waiting')
        await page.clock.fastForward(2100)
        assert.equal((await calls()).single,1)
      }
      await fix(0)
      await phase('running')
      if (scenario==='finish') {
        await page.evaluate(()=>window.expireOneShot())
        await phase('running')
        for(let i=1;i<=12;i++){
          // Waiting at A used 4100 ms. The eleventh fix crosses the
          // 15-second renewal deadline, still before the final observation.
          if(i===11)await Promise.all([page.waitForResponse(r=>sent('renew')(r.request())),fix(i)])
          else await fix(i)
          if(i===6){
            await phase('running')
            for (const [width,height] of [[320,568],[844,390],[390,844]]) {
              await page.setViewportSize({width,height})
              await capture('running')
              assert.ok((await button('Abbrechen').boundingBox()).height>=44)
            }
          }
        }
        await phase('finished')
        assert.match(await panel.innerText(),/ohne Wertung/i)
        assert.match(await panel.innerText(),/12[.,]00/)
      } else {
        if (scenario==='renew-denied') {
          // Continue feeding fresh samples until the renewal is denied.
          for(let i=0;i<13;i++)await fix(1)
        }
        if (scenario==='expired-slot') await page.clock.fastForward(600)
        if (scenario==='lost') await page.clock.fastForward(MAX_LIVE_FIX_AGE_MS+1000)
        if (scenario==='cancel') await button('Abbrechen').click()
        if (scenario==='background') await page.evaluate(()=>{
          dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
          dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
        })
        await phase('error')
        assert.match(await panel.innerText(),{lost:/GPS-Signal verloren/,cancel:/abgebrochen/i,background:/Hintergrund/,
          'renew-denied':/Trainingsplatz/,'expired-slot':/Trainingsplatz/}[scenario])
      }
      await fix(12)
      await phase(scenario==='finish'?'finished':'error')
      assert.equal((await calls()).watch,1)
      assert.deepEqual((await calls()).clear,[0])
      await capture(scenario)
    }
    const expected=scenario==='duel'?['identity','duel']:scenario==='missing-slot'?[...preflight,'probe']:
      [...preflight,'probe','claim',...(['finish','renew-denied'].includes(scenario)?['renew']:[]),'release']
    if(expected.includes('release')&&!checks.includes('release'))await page.waitForRequest(sent('release'))
    // No deferred retries after expiry, cancellation, failure or completion.
    await page.clock.fastForward(61000)
    assert.deepEqual(checks,expected)
    assert.equal(await page.evaluate(({name,id,attempt})=>[localStorage,sessionStorage].some(storage=>
      Object.keys(storage).some(key=>{
        const text=key+' '+storage.getItem(key)
        return (attempt&&text.includes(attempt))||text.includes(id)||text.includes(name)||/longitude|latitude|gps_trace|\[0\.001,0\]/i.test(text)
      })),{...course,attempt}),false,'Private path, slot identifier or GPS in browser storage')
    await back.click()
    await page.waitForURL(origin+'/routes?id='+id)
    await page.getByRole('heading',{name:course.name,exact:true}).waitFor()
    assert.deepEqual(checks,expected,'Unexpected slot request after leaving training')
    assert.deepEqual(errors,[])
    await page.close()
    console.log(scenario,'ok')
  }
} finally { await browser.close() }
