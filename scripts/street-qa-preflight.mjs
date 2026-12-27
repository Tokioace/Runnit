// Local Chromium runs with synthetic sensor inputs. Never contact an external service.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdir, mkdtemp} from 'node:fs/promises'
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
const delay=ms=>page.waitForTimeout(ms)
try {
  const reg=await page.request.post('/api/street',{headers:{'X-Runner':'guest'},
    data:{action:'register', data:{name:'Hud'+randomUUID().slice(0,7),password:randomUUID()}}})
  assert.equal(reg.status(),200)
  await page.addInitScript(id=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    window.gpsReads=0
    const watchers=new Map()
    window.active=()=>watchers.size
    const pos=(m=0,a=3)=>({timestamp:Date.now(),coords:{latitude:10+m/111195,longitude:0,accuracy:a,
      altitude:null,heading:null,speed:null,altitudeAccuracy:null}})
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(cb){window.gpsReads++;setTimeout(()=>cb(pos()),0)},
      watchPosition(cb){
        window.gpsReads++
        const id=setInterval(()=>{if(!document.querySelector('[data-sprint=running]'))cb(pos())},500)
        watchers.set(id,cb)
        return id
      },
      clearWatch(id){watchers.delete(id);clearInterval(id)}
    }})
  },(await reg.json()).id)
  async function frames(p){
    await page.evaluate(()=>document.fonts.ready)
    for(const [width,height] of [[320,504],[375,667],[390,844],[430,932],[568,320],[844,390]]){
      await page.setViewportSize({width,height})
      await page.evaluate(()=>window.scrollTo(0,0))
      await delay(110)
      await page.screenshot({path:join(out,p+width+'.jpg'),quality:92})
      const blocked=await page.evaluate(()=>{
        const top=document.querySelector('.aero-base').getBoundingClientRect().top
        return [...document.querySelectorAll('.runnit-ghost-wrap :is(button,a,.runnit-ghost-optin)')].flatMap(el=>{
          const {x,y,width,height,bottom}=el.getBoundingClientRect()
          if(width>=44&&height>=44&&x>=0&&y>=0&&bottom<=top&&el.contains(document.elementFromPoint(x+width/2,y+height/2)))return []
          return [[el.textContent,x,width,height,bottom,top]]
        })
      })
      if(blocked.length)errors.push([p,width,blocked])
    }
  }
  await page.goto('/ghost-run?mode=solo&distance=100')
  const sensor=page.getByRole('button',{name:/Sensoren freigeben/i})
  await page.locator('.st-reception').waitFor()
  await frames('solo')
  await sensor.click()
  await page.locator('main[data-sprint=ready]').waitFor()
  await frames('ready')
  await page.goto('/ghost-run?mode=ghost&distance=60')
  await page.locator('.st-reception').waitFor()
  await frames('ghost')
  await page.getByRole('button',{name:/Zum Solo-Lauf/i}).tap()
  await sensor.waitFor()
  assert.equal(await page.locator('h1').innerText(),'60 m')
  assert.equal(await page.evaluate(()=>window.gpsReads),0)
  // The return must preserve the setup even after distance and mode changed.
  // Never bring back a ready state from an earlier sensor subscription.
  const privacy=page.locator('.runnit-ghost-optin input')
  const sound=page.locator('.sr-demo-link + button')
  const preview=page.locator('.sr-demo-link')
  await page.locator('.runnit-ghost-targets button').first().tap()
  await privacy.uncheck()
  await sound.tap()
  await sensor.tap()
  await page.locator('main[data-sprint=ready]').waitFor()
  assert.equal(await page.evaluate(()=>window.active()),1)
  await preview.tap()
  await page.locator('.sr-preview').waitFor()
  assert.equal(await page.evaluate(()=>window.active()),0)
  const reads=await page.evaluate(()=>window.gpsReads)
  assert.equal(new URL(page.url()).searchParams.get('distance'),'50')
  assert.equal(new URL(page.url()).searchParams.get('view'),'stadium')
  await page.getByRole('button',{name:'Vorschau schließen'}).tap()
  async function checkBack(){
    await sensor.waitFor()
    assert.equal(await page.evaluate(()=>window.active()),0)
    assert.equal(await page.locator('h1').innerText(),'50 m')
    assert.equal(await page.locator('.sprint-mode [aria-pressed=true]').innerText(),'Solo')
    assert.equal(await privacy.isChecked(),false)
    assert.match(await sound.innerText(),/AUS/)
    assert.equal(await page.locator('.st-signal').first().innerText(),'Inaktiv')
  }
  await checkBack()
  assert.equal(await page.evaluate(()=>window.gpsReads),reads)
  await preview.tap()
  await page.locator('.sr-preview').waitFor()
  await page.goBack()
  await checkBack()
  await page.reload()
  await checkBack()
  assert.equal(await page.evaluate(()=>window.gpsReads),0)
  await page.goto('/ghost-run?mode=solo&distance=100')
  await sensor.waitFor()
  assert.equal(await page.locator('h1').innerText(),'100 m')
  assert.equal(await privacy.isChecked(),true)
  await preview.tap()
  await page.locator('.sr-preview').waitFor()
  await page.goBack()
  await sensor.waitFor()
  await privacy.uncheck()
  await sound.tap()
  await page.reload()
  await sensor.waitFor()
  assert.equal(await privacy.isChecked(),false)
  assert.match(await sound.innerText(),/AUS/)
  await page.evaluate(()=>{history.replaceState=()=>{throw new DOMException('Unavailable','SecurityError')}})
  await preview.tap()
  await page.getByText(/Vorschau nicht geöffnet/).waitFor()
  assert.equal(await privacy.isChecked(),false)
  assert.equal(await page.evaluate(()=>window.active()),0)
  assert.deepEqual(errors,[])
  console.log('PASS solo, simulated GPS ready, missing Ghost, 18 layouts and sensor-free switch to Solo')
}finally{await browser.close()}
