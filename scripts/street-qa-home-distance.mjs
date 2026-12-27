// Home → history, distance-specific boards and personal DNA. No live accounts.
import assert from 'node:assert/strict'
import {join} from 'node:path'
async function shot(page,name){
  const dir=process.env.STREET_QA_OUTPUT
  if(dir)await page.screenshot({path:join(dir,name+'.jpg'),quality:92})
}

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
async function checkSprintRail(page,meters){
  const rail=page.locator('.sr-rail')
  assert.equal(await rail.getAttribute('data-meters'),String(meters))
  const [fill,flare,transition]=await rail.evaluate(el=>{
    const fill=getComputedStyle(el.querySelector('.sr-rail-fill'))
    const flare=getComputedStyle(el.querySelector('.sr-rail-flare'))
    return [new DOMMatrix(fill.transform).a,new DOMMatrix(flare.transform).e,flare.transitionDuration]
  })
  assert.equal(transition,'0s','Reduced motion must snap directly to the new distance')
  assert.ok(Math.abs(fill*100-meters)<.01 && Math.abs(flare-meters)<.01,'Rail must show selected distance')
}
const layout = page => page.evaluate(async ()=>{
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  const rect = selector => document.querySelector(selector).getBoundingClientRect()
  return [rect('.sr-distances').y,rect('.sr-lights').y,rect('.aero-base').y,
    document.documentElement.scrollHeight,document.documentElement.scrollWidth]
})
async function inspectHome(page,role){
  const issues=[]
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height})
    const [, ,dock,scroll,w]=await layout(page)
    const cut=await page.locator('.sr-panels :is(button,a,select)').evaluateAll((buttons,dock)=>buttons.flatMap(el=>{
      const r=el.getBoundingClientRect()
      const hidden=r.bottom>dock+1||!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      return hidden?[el.className || el.getAttribute('aria-label')||el.textContent]:[]
    }),dock)
    const mode=await page.locator('.sr-event select').evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.height>=44&&[.15,.85].every(pos=>el===document.elementFromPoint(r.x+r.width*pos,r.bottom-7))
    })
    if(!mode)cut.push('Rennmodus')
    if(role==='tight'){
      const fits=await page.locator('.sr-rivals[data-art=record]').evaluate(el=>{
        const badge=el.querySelector('.soc-badge').getBoundingClientRect()
        const name=el.querySelector('strong').getBoundingClientRect()
        const time=el.querySelector('p')
        const text=document.createRange()
        text.selectNodeContents(time)
        const end=text.getBoundingClientRect()
        return name.right<=badge.left+1&&end.right<=badge.left+1&&
          time.clientHeight<parseFloat(getComputedStyle(time).lineHeight)*1.5
      })
      if(!fits)cut.push('Rekord-Alarm')
    }
    if(cut.length||scroll>height+1||w>width)issues.push([role,width,height,scroll-height,cut])
    if(cut.length||width===320||width===390||width===568)await shot(page,role+'-'+width+'-'+height)
  }
  await page.setViewportSize({width:390,height:844})
  assert.deepEqual(issues,[])
}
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
  await shot(guest,'guest')
  await inspectHome(guest,'guest')
  await checkSprintRail(guest,100)
  assert.equal(await guest.locator('.sr-distances [data-finished]').count(),0)
  const panel = await guest.locator('.sr-standings').elementHandle()
  const original = await layout(guest)
  await choose(guest,60)
  await guest.locator('.sr-board-body[aria-busy=true]').waitFor()
  await checkSprintRail(guest,60)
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
  await checkSprintRail(guest,50)
  await verifyLinks(guest,50)
  assert.equal(await guest.locator('.sr-records').getAttribute('href'),'/leaderboard?distance=50&all=1')
  assert.equal(await guest.locator('.sr-standings li').count(),0)
  assert.deepEqual(await layout(guest),original)
  assert.deepEqual(calls,[100,60,60,50])
  assert(await panel.evaluate(el=>el.isConnected))
  await guest.close()

  // The target comes from the current public sprint board, never the
  // runner's private profile or a previous distance. Compare exact ties too.
  let remove=false
  const tight=await home('/',(action,{distance})=>{
    if(action==='session')return {json:{id:'qa',name:'QA'}}
    if(action==='social.inbox')return {json:{rooms:[],invites:[],notices:[{name:"RocketMaximilian",distance:100,ms:10740}]}}
    if(action==='social.profile')return {json:{level:1,xp:0,records:{100:8920},medals:[],dna:{},recent:[]}}
    if(action==='social.board'){
      const ms=distance===100?10860:distance===60?7120:6300
      const mine={id:'qa',name:'QA',ms,rank:distance===100?2:1}
      const lead={id:'light',name:'Light',ms:ms+(distance===100?-1:distance===50?60:0),rank:distance===50?2:1}
      const tail={id:'bolt',name:'Bolt',ms:ms+90,rank:remove?2:3}
      return {json:{mine,similar:tail,scores:remove?[{...mine,rank:1},tail]:[mine,lead,tail].sort((a,b)=>a.ms-b.ms)}}
    }
  })
  await tight.getByRole('button',{name:'Tutorial überspringen'}).tap()
  // Only 100 m is in the personal history, despite a public rank in each event.
  const flag=tight.locator('.sr-distances [data-finished]')
  await flag.waitFor()
  assert.equal(await flag.getAttribute('aria-description'),'Deine Bestzeit: 8,92 s')
  await tight.setViewportSize({width:320,height:504})
  for(const [m,split] of [[50,'0,06 s vorn'],[60,'Gleichauf'],[100,'1 ms bis #1']]){
    await choose(tight,m)
    await ready(tight)
    assert.deepEqual(await flag.allTextContents(),['100 m'])
    assert.equal(await tight.locator('.sr-split').innerText(),split)
  }
  assert.deepEqual(await tight.locator('.sr-standings li strong').allTextContents(),['10,859 s','10,860 s','10,95 s'])
  assert.equal(await tight.locator('.sr-rivals .sr-crest text').textContent(),'RM')
  assert.equal(await tight.locator('.sr-rivals p').innerText(),'100 m · 10,74 s')
  await shot(tight,'close')
  await inspectHome(tight,'tight')
  await tight.locator('.sr-board-title').tap()
  await tight.locator('.soc-pressure').waitFor()
  assert.match(await tight.locator('.soc-duo').innerText(),/Light/)
  await tight.goBack()
  await ready(tight)
  remove=true
  await tight.locator('.sr-board-title').tap()
  await tight.getByText(/Vergleich ist nicht mehr verfügbar/).waitFor()
  assert.equal(await tight.locator('.soc-pressure').count(),0)
  assert.doesNotMatch(await tight.locator('.soc-results').innerText(),/Light/)
  await tight.close()

  // Public snapshot only. The closest overall runner could be slower;
  // the next rank must be the one immediately ahead, including ties.
  let boundary=false
  const chase=await home('/',(action,{distance})=>{
    if(action==='session')return {json:{id:'qa',name:'Avery'}}
    if(action==='social.inbox')return {json:{rooms:[],invites:[]}}
    if(action==='social.profile')return {json:{level:1,xp:0,records:{100:8920},medals:[],dna:{},recent:[]}}
    if(action==='social.board'){
      const gap=distance===100?43:distance===60?0:85
      const start=distance===100?10860:distance===60?7200:6020
      const scores=Array.from({length:98},(_,i)=>({id:'c'+i,name:'Leo'+i,ms:start-1000+i*9,rank:i+1}))
      const target={id:'target',name:'Zoe',ms:start-gap,rank:99}
      const mine={id:'qa',name:'Avery',ms:start,rank:distance===100?100:distance===60?99:boundary?101:128}
      const similar={id:'next',name:'Dax',ms:start+1,rank:101}
      return {json:{mine,similar,scores:[...scores,target,distance===50?{id:'cut',name:'Kim',ms:start-24,rank:100}:mine]}}
    }
  })
  await chase.getByRole('button',{name:'Tutorial überspringen'}).tap()
  await ready(chase)
  await inspectHome(chase,'chase')
  const positions=()=>chase.locator('.sr-place').allTextContents()
  assert.deepEqual(await positions(),['1','99','100'])
  assert.equal(await chase.locator('.sr-split').innerText(),'43 ms bis #99')
  assert.deepEqual(await chase.locator('.sr-standings li strong').allTextContents(),['9,86 s','10,817 s','10,860 s'])
  const baseline=await layout(chase)
  await choose(chase,60)
  await ready(chase)
  assert.deepEqual(await positions(),['1','98','99'])
  assert.equal(await chase.locator('.sr-split').innerText(),'127 ms bis #98')
  assert.deepEqual(await layout(chase),baseline)
  await choose(chase,50)
  await ready(chase)
  assert.deepEqual(await positions(),['1','2','3'])
  assert.equal(await chase.locator('.sr-board-title b').innerText(),'Du #128')
  assert.equal(await chase.locator('.sr-split').count(),0)
  assert.deepEqual(await layout(chase),baseline)
  await choose(chase,100)
  await ready(chase)
  boundary=true
  await choose(chase,50)
  await ready(chase)
  assert.deepEqual(await positions(),['1','100','101'])
  assert.equal(await chase.locator('.sr-split').innerText(),'24 ms bis #100')
  await choose(chase,100)
  await ready(chase)
  await chase.locator('.sr-board-title').tap()
  await chase.locator('.soc-pressure').waitFor()
  assert.match(await chase.locator('.soc-duo').innerText(),/Zoe/)
  assert.deepEqual(await chase.locator('.soc-duo strong').allTextContents(),['10,860 s','10,817 s'])
  await chase.close()

  // A 3.42 km record should never read as hundreds of sprint seconds.
  let readRecord=false
  const trail=await home('/',(action,data)=>{
    if(action==='social.dismiss'){
      assert.equal(data.run,'record')
      readRecord=true
      return {json:{}}
    }
    if(action==='social.inbox'&&readRecord)return {json:{rooms:[],invites:[],events:[],notices:[]}}

    if(action==='session')return {json:{id:'local',name:'Avery'}}
    if(action==='social.profile')return {json:{level:1,xp:0,records:{},medals:[],dna:{},recent:[]}}
    if(action==='social.board')return {json:{scores:[]}}
    if(action==='social.inbox')return {json:{rooms:[],invites:[],events:[],notices:[
      {id:'record',runner:'runner',name:'ElenaR',distance:3420,route:'murr',ms:621040}
    ]}}
  })
  await trail.getByRole('button',{name:'Tutorial überspringen'}).tap()
  await trail.locator('.sr-rivals strong').filter({hasText:'ElenaR'}).waitFor()
  await inspectHome(trail,'trail')
  assert.equal(await trail.locator('.sr-rivals p').innerText(),'3,42 km · 10:21,04')
  await trail.locator('.sr-rivals').tap()
  await trail.getByRole('link',{name:/Streckenrekord/}).waitFor()
  await shot(trail,'notice')
  const record=trail.locator('.soc-target')
  assert.equal(await record.getAttribute('href'),'/routes?id=murr')
  assert.equal(await record.locator('strong').innerText(),'10:21,04')
  for(const [width,height] of [[320,504],[390,844],[568,320]]){
    await trail.setViewportSize({width,height})
    await record.scrollIntoViewIfNeeded()
    assert.ok(await record.evaluate(el=>el.clientHeight>=44&&el.scrollWidth<=el.clientWidth))
    await shot(trail,'notice-'+width)
  }
  await trail.getByRole('button',{name:'Gelesen'}).tap()
  await record.waitFor({state:'detached'})
  assert.ok(readRecord)
  await trail.close()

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
  await shot(runner,'profile')
  await inspectHome(runner,'private')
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
      if(m===100)await shot(demo,width+'-'+height)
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
  assert.equal(await demo.locator('.sr-split').innerText(),'0,12 s bis #1')
  await demo.locator('.sr-board-title').tap()
  await demo.locator('.soc-pressure').waitFor()
  assert.match(await demo.locator('.soc-duo').innerText(),/JonasM/)
  assert.equal(await demo.locator('.soc-pressure strong').innerText(),'0,12 s zurück')
  await demo.goBack()
  await ready(demo)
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
