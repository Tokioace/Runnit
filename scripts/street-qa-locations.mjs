// Exercise the real Sprint-Locations dialog using only synthetic device
// callbacks. Intercept Overpass and block all other non-loopback traffic.
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {streetAuthPulse} from '../src/street/sessionPulse.ts'

const target=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(target.protocol,'http:')
assert.equal(target.hostname,'127.0.0.1')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const context=await browser.newContext({baseURL:target.origin,serviceWorkers:'block',
  viewport:{width:375,height:812},isMobile:true,hasTouch:true})
const page=await context.newPage()
page.setDefaultTimeout(7500)
const errors=[],queries=[]
page.on('pageerror',error=>errors.push(error.message))
const start=page.getByRole('button',{name:'In der Nähe suchen',exact:true})
const dialog=page.getByRole('dialog')
const retry=dialog.getByRole('button',{name:'Erneut suchen',exact:true})
const visible=value=>page.evaluate(value=>{
  Object.defineProperty(document,'visibilityState',{get:()=>value?'visible':'hidden',configurable:true})
  Object.defineProperty(document,'hidden',{get:()=>!value,configurable:true})
  document.dispatchEvent(new Event('visibilitychange'))
},value)
const transition=type=>page.evaluate(type=>window.dispatchEvent(new PageTransitionEvent(type,{persisted:true})),type)
const fix=(index=-1,offset=0)=>page.evaluate(({index,offset})=>window.pending.at(index)({
  coords:{latitude:0.12344,longitude:0.01783,accuracy:3},timestamp:Date.now()+offset
}),{index,offset})
const counts=async (reads,writes=0)=>{
  const actual=await page.evaluate(()=>[window.pending.length,window.sent.length])
  assert.deepEqual(actual,[reads,writes],'unexpected GPS read or Overpass transfer')
}
let release
try{
  await page.addInitScript(()=>{
    window.pending=[]
    window.sent=[]
    navigator.geolocation.getCurrentPosition=success=>window.pending.push(success)
    const fetch=window.fetch
    window.fetch=(url,options)=>{
      if(String(url)==='https://overpass-api.de/api/interpreter')window.sent.push(options.signal)
      return fetch(url,options)
    }
  })
  await context.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===target.origin){
      if(url.pathname==='/api/street')return route.fulfill({contentType:'application/json',body:'null'})
      return route.continue()
    }
    if(url.href!=='https://overpass-api.de/api/interpreter')return route.abort()
    queries.push(new URLSearchParams(route.request().postData()).get('data'))
    // Hold the first real fetch until its AbortSignal is observed.
    if(queries.length===1)return new Promise(resolve=>{release=()=>resolve(route.abort())})
    return route.fulfill({json:{elements:[]}})
  })
  await page.goto('/races?mode=solo&distance=100')
  await start.waitFor()
  await counts(0)
  await visible(false)
  await start.evaluate(button=>button.click())
  await counts(0)
  await visible(true)
  await start.click()
  await counts(1)
  await visible(false)
  await fix()
  await visible(true)
  await retry.waitFor()
  if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,'paused.jpg')})
  await counts(1)

  await retry.click()
  await transition('pagehide')
  await transition('pageshow')
  await retry.waitFor()
  await counts(2)
  await retry.click()
  await fix(-2)
  await dialog.getByRole('button',{name:'Suche abbrechen'}).waitFor()
  await counts(3)
  await fix(-1,-10000)
  await dialog.getByText(/Keine Position empfangen/).waitFor()
  await counts(3)

  await retry.click()
  await page.evaluate(key=>window.dispatchEvent(new StorageEvent('storage',{key})),streetAuthPulse)
  await fix()
  await retry.waitFor()
  await counts(4)
  await retry.click()
  await dialog.getByRole('button',{name:'Suche abbrechen'}).click()
  await fix()
  await dialog.waitFor({state:'hidden'})
  await counts(5)

  await start.click()
  const sent=page.waitForRequest('https://overpass-api.de/api/interpreter')
  await fix()
  await sent
  await visible(false)
  assert.equal(await page.evaluate(()=>window.sent[0].aborted),true)
  await visible(true)
  await retry.waitFor()
  await counts(6,1)
  await retry.click()
  await fix()
  await dialog.getByText(/Keine passenden Kartendaten/).waitFor()
  await counts(7,2)
  assert.equal(queries.length,2)
  for(const query of queries){
    assert.match(query,/around:3500,0\.12,0\.02/)
    assert.doesNotMatch(query,/12344|01783/)
  }
  assert.deepEqual(errors,[])
  console.log('PASS Sprint-Locations visibility, page restore, account change, dismissal, stale GPS, fetch abort and explicit retry')
}finally{
  release?.()
  await browser.close()
}
