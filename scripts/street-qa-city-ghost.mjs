// Compare real frames from both WebGL viewpoints, with deterministic
// reaction taps on the isolated City roster. No sensor or account data.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'city-ghost-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader'],executablePath:process.env.STREET_QA_BROWSER})
const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'no-preference'})
page.setDefaultTimeout(16000)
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
  await page.waitForTimeout(330)
  await page.screenshot({path:join(output,name+'.jpg'),quality:92})
  assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth&&document.body.scrollHeight<=innerHeight+1),name)
}
try{
  await page.clock.install({time:new Date('2026-01-03T00:00:00Z')})
  await page.clock.pauseAt(new Date('2026-01-03T00:00:01Z'))
  await page.addInitScript(()=>{
    window.contexts=0
    const get=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(name,...args){
      if(name==='webgl2' && this.closest('.demo-pacer'))window.contexts++
      return get.call(this,name,...args)
    }
  })
  for(const [id,latency] of [['elena',190],['jonas',205],['mai',212],['leo',228]]){
    await page.goto('/city/community-profile/'+id+'?distance=100')
    await el('.soc-contact .aero-cta').tap()
    await el('.gt-pad').waitFor()
    if(await btn('Stadionton').getAttribute('aria-pressed')==='true')await btn('Stadionton').tap()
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
    await el('.demo-pacer canvas[data-live]').waitFor()
    await page.clock.fastForward(4080)
    await btn('Pause').tap()
    await shot('stadium-'+id)
    const time=await el('.runnit-ghost-timer').innerText()
    await btn('3D-Kamera').tap()
    await el('.demo-pacer[data-stadium=false] canvas[data-live]').waitFor()
    await shot('pov-'+id)
    assert.equal(await page.evaluate(()=>window.contexts),1,'New WebGL context on camera switch')
    assert.equal(await el('.runnit-ghost-timer').innerText(),time)
    assert.ok(await el('.demo-pacer canvas').evaluate(c=>c.getBoundingClientRect().right<=innerWidth),'Ghost outside screen')
    if(id==='elena'){
      await btn('Zum Ergebnis').click()
      await el('[data-sprint=finished][data-trial=win]').waitFor()
      await page.clock.fastForward(850)
      await shot('victory-'+id)
    }
  }
  assert.equal(await page.evaluate(()=>window.reads),0)
  assert.deepEqual(errors,[])
  console.log('PASS City WebGL review')
}finally{await browser.close()}
