// Display-only regression. Deterministic local fixtures, never a real finish or location.
import assert from 'node:assert/strict'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const out=process.env.STREET_QA_OUTPUT
try{
  const page=await browser.newPage({baseURL:origin,isMobile:true,hasTouch:true,viewport:{width:390,height:844},reducedMotion:'reduce'})
  page.setDefaultTimeout(7500)
  const issues=[]
  const run={id:'race',created:Date.UTC(2026,1,1),mode:'solo',distance:100,ms:10001,complete:true,eligible:true}
  const course={id:'harbor',name:'Hafenrunde',public:1,owner:'zoe',meters:320,points:[[0,0],[.001,.001],[.002,0]],
    history:['Zoe','Zak','Du'].map((name,i)=>({name,id:'row'+i,user_id:i===2?'qa':name,ms:i===2?60001:59999,
      points:[],created:run.created,eligible:1}))}
  page.on('pageerror',e=>issues.push(e.message))
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin!==origin)return r.abort()
    if(url.pathname!=='/api/street')return r.continue()
    const {action}=r.request().postDataJSON()
    if(action==='session')return r.fulfill({json:{id:'qa',name:'Du'}})
    if(action==='summary')return r.fulfill({json:{runs:[run]}})
    if(action==='run.read')return r.fulfill({json:{...run,review:{complete:true,pb:10002}}})
    if(action==='routes.detail')return r.fulfill({json:course})
    issues.push(action)
    return r.abort()
  })
  await page.addInitScript(()=>localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa','tour']),'done'))
  const shot=async label=>{
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(140)
    if(out)await page.screenshot({path:join(out,label+'.jpg'),quality:92})
    assert.equal(await page.evaluate(()=>document.body.scrollWidth),page.viewportSize().width)
  }
  await page.goto('/stats')
  await page.locator('.st-ledger button').first().tap()
  await page.locator('.st-standing dd').waitFor()
  const finish=await page.locator('.st-verdict b,.st-standing dd').allTextContents()
  const selectedTime=await page.locator('.st-ledger button[aria-pressed=true] strong').innerText()
  await shot('sprint')
  await page.goto('/routes?id=harbor')
  const board=page.locator('.rt-history')
  await board.waitFor()
  await board.scrollIntoViewIfNeeded()
  const ranks=await board.locator('.st-row').evaluateAll(nodes=>nodes.map(el=>
    el.querySelector('.rt-place').textContent+' '+el.querySelector('bdi').textContent))
  const times=await board.locator('.st-row strong').allTextContents()
  const best=await page.locator('.rt-times strong').allTextContents()
  await shot('route')
  await page.setViewportSize({width:320,height:504})
  await board.scrollIntoViewIfNeeded()
  await shot('small')
  assert.equal(await board.locator('[data-own] bdi').textContent(),'Du')
  assert.equal(await board.locator('.sr-crest').count(),3)
  for(const width of [320,375,390,430,568,844]){
    await page.setViewportSize({width,height:width>500?390:844})
    const actions=page.locator('.rt-starts a')
    const [solo,duel,share]=await actions.evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().toJSON()))
    assert.equal(duel.y,share.y)
    assert.ok(share.width>=44&&share.height>=44)
    if(width>360)assert.equal(solo.y,duel.y)
  }
  console.log({finish,ranks,times,best})
  assert.deepEqual(issues,[])
  assert.match(selectedTime,/10,001 s/)
  assert.deepEqual(finish,['10,001 s','10,002 s'])
  assert.deepEqual(ranks,['1. Zoe','1. Zak','3. Du'])
  assert.deepEqual(times,['0:59,999','0:59,999','1:00,001'])
  assert.deepEqual(best,['0:59,999','1:00,001'])
}finally{await browser.close()}
