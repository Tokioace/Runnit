// Synthetic posts and confirmation, no chats or external accounts.
import assert from 'node:assert/strict'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(7500)
const errors=[],sends=[],prompts=[]
const output=process.env.STREET_QA_OUTPUT
const session={id:'qa',name:'Luca',joined:1}
const friend={id:'peer',name:'ElenaR',joined:1}
const route={id:'route1',ms:621420,distance:2840,mode:'route',eligible:0}
const sprint={id:'sprint1',ms:10740,distance:100,mode:'duel',eligible:1}
const thread={id:'crew',title:'Murr Crew',posts:[sprint,route].map((result,i)=>({
  id:i+1,at:Date.UTC(2026,11,13,16,30+i),author:i?session.id:friend.id,name:i?session.name:friend.name,
  kind:'result',body:{result}
})),owner:'qa',people:[session,friend]}
page.on('pageerror',e=>errors.push(e.message))
page.on('dialog',async dialog=>{prompts.push(dialog.message());await dialog.dismiss()})
try{
  await page.addInitScript(()=>{
    for(const key of ['tour','tip:/rivals'])localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa',key]),'done')
  })
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin!==origin)return r.abort()
    if(url.pathname!=='/api/street')return r.continue()
    const {action,data}=r.request().postDataJSON()
    if(action==='social.send')sends.push(data)
    const result={session,summary:{runs:[{...sprint,complete:true}]},'social.inbox':{rooms:[]},'social.thread':data.room==='other'?{...thread,id:'other',title:'Zweite Crew'}:thread,'social.profile':{recent:[{...route,shareable:true}]}}
    return r.fulfill({json:result[action]??{}})
  })
  await page.goto('/rivals?room=crew')
  const log=page.getByRole('log')
  await log.locator('article').last().waitFor()
  await page.evaluate(()=>document.fonts.ready)
  for(const [width,height] of [[390,844],[320,504],[375,667],[568,320]]){
    await page.setViewportSize({width,height})
    await log.evaluate(el=>{el.scrollTop=el.scrollHeight})
    await page.waitForTimeout(140)
    if(output)await page.screenshot({path:join(output,'results-'+width+'.jpg'),quality:94})
    assert.ok(await log.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  }
  await page.setViewportSize({width:390,height:844})
  await page.getByText('Sprachnachricht, Profil oder Ergebnis').tap()
  // Delay both reads while the user changes tools and then exits the tab.
  const reads=[]
  let resume
  const pause=new Promise(resolve=>{resume=resolve})
  const hold=async r=>{
    const {action}=r.request().postDataJSON()
    if(!['social.profile','summary'].includes(action))return r.fallback()
    reads.push(action)
    await pause
    return r.fallback()
  }
  await page.route('**/api/street',hold)
  await page.getByRole('button',{name:'Letztes Ergebnis'}).evaluate(el=>{
    el.click()
    el.click()
    el.nextElementSibling.click()
  })
  await page.waitForTimeout(100)
  await page.getByRole('button',{name:'Info',exact:true}).evaluate(el=>el.click())
  resume()
  await page.waitForTimeout(320)
  console.log({reads,prompts,sends})
  assert.equal(reads.length,1)
  assert.deepEqual(prompts,[])
  assert.deepEqual(sends,[])
  assert.equal(await page.getByRole('dialog').count(),0)
  await page.unroute('**/api/street',hold)
  await page.getByRole('button',{name:'Chat',exact:true}).click()
  await page.getByText('Sprachnachricht, Profil oder Ergebnis').tap()
  const share=page.getByRole('dialog')
  for(const [label,pattern] of [['Letztes Ergebnis',/10:21,42/],['Sprint-Ghost teilen',/10,74 s/]]){
    await page.getByRole('button',{name:label}).tap()
    await share.getByText(pattern).waitFor()
    assert.match(await share.innerText(),/Murr Crew/)
    assert.match(await share.innerText(),/Standort/)
    for(const [width,height] of [[320,504],[390,844],[568,320]]){
      await page.setViewportSize({width,height})
      await page.waitForTimeout(100)
      if(output)await page.screenshot({path:join(output,(label.startsWith('Sprint')?'ghost':'share')+width+'.jpg'),quality:94})
      assert.ok(await share.evaluate(el=>el.querySelector('.soc-share-body').scrollHeight<=el.querySelector('.soc-share-body').clientHeight+1&&el.scrollWidth<=el.clientWidth+1&&[...el.querySelectorAll('button')].every(b=>{
        const r=b.getBoundingClientRect()
        return r.height>=44&&r.top>=0&&r.bottom<=innerHeight+1
      })))
    }
    await page.setViewportSize({width:390,height:844})
    await share.getByRole('button',{name:'Abbrechen'}).tap()
    await share.waitFor({state:'hidden'})
  }
  await page.getByRole('button',{name:'Letztes Ergebnis'}).tap()
  await share.getByText(/10:21,42/).waitFor()
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
  await share.waitFor({state:'hidden'})
  assert.deepEqual(prompts,[])
  assert.deepEqual(sends,[])
  await page.getByRole('button',{name:'Letztes Ergebnis'}).tap()
  await share.getByText(/10:21,42/).waitFor()
  await share.getByRole('button',{name:'Ergebnis senden'}).evaluate(el=>{el.click();el.click()})
  await page.waitForTimeout(250)
  assert.equal(sends.length,1)
  assert.equal(sends[0].run,route.id)
  assert.equal(sends[0].room,thread.id)
  console.log('PASS cancellation, visibility, two cards, one confirmed send')
  assert.match(await log.innerText(),/10:21,42/)
  assert.match(await log.innerText(),/10,74 s/)
  assert.match(await log.innerText(),/Persönlich/i)
  assert.equal(await log.locator('article').last().locator('.soc-text a').getAttribute('href'),'/community-profile/qa')
  await page.goto('/rivals?room=other')
  await page.getByRole('heading',{name:'Zweite Crew',exact:true}).waitFor()
  await page.getByText('Sprachnachricht, Profil oder Ergebnis').tap()
  let release
  const awaiting=new Promise(resolve=>{release=resolve})
  await page.route('**/api/street',async r=>{
    if(r.request().postDataJSON().action!=='summary')return r.fallback()
    await awaiting
    return r.fallback()
  })
  const pending=page.waitForRequest(r=>r.url().endsWith('/api/street')&&r.postDataJSON().action==='summary')
  await page.getByRole('button',{name:'Sprint-Ghost teilen'}).tap()
  await pending
  await page.goBack()
  release()
  await page.getByRole('heading',{name:thread.title,exact:true}).waitFor()
  await page.waitForTimeout(300)
  assert.equal(await page.getByRole('dialog').count(),0)
  assert.equal(sends.length,1)
  assert.deepEqual(prompts,[])
  assert.deepEqual(errors,[])
  console.log('PASS browser Back during Ghost lookup')
}finally{await browser.close()}
