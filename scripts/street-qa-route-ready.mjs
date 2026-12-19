import assert from 'node:assert/strict'
import { join } from 'node:path'

// Local browser, synthetic lobby and manually released GPS callbacks. No
// location permission, route, account or network write is needed for this test.
const url=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(url.hostname,'127.0.0.1')
assert.equal(url.protocol,'http:')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
async function verify(width,height) {
  const page=await browser.newPage({baseURL:url.origin,viewport:{width,height},
    hasTouch:true,isMobile:true,reducedMotion:'reduce'})
  page.setDefaultTimeout(7500)
  const course={id:'test-route',name:'Uferweg',owner:'qa-runner',points:[[9,48],[9,48.0006]],meters:67,history:[],public:1}
  const match={routeId:course.id,lobby:'lobby-test',state:'waiting',opponent:'JonasM',opponentReady:false,ready:false}
  const errors=[],ready=[],writes=[]
  let aborts=0
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('**/*',r=>{
    const target=new URL(r.request().url())
    if(target.origin!==url.origin)return r.abort()
    if(target.pathname!=='/api/street')return r.request().method()==='GET'?r.continue():r.abort()
    const {action,data}=r.request().postDataJSON()
    const reply=json=>r.fulfill({json})
    switch(action){
      case 'session':return reply({id:course.owner,name:'QA Runner'})
      case 'routes.detail':return reply(course)
      case 'lobby.list':return reply({active:match,open:[]})
      case 'lobby.status':return reply({...match,serverNow:Date.now()})
      case 'lobby.ready':
        ready.push(data)
        match.ready=true
        return reply(match)
      case 'lobby.abort':
        aborts++
        return reply({...match,state:'aborted'})
      case 'routes.start':case 'routes.finish':writes.push(action)
    }
    return reply({})
  })
  await page.addInitScript(()=>{
    for(const key of ['tour','tip:/routes'])
      localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa-runner',key]),'done')
    window.queue=[]
    window.watches=0
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(success,error,options){window.queue.push({success,error,options})},
      watchPosition(){return ++window.watches},clearWatch(){},
    }})
  })
  const shot=async label=>{
    if(process.env.STREET_QA_OUTPUT)await page.screenshot({
      path:join(process.env.STREET_QA_OUTPUT,'route-ready-'+width+'-'+label+'.jpg'),quality:88})
  }
  const courseSafe=page.getByLabel(/Strecke und Auslauf/)
  const atStart=page.getByLabel(/Start und Strecke sind frei/)
  const start=page.getByRole('button',{name:'Bereit am Start'})
  const probe=page.locator('.route-probe')
  const ask=async()=>{
    await atStart.check()
    await start.tap()
    await page.locator('[data-gps="checking"]').waitFor()
    assert.equal(await start.isDisabled(),true)
    assert.deepEqual(await page.evaluate(()=>window.queue.map(i=>i.options)),
      [{maximumAge:0,enableHighAccuracy:true,timeout:15000}])
  }
  const fix=(params={})=>page.evaluate(({accuracy=2,latitude=48,age=0,error})=>{
    const pending=window.queue.shift()
    if(error)pending.error({code:error})
    else pending.success({timestamp:Date.now()-age,coords:{accuracy,latitude,longitude:9}})
  },params)
  await page.goto('/routes?run=test-route&duel=1')
  await courseSafe.check()
  await atStart.waitFor()
  assert.equal(await page.evaluate(()=>window.queue.length),0)
  await ask()
  await shot('waiting')
  // Even an unanswered permission prompt must not stall lobby updates.
  await page.waitForRequest(r=>r.method()==='POST'&&r.postDataJSON()?.action==='lobby.status')
  assert.equal(ready.length,0)
  for(const [sample,expected] of [
    [{accuracy:25},/± 25 m · 0 m bis A.*ungenau/],
    [{latitude:48.001},/± 2 m · 111 m bis A/],
    [{age:4000},/Kein aktuelles/],[{age:-2000},/Kein aktuelles/],
    [{accuracy:0},/Kein aktuelles/],[{error:1},/Standort gesperrt/],
  ]){
    await fix(sample)
    await page.locator('[data-gps="error"]').waitFor()
    assert.match(await probe.innerText(),expected)
    if(sample.accuracy===25)await shot('poor')
    if(sample.latitude)await shot('away')
    assert.equal(ready.length,0)
    await ask()
  }
  await atStart.uncheck()
  await fix()
  assert.equal(await start.isDisabled(),true)
  await ask()
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await fix()
  await page.locator('.route-probe:not([data-gps])').waitFor()
  assert.equal(await atStart.isChecked(),false)
  await ask()
  match.opponent='Luca'
  await page.getByText('Gegen Luca',{exact:true}).waitFor()
  await fix()
  assert.equal(await atStart.isChecked(),false)
  await ask()
  await courseSafe.uncheck()
  await fix()
  await courseSafe.check()
  await ask()
  await page.getByRole('button',{name:'Duell abbrechen'}).tap()
  await page.getByText(/Duell beendet/).waitFor()
  await fix()
  assert.equal(aborts,1)
  assert.equal(ready.length,0)
  await courseSafe.uncheck()
  await courseSafe.check()
  await ask()
  await fix()
  await page.getByText(/Du bist bereit/).waitFor()
  assert.match(await probe.innerText(),/± 2 m · 0 m bis A/)
  assert.deepEqual(ready,[{routeId:course.id,lobby:match.lobby}])
  assert.equal(await page.evaluate(()=>window.watches),0)

  await shot('pass')
  // Simulate joining a countdown with <3s remaining. Even if the readiness
  // probe would still be fresh at GO, it must never become the race anchor.
  Object.assign(match,{opponentReady:true,epoch:Date.now()+2200,ticket:'test-ticket',state:'countdown'})
  const aborted=page.waitForResponse(r=>r.request().method()==='POST'&&r.request().postDataJSON()?.action==='lobby.abort')
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await page.waitForSelector('[data-phase=countdown]')
  await page.getByText(/Kein aktuelles GPS-Signal bei A/).waitFor()
  await aborted
  assert.equal(await page.evaluate(()=>window.watches),1)
  assert.equal(aborts,2)
  assert.equal(ready.length,1)
  assert.deepEqual(writes,[])
  assert.deepEqual(errors,[])
  await page.close()
  console.log(width,height,'Route lobby: fresh local GPS, cancellation, polling, one readiness and independent countdown anchor verified.')
}
try {
  await verify(320,568)
  await verify(390,844)
} finally {
  await browser.close()
}
