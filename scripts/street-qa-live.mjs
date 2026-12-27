// Local Chromium runs with synthetic sensor inputs. Never contact an external service.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdir, mkdtemp, readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const origin = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173')
assert.equal(origin.protocol, 'http:')
assert.equal(origin.hostname, '127.0.0.1')
const out = process.env.STREET_QA_OUTPUT ?? await mkdtemp(join(tmpdir(), 'street-live-'))
await mkdir(out, {recursive:true})
const {chromium} = await import(process.env.STREET_QA_PLAYWRIGHT ?? 'playwright')
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const page = await browser.newPage({baseURL:origin.origin, isMobile:true, hasTouch:true,
  viewport:{width:390,height:844}, reducedMotion:'reduce'})
page.setDefaultTimeout(11000)
const errors=[]
page.on('pageerror', e => errors.push(e.message))
await page.route('**/*', route =>
  new URL(route.request().url()).origin === origin.origin ? route.continue() : route.abort())
const running=page.locator('main[data-sprint=running]')
const delay=ms=>page.waitForTimeout(ms)
const fix=(m=0,a=3)=>page.evaluate(([m,a])=>window.fix(m,a), [m,a])
const sample=x=>page.evaluate(x=>window.dispatchEvent(Object.assign(new Event('devicemotion'),
  {acceleration:{x,y:0,z:0}})), x)
