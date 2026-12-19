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
  // The first saved run should stay accessible in both orientations.
  rows.splice(0,rows.length,rows[1])
  for(const [width,height] of [[390,844],[375,667],[320,504],[430,932],[568,320],[844,390]]){
    await page.setViewportSize({width,height})
    await page.goto('/stats')
    await buttons.first().waitFor()
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(300)
    await shot('first-'+width)
    assert.equal(await page.locator('.st-ledger a').getAttribute('href'),'/races?distance=60&mode=solo')
    const blocked=await page.locator('.st-history button,.st-history a').evaluateAll(nodes=>nodes.filter(el=>{
      const r=el.getBoundingClientRect()
      return r.height<44||r.top<0||r.right>innerWidth+1||el.scrollWidth>el.clientWidth+1||
        r.bottom>document.querySelector('.aero-base').getBoundingClientRect().top+1||
        !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }).map(el=>el.textContent))
    assert.deepEqual(blocked,[],String(width))
    await buttons.first().tap()
    await page.locator('.st-verdict').waitFor()
    await back.tap()
    await back.waitFor({state:'hidden'})
    assert.ok(await buttons.first().evaluate(el=>document.activeElement===el))
  }
  await page.setViewportSize({width:375,height:667})
  for(const [mode,distance,href] of [['duel',50,'/map?distance=50'],['ghost',100,'/races?distance=100&mode=ghost'],['route',3521,'/routes'],['solo',60,'/races?distance=60&mode=solo']]){
    Object.assign(rows[0],{distance,mode,ms:mode==='route'?1340250:8560,eligible:false,complete:mode!=='ghost'})
    await page.goto('/stats')
    await buttons.first().waitFor()
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(260)
    await shot('first-'+mode)
    assert.equal(await page.locator('.st-ledger a').getAttribute('href'),href)
    if(mode==='route')assert.match(await buttons.first().innerText(),/3,52 km/i)
    if(mode==='ghost')assert.match(await buttons.first().innerText(),/Spur fehlt/)
    if(mode==='duel')assert.match(await buttons.first().innerText(),/Ohne Vergleich/)
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
