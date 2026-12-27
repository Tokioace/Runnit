// A brand-new test account. All requests stay local and the user never starts GPS.
import assert from 'node:assert/strict'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try{
  const page=await browser.newPage({baseURL:origin,isMobile:true,hasTouch:true,viewport:{width:390,height:844},reducedMotion:'reduce'})
  page.setDefaultTimeout(7500)
  const issues=[],calls=[]
  page.on('pageerror',err=>issues.push(err.message))
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin!==origin)return r.abort()
    if(url.pathname!=='/api/street')return r.continue()
    const {action,data}=r.request().postDataJSON()
    calls.push(action)
    if(action==='session')return r.fulfill({json:{id:'qa',name:'QA'}})
    if(action==='summary'&&data.historyOnly)return r.fulfill({json:{runs:[]}})
    if(action==='outfit.load')return r.fulfill({body:'null',contentType:'application/json'})
    if(action==='sprint'&&data.path==='ghost_run_sessions'&&data.method==='GET'
      &&new URL(page.url()).pathname==='/ghost-run')return r.fulfill({json:[]})
    issues.push([action,data?.path,data?.method])
    return r.abort()
  })
  await page.addInitScript(()=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa','tour']),'done')
    sessionStorage.setItem('runnit.home.sprint','distance=50&mode=live')
    navigator.geolocation.watchPosition=navigator.geolocation.getCurrentPosition=()=>{throw Error('unexpected GPS')}
  })
  await page.goto('/stats')
  const baseline=process.env.QA_BASELINE==='1'
  await page.locator(baseline?'.st-ledger h2':'.st-debut').waitFor()
  const group=page.getByRole('group',{name:'Sprintdistanz'})
  if(!baseline)await group.getByRole('button',{name:'50 m',pressed:true}).waitFor()
  const solo=page.locator('.st-debut .aero-cta')
  const preview=page.locator('.st-debut a[href*="stadium"]')
  for(const [width,height] of [[320,504],[320,568],[375,667],[390,844],[440,956],[568,320],[667,375],[844,390]]){
    await page.setViewportSize({width,height})
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(140)
    if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,'first-'+height+'.jpg'),quality:92})
    if(baseline)continue
    for(const distance of [50,60,100]){
      await group.getByRole('button',{name:distance+' m',exact:true}).tap()
      assert.equal(await solo.getAttribute('href'),'/ghost-run?mode=solo&distance='+distance)
      assert.equal(await preview.getAttribute('href'),'/demo?distance='+distance+'&view=stadium')
    }
    const bad=await page.evaluate(()=>{
      const cut=[...document.querySelectorAll('.st-history a,.st-history button')].filter(el=>{
        const r=el.getBoundingClientRect()
        return r.height<44||r.top<0||r.bottom>document.querySelector('.aero-base').getBoundingClientRect().top+1||
          !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }).map(el=>el.innerText||el.getAttribute('aria-label'))
      if(scrollY!==0||document.documentElement.scrollWidth>innerWidth)cut.push('scroll')
      return cut
    })
    if(bad.length)issues.push([width,height,bad])
  }
  if(!baseline){
    assert.equal(calls.filter(action=>action==='summary').length,1)
    await page.goto('/stats?distance=60')
    await group.getByRole('button',{name:'60 m',pressed:true}).waitFor()
    await solo.tap()
    await page.locator('main[data-sprint]').waitFor()
    await page.goto('/stats?routes=1')
    await page.getByRole('link',{name:'Strecken entdecken'}).waitFor()
    assert.equal(await page.locator('.st-debut').count(),0)
    await page.goto('/stats')
    await preview.tap()
    await page.waitForURL(/view=stadium/)
    assert.deepEqual(issues,[])
    console.log('PASS 8 sizes, 24 distances, solo, stadium, routes and no GPS')
  }
}finally{await browser.close()}
