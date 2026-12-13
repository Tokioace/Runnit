// Reuse the City race history. Only the finger time is injected, never GPS.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'rematch-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const page=await browser.newPage({baseURL:origin,viewport:{width:320,height:504},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(7500)
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
await page.route('**/*',r=>{
  const url=new URL(r.request().url())
  if(url.pathname.startsWith('/api/'))errors.push(url.pathname)
  return url.origin===origin?r.continue():r.abort()
})
await page.addInitScript(()=>{
  window.reads=0
  for(const key of ['watchPosition','getCurrentPosition'])navigator.geolocation[key]=()=>window.reads++
})
const el=s=>page.locator(s)
const btn=name=>page.getByRole('button',{name,exact:true})
async function shot(name){
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:join(output,name+'.jpg'),quality:92})
  assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth&&document.body.scrollHeight<=innerHeight+1),name)
}
try{
  await page.clock.install({time:new Date('2026-01-03T00:00:00Z')})
  await page.clock.pauseAt(new Date('2026-01-03T00:00:01Z'))
  await page.goto('/city/stats')
  for(const [index,distance,latency,outcome,yours,other] of [
    [1,60,300,'loss','7,210','7,170'],[1,60,260,'draw','7,170','7,170'],[0,100,299,'win','10,859','10,920']
  ]){
    await el('.st-ledger button').nth(index).tap()
    const name=distance===100?'ElenaR':'JonasM'
    const label=el('.st-split:last-child strong span')
    assert.equal(await label.innerText(),name)
    assert.ok(await label.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'clipped rival name')
    const portrait=await el('.st-face img').getAttribute('src')
    assert.equal(portrait,'/street/kit/city-'+name+'.webp')
    await el('.st-duo .aero-cta').tap()
    await el('.gt-rematch').waitFor()
    assert.match(await el('.gt-tag').innerText(),new RegExp(distance+' m','i'))
    assert.equal(await el('.gt-opponent img').getAttribute('src'),portrait)
    assert.equal(await el('.gt-opponent span').innerText(),name)
    await shot('gate-'+outcome)
    await page.evaluate(()=>{window.realRandom=Math.random;Math.random=()=>0})
    await el('.gt-pad').press('Enter')
    await page.evaluate(()=>{Math.random=window.realRandom})
    await page.clock.fastForward(2190)
    await el('.gt[data-step=go]').waitFor()
    await page.clock.fastForward(latency)
    await el('.gt-pad').evaluate(b=>{
      const tap=new PointerEvent('pointerdown',{button:0,isPrimary:true,bubbles:true})
      Object.defineProperty(tap,'timeStamp',{value:performance.now()})
      b.dispatchEvent(tap)
    })
    await btn('Zum Ergebnis').click()
    await el('[data-sprint=finished][data-trial='+outcome+']').waitFor()
    assert.deepEqual(await el('.demo-board strong').allInnerTexts(),[yours+' s',other+' s'])
    assert.equal(await el('.demo-board div:last-child span').innerText(),name)
    await shot('finish-'+outcome)
    await btn('Zum Verlauf').tap()
    await el('.st-ledger').waitFor()
  }
  assert.equal(await page.evaluate(()=>window.reads),0)
  assert.deepEqual(errors,[])
  console.log('PASS City. 60/100 m, unchanged 300 ms, exact tie, improved time, no access to GPS or API.')
}finally{await browser.close()}
