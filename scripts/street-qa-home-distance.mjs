// Home → history, distance-specific boards and personal DNA. No live accounts.
import assert from 'node:assert/strict'

const origin = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173').origin
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/)
const { chromium } = await import(process.env.STREET_QA_PLAYWRIGHT ?? 'playwright')
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const errors = []
const sizes = [[320,504],[568,320],[320,568],[375,667],[375,812],[390,664],[390,844],[393,852],[402,874],[414,896],[430,932],[440,956],
  [667,375],[844,390],[932,430]]
const guestRow = (distance,id,ms) => ({distance,user_id:id,name:id,ms})
const artRequests = []

async function home(path, respond, denyStorage=false) {
  const page = await browser.newPage({baseURL:origin,viewport:{width:390,height:844},
    isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',async route=>{
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    if(path==='/city' && /\/(face-off|bay-crew)\.webp$/.test(url.pathname))artRequests.push(url.pathname)
    if (url.pathname !== '/api/street') return route.continue()
    const {action,data} = route.request().postDataJSON()
    const response = await respond?.(action,data)
    if (!response) {
      errors.push('Unexpected request: '+action+' on '+path)
      return route.abort()
    }
    await route.fulfill(response)
  })
  if(denyStorage)await page.addInitScript(()=>{
    Object.defineProperty(window,'localStorage',{get:()=>{throw new DOMException('Denied','SecurityError')}})
  })
  await page.goto(path)
  if(denyStorage)await page.getByRole('button',{name:'Tutorial überspringen'}).click()
  await ready(page)
  await page.evaluate(()=>document.fonts.ready)
  return page
}
const ready = page => page.locator('.sr-board-body[aria-busy=false]').waitFor()
const choose = (page,m) => page.getByLabel(m+' Meter').click()
const layout = page => page.evaluate(async ()=>{
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  const rect = selector => document.querySelector(selector).getBoundingClientRect()
  return [rect('.sr-distances').y,rect('.sr-lights').y,rect('.aero-base').y,
    document.documentElement.scrollHeight,document.documentElement.scrollWidth]
})
async function verifyLinks(page, m, base='') {
  const href = selector => page.locator(selector).getAttribute('href')
  assert.equal(await href('.sr-board-title'),base+'/leaderboard?distance='+m+'&all=1')
  assert.equal(await href('.sr-lights'),base+'/start?distance='+m)
  assert.match(await page.locator('.sr-board-title').innerText(), new RegExp(m+' m'))
}

