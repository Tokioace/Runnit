import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp,readFile } from 'node:fs/promises'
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
const landscape=process.env.STREET_QA_WIDE==='1'
const stationary=process.env.STREET_QA_STATIONARY==='1'
const earlyReturn=process.env.STREET_QA_HIDDEN==='early'
const quietReturn=earlyReturn||process.env.STREET_QA_HIDDEN==='quiet'
const slowReturn=process.env.STREET_QA_HIDDEN==='slow'
const hiddenStart=slowReturn||process.env.STREET_QA_HIDDEN==='1'
const manualRetry=process.env.STREET_QA_RETRY_TRACE==='manual'
const retryTrace=manualRetry||process.env.STREET_QA_RETRY_TRACE==='1'
const spaTrace=process.env.STREET_QA_SPA_TRACE==='1'
const blockStorage=process.env.STREET_QA_NO_DUEL_STORAGE==='1'
const delayResults=retryTrace||spaTrace
const pages=[]
const errors=[]
const runners=[]
const writes=[]
let releaseResults
const holdResults=new Promise(resolve=>{releaseResults=resolve})
async function control(page,name){
  const button=page.getByRole('button',{name,exact:true})
  const visible=await button.evaluate(el=>{
    const {x,y,width,height,bottom}=el.getBoundingClientRect()
    return width>=44&&height>=44&&x>=0&&y>=0&&bottom<=innerHeight&&el.contains(document.elementFromPoint(x+width/2,y+height/2))
  })
  if(!visible)await page.screenshot({path:join(folder,'blocked-'+name+'-'+page.viewportSize().width+'.jpg')})
  assert.ok(visible,name+' '+page.viewportSize().width)
}
async function runner(){
  const index=pages.length
  const audit={submits:0,saves:0,receiptLost:false,traceRead:false}
  const page=await browser.newPage({baseURL:url.origin, viewport:{width:390,height:844},reducedMotion:'reduce'})
  pages.push(page)
  page.setDefaultTimeout(11000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',async route=>{
    const request=route.request()
    const target=new URL(request.url())
    if(target.origin!==url.origin)return route.abort()
    if(target.pathname==='/api/street'){
      const {action,data}=request.postDataJSON()
      if(action==='sprint'&&data.path==='rpc/submit_duel_result'){
        writes.push(index?'B-time':'A-time')
        audit.submits++
        audit.timeMs=data.body.p_time_ms
        audit.prestart=data.body.p_metrics_json?.usedPrestartFix
      }
      if(delayResults&&index&&action==='sprint'&&data.path==='duels'&&data.method==='GET'){
        const response=await route.fetch({maxRedirects:0})
        if(response.ok()&&(await response.json()).some(row=>row.status==='completed'))audit.completed=true
        return route.fulfill({response})
      }
      if(delayResults&&index&&action==='sprint'&&data.path==='rpc/get_duel_results'){
        // A matched read can race the second submit. Fail that stale poll
        // immediately and delay only the first post-completion read.
        if(!audit.completed)return route.abort('failed')
        audit.delayed=true
        await holdResults
      }
      if(action==='run.save'){
        audit.saves++
        audit.samples=data.points?.length??0
        if(retryTrace&&!index&&audit.saves===1){
          if(manualRetry){writes.push('A-drop');return route.abort('failed')}
          // Allow the isolated service to commit. Lose ONLY the reply.
          const response=await route.fetch({maxRedirects:0})
          if(!response.ok()||!(await response.json()).complete)return route.fulfill({response})
          writes.push('A-commit')
          audit.receiptLost=true
          return route.abort('failed')
        }
      }
    }
    return route.continue()
  })
  page.on('response',async response=>{
    if(!response.url().endsWith('/api/street'))return
    const {action,data}=response.request().postDataJSON()
    if(!response.ok())console.error(action,data.path,response.status())
    if(action==='sprint'&&data.path==='rpc/get_duel_results'&&response.ok()){
      const rows=await response.json().catch(()=>null)
      if(!Array.isArray(rows))return
      for(const row of rows){
        if(row.user_id===id){
          audit.ownTimeRead=true
          if(row.trace_complete===true||row.trace_complete===1)audit.traceRead=true
        }else if('trace_complete' in row)errors.push('opponent trace metadata in results')
      }
    }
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
  await page.addInitScript(({id,uncertain,stationary,blockStorage})=>{
    if(blockStorage){
      const set=Storage.prototype.setItem
      Storage.prototype.setItem=function(key,value){
        if(/^runnit:(active-duel|pending-finish):/.test(key))throw new DOMException('Full','QuotaExceededError')
        return set.call(this,key,value)
      }
    }
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    const fix=()=>({timestamp:Date.now(),coords:{latitude:10+window.moveMeters/111195,longitude:0,accuracy:uncertain&&!document.querySelector('.race-arcade-live')?50:2,altitude:null,heading:null,speed:null,altitudeAccuracy:null}})
    window.moveMeters=0
    window.freshRequests=0
    window.freshWatches=0
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(callback,_error,options){
        if(options?.maximumAge===0)window.freshRequests++
        setTimeout(()=>callback(fix()),0)
      },
      watchPosition(receive,_error,options){
        setTimeout(()=>{
          if(options?.maximumAge===0&&document.visibilityState==='visible'&&document.querySelector('.race-arcade-countdown'))
            window.freshWatches++
          receive(fix())
        },0)
        return setInterval(()=>{
          if(!stationary||document.querySelector('.race-arcade-live'))receive(fix())
        },500)
      },
      clearWatch:token=>window.clearInterval(token)
    }})
  },{id,uncertain,stationary,blockStorage})
  const account={page,call,name,id,audit}
  runners.push(account)
  return account
}
async function quietCountdownReturn(page){
  const digit=page.locator('.race-arcade-number')
  await digit.filter({hasText:earlyReturn?/^9$/:/^4$/}).waitFor()
  await page.evaluate(early=>{
    // The restarted map watch is silent even though a one-shot can get
    // a good fix. Leave the live race's independent watch untouched.
    const probe=window.quietProbe={hidden:0,watches:[],singles:[]}
    const gps=navigator.geolocation
    const watch=gps.watchPosition,once=gps.getCurrentPosition
    gps.watchPosition=(ok,fail,options)=>{
      if(document.hidden)probe.hidden++
      if(document.querySelector('.race-arcade-countdown')){
        probe.watches.push(options?.maximumAge)
        return watch(()=>{},fail,options)
      }
      return watch(ok,fail,options)
    }
    gps.getCurrentPosition=(ok,fail,options)=>{
      if(document.hidden)probe.hidden++
      probe.singles.push(options?.maximumAge)
      // Delay acquisition so the general five-second fallback would still
      // be in flight when the pre-GO sampler is scheduled.
      if(early)return setTimeout(()=>once(ok,fail,options),1350)
      return once(ok,fail,options)
    }
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'})
    Object.defineProperty(document,'hidden',{configurable:true,value:true})
    document.dispatchEvent(new Event('visibilitychange'))
  },earlyReturn)
  await digit.filter({hasText:earlyReturn?/^8$/:/^3$/}).waitFor()
  await page.evaluate(()=>{
    delete document.visibilityState
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
}
async function checkHiddenStart(a,b){
  const page=b.page
  await page.locator('.race-arcade-number').filter({hasText:/^2$/}).waitFor()
  await page.evaluate(()=>{
    // Keep the timers running, as on a background tab that has not frozen.
    // Count calls at dispatch, even if a callback never arrives.
    const probe=window.hiddenProbe={watches:0,singles:0,entered:false}
    for(const [method,key] of [['watchPosition','watches'],['getCurrentPosition','singles']]){
      const read=navigator.geolocation[method]
      navigator.geolocation[method]=function(...args){
        if(document.visibilityState!=='visible')probe[key]++
        return read.apply(this,args)
      }
    }
    const live='.race-arcade-live'
    new MutationObserver(records=>{
      if(document.querySelector(live)||records.some(r=>Array.from(r.addedNodes)
        .some(n=>n.nodeType===1&&(n.matches(live)||n.querySelector(live)))))probe.entered=true
    }).observe(document.body,{childList:true,subtree:true})
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'})
    Object.defineProperty(document,'hidden',{configurable:true,value:true})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await a.page.locator('.race-arcade-live').waitFor()
  // The visible runner crossed the same GO. Return after the full ten
  // second recovery window, without shifting either runner's start.
  if(!slowReturn)await page.waitForTimeout(10500)
  else await page.route('**/api/street',async route=>{
    if(route.request().postDataJSON().action==='session')await holdResults
    await route.fallback()
  })
  const expected={watches:0,singles:0,entered:false}
  assert.deepEqual(await page.evaluate(()=>window.hiddenProbe),expected,'GPS or live race started in the background')
  await page.evaluate(()=>{
    delete document.visibilityState
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  if(slowReturn){
    await page.getByText('BITTE WARTEN',{exact:true}).waitFor()
    await page.waitForTimeout(420)
    assert.deepEqual(await page.evaluate(()=>window.hiddenProbe),expected,'premature handoff')
    await page.screenshot({path:join(folder,'check-session.jpg'),quality:90})
    releaseResults()
    await page.locator('.race-arcade-live').waitFor()
    await page.getByText(/Kein GPS-Punkt am Start/).waitFor()
    await page.screenshot({path:join(folder,'late-start.jpg'),quality:90})
    assert.equal(b.audit.submits,0)
    assert.deepEqual(errors,[])
    console.log('PASS delayed session, synchronized late start without a prestart fix')
    return
  }
  const missed=page.locator('.race-arcade-lobby').getByRole('button',{name:'START VERPASST',exact:true})
  await missed.waitFor()
  assert.ok(await missed.isDisabled(),'a missed duel cannot be readied again')
  assert.deepEqual(await page.evaluate(()=>window.hiddenProbe),expected,'late return started a race')
  assert.equal(await page.locator('.race-arcade-live').count(),0)
  assert.equal(b.audit.submits,0)
  assert.equal(b.audit.saves,0)
  assert.deepEqual(errors,[])
  await page.screenshot({path:join(folder,'missed-start.jpg'),quality:90})
  assert.equal(await page.locator('.race-arcade-status.ready').count(),0)
  for(const [width,height] of [[320,504],[568,320],[844,390]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(150)
    await page.screenshot({path:join(folder,'missed-'+width+'.jpg'),quality:90})
    await control(page,'DUELL FÜR BEIDE ABBRECHEN')
    await page.getByText('DUELL FÜR BEIDE ABBRECHEN',{exact:true}).click()
    await control(page,'JA, DUELL ABBRECHEN')
    await page.getByText('NEIN, WEITER',{exact:true}).click()
  }
  console.log('PASS visible runner starts, hidden runner acquires no GPS and returns to a missed start')
}
async function exercise(){
  const distance=Number(process.env.STREET_QA_DISTANCE||(delayResults?100:60))
  assert.ok([50,60,100].includes(distance))
  if(quietReturn)assert.ok(!uncertain,'quiet return requires an accurate one-shot')
  if(retryTrace)assert.ok(distance===100&&!uncertain,'lost trace acknowledgement requires a regular 100 m duel')
  if(spaTrace)assert.ok(!uncertain,'SPA recovery requires a recorded sprint')
  const a=await runner(),b=await runner()
  const sprint=(a,path,body)=>a.call('sprint',{method:'POST',path,body})
  // Only runner B opts into public rematches. Both may review the time.
  await b.call('social.settings',{listed:true,accepts:true,notices:false,city:'',country:''})
  const [event]=await sprint(a,'duels',{host_user_id:a.id,target_distance_m:distance,location:'SRID=4326;POINT(0 10)'})
  await sprint(b,'rpc/join_duel',{p_duel_id:event.id})
  await Promise.all(pages.map(async (page,i)=>{
    await page.goto('/map?distance='+distance)
    const ready=page.getByRole('button',{name:/ICH BIN READY/})
    await ready.waitFor()
    if(uncertain)await page.locator('.race-arcade-help[data-caution]').filter({hasText:'kein Vergleich'}).waitFor()
    if(!i)await page.screenshot({path:join(folder,'lobby.png')})
    await ready.click()
    await page.locator('.race-arcade-countdown').waitFor()
    if(uncertain){
      await page.locator('.race-arcade-caption[data-caution]').filter({hasText:'kein Vergleich'}).waitFor()
      await control(page,'COUNTDOWN ABBRECHEN')
    }
    if(hiddenStart)return
    if(process.env.STREET_QA_GRID==='1'){
      const pair=page.locator('.st-start-pair')
      const rival=i?a.name:b.name
      await pair.locator('bdi').filter({hasText:rival}).waitFor({timeout:2700})
      assert.equal(await pair.locator('bdi').textContent(),rival)
      assert.equal(await pair.locator('.sr-crest').count(),1)
      for(const [width,height] of i?[[568,320],[844,390]]:[[320,504],[390,844]]){
        await page.setViewportSize({width,height})
        await page.screenshot({path:join(folder,'grid-'+width+'.png')})
        await control(page,'COUNTDOWN ABBRECHEN')
        assert.ok(await pair.locator(':scope > b, :scope > i').evaluateAll(elements=>elements.length===2 &&
          elements.every(el=>el.offsetHeight<2*parseFloat(getComputedStyle(el).lineHeight))), 'Du / VS should each fit on one line')
        assert.ok(await pair.evaluate(el=>{
          const box=el.getBoundingClientRect()
          const clock=document.querySelector('.race-arcade-number').getBoundingClientRect()
          return box.top>=0&&box.right<=innerWidth&&box.left>=0&&box.bottom<=innerHeight&&
            (clock.bottom<=box.top||box.right<=clock.left)
        }),'starting grid and clock overlap at '+width)
      }
      await page.setViewportSize({width:390,height:844})
    }
    if(landscape){
      await page.setViewportSize(i?{width:844,height:390}:{width:568,height:320})
      await control(page,'COUNTDOWN ABBRECHEN')
      await page.screenshot({path:join(folder,'clock-wide-'+i+'.jpg')})
    }
    if(!i)await page.screenshot({path:join(folder,'ready.png')})
    if(quietReturn && i===1){
      await quietCountdownReturn(page)
      await page.locator('.race-arcade-number').filter({hasText:/^1$/}).waitFor()
      await page.screenshot({path:join(folder,'resume-countdown.png')})
    }
    else if(stationary && i===1){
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
    if(quietReturn && i===1){
      await page.screenshot({path:join(folder,'resume-live.png')})
      assert.deepEqual(await page.evaluate(()=>window.quietProbe),{hidden:0,watches:[0],singles:[0]},
        'quiet return requires one fresh pre-GO read while the resumed watch is silent')
      assert.equal(await page.getByText(/Kein GPS-Punkt am Start/).count(),0)
    }
    if(stationary){
      // On resume Street can obtain a fresh fix from a new uncached
      // watch before the countdown needs its fallback single request.
      const {singles,watches}=await page.evaluate(()=>({singles:freshRequests,watches:freshWatches}))
      assert.ok(singles<=1&&singles+watches>=1,'a stationary start needs a fresh foreground sample')
    }
    const rate=i?(delayResults?3.8:5):6.5
    for(let n=1;n<=(distance+22)*2/rate;n++){
      await page.waitForTimeout(500)
      await page.evaluate(m=>window.moveMeters=m,n*.5*rate)
      if(n===6){
        if(landscape){
          await control(page,'RENNEN ABBRECHEN')
          await page.getByRole('button',{name:'RENNEN ABBRECHEN',exact:true}).click()
          await control(page,'FÜR BEIDE ABBRECHEN')
          await page.screenshot({path:join(folder,'confirm-'+i+'.jpg')})
          await page.getByRole('button',{name:'WEITERLAUFEN'}).click()
        }
        const metrics=page.locator('.st-sprint-stats dd')
        assert.equal(await metrics.last().innerText(),'—','no IMU samples in the simulator')
        assert.match(await metrics.nth(1).innerText(),/^[1-9]\d?,\d km\/h$/)
        await page.screenshot({path:join(folder,'live-'+i+'.png')})
      }
      if(!await page.locator('.race-arcade-live').count())break
    }
    const report=page.getByRole('button',{name:/DIAGNOSE EXPORTIEREN/})
    await report.waitFor({timeout:18000})
    if(delayResults&&i){
      try{
        const leave=page.getByRole('button',{name:'Zur Karte ohne Bestätigung'})
        await leave.click({timeout:9500}).catch(async error=>{
          await page.screenshot({path:join(folder,'leave-failed.jpg')})
          throw error
        })
        const warning=page.getByRole('alertdialog',{name:'Ohne bestätigte Laufspur schließen'})
        await warning.waitFor()
        await page.screenshot({path:join(folder,'leave.jpg'),quality:90})
        assert.equal(runners[i].audit.saves,0)
        assert.equal(await page.locator('.race-arcade-finish a,.race-arcade-result-versus').count(),0)
        assert.equal(await page.getByText('RESULTS // CLOSED',{exact:true}).count(),0)
        await warning.getByRole('button',{name:'Warten'}).click()
        await leave.waitFor()
      }finally{if(!spaTrace)releaseResults()}
    }
    if(retryTrace&&!i){
      const retry=page.getByRole('button',{name:'Laufspur erneut senden'})
      if(manualRetry){
        await retry.waitFor()
        await page.screenshot({path:join(folder,'retry.jpg'),quality:90})
        await retry.click()
      }
      await page.locator('.st-trace[data-saved=true]').waitFor()
      assert.equal(await retry.count(),0)
      assert.equal(await page.getByText(/^(Sieg!|Niederlage)$/).count(),0)
      await page.screenshot({path:join(folder,'wait.jpg'),quality:92})
      for(const [width,height] of [[320,504],[430,932],[390,844]]){
        await page.setViewportSize({width,height})
        await page.screenshot({path:join(folder,'wait-'+width+'.jpg'),quality:88})
        assert.ok(await page.locator('.st-trace').evaluate(el=>el.getBoundingClientRect().right<=innerWidth))
      }
    }
    const download=page.waitForEvent('download')
    await report.click()
    const file=join(folder,'diagnostic-'+i+'.json')
    await (await download).saveAs(file)
    const diagnostic=JSON.parse(await readFile(file,'utf8'))
    runners[i].audit.gaps=diagnostic.gpsObservationGapCount
    runners[i].audit.recoveries=diagnostic.recoveryEpisodes
    if(spaTrace&&i){
      // The diagnostic belongs to the original measurement and is not
      // restored. Leave while B's first authoritative result is still held.
      const mapUrl=page.url()
      try{
        assert.equal(b.audit.delayed,true)
        assert.equal(b.audit.submits,1)
        assert.equal(b.audit.saves,0)
        assert.ok(!b.audit.ownTimeRead)
        await page.evaluate(()=>{
          window.duelDocument=document
          history.pushState({idx:(history.state?.idx??0)+1,key:'qa-away'},'','/settings')
          dispatchEvent(new PopStateEvent('popstate',{state:history.state}))
        })
        await page.locator('.st-settings').waitFor()
        assert.ok(await page.evaluate(()=>!dispatchEvent(new Event('beforeunload',{cancelable:true}))),
          'unsaved trace must still be protected off the map')
        await page.locator('.race-arcade-finish').waitFor({state:'detached'})
        assert.equal(b.audit.saves,0)
      }finally{releaseResults()}
      await page.goBack()
      await page.waitForURL(mapUrl)
      assert.ok(await page.evaluate(()=>window.duelDocument===document),'the same document must survive the route change')
      await page.locator('.race-arcade-finish').waitFor()
    }
    if(uncertain){
      await page.getByText(/kein vollständiger GPS-Verlauf/).waitFor({timeout:18000})
      await page.getByText(/Die GPS-Position zum Start fehlt/).waitFor()
      assert.equal(await page.getByText(/^(Sieg!|Niederlage)$/).count(),0)
    }else{
      await page.getByText(i?'Niederlage':'Sieg!',{exact:true}).waitFor({timeout:delayResults?35000:18000})
    }
    if(spaTrace)assert.ok(await page.evaluate(()=>dispatchEvent(new Event('beforeunload',{cancelable:true}))),
      'after acknowledgement the unload warning must be removed')
    await page.screenshot({path:join(folder,'result-'+i+'.png')})
  }))
  if(hiddenStart){
    await checkHiddenStart(a,b)
    await sprint(b,'rpc/abort_duel',{p_duel_id:event.id})
    return
  }
  if(!uncertain&&process.env.STREET_QA_FINISH_NAV==='1'){
    for(const [index,runner] of runners.entries()){
      const page=runner.page
      const finish=page.locator('.race-arcade-finish')
      const panel=finish.locator('.st-result')
      const next=panel.getByRole('link',{name:index?'Neues 1v1':'Revanche mit '+b.name+' anfragen'})
      await next.waitFor()
      const back=finish.getByRole('button',{name:'Ergebnis schließen und zur Karte'})
      await panel.getByText((index+1)+'. Platz · 1v1',{exact:true}).waitFor()
      if(index===1)await panel.getByText(distance+' m-Rangliste',{exact:true}).waitFor()
      for(const [width,height] of [[320,504],[375,667],[430,932],[390,844]]){
        await page.setViewportSize({width,height})
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
        await page.screenshot({path:join(folder,'podium-'+index+'-'+width+'.jpg'),quality:91})
        const position=await back.boundingBox()
        assert.ok(position.y>=0&&position.y+position.height<=height&&position.height>=44)
        assert.ok(await back.evaluate(el=>{
          const box=el.getBoundingClientRect()
          return el.contains(document.elementFromPoint(box.x+22,box.y+22))
        }),'back button obscured')
        const bounds=await next.boundingBox()
        assert.ok(bounds.y+bounds.height<=height,'next race out of view')
        assert.ok(await finish.evaluate(el=>el.scrollWidth===el.clientWidth))
      }
      if(index===0){
        await back.click()
        await finish.waitFor({state:'detached',timeout:2500})
      }else{
        await next.click()
        await finish.waitFor({state:'detached',timeout:2500})
        assert.equal(new URL(page.url()).pathname,'/map')
        assert.equal(new URL(page.url()).searchParams.get('distance'),String(distance))
      }
    }
    console.log('PASS next 1v1 from live finish on same map path')
  }
  for(const runner of [a,b]){
    const {runs}=await runner.call('summary',{})
    assert.equal(runs.length,1)
    assert.equal(runs[0].distance,distance)
    assert.equal(runs[0].eligible,uncertain?0:1)
    assert.equal(runs[0].complete,uncertain?0:1)
    if(stationary||quietReturn)assert.equal(runner.audit.prestart,!uncertain,'the measurement must confirm the refreshed start')
  }
  if(quietReturn)console.log('PASS quiet countdown return, fresh one-shot and both verified start anchors')
  if(retryTrace){
    assert.ok(b.audit.timeMs-a.audit.timeMs>=6000,'require a substantial early finish')
    assert.equal(a.audit.receiptLost,!manualRetry)
    assert.deepEqual(writes,['A-time',manualRetry?'A-drop':'A-commit','B-time'],'attach A before B finishes without another time submission')
    assert.equal(a.audit.traceRead,true,'A must recover the lost acknowledgement from its own result')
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
  if(retryTrace){
    assert.equal(a.audit.submits,1)
    assert.equal(a.audit.saves,manualRetry?2:1,'a committed trace must not be sent twice')
    console.log(manualRetry?'PASS early failure and explicit retry, single time submission':'PASS early trace commitment and lost receipt recovered by readback')
  }
  if(spaTrace){
    if(!retryTrace){
      assert.deepEqual(writes,['A-time','B-time'],'B must finish second without duplicate submissions')
      assert.equal(a.audit.saves,1)
    }
    assert.equal(b.audit.submits,1,'returning to the map must not repeat the time submission')
    assert.equal(b.audit.saves,1,'returning to the map must attach B’s trace exactly once')
    assert.equal(b.audit.traceRead,true,'B must see its own saved trace after remount')
    console.log('PASS second finisher returns to the map before first result, one time and one trace submitted')
  }
  assert.deepEqual(errors,[])
  console.log('PASS',distance,uncertain?'m, missing start evidence prevents comparison':'m, two accounts matched through local API, browser ready checks, live movement, opposite results, both traces saved')
}
try{
  await exercise()
} catch(error){
  // Collect each account independently, even if the UI failed before the
  // verdict. Never dump a session, a request body, raw tracks or coordinates.
  for(const [index,{call,audit}] of runners.entries()){
    const summary=await call('summary',{}).then(({runs})=>runs.map(({complete,eligible})=>({complete,eligible})))
      .catch(()=>'unavailable')
    console.error('Runner '+(index?'B':'A'),JSON.stringify({audit,summary}))
  }
  throw error
} finally { releaseResults();await browser.close() }
