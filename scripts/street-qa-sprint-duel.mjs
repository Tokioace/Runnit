import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const url=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(url.hostname,'127.0.0.1')
assert.equal(url.protocol,'http:')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const folder=await mkdtemp(join(tmpdir(),'sprint-duel-'))
console.log(folder)
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const uncertain=process.env.STREET_QA_NO_ANCHOR==='1'
const stationary=process.env.STREET_QA_STATIONARY==='1'
const pages=[]
const errors=[]
async function runner(){
  const page=await browser.newPage({baseURL:url.origin, viewport:{width:390,height:844},reducedMotion:'reduce'})
  pages.push(page)
  page.setDefaultTimeout(11000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort())
  page.on('response',async r=>{
    if(r.url().endsWith('/api/street')&&r.status()>=400)console.error(r.request().postDataJSON().action, r.request().postDataJSON().data.path, r.status(),await r.text())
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
  await page.addInitScript(({id,uncertain,stationary})=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    const fix=()=>({timestamp:Date.now(),coords:{latitude:10+window.moveMeters/111195,longitude:0,accuracy:uncertain&&!document.querySelector('.race-arcade-live')?50:2,altitude:null,heading:null,speed:null,altitudeAccuracy:null}})
    window.moveMeters=0
    window.freshRequests=0
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(callback,_error,options){
        if(options?.maximumAge===0)window.freshRequests++
        setTimeout(()=>callback(fix()),0)
      },
      watchPosition(receive){
        setTimeout(()=>receive(fix()),0)
        return setInterval(()=>{
          if(!stationary||document.querySelector('.race-arcade-live'))receive(fix())
        },500)
      },
      clearWatch:token=>window.clearInterval(token)
    }})
  },{id,uncertain,stationary})
  return {page,call,name,id}
}
try{
  const a=await runner(),b=await runner()
  const distance=Number(process.env.STREET_QA_DISTANCE||60)
  assert.ok([50,60,100].includes(distance))
  const sprint=(a,path,body)=>a.call('sprint',{method:'POST',path,body})
  // Only runner B opts into public rematches. Both may review the time.
  await b.call('social.settings',{listed:true,accepts:true,notices:false,city:'',country:''})
  const [event]=await sprint(a,'duels',{host_user_id:a.id,target_distance_m:distance,location:'SRID=4326;POINT(0 10)'})
  await sprint(b,'rpc/join_duel',{p_duel_id:event.id})
  await Promise.all(pages.map(async (page,i)=>{
    await page.goto('/map?distance='+distance)
    const ready=page.getByRole('button',{name:/ICH BIN READY/})
    await ready.waitFor()
    if(!i)await page.screenshot({path:join(folder,'lobby.png')})
    await ready.click()
    await page.locator('.race-arcade-countdown').waitFor()
    if(!i)await page.screenshot({path:join(folder,'ready.png')})
    if(stationary && i===1){
      // Emulate suspension across the scheduled fresh fix in the second tab.
      await page.locator('.race-arcade-number').filter({hasText:/^3$/}).waitFor()
      await page.evaluate(()=>{
        Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'})
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await page.waitForTimeout(1400)
      assert.equal(await page.evaluate(()=>window.freshRequests),0)
      await page.evaluate(()=>{
        delete document.visibilityState
        document.dispatchEvent(new Event('visibilitychange'))
      })
    }
    await page.locator('.race-arcade-live').waitFor({timeout:15000})
    if(stationary)assert.equal(await page.evaluate(()=>window.freshRequests),1,'one fresh start request')
    const rate=i?5:6.5
    for(let n=1;n<=(distance+22)*2/rate;n++){
      await page.waitForTimeout(500)
      await page.evaluate(m=>window.moveMeters=m,n*.5*rate)
      if(n===6){
        const metrics=page.locator('.st-sprint-stats dd')
        assert.equal(await metrics.last().innerText(),'—','no IMU samples in the simulator')
        assert.match(await metrics.nth(1).innerText(),/^[1-9]\d?,\d km\/h$/)
        await page.screenshot({path:join(folder,'live-'+i+'.png')})
      }
      if(!await page.locator('.race-arcade-live').count())break
    }
    const report=page.getByRole('button',{name:/DIAGNOSE EXPORTIEREN/})
    await report.waitFor({timeout:18000})
    const download=page.waitForEvent('download')
    await report.click()
    await (await download).saveAs(join(folder,'diagnostic-'+i+'.json'))
    if(uncertain){
      await page.getByText(/kein vollständiger GPS-Verlauf/).waitFor({timeout:18000})
      await page.getByText(/Die GPS-Position zum Start fehlt/).waitFor()
      assert.equal(await page.getByText(/^(Sieg!|Niederlage)$/).count(),0)
    }else{
      await page.getByText(i?'Niederlage':'Sieg!',{exact:true}).waitFor({timeout:18000})
    }
    await page.screenshot({path:join(folder,'result-'+i+'.png')})
  }))
  for(const runner of [a,b]){
    const {runs}=await runner.call('summary',{})
    assert.equal(runs.length,1)
    assert.equal(runs[0].distance,distance)
    assert.equal(runs[0].eligible,uncertain?0:1)
    assert.equal(runs[0].complete,uncertain?0:1)
  }
  for(const runner of [a,b]){
    const page=runner.page
    await page.goto('/stats')
    await page.locator('.st-ledger button').first().click()
    const result=page.locator('.st-result')
    await result.waitFor()
    if(uncertain){
      assert.equal(await result.locator('.st-race-pair').count(),0)
      assert.equal(await result.getByRole('link',{name:/Revanche/}).count(),0)
      continue
    }
    await result.getByText(runner===a?'Sieg!':'Niederlage',{exact:true}).waitFor()
    if(runner===a){
      const request=result.getByRole('link',{name:'Revanche mit '+b.name+' anfragen'})
      await request.waitFor()
      await page.screenshot({path:join(folder,'history-public.jpg')})
      // A repeated tap on the same row must not retain an old identity or
      // invitation if the other runner has changed their mind.
      for(const accepts of [false,true]){
        await b.call('social.settings',{listed:true,accepts,notices:false,city:'',country:''})
        await page.locator('.st-ledger button').first().click()
        await request.waitFor({state:accepts?'visible':'detached'})
        assert.equal((await result.innerText()).includes(b.name),accepts)
      }
      await request.click()
      await page.locator('.soc-rivals .soc-line').getByText(b.name,{exact:true}).waitFor()
      assert.equal(new URL(page.url()).searchParams.get('distance'),String(distance))
      assert.equal((await runner.call('social.inbox',{})).rooms.length,0)
    }else{
      await result.getByRole('link',{name:/Neues 1v1/i}).waitFor()
      assert.equal((await result.innerText()).includes(a.name),false)
      await page.screenshot({path:join(folder,'history-private.jpg')})
    }
  }
  assert.deepEqual(errors,[])
  console.log('PASS',distance,uncertain?'m, missing start evidence prevents comparison':'m, two accounts matched through local API, browser ready checks, live movement, opposite results, both traces saved')
} catch(error){
  for(const page of pages)console.error((await page.locator('body').innerText()).slice(-900))
  throw error
} finally { await browser.close() }
