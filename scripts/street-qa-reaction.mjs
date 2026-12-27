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
const errors=[], actions=[]
page.on('pageerror',err=>errors.push(err.message))
page.on('request',req=>{
  if(req.url().endsWith('/api/street'))actions.push(req.postDataJSON().action)
})
await page.addInitScript(()=>{
  window.reads=0
  for(const key of ['getCurrentPosition','watchPosition'])navigator.geolocation[key]=()=>{window.reads++}
})
const pad=page.locator('.rx-pad')
const state=async p=>page.locator('.rx[data-phase='+p+']').waitFor({timeout:5600})
const snap=name=>page.screenshot({path:join(output,name+'.jpg'),quality:92})
try {
  await page.goto('/start?distance=100')
  await state('idle')
  await page.evaluate(()=>document.fonts.ready)
  const prior=actions.length
  for(const [width,height] of [[320,568],[375,667],[440,956],[390,844]]){
    await page.setViewportSize({width,height})
    await snap('ready'+width)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight-innerHeight),0)
  }
  await pad.tap()
  await state('set')
  await snap('waiting')
  await pad.tap()
  await state('early')
  await snap('early')
  await pad.focus()
  await page.keyboard.press('Space')
  await state('set')
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
  await state('paused')
  for(let i=1;i<=3;i++){
    await pad.tap()
    await state('go')
    if(i===1)await snap('signal')
    await page.waitForTimeout(140+i*18)
    if(i===2)await page.keyboard.press('Enter')
    else await pad.tap()
    await state(i===3?'finish':'split')
    assert.equal(await page.locator('.rx-laps li').filter({hasText:'ms'}).count(),i)
  }
  await snap('finish')
  const times=await page.locator('.rx-laps li').allTextContents()
  const best=Math.min(...times.map(t=>parseInt(t.slice(2))))
  assert.equal(parseInt(await page.locator('.rx-call strong').innerText()),best)
  assert.equal(await page.evaluate(()=>window.reads),0)
  assert.deepEqual(actions.slice(prior),[])
  await pad.tap()
  await state('set')
  await state('go')
  await state('late')
  assert.equal(await page.locator('.rx-laps li').filter({hasText:'ms'}).count(),0)
  await page.getByRole('link',{name:'Zum 100-m-Sprint'}).click()
  await page.waitForURL(/races\?distance=100/)
  assert.deepEqual(errors,[])
  console.log('PASS touch and keyboard, early, blur, three starts, best, replay, timeout, distance, no location reads or backend calls')
} finally { await browser.close() }