async function start(mode){
  await page.goto('/ghost-run?mode='+mode+'&distance=50')
  if(mode==='ghost')await page.getByText('Dein schnellster Ghost auf diesem Gerät',{exact:false}).waitFor()
  await page.getByRole('button',{name:/Sensoren freigeben/i}).click()
  await page.getByRole('button',{name:new RegExp(mode+' STARTEN','i')}).click()
  const countdown=page.locator('.race-arcade-countdown')
  await countdown.waitFor()
  assert.equal(await countdown.locator('.st-start-pair').count(),mode==='ghost'?1:0)
  if(mode==='ghost')assert.match(await countdown.locator('.st-start-rival strong').innerText(),/^\d+,\d{2}\s*s$/)
  for(const [width,height] of [[568,320],[844,390]]){
    await page.setViewportSize({width,height})
    if(mode==='ghost')assert.ok(await countdown.locator('.st-start-rival bdi').evaluate(el=>el.clientWidth>=el.scrollWidth))
    const stop=countdown.getByRole('button',{name:'COUNTDOWN ABBRECHEN'})
    await checkControl(stop)
    await page.screenshot({path:join(out,mode+'-clock-'+width+'.jpg'),quality:90})
    await stop.tap()
    const confirm=countdown.getByRole('alertdialog')
    await checkControl(confirm.getByRole('button',{name:'JA, ABBRECHEN'}))
    await confirm.getByRole('button',{name:'NEIN'}).tap()
  }
  for(const [width,height] of [[320,504],[390,844]]){
    await page.setViewportSize({width,height})
    await checkControl(countdown.getByRole('button',{name:'COUNTDOWN ABBRECHEN'}))
    if(width===390)await countdown.locator('.race-arcade-number').filter({hasText:/^3$/}).waitFor()
    await page.screenshot({path:join(out,mode+'-clock-'+width+'.jpg'),quality:94})
  }
  await running.waitFor({timeout:15000})
}
const metrics=running.locator('.st-sprint-stats dd')
const freshness=running.locator('.st-sprint-title span')
const ghostBar=running.locator('.st-sprint-finish [aria-hidden] i')
const value=i=>metrics.nth(i).innerText()
async function checkControl(button){
  assert.ok(await button.evaluate(el=>{
    const {x,y,width,height,bottom}=el.getBoundingClientRect()
    return width>=44&&height>=44&&x>=0&&y>=0&&bottom<=innerHeight&&el.contains(document.elementFromPoint(x+width/2,y+height/2))
  }),await button.innerText())
}
async function shot(name){
  for(const [width,height] of [...(['solo','ghost'].includes(name)?[[568,320],[844,390]]:[]),[320,504],[390,844]]){
    await page.setViewportSize({width,height})
    await delay(80)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
    await checkControl(running.getByRole('button',{name:/^Lauf abbrechen$/i}))
    assert.match(await running.getByRole('timer').innerText(),/^\d+:\d{2},\d{2}$/)
    await page.screenshot({path:join(out,name+'-'+width+'.jpg'),quality:90})
  }
}
try {
  const reg=await page.request.post('/api/street',{headers:{'X-Runner':'guest'},
    data:{action:'register', data:{name:'Hud'+randomUUID().slice(0,7),password:randomUUID()}}})
  assert.equal(reg.status(),200)
  await page.addInitScript(id=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    const watchers=new Map()
    const pos=(m=0,a=3)=>({timestamp:Date.now(),coords:{latitude:10+m/111195,longitude:0,accuracy:a,
      altitude:null,heading:null,speed:null,altitudeAccuracy:null}})
    window.fix=(m,a)=>watchers.forEach(cb=>cb(pos(m,a)))
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(cb){setTimeout(()=>cb(pos()),0)},
      watchPosition(cb){
        const id=setInterval(()=>{if(!document.querySelector('[data-sprint=running]'))cb(pos())},500)
        watchers.set(id,cb)
        return id
      },
      clearWatch(id){watchers.delete(id);clearInterval(id)}
    }})
  },(await reg.json()).id)
  await start('solo')
  await sample(null)
  await fix(0,16)
  await shot('waiting')
  assert.equal(await freshness.innerText(),'GPS ungenau')
  assert.equal(await value(1),'— km/h')
  assert.equal(await value(2),'—')
  assert.match(await running.locator('.st-sprint-signals').innerText(),/IMU-Lücken —/)
  await delay(150)
  await fix()
  await sample(0)
  await delay(520)
  await fix()
  await shot('still')
  assert.equal(await freshness.innerText(),'GPS ± 3 m')
  assert.equal(await value(1),'0,0 km/h')
  assert.equal(await value(2),'0')
  for(const x of [0,0,5,0]){await sample(x);await delay(50)}
  for(let m=3;m<=60;m+=3){
    await delay(500)
    await fix(m)
    if(m===12){
      await shot('solo')
      assert.equal(await value(0),'12,0 m')
      assert.match(await value(1),/^[1-9]\d?,\d km\/h$/)
      assert.equal(await value(2),'1')
    }
    if(!await running.count())break
  }
  await page.getByText('Messzusammenfassung privat im Konto gespeichert.',{exact:false}).waitFor()
  await start('ghost')
  assert.equal(await value(1),'— km/h')
  assert.equal(await value(2),'—')
  for(let m=0;m<=15;m+=3){await delay(500);await fix(m)}
  await shot('ghost')
  const progress=await ghostBar.getAttribute('style')
  assert.notEqual(await running.locator('.st-sprint-versus strong').innerText(),'—')
  await delay(400)
  assert.equal(await ghostBar.getAttribute('style'),progress,'two lanes use the same GPS acquisition time')
  await fix(15,18)
  await delay(3200)
  await shot('silent')
  assert.equal(await freshness.innerText(),'GPS wartet')
  assert.equal(await running.locator('.st-sprint-versus strong').innerText(),'—')
  assert.equal(await ghostBar.getAttribute('style'),progress)
  await fix(15)
  await delay(120)
  assert.equal(await freshness.innerText(),'GPS ± 3 m')
  assert.equal(await running.locator('.st-sprint-versus strong').innerText(),'—','no advantage after a long gap')
  await page.getByRole('button',{name:/^Lauf abbrechen$/i}).click()
  await page.getByRole('heading',{name:'LAUF ABGEBROCHEN',exact:true}).waitFor()
  assert.equal(await page.locator('.runnit-ghost-grid strong').first().innerText(),'—')
  const report=page.locator('main[data-sprint=stopped] .runnit-ghost-finish')
  await report.getByText('Messzusammenfassung privat im Konto gespeichert.',{exact:false}).waitFor()
  assert.equal(await report.locator('.runnit-ghost-timer').count(),0)
  assert.equal(await report.locator('.st-stop-distance strong').innerText(),'15,0 / 50 m')
  const actions=report.locator('button,a')
  assert.equal(await actions.count(),3)
  for(const [width,height] of [[320,504],[390,844],[568,320],[844,390]]){
    await page.setViewportSize({width,height})
    await delay(80)
    for(const action of await actions.all())await checkControl(action)
    await page.screenshot({path:join(out,'stop-'+width+'.jpg'),quality:90})
  }
  const download=page.waitForEvent('download')
  await report.getByRole('button',{name:'DIAGNOSE EXPORTIEREN'}).tap()
  const file=await download
  assert.match(file.suggestedFilename(),/\.json$/)
  const data=JSON.parse(await readFile(await file.path(),'utf8'))
  assert.equal(data.raw_location_included,false)
  assert.equal(data.target_distance_m,50)
  assert.equal(data.elapsed_ms,null)
  await report.getByRole('button',{name:'NEUER SPRINT'}).tap()
  await page.getByRole('button',{name:/Sensoren freigeben/i}).waitFor()
  await page.getByText('Dein schnellster Ghost auf diesem Gerät',{exact:false}).waitFor()
  assert.deepEqual(errors,[])
  console.log('Synthetic Solo + Ghost', out)
} catch(error) {
  console.error((await page.locator('body').innerText()).slice(0,600),errors)
  throw error
} finally {
  await browser.close()
}
