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
const page=await browser.newPage({baseURL:origin,viewport:{width:320,height:568},isMobile:true,hasTouch:true,serviceWorkers:'block'})
page.setDefaultTimeout(7500)
const errors=[],requests=[]
page.on('pageerror',err=>errors.push(err.message))
page.on('request',req=>{if(req.url().endsWith('/api/street'))requests.push(req.method())})
await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
await page.addInitScript(()=>{
  window.reads=0
  for(const k of ['watchPosition','getCurrentPosition'])navigator.geolocation[k]=()=>window.reads++
})
const btn=name=>page.getByRole('button',{name,exact:true})
const step=phase=>page.locator('.gt[data-step='+phase+']').waitFor()
const pad=page.locator('.gt-pad')
async function shot(name){
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(['win','loss','draw'].includes(name)?1050:510)
  await page.screenshot({path:join(output,name+'.jpg'),quality:92})
  assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth&&document.body.scrollHeight<=innerHeight+1),name)
}
// Fix only the arming delay. Inject a timestamp relative to Playwright's
// clock for the response, independent of host render speed or GPU availability.
async function arm(){
  await page.evaluate(()=>{window.realRandom=Math.random;Math.random=()=>0})
  await pad.press('Enter')
  await page.evaluate(()=>{Math.random=window.realRandom})
  await step('ready')
}
async function respond(ms,alreadyElapsed=0){
  await page.clock.fastForward(2190+ms-alreadyElapsed)
  await step('go')
  await pad.evaluate(button=>{
    const tap=new PointerEvent('pointerdown',{button:0,isPrimary:true,bubbles:true})
    Object.defineProperty(tap,'timeStamp',{value:performance.now()})
    button.dispatchEvent(tap)
  })
  await page.locator('.demo-splits').waitFor()
  await btn('Zum Ergebnis').click()
  await page.locator('[data-sprint=finished]').waitFor()
}
try{
  await page.clock.install({time:new Date('2026-01-03T00:00:00Z')})
  await page.clock.pauseAt(new Date('2026-01-03T00:00:01Z'))
  await page.goto('/races?distance=100')
  await page.getByText('Ghost-Duell',{exact:true}).click()
  await step('idle')
  const baseline=requests.length
  await page.getByText('Arcade · 100 m · Ohne GPS').waitFor()
  await btn('Stadionton').click()
  await shot('gate')
  const anchor=(await pad.boundingBox()).y
  await pad.tap()
  await pad.tap()
  await step('early')
  await shot('early')
  await arm()
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
  await step('paused')
  await arm()
  await page.clock.fastForward(4200)
  await step('late')
  await arm()
  await page.clock.fastForward(1290)
  await step('set')
  await shot('set')
  await page.clock.fastForward(900)
  await step('go')
  assert.equal((await pad.boundingBox()).y,anchor)
  await shot('go')
  await respond(200,2190)
  await page.clock.fastForward(820)
  await shot('win')
  assert.match(await page.locator('.demo-margin').innerText(),/220 MS/i)
  await btn('Zeitlupe').click()
  await btn('Pause').click()
  await shot('slow')
  await btn('Fortsetzen').click()
  await page.clock.fastForward(6500)
  await btn('Revanche').waitFor()
  assert.equal(await page.locator('.sr-confetti').count(),0)
  await btn('Revanche').click()
  await step('ready')
  await pad.tap()
  await step('early')
  await page.locator('.gt-choice button').nth(1).click()
  await arm()
  await respond(300)
  await shot('draw')
  assert.equal(await page.locator('.demo-verdict h1').textContent(),'Remis')
  await btn('Ghost wählen').click()
  await page.locator('.gt-choice button').nth(2).click()
  await arm()
  await respond(1321)
  await shot('loss')
  assert.equal(await page.locator('.demo-verdict h1').textContent(),'Ghost siegt')
  await btn('Ghost wählen').click()
  assert.equal(await page.locator('.gt-choice svg').count(),1)
  assert.equal(requests.length,baseline)
  assert.equal(await page.evaluate(()=>window.reads),0)
  await btn('Zurück zur Auswahl').click()
  await page.waitForURL(/races\?distance=100/)
  assert.deepEqual(errors,[])
  console.log('PASS start, timeout, interruption, win, loss, draw, slow motion, rematch, isolated from API and GPS')
}finally{await browser.close()}
