// Isolated preview only. Reproduce the ordering of a transient browser
// error and a successful position acquired just before that callback.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'

const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({baseURL:origin,viewport:{width:320,height:504},isMobile:true,hasTouch:true})
  const result=await page.request.post('/api/street',{headers:{'X-Runner':'guest'},data:{action:'register',
    data:{name:'GPS'+randomUUID().slice(0,7),password:randomUUID()}}})
  assert.equal(result.status(),200)
  const {id}=await result.json()
  let nearby=0
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin!==origin)return r.abort()
    if(url.pathname==='/api/street'&&r.request().postDataJSON().data?.path==='rpc/get_duels_nearby')nearby++
    return r.continue()
  })
  await page.addInitScript(id=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    window.watches=[]
    navigator.geolocation.watchPosition=(ok,fail)=>watches.push({ok,fail})
    navigator.geolocation.clearWatch=()=>{}
    window.reads=[]
    navigator.geolocation.getCurrentPosition=(ok,fail,opts)=>reads.push({ok,fail,opts})
    window.fix=(timestamp,accuracy=4)=>watches.at(-1).ok({timestamp,coords:{latitude:10,longitude:10,accuracy}})
  },id)
  page.setDefaultTimeout(7500)
  await page.goto('/map')
  await page.waitForFunction(()=>watches.length===1)
  await page.evaluate(()=>watches[0].fail({code:1}))
  await page.getByRole('button',{name:'Standort erneut prüfen'}).tap()
  await page.waitForFunction(()=>watches.length===2)
  await page.waitForTimeout(100)
  await page.evaluate(()=>{
    const at=Date.now()
    watches[1].fail({code:2})
    fix(at-1500)
    window.sample=at-1
  })
  await page.getByText('GPS nicht verfügbar',{exact:true}).waitFor()
  await page.evaluate(()=>fix(window.sample))
  await page.waitForTimeout(550)
  if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,'pin.jpg')})
  assert.equal(nearby,0,'a map-only pin must not be sent for discovery')
  assert.equal(await page.getByText('Kartenpunkt ± 4 m',{exact:true}).count(),1)
  const marker=page.locator('.runnit-gl-gps')
  await page.locator('.runnit-gl-gps.is-provisional').waitFor()
  const before=await marker.boundingBox()
  assert.ok(before.y+48 < (await page.getByRole('alert').first().boundingBox()).y)
  await page.waitForFunction(()=>reads.length===1)
  assert.equal(await page.evaluate(()=>reads[0].opts.maximumAge),0)
  // A second signal loss during the provisional pin's read must not
  // discard a later acquisition either.
  await page.evaluate(()=>watches[1].fail({code:2}))
  await page.waitForTimeout(100)
  await page.evaluate(()=>reads[0].ok({timestamp:Date.now(),coords:{latitude:10.01,longitude:10,accuracy:3}}))
  await page.getByText('GPS ± 3 m',{exact:true}).waitFor()
  await page.waitForTimeout(500)
  assert.equal(nearby,1)
  await page.waitForFunction(y=>Math.abs(document.querySelector('.runnit-gl-gps').getBoundingClientRect().y - y)<4,
    before.y)
  assert.equal(await page.locator('.is-provisional').count(),0)
  if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,'fresh.jpg')})
  // A silent watch must not leave the provisional accuracy on screen.
  await page.clock.install()
  await page.goto('/map')
  await page.waitForFunction(()=>watches.length===1)
  await page.waitForTimeout(100)
  await page.evaluate(()=>{const now=Date.now();watches[0].fail({code:2});fix(now-1)})
  await page.locator('.runnit-gl-gps.is-provisional').waitFor()
  await page.clock.fastForward(1100)
  await page.waitForFunction(()=>reads.length===1)
  await page.clock.fastForward(20000)
  await page.getByText('GPS nicht verfügbar',{exact:true}).waitFor()
  await page.clock.fastForward(1600)
  assert.equal(await page.evaluate(()=>reads.length),1,'no repeat read after provisional expiry')
  await page.evaluate(()=>reads[0].ok({timestamp:Date.now(),coords:{latitude:10,longitude:10,accuracy:2}}))
  assert.equal(await marker.count(),0)
  assert.equal(nearby,1)
  console.log('PASS denied, retry, old sample, transient error, provisional expiry, camera and fresh discovery')

  // The watch can report an error while the fallback read is in flight.
  // Only an actual revocation must retire that otherwise fresh result.
  for(const scenario of ['denied','stale','late','restart','fresh']){
    const code=scenario==='denied'?1:2
    await page.goto('/map')
    await page.getByText('GPS wird gesucht …',{exact:true}).waitFor()
    await page.clock.fastForward(5100)
    await page.waitForFunction(()=>reads.length===1)
    assert.equal(await page.evaluate(()=>reads[0].opts.maximumAge),0)
    const previous=nearby
    const beforeError=await page.evaluate(code=>{
      const at=Date.now()
      watches[0].fail({code})
      return at
    },code)
    await page.clock.fastForward(scenario==='late'?7200:100)
    if(scenario==='restart'){
      await page.getByRole('button',{name:'Standort erneut prüfen'}).tap()
      await page.waitForFunction(()=>watches.length===2)
    }
    await page.evaluate(timestamp=>reads[0].ok({timestamp:timestamp??Date.now(),coords:{latitude:10,longitude:10,accuracy:3}}),
      scenario==='stale'?beforeError-1:null)
    if(code===1){
      await page.getByText(/Erlaube dieser Website den Standort/).waitFor()
      await page.waitForTimeout(500)
      assert.equal(await marker.count(),0)
      assert.equal(nearby,previous,'revocation must prevent discovery from an in-flight read')
    }else if(scenario!=='fresh'){
      await page.waitForTimeout(500)
      assert.equal(await marker.count(),0,scenario)
      assert.equal(nearby,previous,scenario)
    }else{
      await page.waitForTimeout(600)
      if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,'recovered.jpg')})
      await page.getByText('GPS ± 3 m',{exact:true}).waitFor()
      await page.locator('.runnit-gl-gps:not(.is-provisional)').waitFor()
      await page.waitForTimeout(500)
      assert.equal(nearby,previous+1,'a fresh read after temporary signal loss must trigger one search')
    }
    assert.deepEqual(await page.evaluate(()=>[watches.length,reads.length]),[scenario==='restart'?2:1,1])
  }
  console.log('PASS pending GPS read survives a transient watch error but not revocation, stale fixes, expiry or restart')
  // The earlier tests start with a pending read or a provisional pin.
  // A full fix followed by POSITION_UNAVAILABLE is a different state.
  await page.goto('/map')
  await page.waitForFunction(()=>watches.length===1)
  await page.evaluate(()=>fix(Date.now()))
  await page.getByText('GPS ± 4 m',{exact:true}).waitFor()
  await page.clock.fastForward(300)
  await page.evaluate(()=>watches[0].fail({code:2}))
  await page.getByText('Letzter Standort',{exact:true}).waitFor()
  await page.clock.fastForward(1400)
  const count=await page.evaluate(()=>reads.length)
  console.log('Uncached requests following loss after first fix',count)
  if(count===1){
    await page.evaluate(()=>reads[0].ok({timestamp:Date.now(),coords:{latitude:10,longitude:10,accuracy:2}}))
    await page.getByText('GPS ± 2 m',{exact:true}).waitFor()
  }
  if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,'loss.jpg')})
  assert.equal(count,1)
  await page.evaluate(()=>watches[0].fail({code:2}))
  await page.clock.fastForward(1400)
  await page.evaluate(()=>watches[0].fail({code:1}))
  await page.evaluate(()=>reads[1].ok({timestamp:Date.now(),coords:{latitude:10,longitude:10,accuracy:3}}))
  await page.getByText(/Erlaube dieser Website den Standort/).waitFor()
  assert.equal(await marker.count(),0)
  console.log('PASS watch recovery after successful first fix and subsequent permission denial')
  // Cold start: the first watch callback is an error. No cached pin,
  // no active one-shot, no reason to trust anything predating that error.
  for(const scenario of ['cold','denied','timeout','provisional']){
    const initial=scenario==='denied'?1:scenario==='timeout'?3:2
    await page.goto('/map')
    await page.waitForFunction(()=>watches.length===1)
    const previous=nearby
    await page.evaluate(code=>watches[0].fail({code}),initial)
    await page.getByRole('button',{name:'Standort erneut prüfen'}).waitFor()
    await page.clock.fastForward(1400)
    assert.equal(await marker.count(),0)
    assert.equal(nearby,previous)
    const actual=await page.evaluate(()=>reads.length)
    console.log('Cold start error',initial,'uncached requests',actual)
    assert.equal(actual,initial===2?1:0)
    if(initial!==2)continue
    assert.equal(await page.evaluate(()=>reads[0].opts.maximumAge),0)
    await page.evaluate(()=>watches[0].fail({code:2}))
    if(scenario==='provisional'){
      await page.evaluate(()=>fix(Date.now()-250))
      await page.locator('.runnit-gl-gps.is-provisional').waitFor()
      assert.equal(nearby,previous)
    }
    await page.clock.fastForward(1400)
    assert.deepEqual(await page.evaluate(()=>[watches.length,reads.length]),[1,1])
    await page.evaluate(()=>reads[0].ok({timestamp:Date.now(),coords:{latitude:10,longitude:10,accuracy:3}}))
    await page.getByText('GPS ± 3 m',{exact:true}).waitFor()
    await page.clock.fastForward(1500)
    await page.waitForTimeout(300)
    assert.equal(nearby,previous+1)
    if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,'cold.jpg')})
  }
  // A watch can go silent without an error. The visible marker and
  // accessible label must age with the status without opening a new watch.
  await page.goto('/map')
  await page.waitForFunction(()=>watches.length===1)
  await page.evaluate(()=>fix(Date.now()))
  await page.locator('.runnit-gl-gps[aria-label="Dein GPS-Standort"]').waitFor()
  const liveRegion=await page.locator('[data-street-map]>span[role=status]').elementHandle()
  await page.clock.fastForward(3400)
  const refresh=page.getByRole('button',{name:/GPS aktualisieren/})
  await page.locator('.runnit-gl-gps[data-warning="stale"][aria-label="Letzter Kartenpunkt"]').waitFor()
  assert.deepEqual(await page.evaluate(()=>[watches.length,reads.length]),[1,0])
  for(const [width,height] of [[568,320],[390,615],[320,504]]){
    await page.setViewportSize({width,height})
    await refresh.tap({trial:true})
    const box=await refresh.boundingBox()
    const control=await page.locator('.runnit-map-locate-slot button').boundingBox()
    assert.ok(box.height>=44&&box.x+box.width<=control.x)
  }
  await refresh.tap()
  await page.waitForFunction(()=>watches.length===2)
  await page.evaluate(()=>watches[0].ok({timestamp:Date.now(),coords:{latitude:10,longitude:10,accuracy:1}}))
  await page.getByText('GPS wird gesucht …',{exact:true}).waitFor()
  await page.clock.fastForward(100)
  await page.evaluate(()=>fix(Date.now(),90))
  await page.locator('.runnit-gl-gps[data-warning="weak"][aria-label="Ungenauer GPS-Standort"]').waitFor()
  await page.getByText('GPS ungenau',{exact:true}).waitFor()
  await page.clock.fastForward(100)
  await page.evaluate(()=>fix(Date.now(),3))
  await page.getByText('GPS ± 3 m',{exact:true}).waitFor()
  await page.locator('.runnit-gl-gps:not([data-warning])[aria-label="Dein GPS-Standort"]').waitFor()
  assert.equal(await refresh.count(),0)
  assert.deepEqual(await page.evaluate(()=>[watches.length,reads.length]),[2,0])
  await page.clock.fastForward(3400)
  await refresh.press('Enter')
  await page.waitForFunction(()=>watches.length===3)
  assert.ok(await liveRegion.evaluate(node=>document.activeElement===node && node.isConnected))
  await page.clock.fastForward(200)
  await page.evaluate(()=>fix(Date.now(),5))
  await page.getByText('GPS ± 5 m',{exact:true}).waitFor()
  assert.ok(await liveRegion.evaluate(node=>document.activeElement===node && node.isConnected))
  console.log('PASS silent, manual refresh, retired watch, low accuracy and live marker')
}finally{await browser.close()}
