// Isolated Street preview only. All positions, sessions and race responses
// are synthetic. No API requests or map tile requests leave the browser.
import assert from 'node:assert/strict'

const target=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(target.protocol,'http:')
assert.equal(target.hostname,'127.0.0.1')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const context=await browser.newContext({baseURL:target.origin,viewport:{width:375,height:812},isMobile:true,hasTouch:true})
const page=await context.newPage()
page.setDefaultTimeout(7500)
const runner={id:'015f5119-ae51-46d4-b3bc-b5e6ae8119b0',name:'QA Runner'}
const errors=[]
page.on('pageerror',error=>errors.push(error.message))
let session=runner,holdDiscovery
const visible=value=>page.evaluate(value=>{
  Object.defineProperty(document,'visibilityState',{get:()=>value?'visible':'hidden',configurable:true})
  Object.defineProperty(document,'hidden',{get:()=>!value,configurable:true})
  document.dispatchEvent(new Event('visibilitychange'))
},value)
const transition=type=>page.evaluate(type=>window.dispatchEvent(new PageTransitionEvent(type,{persisted:true})),type)
const positions=()=>page.evaluate(()=>window.sent.map(entry=>entry.lat))
const watches=()=>page.evaluate(()=>window.watches.map(w=>w.active))
const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
try{
  await page.addInitScript(id=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    window.watches=[]
    window.sent=[]
    window.checks=0
    navigator.geolocation.watchPosition=(ok,fail,options)=>watches.push({ok,fail,options,active:true})
    navigator.geolocation.clearWatch=id=>{watches[id-1].active=false}
    window.samples=[]
    navigator.geolocation.getCurrentPosition=(ok,fail)=>samples.push({ok,fail})
    window.fix=(latitude,index=-1,timestamp=Date.now())=>watches.at(index).ok({
      timestamp,coords:{latitude,longitude:10,accuracy:4}
    })
    const request=window.fetch
    window.fetch=(url,options)=>{
      if(url==='/api/street'){
        const {action,data}=JSON.parse(options.body)
        if(action==='session')window.checks++
        if(action==='sprint'&&data.path==='rpc/get_duels_nearby'){
          sent.push({lat:data.body.lat,signal:options.signal})
        }
      }
      return request(url,options)
    }
  },runner.id)
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(url.origin!==target.origin)return route.abort()
    if(url.pathname!=='/api/street')return route.continue()
    const {action,data}=route.request().postDataJSON()
    if(data.path==='rpc/get_duels_nearby')await holdDiscovery
    const json=action==='session'?await session:
      data.path==='rpc/street_duel_feed'?{rows:[],retired:[]}:
      action==='sprint'?[]:action==='outfit.load'?null:{}
    return route.fulfill({status:json==='offline'?503:200,contentType:'application/json',body:JSON.stringify(json)})
  })
  await page.goto('/map')
  await page.waitForFunction(()=>watches.some(w=>w.active))
  const first=await page.evaluate(()=>watches.length-1)
  // The uncached one-shot fallback may resolve after a full tab change.
  await page.waitForFunction(()=>samples.length===1,null,{timeout:11000})
  let releaseDiscovery
  holdDiscovery=new Promise(resolve=>{releaseDiscovery=resolve})
  await page.evaluate(()=>fix(20))
  await page.waitForFunction(()=>sent.length===1)
  await visible(false)
  await page.evaluate(()=>fix(20.002))
  await settle()
  assert.deepEqual(await positions(),[20],'a queued position must not start discovery in a hidden tab')
  assert.ok(!(await watches()).some(Boolean))
  assert.ok(await page.evaluate(()=>sent[0].signal.aborted),'suspension aborts pending discovery')
  releaseDiscovery()

  // An old, successful account check must not revive a hidden document.
  let releaseSession
  session=new Promise(resolve=>{releaseSession=resolve})
  const initialChecks=await page.evaluate(()=>checks)
  await visible(true)
  await page.waitForFunction(count=>checks>count,initialChecks)
  await settle()
  assert.equal(await page.evaluate(()=>checks),initialChecks+1,'returning to the map shares one session check')
  assert.ok(!(await watches()).some(Boolean))
  assert.deepEqual(await positions(),[20])
  await transition('pagehide')
  releaseSession(runner)
  await settle()
  assert.ok(!(await watches()).some(Boolean))
  session=runner
  await transition('pageshow')
  await page.waitForFunction(()=>watches.at(-1).active)
  assert.equal((await watches()).filter(Boolean).length,1)
  assert.equal(await page.evaluate(()=>watches.at(-1).options.maximumAge),0)
  await page.evaluate(first=>{fix(20.003,first);fix(20.004,-1,Date.now()-2000)},first)
  await page.evaluate(()=>{
    samples[0].ok({timestamp:Date.now(),coords:{latitude:20.001,longitude:10,accuracy:4}})
    samples[0].fail({code:1})
    fix(20.005,-1,Date.now()+60000)
    fix(20.006,-1,NaN)
  })
  await settle()
  assert.ok(await page.evaluate(()=>watches.at(-1).active))
  assert.deepEqual(await positions(),[20],'neither old watches nor pre-resume cached fixes can refresh discovery')
  await page.evaluate(()=>fix(20))
  await page.waitForFunction(()=>sent.length===2)

  // Offline is not a sign-out. Recovery must recheck the account first.
  await visible(false)
  session='offline'
  await visible(true)
  await page.getByText(/Sitzung nicht bestätigt/).waitFor()
  assert.ok(!(await watches()).some(Boolean))
  await page.locator('.aero-dock a').first().tap()
  await page.waitForURL(u=>u.pathname==='/')
  await page.goBack()
  await page.waitForURL(u=>u.pathname==='/map')
  await page.getByText(/Sitzung nicht bestätigt/).waitFor()
  assert.ok(!(await watches()).some(Boolean),'a failed check also blocks a remounted map')
  session=runner
  await page.getByRole('button',{name:'Sitzung erneut prüfen'}).click()
  await page.waitForFunction(()=>watches.at(-1).active)
  await page.evaluate(()=>fix(21))
  await page.waitForFunction(()=>sent.length===3)

  // Two visible windows: a session-change pulse must suspend discovery
  // synchronously, even when the owner is subsequently confirmed again.
  session=new Promise(resolve=>{releaseSession=resolve})
  const beforePulse=await page.evaluate(()=>checks)
  await page.evaluate(()=>{
    window.dispatchEvent(new StorageEvent('storage',{key:'runnit:street:auth-change'}))
    fix(21.002)
  })
  await page.waitForFunction(count=>checks>count,beforePulse)
  await settle()
  assert.ok(!(await watches()).some(Boolean))
  assert.equal(await page.evaluate(()=>checks),beforePulse+1,'both windows recheck the account once per pulse')
  assert.deepEqual(await positions(),[20,20,21])
  releaseSession(runner)
  await page.waitForFunction(()=>watches.at(-1).active)
  await page.evaluate(()=>fix(21.1))
  await page.waitForFunction(()=>sent.length===4)

  // Logout elsewhere: no re-sending the last fix while /session is pending.
  await visible(false)
  session=new Promise(resolve=>{releaseSession=resolve})
  const before=await page.evaluate(()=>checks)
  await visible(true)
  await page.waitForFunction(count=>checks>count,before)
  await settle()
  assert.equal(await page.evaluate(()=>checks),before+1)
  assert.ok(!(await watches()).some(Boolean))
  assert.deepEqual(await positions(),[20,20,21,21.1])
  releaseSession(null)
  await page.getByText('Testsitzung unterbrochen',{exact:true}).waitFor()
  await page.evaluate(()=>fix(22))
  await settle()
  assert.deepEqual(await positions(),[20,20,21,21.1])
  assert.deepEqual(errors,[])
  console.log('PASS Street 1v1 GPS privacy: hidden callbacks, aborted discovery, page restore, offline retry and logout')
}finally{
  await browser.close()
}
