/** Loopback only. No account, outgoing message or database write.
 * First exercise the real City data. Then intercept every account request. */
import assert from 'node:assert/strict'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({baseURL:origin,viewport:{width:320,height:568},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(26000)
const calls=[],errors=[]
page.on('pageerror',err=>errors.push(err.message))
const mine={id:'qa-luca',name:'QA Luca',ms:10860,rank:2}
const similar={id:'qa-jonas',name:'QA Jonas',ms:10859,rank:1}
const chosen={id:'qa-elena',name:'QA Elena',ms:10920,rank:3}
const fixtures={
  session:mine,
  'social.board':{mine,similar,scores:[similar,mine,chosen],cities:[],teams:[]},
  'social.inbox':{rooms:[],invites:[],settings:{},blocked:[],events:[],notices:[]},
  'social.profile':chosen,
  'social.create':{id:'room'},
  'social.thread':{id:'room',title:chosen.name,pending:false,direct:true,posts:[],people:[]},
  'routes.list':[],
}
await page.route('**/*',r=>{
  const url=new URL(r.request().url())
  if(url.origin!==origin)return r.abort()
  if(!url.pathname.startsWith('/api/'))return r.continue()
  if(url.pathname!=='/api/street'){ errors.push(url.pathname); return r.abort() }
  const body=r.request().postDataJSON()
  calls.push(body)
  return r.fulfill({json:fixtures[body.action]??{}})
})
const el=s=>page.locator(s)
const button=name=>page.getByRole('button',{name,exact:true})
async function aboveDock(selector) {
  const box=await el(selector).boundingBox()
  assert.ok(box.y>=0&&box.y+box.height<=(await el('.aero-base').boundingBox()).y,selector)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
}
try{
  await page.goto('/city/leaderboard?distance=100&all=1')
  assert.equal(await el('.soc-pressure strong').innerText(),'0,12 s zurück')
  await page.evaluate(()=>document.fonts.ready)
  await aboveDock('.soc-pressure a')
  await aboveDock('.soc-row:nth-of-type(3)')
  await button('Mit ElenaR vergleichen').tap()
  assert.equal(await el('.soc-pressure strong').innerText(),'0,06 s vorn')
  await el('.soc-duo a:last-child').tap()
  assert.equal(await el('.soc-profile-head h2').innerText(),'ElenaR')
  assert.equal(await el('.soc-podium strong').innerText(),'#3')
  assert.equal(await el('.soc-lens [aria-pressed=true]').innerText(),'100 m')
  await aboveDock('.soc-contact .aero-cta')
  await el('.soc-contact .aero-cta').tap()
  assert.match(await el('.gt-tag').innerText(),/100 m/i)
  assert.doesNotMatch(await el('.gt').innerText(),/ElenaR/i)
  assert.deepEqual(calls,[])

  await page.addInitScript(()=>{
    for(const key of ['tour','tip:/rivals','tip:/leaderboard'])
      localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa-luca',key]),'done')
  })
  await page.goto('/leaderboard?distance=50')
  assert.equal(await el('.soc-pressure strong').innerText(),'1 ms zurück')
  await button('Mit QA Elena vergleichen').tap()
  await el('.soc-pressure a').tap()
  assert.match(await el('.soc-rivals .soc-line').innerText(),/QA Elena/)
  assert.match(await el('.soc-rivals .soc-line').innerText(),/1v1 · 50 m/)
  assert.equal(calls.find(c=>c.action==='social.create'),undefined)
  await button('Chat anfragen oder öffnen').tap()
  assert.equal(await el('.soc-chat form .soc-tabs [aria-pressed=true]').innerText(),'50 m')
  assert.equal(await page.getByLabel('Modus').inputValue(),'duel')
  assert.deepEqual(calls.find(c=>c.action==='social.profile').data,{id:chosen.id,distance:50})
  assert.deepEqual(calls.find(c=>c.action==='social.create').data,{peer:chosen.id})
  assert.equal(calls.find(c=>c.action==='social.send'),undefined)
  assert.deepEqual(errors,[])
  console.log('City 100 m → ElenaR → anonymous arcade Ghost. Mock account 50 m → chosen recipient → 1v1 proposal. No send.')
}finally{await browser.close()}
