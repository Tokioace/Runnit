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
    const result={session,'social.inbox':{rooms:[]},'social.thread':thread,'social.profile':{recent:[{...route,shareable:true}]}}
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
  await page.getByRole('button',{name:'Letztes Ergebnis'}).tap()
  await page.waitForFunction(()=>!document.hidden)
  await page.waitForTimeout(300)
  console.log({prompts,sends})
  assert.deepEqual(sends,[])
  assert.match(prompts[0],/10:21,42.*2,84 km/)
  assert.match(await log.innerText(),/10:21,42/)
  assert.match(await log.innerText(),/10,74 s/)
  assert.match(await log.innerText(),/Persönlich/i)
  assert.equal(await log.locator('article').last().locator('.soc-text a').getAttribute('href'),'/community-profile/qa')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
