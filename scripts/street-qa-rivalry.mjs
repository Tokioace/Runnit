/** Loopback only. No account, outgoing message or database write.
 * First exercise the fictional City roster. Then intercept every account request. */
import assert from 'node:assert/strict'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({baseURL:origin,viewport:{width:320,height:568},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(26000)
const calls=[],errors=[]
page.on('pageerror',err=>errors.push(err.message))
await page.addInitScript(()=>{
  // Keep the tally across any accidental full navigation within this tab.
  const record=()=>sessionStorage.setItem('qa:sensor-read','1')
  for(const name of ['getCurrentPosition','watchPosition'])navigator.geolocation[name]=record
  for(const sensor of [window.DeviceMotionEvent,window.DeviceOrientationEvent]){
    if(sensor?.requestPermission)sensor.requestPermission=async()=>{record();return 'denied'}
  }
})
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
  // The closest public time is Elena's. Pick the faster rival first
  // to exercise both directions of the gap.
  assert.equal(await el('.soc-pressure strong').innerText(),'0,06 s vorn')
  await button('Mit JonasM vergleichen').tap()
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
  const profilePath=new URL(page.url()).pathname
  await el('.soc-contact .aero-cta').tap()
  assert.match(await el('.gt-tag').innerText(),/100 m/i)
  const gate=await el('.gt-console').innerText()
  assert.match(gate,/ElenaR/i)
  assert.match(gate,/10,92\s*s/i)
  assert.match(gate,/\b209\s*ms/i)
  await el('.gt-pad').tap()
  await el('.gt[data-step=go] .gt-pad').tap()
  await el('[data-sprint=running]').waitFor()
  assert.match(await el('.demo-label').innerText(),/ELENAR/)
  await button('Zum Ergebnis').tap()
  await el('[data-sprint=finished]').waitFor()
  const board=await el('.demo-board').innerText()
  assert.match(board,/ElenaR/i)
  assert.match(board,/10,920\s*s/i)
  await button('Zum Profil').tap()
  await page.waitForURL(url=>url.pathname===profilePath)
  assert.equal(await el('.soc-profile-head h2').innerText(),'ElenaR')
  assert.equal(await el('.soc-lens [aria-pressed=true]').innerText(),'100 m')
  // Direct ranking entry uses the actual month result, which may be
  // slower than the same fictional athlete's all-time record.
  await page.goto('/city/leaderboard?distance=100')
  await button('Mit MaiS vergleichen').tap()
  await page.locator('.soc-pressure .aero-cta').tap()
  assert.match(await el('.gt-target').innerText(),/MaiS/)
  assert.match(await el('.gt-target').innerText(),/11,35\s*s/)
  assert.match(await el('.gt-target').innerText(),/Monatszeit/)
  await button('Zurück zur Auswahl').tap()
  assert.equal(await button('Mit MaiS vergleichen').getAttribute('aria-pressed'),'true')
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
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('qa:sensor-read')),null)
  // Three digits must never break into two rows. The comparison and list
  // show the same precision, even in a split-screen landscape layout.
  Object.assign(mine,{rank:100})
  Object.assign(similar,{rank:99,ms:10817,name:'JonasMaximilian'})
  fixtures['social.board'].scores=Array.from({length:98},(_,i)=>({
    id:'runner'+i,name:'Leo'+i,ms:9600+i*10,rank:i+1
  })).concat(similar,mine)
  await page.goto('/leaderboard?distance=100&all=1')
  await el('.soc-earned').waitFor({state:'attached'})
  await page.evaluate(()=>document.fonts.ready)
  const times=await el('.soc-duo strong').allTextContents()
  assert.deepEqual(times,['10,860 s','10,817 s'])
  assert.deepEqual(await el('.soc-row .soc-line strong').allTextContents().then(xs=>xs.slice(-2)),[...times].reverse())
  for(const [width,height] of [[320,504],[360,740],[390,844],[430,932],[568,320],[667,375],[844,390]]){
    await page.setViewportSize({width,height})
    const fits=await page.evaluate(()=>{
      const rank=document.querySelector('.soc-earned .soc-rank')
      const range=document.createRange()
      range.selectNodeContents(rank)
      const [left,right]=[...document.querySelectorAll('.soc-duo strong')].map(e=>e.getBoundingClientRect())
      const vs=document.querySelector('.soc-duo > b').getBoundingClientRect()
      const rows=document.querySelector('.soc-results')
      return range.getClientRects().length===1 && rank.scrollWidth<=rank.clientWidth+1 &&
        left.right<vs.left && right.left>vs.right && rows.scrollWidth<=rows.clientWidth+1
    })
    assert(fits,'Rank and comparison at '+width+'×'+height)
  }
  assert.deepEqual(errors,[])
  console.log('City 100 m → ElenaR → named Demo-Ghost → profile. Mock account 50 m → chosen recipient → 1v1 proposal. No sensor reads or send.')
}finally{await browser.close()}
