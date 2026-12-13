import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const origin = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'preview-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({baseURL:origin,viewport:{width:375,height:524},isMobile:true,hasTouch:true})
const errors=[],requests=[]
let loads=0
page.on('pageerror',err=>errors.push(err.message))
page.on('request',req=>{
  if(req.isNavigationRequest())loads++
  if(req.url().endsWith('/api/street'))requests.push(req.postDataJSON().action)
})
await page.addInitScript(()=>{
  window.reads=0
  for(const key of ['getCurrentPosition','watchPosition'])navigator.geolocation[key]=()=>{window.reads++}
})
const btn=name=>page.getByRole('button',{name,exact:true})
const shot=async label=>page.screenshot({path:join(output,label+'.jpg'),quality:92})
try {
  await page.goto('/races')
  await page.getByRole('link',{name:'Rennvorschau ohne GPS'}).waitFor()
  await page.evaluate(()=>document.fonts.ready)
  const dock=()=>page.locator('.aero-base').boundingBox()
  const anchor=await dock()
  assert.equal(anchor.y+anchor.height,524)
  await page.evaluate(()=>window.scrollTo(0,40))
  const y=await page.evaluate(()=>scrollY)
  assert.ok(y>0,'Need a scrollable viewport for this test')
  for(const name of ['50 m','100 m','Ghost','Solo','60 m']){
    await btn(name).tap()
    await page.waitForTimeout(140)
    assert.equal(await btn(name).getAttribute('aria-pressed'),'true')
    assert.deepEqual(await dock(),anchor)
    assert.equal(await page.evaluate(()=>scrollY),y,name+' caused a scroll jump')
  }
  assert.equal(loads,1)
  await page.setViewportSize({width:390,height:844})
  const apiCount=requests.length
  await page.getByRole('link',{name:'Rennvorschau ohne GPS'}).click()
  await page.locator('[data-sprint=countdown]').waitFor()
  await btn('Pause').click()
  await shot('countdown')
  await btn('Fortsetzen').click()
  await page.locator('[data-sprint=running]').waitFor()
  await page.waitForTimeout(2300)
  await btn('Pause').click()
  const readout=page.locator('.runnit-ghost-timer')
  const paused=await readout.innerText()
  const ghost=page.locator('.demo-pacer canvas')
  assert.equal(await ghost.getAttribute('data-live'),'true')
  assert.match(await page.locator('.demo-splits').innerText(),/km\/h/)
  const split=await page.locator('.demo-splits').innerText()
  await shot('chase')
  await btn('3D-Kamera').click()
  await page.waitForSelector('.demo-pacer[data-stadium=false] canvas[data-live]')
  await shot('run')
  assert.equal(paused,await readout.innerText())
  await btn('3D-Kamera').click()
  await page.waitForSelector('.demo-pacer[data-stadium=true] canvas[data-live]')
  await page.waitForTimeout(200)
  assert.equal(paused,await readout.innerText())
  assert.equal(split,await page.locator('.demo-splits').innerText())
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.waitForSelector('.demo-pacer canvas:not([data-live])')
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.waitForSelector('.demo-pacer canvas[data-live]')
  await ghost.evaluate(node=>node.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
  await page.waitForSelector('.demo-pacer canvas:not([data-live])')
  assert.equal(paused,await readout.innerText())
  await btn('Fortsetzen').click()
  await btn('Nochmal ansehen').waitFor()
  await shot('finish')
  assert.deepEqual(await page.locator('.demo-board strong').allInnerTexts(),['8,09 s','8,32 s'])
  await btn('Nochmal ansehen').click()
  await page.locator('[data-sprint=countdown]').waitFor()
  await btn('Vorschau schließen').click()
  await page.waitForURL(/\/races\?/)
  assert.equal(new URL(page.url()).searchParams.get('distance'),'60')
  assert.equal(await page.evaluate(()=>window.reads),0)
  assert.deepEqual(requests.slice(apiCount),[])
  assert.deepEqual(errors,[])
  console.log('PASS stable scroll and dock, no reload, preview, pause, replay, exit, no location reads or backend requests')
}finally{await browser.close()}
