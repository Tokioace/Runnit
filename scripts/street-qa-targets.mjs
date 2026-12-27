// Local City challenges and a synthetic browser-only training trace. No writes to the service.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'targets-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const context=await browser.newContext({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
const page=await context.newPage()
page.setDefaultTimeout(9500)
const errors=[]
const me={id:'qa-runner',name:'Test'}
page.on('pageerror',err=>errors.push(err.message))
await page.route('**/*',r=>{
  const url=new URL(r.request().url())
  if(url.origin!==origin)return r.abort()
  if(!url.pathname.startsWith('/api/'))return r.continue()
  const {action}=r.request().postDataJSON()
  if(!new URL(page.url()).pathname.startsWith('/city/')&&action==='session')return r.fulfill({json:me})
  errors.push(action)
  return r.abort()
})
await page.addInitScript(({id})=>{
  for(const key of ['watchPosition','getCurrentPosition'])navigator.geolocation[key]=()=>{throw Error('GPS before start')}
  localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
  const points=Array.from({length:13},(_,i)=>({ms:i*1000,m:i*100/12}))
  const trace=JSON.stringify({timeMs:12000,points})
  localStorage.setItem('runnit:street:sprint:v1:'+id+':100',trace)
  localStorage.setItem('runnit:street:sprint:v1:'+id+':60',trace)
  localStorage.setItem('runnit:street:sprint:v1:other:50',JSON.stringify({timeMs:12000,points:points.map(p=>({...p,m:p.m/2}))}))
},me)
const shot=async label=>{
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(140)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),page.viewportSize().width)
  await page.screenshot({path:join(output,label+'.jpg'),quality:90})
}
const btn=name=>page.getByRole('button',{name,exact:true})
const cta=page.locator('.sr-race-setup>.aero-cta')
try{
  await page.goto('/city/races?distance=60&mode=ghost')
  const mark=page.locator('.sr-mark')
  await mark.waitFor()
  for(const [width,height] of [[320,504],[375,667],[390,844],[430,932]]){
    await page.setViewportSize({width,height})
    await btn('Ghost').click()
    await shot('target-'+width)
    const y=(await cta.boundingBox()).y
    for(const [m,id,name,ms,gap] of [[50,'jonas','JonasM','6,14','0,02'],[100,'jonas','JonasM','10,74','0,12'],[60,'tim','TimK','7,26','0,04']]){
      await btn(m+' m').click()
      await page.waitForURL(url=>url.searchParams.get('distance')===String(m))
      await page.locator('.sr-race-hero [aria-pressed=true]').filter({hasText:m+' m'}).waitFor()
      const text=await mark.innerText()
      assert.ok([name,ms,gap].every(part=>text.includes(part)),text)
      assert.equal(await mark.locator('a').first().getAttribute('href'),'/city/leaderboard?distance='+m+'&all=1&rival='+id)
      assert.equal((await cta.boundingBox()).y,y)
    }
    const nav=await page.locator('.aero-base').boundingBox()
    const box=await cta.boundingBox()
    assert.ok(box.y+box.height<=nav.y,'Start button obscured at '+width)
    if(height>=667){
      const strip=await page.locator('.sr-map-strip').boundingBox()
      assert.ok(strip.y+strip.height<=nav.y,'Map obscured at '+width)
    }
  }
  await page.setViewportSize({width:390,height:844})
  await btn('Solo').click()
  await page.waitForURL(url=>url.searchParams.get('mode')==='solo')
  await shot('solo')
  await mark.locator('.aero-button').click()
  const ghost=page.locator('.gt-target')
  await ghost.getByText('TimK').waitFor()
  assert.match(await ghost.innerText(),/7,26/)
  await shot('tim')
  await btn('Zurück zur Auswahl').click()
  await mark.locator('a').first().click()
  await page.locator('.soc-results').getByText('TimK').first().waitFor()
  await shot('board')
  await page.goto('/city/profile')
  await page.locator('.st-form figure').waitFor()
  await shot('profile')
  await page.locator('.st-form').tap()
  await page.locator('figure.soc-form details').waitFor()
  assert.equal(new URL(page.url()).searchParams.get('tab'),'form')
  await shot('form')
  await page.setViewportSize({width:390,height:844})
  await page.goto('/races?distance=100&mode=ghost')
  await page.getByText('12,00 s',{exact:true}).waitFor()
  await shot('local')
  assert.equal(await cta.getAttribute('href'),'/ghost-run?mode=ghost&distance=100')
  for(const m of [60,50]){
    await btn(m+' m').click()
    await page.waitForURL(url=>url.searchParams.get('distance')===String(m))
    await page.locator('.sr-race-hero [aria-pressed=true]').filter({hasText:m+' m'}).waitFor()
    assert.equal(await page.getByText('12,00 s',{exact:true}).count(),0)
    assert.equal(await cta.getAttribute('href'),'/ghost-run?mode=solo&distance='+m)
  }
  await shot('empty')
  // An actual second tab saves and then removes the same owner's ghost.
  const second=await page.context().newPage()
  await second.goto(origin+'/street/mark.svg')
  const key='runnit:street:sprint:v1:'+me.id+':50'
  await second.evaluate(key=>localStorage.setItem(key,localStorage.getItem('runnit:street:sprint:v1:other:50')),key)
  await page.getByText('12,00 s',{exact:true}).waitFor()
  assert.equal(await cta.getAttribute('href'),'/ghost-run?mode=ghost&distance=50')
  await second.evaluate(key=>localStorage.removeItem(key),key)
  await page.getByText('12,00 s',{exact:true}).waitFor({state:'detached'})
  assert.equal(await cta.getAttribute('href'),'/ghost-run?mode=solo&distance=50')
  await second.close()
  await btn('1v1').click()
  await page.waitForURL(url=>url.searchParams.get('mode')==='live')
  await page.locator('.sr-race-setup [aria-pressed=true]').filter({hasText:'1v1'}).waitFor()
  assert.equal(await cta.getAttribute('href'),'/map?distance=50')
  await shot('duel')
  assert.deepEqual(errors,[])
  console.log('PASS Ranked City targets, Ghost and standings, device-only local targets, wrong distance, other account')
}finally{await browser.close()}
