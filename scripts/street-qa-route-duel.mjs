import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const url=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(url.hostname,'127.0.0.1')
assert.equal(url.protocol,'http:')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const folder=await mkdtemp(join(tmpdir(),'route-duel-'))
console.log(folder)
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const pages=[]
const errors=[]
async function runner(i){
  const page=await browser.newPage({baseURL:url.origin, viewport:{width:390,height:844},reducedMotion:'reduce'})
  pages.push(page)
  page.setDefaultTimeout(11000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',async r=>{
    if(new URL(r.request().url()).origin!==url.origin)return r.abort()
    // Delay the outgoing ready request on one device to test an asymmetric
    // RTT. The GPS time is unchanged and the server still rejects early data.
    if(i===1&&r.request().postDataJSON()?.action==='lobby.ready'){
      await new Promise(resolve=>setTimeout(resolve,90))
    }
    await r.continue()
  })
  const name='Runner'+randomUUID().slice(0,7)
  let id='guest'
  const call=async(action,data)=>{
    const res=await page.request.post('/api/street',{headers:{'X-Runner':id},data:{action,data}})
    const result=await res.json()
    assert.ok(res.ok(),JSON.stringify(result))
    return result
  }
  id=(await call('register',{name,password:randomUUID()})).id
  // Only test coordinates. Exercise real application timing and server validation.
  await page.addInitScript(({id,i})=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    Object.defineProperty(navigator,'geolocation',{value:{
      watchPosition(receive){
        let start=0
        return setInterval(()=>{
          if(!start&&document.body.innerText.includes('LIVE · GPS-ZEIT'))start=Date.now()
          const progress=start?Math.min(1,(Date.now()-start)/(7600+i*1600)):0
          receive({timestamp:Date.now(),coords:{latitude:.0006*progress,longitude:0,accuracy:2}})
        },500)
      },
      clearWatch:token=>window.clearInterval(token)
    }})
  },{id,i})
  return {page,call,name}
}
try{
  const a=await runner(0),b=await runner(1)
  const {id}=await a.call('routes.save',{name:'QA Loop',public:true,points:[[0,0],[0,.00060]]})
  for(const {page} of [a,b]){
    await page.goto('/routes?run='+id+'&duel=1')
    await page.getByLabel(/Strecke und Auslauf/).check()
    if(page===a.page)await page.getByText('Duell erstellen',{exact:true}).click()
    else await page.getByText('Gegen '+a.name+' antreten').click()
  }
  await Promise.all(pages.map(async page=>{
    await page.getByLabel(/Start und Strecke sind frei/).check()
    await page.getByText('Bereit am Start').click()
    await page.getByText('Startposition erkannt.').waitFor()
    await page.screenshot({path:join(folder,pages.indexOf(page)+'-countdown.png')})
    await page.getByText('LIVE · GPS-ZEIT').waitFor({timeout:14500})
    await page.getByText(page===a.page?'Sieg!':'Niederlage',{exact:true}).waitFor({timeout:22000})
    await page.screenshot({path:join(folder,pages.indexOf(page)+'-result.png')})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
  }))
  for(const {call} of [a,b]){
    const {history}=await call('routes.detail',{id})
    assert.equal(history.length,1)
    assert.equal(history[0].eligible,0)
    assert.equal(history[0].points,undefined)
    const detail=await call('routes.detail',{id,ghost:history[0].id})
    assert.ok(detail.history[0].points.length>6)
  }
  assert.deepEqual(errors,[])
  console.log('PASS two isolated accounts, synthetic route duel, opposite results, private replay, no overflow')
} catch(error){
  for(const page of pages)console.error(await page.locator('body').innerText())
  throw error
} finally { await browser.close() }
