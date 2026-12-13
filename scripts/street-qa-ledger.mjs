// Synthetic 200-run history on loopback. No real account data or GPS.
import assert from 'node:assert/strict'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const output=process.env.STREET_QA_OUTPUT
try{
  const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
  page.setDefaultTimeout(7500)
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  const rows=Array.from({length:200},(_,i)=>({
    id:'race-'+i,created:Date.UTC(2026,1,1)-i*7200000,
    distance:[50,60,3521,100][i%4],mode:['duel','solo','route','ghost'][i%4],
    ms:[6540,8070,980250,11820][i%4]+10*i,complete:true,eligible:true
  }))
  const reads=[]
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin!==origin){errors.push(url.origin);return r.abort()}
    if(!url.pathname.startsWith('/api/'))return r.continue()
    const {action,data}=r.request().postDataJSON()
    if(action==='session')return r.fulfill({json:{id:'qa',name:'QA'}})
    if(action==='summary')return r.fulfill({json:{runs:rows}})
    if(action==='run.read'){
      reads.push(data.id)
      if(data.id==='race-129')return r.fulfill({status:503,json:{error:'Simulated read failure'}})
      return r.fulfill({json:{...rows.find(r=>r.id===data.id),review:{complete:true,pb:null}}})
    }
    errors.push(action)
    return r.abort()
  })
  await page.addInitScript(()=>localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa','tour']),'done'))
  const buttons=page.locator('.st-ledger button')
  const back=page.getByRole('button',{name:'Zurück zum Verlauf'})
  const shot=async name=>{if(output)await page.screenshot({path:join(output,name+'.jpg'),quality:92})}
  const positions=[]
  for(const [width,height] of [[390,844],[320,504],[844,390],[568,320]]){
    await page.setViewportSize({width,height})
    await page.goto('/stats')
    await buttons.first().waitFor()
    await page.evaluate(()=>document.fonts.ready)
    await shot('top-'+width)
    const row=buttons.nth(82)
    await row.evaluate(el=>el.scrollIntoView({block:'center'}))
    const y=async()=>Math.round((await row.boundingBox()).y)
    const initial=await y()
    await shot('list-'+width)
    await row.tap()
    await back.waitFor()
    await shot('run-'+width)
    await back.tap()
    await back.waitFor({state:'hidden'})
    await shot('return-'+width)
    positions.push([width,initial,await y(),await row.evaluate(el=>document.activeElement===el)])
  }
  console.log(positions)
  assert.ok(positions.every(([,a,b,focused])=>focused&&Math.abs(a-b)<2))
  assert.deepEqual(reads,Array(4).fill('race-82'))
  // The trend graph returns above this row. It was absent while
  // selecting the second result from underneath the first.
  await page.goto('/stats?distance=60')
  await buttons.nth(20).tap()
  await back.waitFor()
  const next=buttons.nth(31)
  await next.evaluate(el=>el.scrollIntoView({block:'center'}))
  const top=(await next.boundingBox()).y
  await next.tap()
  await page.locator('.st-verdict b').getByText('9,32 s').waitFor()
  await back.tap()
  await page.locator('.st-trend').waitFor()
  assert.ok(Math.abs((await next.boundingBox()).y-top)<2)
  assert.ok(await next.evaluate(el=>document.activeElement===el))
  await next.tap()
  await back.waitFor()
  await page.reload()
  await page.locator('.st-trend').waitFor()
  assert.equal(await back.count(),0)
  assert.ok(Math.abs((await next.boundingBox()).y-top)<2)
  assert.ok(await next.evaluate(el=>document.activeElement===el))
  await next.tap()
  await page.locator('.st-verdict b').getByText('9,32 s').waitFor()
  await buttons.nth(32).tap()
  await buttons.nth(32).getByRole('alert').waitFor()
  assert.equal(await page.locator('.st-verdict b').innerText(),'9,32 s')
  await back.tap()
  await page.locator('.st-trend').waitFor()
  assert.ok(Math.abs((await next.boundingBox()).y-top)<2)
  assert.ok(await next.evaluate(el=>document.activeElement===el))
  await page.reload()
  await page.locator('.st-trend').waitFor()
  assert.equal(await back.count(),0)
  assert.deepEqual(reads.slice(4),['race-81','race-125','race-125','race-125','race-129'])
  assert.deepEqual(errors,[])
}finally{await browser.close()}
