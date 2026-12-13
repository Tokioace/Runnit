// Isolated local accounts, synthetic map tiles and location. No physical run.
import assert from 'node:assert/strict'
import {randomInt,randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {createDistrict} from './street-qa-district.mjs'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'reservation-'))
const baseline=process.env.STREET_QA_BASELINE==='1'
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const geolocation={latitude:randomInt(1200000,5200000)/100000,longitude:10,accuracy:4}
const district=createDistrict(origin,geolocation)
const issues=[],writes=[]
async function runner(prefix){
  const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,
    geolocation,permissions:['geolocation'],serviceWorkers:'block',timezoneId:'Europe/Berlin'})
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>issues.push(e.message))
  let id='guest'
  const call=async(action,data={})=>{
    const reply=await page.request.post('/api/street',{headers:{'X-Runner':id},data:{action,data}})
    assert.equal(reply.status(),200,action)
    return reply.json()
  }
  id=(await call('register',{name:prefix+randomUUID().slice(0,5),password:randomUUID()})).id
  await page.addInitScript(({id,geolocation})=>{
    // Simulate fresh fixes for the invitation flow. Real browser permission and
    // stale-fix handling are exercised independently by the GPS and host suites.
    const fix=()=>({timestamp:Date.now(),coords:geolocation})
    Object.defineProperty(navigator,'geolocation',{value:{
      watchPosition(cb){return setInterval(()=>cb(fix()),750)},
      clearWatch(timer){clearInterval(timer)},
      getCurrentPosition(cb){setTimeout(()=>cb(fix()),20)}
    }})
    for(const key of ['tour','tip:/rivals','tip:/map'])localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,key]),'done')
  },{id,geolocation})
  await page.route('**/*',r=>{
    const handled=district.handle(r)
    if(handled)return handled
    if(r.request().url().endsWith('/api/street')){
      const {action,data}=r.request().postDataJSON()
      if(action==='sprint'&&data.method==='POST'&&['duels','rpc/street_private_duel'].includes(data.path))writes.push(data.path)
    }
    return r.continue()
  })
  const shot=async key=>{
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(300)
    await page.screenshot({path:join(output,key+'.jpg'),quality:90})
  }
  const nearby=()=>call('sprint',{method:'POST',path:'rpc/get_duels_nearby',body:{lng:10,lat:geolocation.latitude}})
  return {page,id,call,shot,nearby}
}
try{
  const a=await runner('Zak'),b=await runner('Zoe'),third=await runner('Timo')
  const {id:room}=await a.call('social.create',{peer:b.id})
  await b.call('social.accept',{room})
  const {id:post}=await a.call('social.send',{room,nonce:randomUUID(),kind:'plan',distance:60,mode:'duel',times:[Date.now()+420000]})
  const chat='/rivals?room='+room
  const p=a.page
  await p.bringToFront()
  await p.goto(chat)
  await p.locator('.soc-slots button').waitFor()
  if(!baseline)assert.equal(await p.locator('.soc-poll a').count(),0)
  await b.call('social.vote',{room,post,choice:0})
  await p.locator('.soc-poll small').filter({hasText:'Zoe'}).waitFor()
  await a.shot('agreed')
  if(!baseline){
    await p.emulateMedia({reducedMotion:'reduce'})
    await p.goto('/')
    await p.locator('.sr-records').waitFor()
    await p.locator('.sr-rivals[aria-busy=false]').waitFor()
    await a.shot('home')
    const card=p.locator('.sr-rivals')
    assert.match(await card.innerText(),/Privat/i)
    await p.setViewportSize({width:320,height:504})
    await a.shot('home-small')
    assert.ok(await card.locator('p').evaluate(e=>e.scrollWidth<=e.clientWidth+1))
    await p.setViewportSize({width:390,height:844})
    await card.tap()
    assert.equal(new URL(p.url()).searchParams.get('post'),String(post))
    await p.locator('.soc-poll a').waitFor()
    // A cached historical plan has no explicit mode. A private map must
    // never silently turn into the public card even with an accepted vote.
    const legacy=async route=>{
      if(route.request().postDataJSON().action!=='social.thread')return route.fallback()
      const response=await route.fetch()
      const thread=await response.json()
      const item=thread.posts.find(row=>row.id===post)
      if(item)delete item.body.mode
      await route.fulfill({response,json:thread})
    }
    await p.route('**/api/street',legacy)
    await p.reload()
    await p.getByText(/ältere Termin hat keinen Rennmodus/).waitFor()
    assert.equal(await p.locator('.soc-poll a,.soc-slots button:enabled').count(),0)
    await a.shot('legacy')
    await p.unroute('**/api/street',legacy)
    for(const [width,height] of [[320,504],[568,320],[390,615],[390,844]]){
      await p.setViewportSize({width,height})
      await p.reload()
      const action=p.locator('.soc-poll a')
      await action.waitFor()
      await a.shot('link-'+height)
      assert.ok(await action.evaluate(el=>{
        const view=el.closest('.soc-log').getBoundingClientRect(),box=el.getBoundingClientRect()
        return box.bottom<=view.bottom&&box.top>=view.top&&el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
      }),'the linked action must be reachable without scrolling at '+width+'x'+height)
    }
  }
  await p.locator('.soc-poll a').tap()
  await p.locator('.runnit-map').waitFor()
  await p.locator('.aero-dock a[aria-label=Karte]').tap()
  if(!baseline)assert.ok(new URL(p.url()).searchParams.has('private'))
  await p.getByText('GPS ± 4 m',{exact:true}).waitFor()
  await a.shot('map')
  await p.getByRole('button',{name:'Startpunkt wählen'}).tap()
  await p.getByRole('button',{name:/Startpunkt übernehmen/}).tap()
  const modal=p.locator('.runnit-host-setup-panel')
  await modal.waitFor()
  await a.shot('host')
  await p.setViewportSize({width:320,height:504})
  await a.shot('compact')
  if(!baseline){
    assert.equal(await modal.locator('.runnit-host-setup-distances').count(),0)
    assert.equal(await modal.locator('.st-private-sprint strong').innerText(),'60 m')
    assert.match(await modal.innerText(),/Zoe/i)
    for(const [width,height] of [[568,320],[320,504]]){
      await p.setViewportSize({width,height})
      await a.shot('size-'+width)
      assert.ok(await modal.evaluate(el=>el.clientHeight>=el.scrollHeight-1&&el.clientWidth>=el.scrollWidth-1))
    }
  }
  if(process.env.STREET_QA_WITHDRAW==='1'){
    // The guest changes their mind while the host is still choosing the pin.
    await b.call('social.vote',{room,post,choice:-1})
    await modal.locator('.runnit-host-setup-create').tap()
    await modal.getByRole('alert').waitFor()
    for(const [width,height] of [[568,320],[390,615],[320,504]]){
      await p.setViewportSize({width,height})
      await a.shot('declined-'+width)
      const clipped=await modal.evaluate(el=>Math.max(0,el.scrollHeight-el.clientHeight))
      console.log(width,'overflow',clipped)
      assert.ok(clipped<=1)
    }
    const review=modal.locator('.runnit-host-setup-create')
    assert.match(await review.innerText(),/Termin prüfen/i)
    await review.tap()
    await p.locator('.soc-private').getByText(/abgelehnt/).waitFor()
    assert.equal(new URL(p.url()).searchParams.get('post'),String(post))
    assert.equal(await p.locator('.soc-poll a').count(),0)
    assert.deepEqual(writes,['rpc/street_private_duel'])
    for(const runner of [a,b,third])assert.equal((await runner.nearby()).length,0)
    await a.shot('withdrawn')
    assert.ok(await p.locator('.soc-private').evaluate(el=>{
      const view=el.closest('.soc-log').getBoundingClientRect(),box=el.getBoundingClientRect()
      return box.bottom<=view.bottom&&box.top>=view.top
    }),'the reason must be visible after returning to a declined duel')
  }else{
    await modal.locator('.runnit-host-setup-create').tap()
    await p.locator('.st-host-label').waitFor()
    await p.setViewportSize({width:390,height:844})
    await a.shot('waiting')
    const visible=(await third.nearby()).some(row=>row.host_user_id===a.id)
    console.log({writes,visibleToThird:visible})
    assert.equal(visible,baseline)
    assert.deepEqual(writes,baseline?['duels']:['rpc/street_private_duel'])
    if(!baseline){
      // A copy of the URL alone cannot reopen or publish the pin.
      await third.page.goto(p.url())
      await third.page.waitForURL(/\/rivals$/)
      assert.equal(await third.page.locator('.runnit-map').count(),0)
      const [existing]=await b.call('sprint',{method:'POST',path:'duels',body:{
        host_user_id:b.id,location:'POINT(10 '+geolocation.latitude+')',target_distance_m:50}})
      await b.page.bringToFront()
      await b.page.goto(chat)
      await b.page.locator('.soc-poll a').tap()
      await b.page.locator('.runnit-map').waitFor()
      await b.page.getByText('Startpunkt öffentlich',{exact:true}).waitFor()
      await b.shot('conflict')
      assert.equal(await b.page.getByText('Privates Duell',{exact:true}).count(),0)
      await b.call('sprint',{method:'PATCH',path:'duels',search:'?id=eq.'+existing.id,body:{status:'cancelled'}})
      const join=b.page.getByRole('button',{name:/BEITRETEN/i})
      await join.waitFor()
      await b.shot('invite')
      await join.tap()
      for(const page of [a.page,b.page])await page.getByText(/Ich bin ready/i).first().waitFor()
      assert.equal((await b.nearby()).length,0)
      await b.shot('joined')
      await a.shot('matched')
    }
  }
  if(process.env.STREET_QA_WINDOW==='1'){
    // Synthetic inbox only. The Berlin autumn clock change is deliberately
    // ambiguous: two different instants both display as 02:30.
    const page=third.page
    const time=Date.parse('2026-10-25T02:30:00+02:00')
    const startUntil=time+3600000
    const next={id:123,room:'clock-test',title:'ClockTest',time,startUntil,
      voted:true,agreed:true,privateDuel:true,mode:'duel',distance:60}
    await page.route('**/api/street',async r=>{
      if(r.request().postDataJSON().action!=='social.inbox')return r.fallback()
      const response=await r.fetch()
      await r.fulfill({response,json:{...await response.json(),next,events:[next]}})
    })
    await page.bringToFront()
    await page.clock.install({time:new Date(startUntil-60000)})
    await page.goto('/rivals')
    const reminder=page.getByRole('link',{name:/ClockTest/})
    await reminder.waitFor()
    assert.match(await reminder.innerText(),/02:30 (MEZ|GMT\+1)/)
    await page.getByText('Termine',{exact:true}).tap()
    await reminder.waitFor()
    assert.match(await reminder.locator('time strong').innerText(),/02:30\s+(MESZ|GMT\+2)/)
    assert.match(await reminder.innerText(),/Bis 02:30 (MEZ|GMT\+1)/)
    await third.shot('repeat-hour')
    for (const [width,height] of [[568,320],[844,390],[320,504]]){
      await page.setViewportSize({width,height})
      assert.ok(await reminder.evaluate(node=>{
        const r=node.getBoundingClientRect()
        const dock=document.querySelector('.aero-dock')
        return r.bottom<=dock.getBoundingClientRect().top&&r.top>=0&&node.scrollWidth<=node.clientWidth+1&&
          node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }),'first appointment must remain visible and tappable at '+width)
      await third.shot('calendar-'+width)
    }
    await page.context().setOffline(true)
    await page.clock.fastForward(62000)
    await reminder.waitFor({state:'detached'})
    await page.getByText('Inbox',{exact:true}).tap()
    assert.equal(await reminder.count(),0)
    console.log('PASS repeated local hour and offline expiry of private invitation')
  }
  assert.deepEqual(issues,[])
}finally{await browser.close()}