try {
  let fail = true
  const calls = []
  const hold = Promise.withResolvers()
  const guest = await home('/',async (action,{distance})=>{
    if (action==='session') return {json:null}
    if (action!=='summary') return
    calls.push(distance)
    if (distance===60 && fail) {
      fail=false
      await hold.promise
      return {status:503,json:{error:'Test outage'}}
    }
    const leaders = distance===50 ? [] :
      [guestRow(distance,'East',7100),guestRow(distance,'West',7100),guestRow(distance,'North',7350)]
    return {json:{leaders}}
  })
  const panel = await guest.locator('.sr-standings').elementHandle()
  const original = await layout(guest)
  await choose(guest,60)
  await guest.locator('.sr-board-body[aria-busy=true]').waitFor()
  await verifyLinks(guest,60)
  assert.equal(await guest.locator('.sr-standings li').count(),0)
  assert.deepEqual(await layout(guest),original)
  hold.resolve()
  const retry=guest.getByRole('button',{name:'Rangliste neu laden'})
  await retry.waitFor()
  assert.deepEqual(await layout(guest),original)
  await retry.click()
  await ready(guest)
  assert.deepEqual(await guest.locator('.sr-place').allTextContents(),['1','1','3'])
  await choose(guest,50)
  await ready(guest)
  await verifyLinks(guest,50)
  assert.equal(await guest.locator('.sr-records').getAttribute('href'),'/leaderboard?distance=50&all=1')
  assert.equal(await guest.locator('.sr-standings li').count(),0)
  assert.deepEqual(await layout(guest),original)
  assert.deepEqual(calls,[100,60,60,50])
  assert(await panel.evaluate(el=>el.isConnected))
  await guest.close()

  let profiles=0
  const runner = await home('/',action=>{
    if (action==='session') return {json:{id:'local',name:'Avery'}}
    if (action==='social.inbox') return {json:{rooms:[],invites:[]}}
    if (action==='social.board') return {json:{scores:[]}}
    if (action==='social.profile') {
      profiles++
      return {json:{level:1,xp:0,records:{60:7230},distance:100,medals:[],
        dna:{speed:10,wins:0,duels:0},speeds:{50:null,60:8,100:10},
        recent:[{distance:50,ms:6000,mode:'route',routeId:'course'},{distance:60,ms:7230,mode:'solo'}]}}
    }
    if (action==='summary') return {json:{runs:[]}}
  })
  await runner.getByRole('button',{name:'Tutorial überspringen'}).click()
  await runner.locator('.sr-dna strong').filter({hasText:'36,0 km/h'}).waitFor()
  const personalLayout=await layout(runner)
  await choose(runner,60)
  await ready(runner)
  assert.deepEqual(await layout(runner),personalLayout)
  assert.equal(await runner.locator('.sr-dna strong').innerText(),'28,8 km/h')
  assert.equal(await runner.locator('.sr-records strong').innerText(),'7,23 s')
  await choose(runner,50)
  await ready(runner)
  assert.deepEqual(await layout(runner),personalLayout)
  assert.equal(await runner.locator('.sr-dna strong').innerText(),'Ansehen')
  assert.equal(profiles,1)
  await runner.locator('.sr-records').click()
  await runner.waitForURL('/stats?distance=50')
  await runner.locator('.st-history-head a[aria-label=Home]').waitFor()
  await runner.close()

  const noStorage=await home('/coach',action=>{
    if(action==='session')return {json:{id:'local',name:'Avery'}}
    if(action==='social.inbox')return {json:{rooms:[],invites:[]}}
    if(action==='social.board')return {json:{scores:[]}}
    if(action==='social.profile')return {json:{level:1,xp:0,records:{},medals:[],dna:{},recent:[]}}
  },true)
  await noStorage.waitForURL(origin+'/')
  assert.equal(await noStorage.getByRole('dialog',{name:'Tutorial'}).count(),0)
  await noStorage.close()

  const demo = await home('/city')
  await demo.locator('.sr-rivals[data-art=crew]').waitFor()
  assert.equal(await demo.locator('.sr-rivals').getAttribute('href'),'/city/rivals?room=sunset')
  for (const [width,height] of sizes) {
    await demo.setViewportSize({width,height})
    const initial=await layout(demo)
    assert.equal(initial.at(-1),width)
    for (const m of [50,60,100]) {
      await choose(demo,m)
      await ready(demo)
      await verifyLinks(demo,m,'/city')
      assert.equal(await demo.locator('.sr-records').getAttribute('href'),'/city/stats?distance='+m)
      assert.equal(await demo.locator('.sr-dna p span').innerText(),m+' m')
      assert.deepEqual(await layout(demo),initial,'Distance layout at '+width+'×'+height+' on '+m+' m')
      const covered=await demo.evaluate(()=>{
        const top=document.querySelector('.aero-base').getBoundingClientRect().top
        return [...document.querySelectorAll('.sr-panels :is(button,a,select)')].filter(el=>{
          const r=el.getBoundingClientRect()
          return r.bottom>top || !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        }).map(el=>el.className || el.getAttribute('aria-label'))
      })
      assert.deepEqual(covered,[], 'Home targets under the dock or another control at '+width+'×'+height+' on '+m+' m')
    }
  }
  await choose(demo,60)
  assert.deepEqual(artRequests,['/street/bay-crew.webp'],'only the selected crew image should load on the demo home')
  await demo.locator('.sr-records').click()
  await demo.waitForURL('/city/stats?distance=60')
  await demo.locator('.st-filters [aria-pressed=true]').filter({hasText:'60 m'}).waitFor()
  await demo.locator('.st-history-head a[aria-label=Home]').click()
  assert.equal(await demo.getByLabel('60 Meter').getAttribute('aria-pressed'),'true')
  assert.deepEqual(errors,[])
  console.log('PASS guest loading, ties, retry and empty states, runner DNA, history, demo and stable selection on '+sizes.length+' layouts')
} finally { await browser.close() }
