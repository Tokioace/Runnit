// The real 1v1 map renders a deterministic fictional district through WebGL.
// Neither a location nor an API, style or tile request leaves this machine.
import assert from 'node:assert/strict'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createDistrict} from './street-qa-district.mjs'

const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'street-tiles-'))
await mkdir(output,{recursive:true})
const center={latitude:48.761,longitude:10.237,accuracy:3}
const district=createDistrict(origin,center)

const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const deviceScaleFactor=Number(process.env.STREET_QA_DPR??1)
assert.ok([1,2,3].includes(deviceScaleFactor))
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},deviceScaleFactor,
    isMobile:true,hasTouch:true,serviceWorkers:'block'})
  const account={id:'015f5119-ae51-46d4-b3bc-b5e6ae8119b0',name:'QA Runner'}
  const errors=[]
  let writes=0, offline=false, failed=0
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',route=>{
    const handled=district.handle(route)
    if(handled)return handled
    if(new URL(route.request().url()).pathname==='/api/street'){
      const {action,data}=route.request().postDataJSON()
      if (data.path==='duels' && data.method==='POST') writes++
      if(action==='session'&&offline){
        failed++
        return route.fulfill({status:503,body:'{}',contentType:'application/json'})
      }
      const json=action==='session'?account:data.path==='rpc/street_duel_feed'?{rows:[],retired:[],offersKey:'qa'}:
        action==='sprint'?[]:action==='outfit.load'?null:{}
      return route.fulfill({body:JSON.stringify(json),contentType:'application/json'})
    }
    return route.continue()
  })
  await page.addInitScript(({account,center})=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([account.id,'tour']),'done')
    const fix=ok=>{if(!window.silenceGps)ok({timestamp:Date.now(),coords:center})}
    window.locations=[]
    navigator.geolocation.watchPosition=(ok,fail,options)=>{
      window.failWatch=fail
      window.locations.push(options.maximumAge)
      if(window.denyLocation)return setTimeout(()=>fail({code:1}),20)
      setTimeout(fix,20,ok)
      return setInterval(fix,2000,ok)
    }
    navigator.geolocation.getCurrentPosition=ok=>setTimeout(fix,20,ok)
    navigator.geolocation.clearWatch=clearInterval.bind(window)
  },{account,center})
  page.setDefaultTimeout(12000)
  await page.goto('/map?distance=60')
  const gps=page.locator('.runnit-gl-gps')
  await gps.waitFor()
  await page.evaluate(()=>document.fonts.ready)
  const toggle=page.locator('.runnit-gl-tilt-button')
  const capture=async (mode,width)=>{
    await page.waitForTimeout(1700)
    await page.screenshot({path:join(output,'tiles-'+mode+'-'+width+'.jpg'),quality:93})
    assert.equal(await toggle.getAttribute('aria-pressed'),String(mode==='3d'))
    assert.ok(await gps.evaluate(pin=>{
      const box=pin.getBoundingClientRect()
      return box.left>0&&box.right<innerWidth&&box.top>0&&box.bottom<innerHeight
    }),'the GPS marker must be on screen after the camera settles')
    assert.equal(await page.locator('.runnit-tile-alert').count(),0)
    assert.ok(district.buildings>0,'building footprints must reach the map')
    assert.deepEqual(errors,[])
  }
  for(const [width,height] of [[390,844],[320,504]]){
    await page.setViewportSize({width,height})
    if(width===320)await toggle.tap()
    await capture('3d',width)
    await toggle.tap()
    await capture('2d',width)
  }
  const pick=page.locator('.st-spot-pick')
  await pick.focus()
  await page.keyboard.press('Enter')
  await page.locator('.st-aim').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.st-aim').waitFor({state:'detached'})
  assert.ok(await pick.evaluate(el=>document.activeElement===el))
  await pick.tap()
  const canvas=page.locator('.maplibregl-canvas')
  await page.mouse.move(110,275)
  await page.mouse.down()
  await page.waitForTimeout(730)
  await page.mouse.up()
  await page.mouse.click(110,275,{button:'right'})
  assert.equal(await page.locator('.runnit-gl-host-popup').count(),0)
  assert.equal(await page.locator('.st-aim').count(),1)
  await canvas.focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(700)
  await page.screenshot({path:join(output,'target.jpg')})
  const aim=page.locator('.st-aim')
  const box=await aim.boundingBox()
  const viewport=await canvas.boundingBox()
  assert.ok(Math.abs(box.x+box.width/2-viewport.x-viewport.width/2)<1)
  assert.ok(Math.abs(box.y+box.height/2-viewport.y-viewport.height/2)<1)
  const meters = Number((await pick.innerText()).match(/(\d+) m/)[1])
  assert.ok(meters>10 && meters<500)
  await pick.tap()
  const modal=page.locator('.runnit-host-setup-panel')
  await modal.waitFor()
  assert.equal(await modal.locator('[aria-pressed=true] strong').textContent(),'60')
  assert.match(await modal.innerText(),new RegExp(meters+' (m|M)'))
  assert.equal(writes,0,'no challenge is saved by choosing a point')
  await page.screenshot({path:join(output,'form.jpg')})
  // The host may return from Settings without a network connection.
  // Never publish the point during retry, or resume GPS before identity.
  await modal.getByText('100',{exact:true}).tap()
  const visible=value=>page.evaluate(value=>{
    Object.defineProperty(document,'visibilityState',{get:()=>value?'visible':'hidden',configurable:true})
    Object.defineProperty(document,'hidden',{get:()=>!value,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
  },value)
  const watches=()=>page.evaluate(()=>window.locations)
  const original=await watches()
  offline=true
  await visible(false)
  await visible(true)
  const retry=modal.getByRole('button',{name:/Sitzung erneut prüfen/i})
  await retry.waitFor()
  assert.ok(failed>0)
  assert.deepEqual(await watches(),original)
  for(const [width,height] of [[320,504],[390,844],[568,320]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(240)
    assert.ok(await modal.evaluate(panel=>panel.scrollHeight<=panel.clientHeight+1),'whole form visible at '+width)
    await page.screenshot({path:join(output,'offline-'+width+'.jpg'),quality:95})
    assert.ok(await retry.evaluate(button=>{
      const r=button.getBoundingClientRect()
      return r.height>=44&&button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }),'retry can be tapped at '+width)
  }
  await page.setViewportSize({width:320,height:504})
  await page.evaluate(()=>window.denyLocation=true)
  offline=false
  await retry.tap()
  const locate=modal.getByRole('button',{name:/GPS erneut prüfen/i})
  await locate.waitFor()
  assert.deepEqual(await watches(),[...original,0])
  await page.screenshot({path:join(output,'denied.jpg'),quality:95})
  await page.evaluate(()=>window.denyLocation=false)
  const tap=await locate.boundingBox()
  await locate.tap()
  await modal.getByText(/STARTPUNKT FIXIERT/).waitFor()
  await page.touchscreen.tap(tap.x+tap.width/2,tap.y+tap.height/2)
  await modal.locator('.runnit-host-setup-create:enabled').waitFor()
  assert.deepEqual(await watches(),[...original,0,0])
  assert.equal(await modal.locator('[aria-pressed=true] strong').textContent(),'100')
  assert.match(await modal.innerText(),new RegExp(meters+' (m|M)'))
  assert.ok(await modal.getByRole('button',{name:/Challenge erstellen/i}).isEnabled())
  assert.equal(writes,0,'recovering the location must not post a draft')
  await page.screenshot({path:join(output,'recovered.jpg'),quality:95})
  await page.evaluate(()=>window.silenceGps=true)
  await modal.getByText(/LETZTER GPS-PUNKT/).waitFor()
  const refresh=modal.getByRole('button',{name:/GPS aktualisieren/})
  assert.ok(await refresh.evaluate(el=>el.clientHeight>=44))
  assert.doesNotMatch(await modal.innerText(),/GPS ±/)
  await page.screenshot({path:join(output,'old-form.jpg')})
  await page.evaluate(()=>window.silenceGps=false)
  await page.setViewportSize({width:568,height:320})
  assert.ok(await refresh.evaluate(el=>{
    const r=el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
  }),'landscape title must not cover the pin refresh control')
  await refresh.tap()
  await modal.getByText('GPS ± 3 m',{exact:true}).waitFor()
  assert.deepEqual(await watches(),[...original,0,0,0])
  assert.equal(await modal.locator('.runnit-host-setup-location').evaluate(el=>el===document.activeElement),true)
  assert.equal(await modal.locator('[aria-pressed=true] strong').textContent(),'100')
  assert.match(await modal.innerText(),new RegExp(meters+' m entfernt'))
  assert.equal(writes,0,'refreshing a stale pin must never publish an offer')
  // A watch timeout (3) and temporary provider failure (2) keep the
  // previous pin. Both must still allow a new reading in the same dialog.
  for(const [index,code] of [3,2].entries()){
    await page.evaluate(code=>{
      window.silenceGps=true
      window.failWatch({code})
    },code)
    await modal.getByText('LETZTER GPS-PUNKT').waitFor()
    assert.equal(await refresh.count(),1,'GPS retry after error '+code)
    assert.doesNotMatch(await modal.innerText(),/GPS ±/)
    await page.evaluate(()=>window.silenceGps=false)
    if(index===0)await page.setViewportSize({width:320,height:504})
    await refresh.press('Enter')
    await modal.getByText('GPS ± 3 m',{exact:true}).waitFor()
    assert.equal((await watches()).length,original.length+4+index)
    assert.match(await modal.innerText(),new RegExp(meters+' m entfernt'))
    assert.equal(writes,0)
  }
  await page.keyboard.press('Escape')
  await modal.waitFor({state:'detached'})
  await pick.tap()
  await canvas.focus()
  for(let i=0;i<6;i++) {
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(410)
  }
  await page.getByText('Maximal 500 m entfernt').waitFor()
  await page.screenshot({path:join(output,'far.jpg')})
  await pick.evaluate(button=>button.click())
  assert.equal(await modal.count(),0)
  assert.equal(writes,0)
  await page.getByRole('button',{name:'Startpunktwahl abbrechen'}).tap()
  await aim.waitFor({state:'detached'})
  for(const [width,height] of [[568,320],[844,390],[320,504]]){
    await page.setViewportSize({width,height})
    await page.getByRole('button',{name:'Meinen Standort anzeigen'}).tap()
    await pick.tap()
    await page.waitForTimeout(700)
    await page.screenshot({path:join(output,'plan-'+width+'.jpg')})
    const credit=page.locator('.maplibregl-ctrl-attrib')
    assert.ok(await credit.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.width>0 && r.top>0 && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }),'map credit visible at '+width)
    for(const button of [pick,toggle,page.locator('.st-spot-cancel')]) {
      assert.ok(await button.evaluate(el=>{
        const r=el.getBoundingClientRect()
        return r.height>=44 && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }))
    }
    await page.getByRole('button',{name:'Startpunktwahl abbrechen'}).tap()
  }
  assert.deepEqual(errors,[])
  console.log('PASS host draft after offline session and GPS denial, synthetic vector tiles, GPS, 3D and 2D at two widths',{tiles:district.tiles,buildings:district.buildings,output})
}finally{await browser.close()}
