import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir,mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const url=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(url.hostname,'127.0.0.1')
assert.equal(url.protocol,'http:')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const folder=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'route-duel-'))
await mkdir(folder,{recursive:true})
console.log(folder)
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const drop=process.env.STREET_QA_DROP_FINISH==='1'
const leave=process.env.STREET_QA_RETURN==='1'
assert.ok(!leave||!drop,'separate return and dropped-response tests')
const left=Promise.withResolvers()
const submitted=[0,0],aborts=[0,0],readbacks=[0,0]
const pages=[]
const errors=[]
async function runner(i){
  const page=await browser.newPage({baseURL:url.origin, viewport:i?{width:320,height:504}:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
  pages.push(page)
  page.setDefaultTimeout(11000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',async r=>{
    if(new URL(r.request().url()).origin!==url.origin)return r.abort()
    if(r.request().method()==='POST'){
      const {action}=r.request().postDataJSON()
      if(action==='lobby.abort')aborts[i]++
      if(action==='run.read')readbacks[i]++
      if(action==='routes.finish'){
        submitted[i]++
        if(leave&&i===0)await left.promise
        if(drop&&i===0){
          // The local API commits the first time, but the reply is lost.
          const reply=await r.fetch()
          assert.equal(reply.status(),200)
          return r.abort('failed')
        }
      }
    }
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
  await page.addInitScript(({id,i,leave})=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    window.locks={requested:0,released:0}
    Object.defineProperty(navigator,'wakeLock',{value:{async request(){
      window.locks.requested++
      const lock=new EventTarget()
      lock.release=async()=>{window.locks.released++;lock.dispatchEvent(new Event('release'))}
      return lock
    }}})
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(receive){
        setTimeout(()=>receive({timestamp:Date.now(),coords:{latitude:0,longitude:0,accuracy:2}}),10)
      },
      watchPosition(receive){
        let start=0
        return setInterval(()=>{
          if(!start&&document.body.innerText.includes('LIVE · GPS-ZEIT'))start=Date.now()
          const progress=start?Math.min(1,(Date.now()-start)/(7600+i*(leave?6100:1600))):0
          receive({timestamp:Date.now(),coords:{latitude:.0006*progress,longitude:0,accuracy:2}})
        },500)
      },
      clearWatch:token=>window.clearInterval(token)
    }})
  },{id,i,leave})
  return {page,call,name}
}
try{
  const a=await runner(0),b=await runner(1)
  const {id}=await a.call('routes.save',{name:'QA Loop',public:true,points:[[0,0],[0,.00060]]})
  for(const {page} of [a,b]){
    if(leave&&page===a.page){
      await page.goto('/routes?id='+id)
      await page.getByRole('link',{name:/1v1 · Live-Duell/i}).click()
    }else await page.goto('/routes?run='+id+'&duel=1')
    await page.getByLabel(/Strecke und Auslauf/).check()
    if(page===a.page)await page.getByText('Duell erstellen',{exact:true}).click()
    else await page.getByText('Gegen '+a.name+' antreten').click()
  }
  const shot=async(page,name)=>page.screenshot({path:join(folder,pages.indexOf(page)+'-'+name+'.jpg'),quality:90})
  await Promise.all(pages.map(async page=>{
    await page.getByLabel(/Start und Strecke sind frei/).check()
    await page.getByText('Bereit am Start').click()
    await page.getByText('Startposition erkannt.').waitFor()
    await shot(page,'countdown')
    await page.getByText('LIVE · GPS-ZEIT').waitFor({timeout:14500})
    await page.waitForTimeout(3300)
    await shot(page,'live')
    assert.match(await page.locator('.rt-telemetry span').innerText(),/GPS ± 2 m/)
    assert.deepEqual(await page.evaluate(()=>window.locks),{requested:1,released:0})
    const stop=await page.getByRole('button',{name:'Abbrechen',exact:true}).boundingBox()
    assert.ok(stop.height>=44 && stop.y+stop.height<=page.viewportSize().height,JSON.stringify(stop))
    if(leave&&page===a.page){
      await page.locator('.rt-run[data-phase=saving]').waitFor()
      await page.goBack()
      await page.getByRole('link',{name:/1v1 · Live-Duell/i}).waitFor()
      const upload=page.waitForResponse(r=>r.request().method()==='POST' &&
        r.request().postDataJSON().action==='routes.finish')
      left.resolve()
      assert.equal((await upload).status(),200)
      await page.goForward()
      await page.getByLabel(/Strecke und Auslauf/).check()
      await page.getByText(/Deine Zeit ist gespeichert/).waitFor()
      assert.equal(await page.getByText('Duell abbrechen',{exact:true}).count(),0)
      await shot(page,'return')
      await page.getByText('Duell abgeschlossen.',{exact:true}).waitFor({timeout:18000})
      return
    }
    await page.getByText(page===a.page?'Sieg!':'Niederlage',{exact:true}).waitFor({timeout:22000})
    if(page===a.page)await page.locator('.st-result[data-podium=win]').waitFor()
    await shot(page,'result')
    assert.deepEqual(await page.evaluate(()=>window.locks),{requested:1,released:1})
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
  assert.deepEqual(submitted,[1,1])
  assert.deepEqual(readbacks,drop?[1,0]:[0,0])
  assert.deepEqual(aborts,[0,0])
  console.log({drop,leave,submitted,readbacks,aborts})
  console.log('PASS two isolated accounts, synthetic route duel, opposite results, private replay, no overflow')
} catch(error){
  for(const page of pages)console.error(await page.locator('body').innerText())
  throw error
} finally { await browser.close() }
