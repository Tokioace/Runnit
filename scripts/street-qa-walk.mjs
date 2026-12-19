import { strict as assert } from 'node:assert'
import { mkdtemp, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lengthOf } from '../src/street/geometry.ts'
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const baseURL=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(baseURL,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'walk-'))
await mkdir(output,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({baseURL,viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
page.setDefaultTimeout(7500)
const errors=[]
let fixture='offline',requests=0
const a=[9.4294,48.9460],b=[9.4310,48.9480]
const walking=(points,duration)=>({geometry:{type:'LineString',coordinates:points},distance:lengthOf(points),duration})
await page.route('**/*',route=>{
  const url=new URL(route.request().url())
  if(url.origin===baseURL){
    if(url.pathname==='/api/street'){
      const {action,data}=route.request().postDataJSON()
      if(action.startsWith('routes.')&&(action!=='routes.list'||Object.keys(data).length))errors.push('unexpected private route upload '+action)
    }
    return route.continue()
  }
  if(url.hostname!=='routing.openstreetmap.de')return route.abort()
  requests++
  if(fixture==='offline')return route.abort()
  return route.fulfill({json:{code:'Ok',routes:[walking([a,[9.430,48.947],b],300),walking([a,[9.4294,48.948],b],218)]},headers:{'access-control-allow-origin':'*'}})
})
page.on('pageerror',err=>errors.push(err.message))
const button=name=>page.getByRole('button',{name,exact:true})
const shot=async(name)=>{
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.screenshot({path:join(output,name+'.png')})
}
try{
  await page.goto('/routes?create=1')
  await page.getByText('Wegpunkt per Koordinaten').click()
  for(const [lon,lat] of [a,b]){
    await page.getByLabel('Breitengrad, Längengrad').fill(lat+', '+lon)
    await button('Wegpunkt hinzufügen').click()
  }
  assert.equal(requests,0)
  await button('Schnellsten Fußweg suchen').click()
  await page.getByText(/Fußwegdienst nicht erreichbar/).waitFor()
  assert.equal(await button('Strecke speichern').count(),0)
  fixture='ok'
  await page.waitForTimeout(1200)
  await button('Schnellsten Fußweg suchen').click()
  await page.getByText('Schnellster Fußweg',{exact:true}).waitFor()
  assert.equal(requests,2)
  assert.match(await page.locator('.rt-choices [aria-pressed=true]').innerText(),/4 min/)
  await page.getByText('Wegpunkt per Koordinaten').click()
  await page.evaluate(()=>scrollTo(0,0))
  await shot('walk')
  // Button focus must never scroll controls out of the clipped WebGL
  // surface. A comparison keeps the camera on both returned walks.
  const projectedPins=()=>page.locator('.rt-map').evaluate(map=>{
    const frame=map.getBoundingClientRect()
    return [...map.querySelectorAll('.rt-pin')].map(pin=>{
      const r=pin.getBoundingClientRect()
      return [Math.round(r.left-frame.left),Math.round(r.top-frame.top)]
    })
  })
  const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  await button('Ganze Strecke zeigen').click()
  await settle()
  const pins=await projectedPins()
  assert.equal(pins.length,2)
  assert.ok(await page.locator('.rt-map').evaluate(map=>map.scrollTop===0 && map.scrollLeft===0))

  // An inspection in the manual tool must never replace a routed path
  // with a direct A–B segment or silently request new walking directions.
  await page.getByText('Alternative 1',{exact:true}).click()
  await settle()
  assert.deepEqual(await projectedPins(),pins)
  await button('Manuell').click()
  await page.getByRole('heading',{name:/3 Punkte/}).waitFor()
  await button('Fußwege').click()
  assert.match(await page.locator('.rt-choices [aria-pressed=true]').innerText(),/Alternative 1/)
  await page.getByText('Schnellster Fußweg',{exact:true}).click()
  await button('Manuell').click()
  assert.equal(requests,2)
  await button('Speichern & zum Start').click()
  await page.getByText('Strecke und Auslauf vor Ort geprüft').waitFor()
  assert.match(page.url(),/run=local-/)
  const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('runnit:practice:v1:guest'))[0])
  assert.deepEqual(saved.points,[a,[9.4294,48.948],b])
  assert.equal(saved.name.startsWith('Street Run'),true)
  // Inspect the planned course at home without starting, measuring or saving a run.
  await button('Rennvorschau ohne GPS').click()
  const demo = page.getByRole('dialog',{name:'Streckenvorschau'})
  await demo.locator('[data-sprint=running] svg[role=img]').waitFor()
  await button('Pause').click()
  await shot('preview-course')
  await button('Zurück zur Auswahl').click()
  await demo.waitFor({state:'hidden'})
  assert.equal(await page.getByLabel('Strecke und Auslauf vor Ort geprüft').isChecked(),false)
  assert.deepEqual(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('runnit:practice:v1:guest'))[0]),saved)
  await page.context().grantPermissions(['geolocation'],{origin:baseURL})
  await page.context().setGeolocation({latitude:a[1],longitude:a[0],accuracy:63})
  await page.getByLabel('Strecke und Auslauf vor Ort geprüft').check()
  await button('GPS aktivieren & starten').click()
  await page.getByText(/GPS ± 63 m/).waitFor()
  await shot('gps-weak')
  await page.context().setGeolocation({latitude:b[1],longitude:b[0],accuracy:4})
  await page.getByText(/bis zum Start/).waitFor()
  await page.context().setGeolocation({latitude:a[1],longitude:a[0],accuracy:4})
  await page.getByText('LIVE · GPS-ZEIT',{exact:true}).waitFor()
  await shot('started')
  await button('Abbrechen').click()
  await page.getByRole('link',{name:'Zur Strecke'}).click()
  await button('Strecke löschen').waitFor()
  page.once('dialog',dialog=>dialog.accept())
  await button('Strecke löschen').click()
  await page.getByRole('searchbox').waitFor()
  assert.deepEqual(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('runnit:practice:v1:guest'))),[])
  // A dense loop used to collapse to two identical coordinates on switch.
  const loop=Array.from({length:24},(_,i)=>[a[0]+.002*Math.sin(i*Math.PI/12),a[1]+.002*Math.cos(i*Math.PI/12)])
  loop.push(loop[0])
  await page.setViewportSize({width:320,height:504})
  const practiceId='local-'+crypto.randomUUID()
  await page.evaluate(([points,practiceId])=>sessionStorage.setItem('runnit:practice:v1:guest',
    JSON.stringify([{id:practiceId,owner:'guest',name:'Runde',points,history:[],public:0}])),[loop,practiceId])
  await page.goto('/routes?edit='+practiceId)
  await button('Fußwege').click()
  await page.getByText(/20 von 25 Punkten/).waitFor()
  await button('Manuell').click()
  await page.getByRole('heading',{name:/25 Punkte/}).waitFor()
  await page.getByRole('button',{name:/Prüfen · zu den Streckenoptionen/}).click()
  const save=button('Strecke speichern')
  const bounds=await save.boundingBox()
  assert.ok(bounds.y>=0&&bounds.y+bounds.height<=440)
  await save.click()
  await page.waitForURL(/id=local-/)
  assert.deepEqual(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('runnit:practice:v1:guest'))[0].points),loop)
  assert.equal(requests,2)
  assert.deepEqual(errors,[])
  console.log('PASS guest, request opt-in, offline, fastest shaped footway, save, GPS quality, wrong start, live, abort, private delete',output)
}catch(e){
  console.log((await page.locator('body').innerText()).slice(-800))
  await page.screenshot({path:join(output,'fail.png')})
  throw e
}finally{await browser.close()}
