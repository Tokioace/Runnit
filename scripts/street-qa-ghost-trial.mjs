import { armForReplay } from './street-qa-arm.mjs'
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
  await armForReplay(page,pad)
  await step('ready')
}
async function compact(state){
  const viewport=page.viewportSize()
  for(const [width,height] of [[568,320],[667,375],[844,390],[320,504],[390,844]]){
    await page.setViewportSize({width,height})
    const detail=await page.evaluate(()=>{
      const logo=document.querySelector('.sr-wordmark span')
      const range=document.createRange()
      range.selectNodeContents(logo)
      const blocked=[...document.querySelectorAll('.gt button,.sr-preview button')].filter(n=>{
        // The camera is intentionally unavailable for reduced motion.
        if(n.matches('.demo-camera')&&matchMedia('(prefers-reduced-motion: reduce)').matches)
          return getComputedStyle(n).display!=='none'
        const r=n.getBoundingClientRect()
        return r.height<44||r.width<44||r.y<0||r.right>innerWidth||r.left<0||r.bottom>innerHeight||
          !n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }).map(n=>n.textContent)
      return {blocked,slogan:range.getClientRects().length,overflow:Math.max(0,document.body.scrollHeight-innerHeight-1)}
    })
    if(width===568)await page.screenshot({path:join(output,state+'-landscape.jpg')})
    assert.deepEqual(detail,{blocked:[],slogan:1,overflow:0},state+' '+width)
  }
  await page.setViewportSize(viewport)
}
async function respond(ms,atGo=false){
  if(!atGo)await page.clock.fastForward(2190)
  await step('go')
  await page.clock.fastForward(ms)
  await pad.evaluate(button=>{
    const tap=new PointerEvent('pointerdown',{button:0,isPrimary:true,bubbles:true})
    Object.defineProperty(tap,'timeStamp',{value:performance.now()})
    button.dispatchEvent(tap)
  })
  await page.locator('.demo-splits').waitFor()
  // A software renderer may still be compiling the first two-lane
  // stadium frame. Keep the clock paused and require an actual click.
  await btn('Zum Ergebnis').click({timeout:30000})
  await page.locator('[data-sprint=finished]').waitFor()
  const finished=page.locator('.sr-preview[data-sprint=finished]')
  const won=await finished.getAttribute('data-trial')==='win'
  assert.equal(await finished.evaluate(el=>getComputedStyle(el).backgroundImage.includes('/street/finish.webp')),won)
  assert.equal(await finished.locator('[data-view],.demo-finish-portrait').count(),0)
}
try{
  await page.clock.install({time:new Date('2026-01-03T00:00:00Z')})
  await page.clock.pauseAt(new Date('2026-01-03T00:00:01Z'))
  await page.goto('/races?distance=100')
  await page.getByRole('link',{name:/^Reaktionstest\s*Ohne GPS$/i}).click()
  await step('idle')
  const baseline=requests.length
  await page.getByText('Arcade · 100 m · Ohne GPS').waitFor()
  await btn('Stadionton').click()
  await shot('gate')
  await compact('gate')
  const anchor=(await pad.boundingBox()).y
  await pad.tap()
  await pad.tap()
  await step('early')
  await shot('early')
  await arm()
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
  await step('paused')
  await arm()
  await page.evaluate(()=>{
    document.dispatchEvent(new Event('pause'))
    document.dispatchEvent(new Event('resume'))
  })
  await page.clock.fastForward(3000)
  await step('paused')
  await arm()
  await page.clock.fastForward(2190)
  await step('go')
  await page.clock.fastForward(2010)
  await step('late')
  await arm()
  await page.clock.fastForward(1290)
  await step('set')
  await shot('set')
  await page.clock.fastForward(900)
  await step('go')
  assert.equal((await pad.boundingBox()).y,anchor)
  await shot('go')
  await respond(200,true)
  await page.clock.fastForward(820)
  await shot('win')
  await compact('win')
  assert.match(await page.locator('.demo-margin').innerText(),/220 MS/i)
  assert.equal(await page.locator('.gt-medals svg[fill=currentColor]').count(),1)
  await btn('Zeitlupe').click()
  await btn('Pause').click()
  await shot('slow')
  await compact('slow')
  const reduced=await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
  try{
    const timer=page.locator('.runnit-ghost-timer')
    const pausedAt=await timer.textContent()
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.setViewportSize({width:568,height:320})
    const lanes=page.locator('.demo-pacer[data-substitute=still] .demo-local-pacer')
    await lanes.locator('img[data-ready]').nth(1).waitFor()
    const [ghost,self]=await lanes.evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().toJSON()))
    const bars=await page.locator('.gt-split').boundingBox()
    assert.ok(ghost.right<self.right&&ghost.bottom<=self.top&&self.bottom<=bars.y,
      'Paused 220 ms lead must put the player ahead and both lanes above their bars')
    assert.equal(await timer.textContent(),pausedAt)
    await shot('slow-side')
  }finally{
    await page.setViewportSize({width:320,height:568})
    await page.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'})
  }
  await btn('Fortsetzen').click()
  await page.clock.fastForward(6500)
  await btn('Revanche').waitFor()
  assert.equal(await page.locator('.sr-confetti').count(),0)
  await btn('Ghost wählen').click()
  const victories=await page.locator('.gt-stats').textContent()
  assert.match(victories,/1 Sieg/)
  await arm()
  await page.clock.fastForward(2185)
  await step('set')
  await page.clock.fastForward(305)
  await step('lag')
  await shot('delayed')
  await compact('delayed')
  assert.equal(await page.locator('.gt-stats').textContent(),victories)
  assert.equal(await page.locator('.gt-choice svg').count(),1)
  await arm()
  await page.clock.fastForward(2210)
  await step('go')
  // An input taken between scheduled GO and the DOM commit can arrive
  // after green. It is not a false start or a zero-latency win.
  await pad.evaluate(button=>{
    const tap=new PointerEvent('pointerdown',{button:0,isPrimary:true,bubbles:true})
    Object.defineProperty(tap,'timeStamp',{value:performance.now()-10})
    button.dispatchEvent(tap)
  })
  await step('lag')
  assert.equal(await page.locator('.gt-stats').textContent(),victories)
  await arm()
  await page.clock.fastForward(2210)
  await respond(180,true)
  await page.clock.fastForward(820)
  assert.match(await page.locator('.demo-margin').innerText(),/240 MS/i)
  assert.match(await page.locator('.demo-margin').innerText(),/2× in Folge/i)
  assert.equal(await page.locator('.gt-medals svg[fill=currentColor]').count(),1)
  await btn('Revanche').click()
  await step('ready')
  await pad.tap()
  await step('early')
  await page.locator('.gt-choice button').nth(1).click()
  await arm()
  await respond(300)
  await shot('draw')
  await compact('draw')
  assert.equal(await page.locator('.demo-verdict h1').textContent(),'Remis')
  await btn('Ghost wählen').click()
  await page.locator('.gt-choice button').nth(2).click()
  await arm()
  await respond(1321)
  await shot('loss')
  await compact('loss')
  assert.equal(await page.locator('.demo-verdict h1').textContent(),'Ghost siegt')
  await btn('Zeitlupe').click()
  await btn('Pause').click()
  const jog=page.getByRole('slider',{name:'Zeitlupe spulen'})
  await jog.press('End')
  await shot('loss-stripe')
  assert.match(await page.locator('.demo-splits>div').first().innerText(),/100 m/)
  await btn('Fortsetzen').click()
  await btn('Revanche').waitFor()
  await btn('Ghost wählen').click()
  assert.equal(await page.locator('.gt-choice svg').count(),1)
  // Winning again after a loss doesn't add a second crown for Rookie.
  await page.locator('.gt-choice button').first().click()
  await arm()
  await respond(234)
  await page.clock.fastForward(820)
  assert.match(await page.locator('.demo-margin').innerText(),/186 ms vorn · 54 ms zur Bestzeit/i)
  assert.equal(await page.locator('.gt-medals svg[fill=currentColor]').count(),1)
  assert.match(await page.locator('.gt-total').textContent(),/Sitzungsbestzeit 180 ms/)
  await compact('return-win')
  await btn('Ghost wählen').click()
  assert.equal(requests.length,baseline)
  assert.equal(await page.evaluate(()=>window.reads),0)
  await btn('Zurück zur Auswahl').click()
  await page.waitForURL(/races\?distance=100/)
  assert.deepEqual(errors,[])
  console.log('PASS start, timeout, interruption, win, loss, draw, slow motion, rematch, isolated from API and GPS')
}finally{await browser.close()}
