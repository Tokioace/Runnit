// Isolated local map, synthetic fix, held response across a tab change.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({baseURL:origin,viewport:{width:375,height:667},isMobile:true,hasTouch:true,
    geolocation:{latitude:10,longitude:10,accuracy:4},permissions:['geolocation'],serviceWorkers:'block'})
  page.setDefaultTimeout(11000)
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  const account=await page.request.post('/api/street',{headers:{'X-Runner':'guest'},
    data:{action:'register',data:{name:'Map'+randomUUID().slice(0,7),password:randomUUID()}}})
  assert.equal(account.status(),200)
  const {id}=await account.json()
  await page.addInitScript(id=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    const original=window.fetch
    window.feedReads=[]
    window.fetch=function(url,options){
      if(String(url).endsWith('/api/street')&&options?.body){
        const {action,data}=JSON.parse(options.body)
        if(action==='sprint'&&(data.path==='rpc/street_duel_feed'||
          (data.path==='duels'&&data.method==='GET'&&new URLSearchParams(data.search).size===1))){
          const read={at:performance.now(),path:data.path,aborted:false}
          options.signal.addEventListener('abort',()=>{read.aborted=true},{once:true})
          window.feedReads.push(read)
        }
      }
      return original.call(this,url,options)
    }
  },id)
  const release=[]
  await page.route('**/*',async r=>{
    const req=r.request()
    if(req.url()==='https://tiles.openfreemap.org/styles/liberty')
      return r.fulfill({json:{version:8,sources:{},layers:[{id:'bg',type:'background',paint:{'background-color':'#265fa4'}}]}})
    if(new URL(req.url()).origin!==origin)return r.abort()
    if(!req.url().endsWith('/api/street'))return r.continue()
    const {action,data}=req.postDataJSON()
    if(action==='sprint'&&(data.path==='rpc/street_duel_feed'||
        (data.path==='duels'&&data.method==='GET'&&new URLSearchParams(data.search).size===1))){
      await new Promise(resolve=>release.push(resolve))
      return r.fulfill({json:data.path==='duels'?[]:{rows:[],retired:[]}}).catch(()=>{})
    }
    await r.continue()
  })
  await page.goto('/map?distance=60')
  await page.getByText('GPS ± 4 m',{exact:true}).waitFor()
  await page.waitForFunction(()=>window.feedReads.length>0)
  const read=()=>page.evaluate(()=>window.feedReads)
  const first=(await read()).length
  await page.evaluate(()=>{
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'})
    Object.defineProperty(document,'hidden',{configurable:true,value:true})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForTimeout(1700)
  const suspended=await read()
  assert.equal(suspended.length,first)
  const resume=await page.evaluate(()=>{
    delete document.visibilityState
    delete document.hidden
    const at=performance.now()
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
    window.dispatchEvent(new Event('pageshow'))
    return at
  })
  await page.waitForTimeout(550)
  const active=await read()
  await page.locator('.aero-dock a').first().tap()
  await page.waitForURL(u=>u.pathname==='/')
  await page.waitForTimeout(1700)
  const end=await read()
  release.forEach(done=>done())
  console.log({initial:first,abortOnHide:suspended.at(-1).aborted,onResume:active.length-first,
    resumeDelayMs:active.length>first?Math.round(active[first].at-resume):null,
    abortOnExit:end.at(-1).aborted,afterExit:end.length-active.length})
  assert.ok(suspended.at(-1).aborted)
  assert.equal(active.length-first,1)
  assert.ok(end.at(-1).aborted)
  assert.equal(end.length,active.length)
  assert.deepEqual(errors,[])
}finally{await browser.close()}
