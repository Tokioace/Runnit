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
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
page.setDefaultTimeout(9000)
await page.setViewportSize({width:320,height:568})
await page.addInitScript(()=>{
  window.reads=0
  navigator.geolocation.getCurrentPosition=(success,err)=>{
    if(++window.reads===1)err({code:1})
    else success({coords:{longitude:0,latitude:0,accuracy:3}})
  }
})
let calls=0
await page.route('**/*',route=>{
  const url=new URL(route.request().url())
  if(url.hostname==='overpass-api.de'){
    calls++
    return route.fulfill({json:{elements:[{type:'way',id:1,
      tags:{name:'Testoval',leisure:'track',sport:'running',surface:'tartan',access:'yes'},
      geometry:[{lat:0,lon:0},{lat:.0008,lon:.0008}]}]}})
  }
  return url.origin===origin?route.continue():route.abort()
})
const btn=name=>page.getByRole('button',{name,exact:true})
const link=name=>page.getByRole('link',{name,exact:true})
const shot=async label=>page.screenshot({path:join(output,label+'.jpg'),quality:92})
try {
  await page.goto('/races?mode=ghost&distance=100')
  await btn('In der Nähe suchen').waitFor()
  assert.equal(await page.evaluate(()=>window.reads),0)
  await btn('In der Nähe suchen').click()
  const modal=page.getByRole('dialog')
  await modal.getByText(/Standort gesperrt.*Website.*Browser-Einstellungen/).waitFor()
  assert.equal(calls,0)
  await shot('denied')
  await btn('Erneut suchen').click()
  await modal.getByRole('heading',{name:'Testoval'}).waitFor()
  assert.equal(calls,1)
  await shot('track')
  await btn('Suche schließen').click()
  await modal.waitFor({state:'hidden'})
  await link('Zum Rennen anmelden').click()
  await link('Neues Testkonto').click()
  await page.getByText(/Ghost · 100 m/).waitFor()
  await page.evaluate(()=>document.fonts.ready)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight),568)
  await shot('register')
  await page.getByLabel('Runner-Name').fill('Neu'+crypto.randomUUID().slice(0,8))
  const password=page.locator('[name=password]')
  await password.fill(crypto.randomUUID())
  await btn('Passwort anzeigen').click()
  assert.equal(await password.getAttribute('type'),'text')
  await btn('Passwort ausblenden').click()
  assert.equal(await password.getAttribute('type'),'password')
  await btn('Konto erstellen').click()
  await page.waitForURL(/\/ghost-run\?mode=ghost&distance=100$/)
  await page.locator('[data-sprint]').first().waitFor()
  await shot('retained')
  assert.equal(await page.evaluate(()=>window.reads),0)
  assert.deepEqual(errors,[])
  console.log('PASS explicit location, denied, retry, dismissal, 320px registration, password toggle and 100m ghost continuation')
}finally{await browser.close()}
