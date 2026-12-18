// Local Chromium runs with synthetic sensor inputs. Never contact an external service.
import assert from 'node:assert/strict'
import {mkdir, mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const origin = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173')
assert.equal(origin.protocol, 'http:')
assert.equal(origin.hostname, '127.0.0.1')
const out = process.env.STREET_QA_OUTPUT ?? await mkdtemp(join(tmpdir(), 'street-route-ghost-'))
await mkdir(out, {recursive:true})
const {chromium} = await import(process.env.STREET_QA_PLAYWRIGHT ?? 'playwright')
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const page = await browser.newPage({baseURL:origin.origin, isMobile:true, hasTouch:true,
  viewport:{width:390,height:844}, reducedMotion:'reduce'})
page.setDefaultTimeout(7500)
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
await page.route('**/*',r=>new URL(r.request().url()).origin===origin.origin?r.continue():r.abort())
const practiceId='local-'+crypto.randomUUID()
await page.addInitScript(practiceId=>{
  const course={id:practiceId,name:'Uferweg',owner:'guest',points:[[0,0],[.00061,0],[.00073,.00028],[.00107,.00029],[.0014,.00051],[.0016,.00023]],meters:222,public:0,
    history:[{id:'one',name:'Du',ms:23000,user_id:'guest',points:[{m:0,ms:0},{m:50,ms:5100},{m:100,ms:10000},{m:150,ms:15700},{m:222,ms:23000}],created:Date.now(),eligible:0}]}
  sessionStorage.setItem('runnit:practice:v1:guest',JSON.stringify([course]))
  Object.defineProperty(navigator,'geolocation',{value:{
    getCurrentPosition(){},
    watchPosition(receive,error){
      window.fix=(m,age=0)=>receive({timestamp:Date.now()-age,coords:{latitude:0,longitude:m/111195,accuracy:2}})
      window.fail=()=>error({code:2})
      return 1
    },
    clearWatch(){window.fix=undefined}
  }})
},practiceId)
const shot=name=>page.screenshot({path:join(out,name+'.jpg'),quality:90})
try{
  await page.clock.install({time:new Date('2026-01-03T00:00:00Z')})
  await page.clock.pauseAt(new Date('2026-01-03T00:00:01Z'))
  // A browser may suspend the document without a preceding visibility
  // notification. Dispatch a queued fix after restore even if clearWatch ran.
  const interrupted=[]
  for(const phase of ['waiting','running']){
    await page.goto('/routes?run='+practiceId)
    await page.getByLabel(/Strecke und Auslauf/).check()
    await page.getByRole('button',{name:/GPS aktivieren/}).click()
    await page.locator('.rt-run[data-phase=waiting]').waitFor()
    if(phase==='running'){
      await page.evaluate(()=>window.fix(0))
      await page.locator('.rt-telemetry').waitFor()
    }
    await page.evaluate(()=>{
      window.oldFix=window.fix
      dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
      dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
    })
    await page.clock.fastForward(1400)
    await page.evaluate(running=>window.oldFix(running?2:0,1000),phase==='running')
    await page.waitForTimeout(120)
    await shot('restored-'+phase)
    interrupted.push(await page.evaluate(()=>[
      document.querySelector('.rt-run').dataset.phase,!!window.fix,
      document.querySelector('.rt-verify input')?.checked,
      document.querySelector('.rt-gps p')?.textContent,
    ]))
  }
  console.log({interrupted})
  assert.deepEqual(interrupted,Array(2).fill(['error',false,false,'Im Hintergrund unterbrochen. Keine Wertung.']))
  // A deliberate restart with a new watch must still work.
  await page.getByLabel(/Strecke und Auslauf/).check()
  await page.getByRole('button',{name:/GPS aktivieren/}).click()
  await page.evaluate(()=>window.oldFix(0))
  await page.locator('.rt-run[data-phase=waiting]').waitFor()
  await page.evaluate(()=>window.fix(0))
  await page.locator('.rt-telemetry').waitFor()
  await page.locator('.rt-stop').tap()
  await page.goto('/routes?run='+practiceId+'&ghost=missing')
  await page.getByText('Dieser Ghost ist nicht mehr verfügbar.').waitFor()
  assert.equal(await page.locator('.rt-verify').count(),0)
  await page.getByRole('link',{name:'Zur Strecke'}).click()
  await page.locator('.rt-history .st-row').first().click()
  await page.getByRole('link',{name:'Ghost herausfordern'}).click()
  await page.locator('.rt-run .rt-format').filter({hasText:'Ghost'}).waitFor()
  await page.getByLabel(/Strecke und Auslauf/).check()
  await page.getByRole('button',{name:/GPS aktivieren/}).click()
  await page.waitForFunction(()=>window.fix!==undefined,null,{polling:100})
  await page.evaluate(()=>window.fix(0))
  await page.locator('.rt-telemetry').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  const marker=page.locator('.rt-ghost-point')
  await page.getByText('Abstand unklar',{exact:false}).waitFor()
  assert.equal(await marker.count(),0)
  await shot('tie')
  for(let n=1;n<=10;n++){
    await page.clock.fastForward(1000)
    await page.evaluate(n=>window.fix(n*5),n)
  }
  await marker.waitFor({state:'attached'})
  const point=await marker.getAttribute('transform')
  assert.match(await page.locator('.rt-gap').innerText(),/Du liegst 50 m zurück/)
  for(const [width,height] of [[390,844],[320,504],[568,320],[844,390]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(100)
    await shot('chase'+width)
    const stop=await page.locator('.rt-stop').boundingBox()
    assert.ok(stop.height>=44&&stop.y+stop.height<=height)
    assert.equal(await marker.getAttribute('transform'),point)
  }
  await page.evaluate(()=>window.fail())
  await page.getByText('GPS wartet').waitFor()
  assert.equal(await marker.count(),0)
  await shot('lost')
  assert.equal(await page.locator('.rt-run .st-box>strong').count(),0)
  await page.clock.fastForward(1000)
  await page.evaluate(()=>window.fix(55))
  await page.locator('.rt-run .st-box>strong').waitFor()
  assert.notEqual(await marker.getAttribute('transform'),point)
  await shot('again')
  await page.locator('.rt-stop').tap()
  await page.getByText('Abgebrochen. Keine Wertung.').waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS unavailable and guest ghost, uncertainty, gap, rotation, signal recovery')
} catch(e) {
  console.error((await page.locator('body').innerText()).slice(0,440),errors)
  throw e
} finally {await browser.close()}
