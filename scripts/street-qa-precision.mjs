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
  let review={complete:true,pb:10002}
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
    if(action==='run.read')return r.fulfill({json:{...run,review}})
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
  Object.assign(run,{mode:'duel',opponentMs:10020,speed:9.9,steps:44})
  for(const [label,pb,expected] of [
    ['debut',null,/Erste Zeit/i],['unconfirmed',undefined,null],['equal',10001,/Eingestellt/i],
    ['chase',10000,/1 ms zur Bestzeit/i],['improved',10002,/10,002 s/i],
  ]){
    review={complete:pb!==undefined,pb}
    await page.goto('/stats')
    await page.locator('.st-ledger button').first().tap()
    await page.locator('.st-verdict').waitFor()
    const standing=page.locator('.st-standing')
    if(expected)assert.match(await standing.innerText(),expected)
    else assert.equal(await standing.count(),0)
    assert.equal(await page.locator('.st-record').count(),Number(label==='improved'))
    await shot('duel-'+label)
    if(label==='equal'){
      for(const [width,height] of [[320,504],[568,320],[390,844]]){
        await page.setViewportSize({width,height})
        await shot('tie-'+width)
        assert.ok(await standing.locator('dd').evaluate(d=>d.offsetHeight<=Math.ceil(parseFloat(getComputedStyle(d).lineHeight))&&d.scrollWidth<=d.clientWidth+1))
      }
    }
  }
  Object.assign(run,{mode:'ghost',opponentMs:10000})
  review={complete:true,pb:10000}
  await page.goto('/stats')
  await page.locator('.st-ledger button').first().tap()
  await page.locator('.st-verdict').waitFor()
  assert.match(await page.locator('.st-race-pair small').textContent(),/Du vs. Bestzeit/)
  assert.equal(await page.locator('.st-standing').count(),0)
  assert.match(await page.locator('.st-gap').innerText(),/1 ms Rückstand/i)
  await shot('ghost-pb')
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
  await page.locator('.rt-map[data-map=offline]').waitFor()
  const problems=[]
  for(const [width,height] of [[320,504],[320,844],[375,560],[390,680],[390,844],[430,932],[844,390],[568,390],[568,320]]){
    await page.setViewportSize({width,height})
    await page.evaluate(()=>{window.scrollTo(0,0)})
    await page.waitForTimeout(600)
    await shot('detail-'+width+'-'+height)
    const covered=await page.locator('.rt-starts a,.rt-map-tools button,.rt-retry button,.rt-locate').evaluateAll(nodes=>nodes.filter(el=>{
      const r=el.getBoundingClientRect()
      return r.height<44||r.width<44||r.top<0||r.right>innerWidth+1||
        r.bottom>document.querySelector('.aero-base').getBoundingClientRect().top+1||
        !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }).map(el=>el.getAttribute('aria-label')||el.innerText))
    if(covered.length)problems.push([width,height,covered])
    const [solo,duel,share]=await page.locator('.rt-starts a').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().toJSON()))
    assert.equal(duel.y,share.y)
    // Keep the 44px share action next to the duel in the half-width landscape column.
    if(width===568 || (width===320&&height>650))assert.ok(solo.bottom<duel.top)
    else assert.equal(solo.y,duel.y)
  }
  assert.deepEqual(problems,[])
  // The host has an additional edit control, making their title narrower.
  course.owner='qa'
  course.name='Neckarhöhe – Große Panoramarunde am alten Bahndamm mit Zieleinlauf'.slice(0,64)
  await page.goto('/routes?id=harbor')
  await page.locator('.rt-map[data-map=offline]').waitFor()
  const exposed=[]
  for(const [width,height] of [[320,504],[390,680],[568,320],[844,390]]){
    await page.setViewportSize({width,height})
    await page.evaluate(()=>window.scrollTo(0,0))
    await page.waitForTimeout(500)
    await shot('host-'+width)
    const end=await page.locator('.aero-base').boundingBox()
    for(const action of await page.locator('.rt-starts a,.rt-retry button,.rt-titlebar a').all()){
      const r=await action.boundingBox()
      if(r.y+r.height>end.y+1)exposed.push([width,await action.innerText()])
    }
  }
  assert.deepEqual(exposed,[])
  const title=page.locator('.rt-venue h1 span')
  await page.getByRole('button',{name:'Streckennamen anzeigen'}).tap()
  assert.equal(await title.textContent(),course.name)
  await shot("expanded")
  assert.ok(await title.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1))
  await page.getByRole('button',{name:'Streckennamen einklappen'}).tap()
  await page.getByRole('button',{name:'Streckennamen anzeigen'}).waitFor()
  console.log({finish,ranks,times,best})
  assert.deepEqual(issues,[])
  assert.match(selectedTime,/10,001 s/)
  assert.deepEqual(finish,['10,001 s','10,002 s'])
  assert.deepEqual(ranks,['1. Zoe','1. Zak','3. Du'])
  assert.deepEqual(times,['0:59,999','0:59,999','1:00,001'])
  assert.deepEqual(best,['0:59,999','1:00,001'])
}finally{await browser.close()}
