// node scripts/qa-legacy-sprint.mjs DIST OUT
// Regular account entry, synthetic 60 m training on a 50/75/100 server.
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
import { decodeGhost, ghostKey } from '../src/lib/sprintGhost.ts'
import { trainingTime } from '../src/lib/raceTimeDisplay.ts'

const { chromium }=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const [dist,output]=process.argv.slice(2)
assert.ok(dist&&output,'Expected legacy build and screenshot directory')
await mkdir(output,{recursive:true})
const root=resolve(dist)
const origin='http://127.0.0.1:4173'
const backend='https://runnit-preview.invalid'
const id='10000000-0000-4000-8000-000000000001'
const session_id='20000000-0000-4000-8000-000000000001'
const token=Buffer.from(JSON.stringify({sub:id,session_id})).toString('base64url')
const owner={
  access_token:'header.'+token+'.sig',refresh_token:'fixture-1',expires_at:Math.floor(Date.now()/1000)+3600,
  user:{id,user_metadata:{display_name:'AeroPilot'},app_metadata:{provider:'email'},aud:'authenticated'}
}
const key=ghostKey(id,60,'account')
const sizes=[{width:320,height:568},{width:390,height:844}]
const errors=[]
const capability='runnit/sprint-60-v1'
let upgraded=false,checks=0,boards=0,heldCapability
const menu=mode=>origin+'/races?distance=60&mode='+mode
const solo='/ghost-run?mode=solo&distance=60'

let checkingPodium=false
async function intercept(route){
  const req=route.request(),url=new URL(req.url()),path=url.pathname
  if(url.origin===origin&&req.method()==='GET'&&!path.startsWith('/api/')){
    const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
    if(file.startsWith(root+sep)&&statSync(file,{throwIfNoEntry:false})?.isFile())
      return route.fulfill({path:file})
  }
  if(url.origin===backend&&req.headers().apikey==='preview-not-a-real-key'&&
      req.headers().authorization==='Bearer '+owner.access_token){
    // Only allow the read-only probe, inbox and explicitly enabled board.
    // Race and training writes must still fail the entire rehearsal.
    if(req.method()==='POST' && req.headers()['x-client-info']===capability && !url.search){
      if(path==='/rest/v1/rpc/runnit_sprint_capability' && req.postData()==='{}'){
        checks++
        if(heldCapability)await heldCapability
        return upgraded ? route.fulfill({json:capability}) :
          route.fulfill({status:404,json:{code:'PGRST202',message:'Function not found'}})
      }
      if(!upgraded && path==='/rest/v1/rpc/list_beta_runnit_records'){
        const body=req.postDataJSON()
        if(checkingPodium && [50,100].includes(body.p_distance_m) && body.p_metric==='times' &&
            Object.keys(body).length===3 && body.p_limit===({'/home':4,'/leaderboard':100})[new URL(req.frame().url()).pathname]){
          const times=body.p_distance_m===50?[7100,7200,7300,7300]:[14300,14300,14300,14300]
          return route.fulfill({json:times.map((metric_value,i)=>({
            rank_position:i+1,user_id:i===3?id:'10000000-0000-4000-8000-00000000000'+(i+2),
            username:['Aero','Neo','Flash','AeroPilot'][i],metric_value,races_count:100-i,wins_count:1
          }))})
        }
        if([50,100].includes(body.p_distance_m) && body.p_limit===100 && body.p_metric==='times' && Object.keys(body).length===3){
          // 951 uses totals across all distances to split equal times. Only
          // sprint times may survive in the UI, down to a single millisecond.
          const ms=body.p_distance_m===50?7110:14300
          return route.fulfill({json:['NeonRush','AeroLine','PacePilot'].map((username,i)=>({
            rank_position:i+1,user_id:'10000000-0000-4000-8000-00000000000'+(i+2),username,
            metric_value:ms+Number(i===2),races_count:i===0?77:2,wins_count:i===0?71:1
          }))})
        }
      }
      if(upgraded && path==='/rest/v1/rpc/list_beta_runnit_records'){
        const body=req.postDataJSON()
        if(body.p_distance_m===60 && body.p_limit===100 && body.p_metric==='times' && Object.keys(body).length===3){
          boards++
          return route.fulfill({json:[]})
        }
      }
    }
    if(isInboxRPC(path))return unavailableInbox(route,owner,'summary',errors)
    if(req.method()==='GET'){
      if(path==='/auth/v1/user')return route.fulfill({json:owner.user})
      if(path==='/rest/v1/users')return route.fulfill({json:[{id,leaderboard_opt_in:checkingPodium}]})
      if(path==='/rest/v1/duels'&&url.searchParams.get('or')?.includes(id))return route.fulfill({json:[]})
      if(['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path)&&
        url.searchParams.get('user_id')==='eq.'+id)return route.fulfill({json:[]})
    }
  }
  errors.push(req.method()+' '+url.origin+path)
  return route.abort()
}

// Use the browser clock and the app's own countdown and GPS filters.
function syntheticGPS(){
  window.gpsRequests=0
  window.watches=new Set()
  let start
  function fix(){
    const now=performance.now()
    if(document.querySelector('[data-sprint=running]'))start??=now
    const t=start===undefined?0:(now-start)/1000
    const m=9.5*(t-1.5*(1-Math.exp(-t/1.5)))
    return {timestamp:Date.now(),coords:{latitude:10+m/111195,longitude:0,accuracy:3,
      altitude:null,altitudeAccuracy:null,heading:null,speed:null}}
  }
  Object.defineProperty(navigator,'geolocation',{value:{
    getCurrentPosition(cb){window.gpsRequests++;setTimeout(()=>cb(fix()),0)},
    watchPosition(cb){
      window.gpsRequests++
      const handle=setInterval(()=>cb(fix()),500)
      window.watches.add(handle)
      return handle
    },
    clearWatch(handle){window.watches.delete(handle);clearInterval(handle)}
  }})
}

async function capture(page,scene,focus){
  await page.evaluate(async()=>{
    scrollTo(0,0)
    await document.fonts.ready
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
  })
  if(focus)assert.ok(await focus.evaluate(el=>{
    el.scrollIntoView({block:'center',behavior:'instant'})
    const r=el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
  }),scene+' obscured at '+page.viewportSize().width)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),scene+' overflow')
  await page.screenshot({path:resolve(output,scene+'-'+page.viewportSize().width+'.png'),animations:'disabled'})
  assert.deepEqual(errors,[])
}

// Check the whole location disclosure and both edges of the control
// without scrolling. The dock used to cover the last line on short phones.
async function checkLocation(page,scene){
  const fit=await page.locator('.sr-loc').evaluate(section=>{
    const notice=section.querySelector(':scope > p')
    const button=section.querySelector(':scope > button')
    const dock=document.querySelector('.aero-base').getBoundingClientRect().top
    return [notice,button].every(el=>{
      const r=el.getBoundingClientRect()
      return r.height>0&&r.top>=0&&r.bottom<=dock-2&&
        [r.top+3,r.bottom-3].every(y=>el.contains(document.elementFromPoint(r.left+r.width/2,y)))
    })&&button.getBoundingClientRect().height>=44&&button.innerText.trim()==='Laufbahn suchen'&&notice.innerText.includes('OSM Overpass')
  })
  assert.ok(fit,scene+' location disclosure or action hidden at '+page.viewportSize().width)
}

async function selectDistance(group,meters){
  const name=new RegExp('^'+meters+'\\s*m$','i')
  const choice=group.getByRole('button',{name})
  await choice.tap()
  // Router transitions can commit after the touch event has returned.
  // Wait for this specific distance, never re-tap or accept the old toggle.
  await group.getByRole('button',{name,pressed:true}).waitFor()
  assert.equal(await choice.getAttribute('aria-pressed'),'true')
}

async function inspectMenu(page,mode){
  console.log('Legacy training menu',mode)
  await page.goto(menu(mode))
  const picker=page.getByRole('group',{name:'Sprintdistanz',exact:true})
  const action=page.locator('.sr-race-setup > .aero-cta')
  const hint=page.locator('#sr-local-sprint')
  await page.locator('.sr-race-hero[data-mode='+mode+']').waitFor()
  for(const size of sizes){
    await page.setViewportSize(size)
    await hint.waitFor()
    assert.equal(await picker.locator('[aria-pressed=true]').textContent(),'60 m')
    assert.equal(await page.locator('.sr-races a[href="/map?distance=60"]').count(),0)
    if(mode==='live'){
      assert.equal(await hint.textContent(),'Der Server hat das 60-m-Duell noch nicht bestätigt.')
      assert.equal(await page.locator('.run-tip[data-view="/races"]').count(),0)
      assert.equal(await action.getAttribute('type'),'button')
      assert.equal(await action.getAttribute('aria-describedby'),'sr-local-sprint')
      assert.match(await action.textContent(),/Serverstatus prüfen/i)
    }else{
      assert.match(await hint.textContent(),/ohne Kontoeintrag.*auf diesem Gerät/)
      if(mode==='ghost')assert.match(await hint.textContent(),/Wähle beim Solo/)
      assert.equal(await action.getAttribute('href'),solo)
      assert.equal(await action.getAttribute('aria-describedby'),'sr-local-sprint')
    }
    assert.deepEqual(await picker.getByRole('button').allTextContents(),['50 m','60 m','100 m'])
    const location=page.locator('.sr-loc')
    assert.match(await location.innerText(),/20\s*m Auslauf/i)
    const notice=await location.locator(':scope > button').evaluate(el=>
      document.getElementById(el.getAttribute('aria-describedby'))?.textContent)
    assert.match(notice,/60 m \+ 20 m Auslauf.*OSM Overpass/)
    await capture(page,'menu-'+mode)
    assert.match(await page.locator('.sr-race-setup>p:last-child').textContent(),/80 m freie Bahn/)
    await checkLocation(page,'menu-'+mode)
    for(const meters of [50,100]){
      await selectDistance(picker,meters)
      assert.ok((await location.locator(':scope > p').textContent()).startsWith(meters+' m + 20 m Auslauf.'))
      assert.ok((await page.locator('.sr-race-setup>p:last-child').textContent()).includes((meters+20)+' m freie Bahn'))
      assert.equal(await hint.count(),0)
      assert.equal(await action.getAttribute('href'),(mode==='live'?'/map?distance=':'/ghost-run?mode=solo&distance=')+meters)
    }
    await selectDistance(picker,60)
    await hint.waitFor()
    assert.equal(await action.count(),1)
  }
  assert.equal(await page.evaluate(()=>window.gpsRequests),0)
  if(mode==='live')await inspectDuelRetry(page,picker,action,hint)
}

async function inspectDuelRetry(page,picker,action,hint){
  const before=checks
  const endpoint=backend+'/rest/v1/rpc/runnit_sprint_capability'
  const routes=page.locator('.sr-races a[href="/map?distance=60"]')
  const documentBefore=await page.evaluateHandle(()=>document)
  const failed=hint.filter({hasText:'Noch keine Freigabe'})
  try{
    await action.tap()
    await failed.waitFor()
    assert.equal(checks,before+1)
    assert.equal(await routes.count(),0)
    for(const size of [...sizes,{width:440,height:956}]){
      await page.setViewportSize(size)
      await capture(page,'menu-unconfirmed')
      await checkLocation(page,'menu-unconfirmed')
      assert.ok(await action.evaluate(reachable),'60 m retry must fit at '+size.width)
    }
    // A positive response for a selection we left must not change this document.
    upgraded=true
    for(const leave of [true,false]){
      const hold=Promise.withResolvers()
      heldCapability=hold.promise
      try{
        await Promise.all([page.waitForRequest(endpoint),action.tap()])
        await page.locator('.sr-race-setup button[aria-busy=true]').waitFor()
        assert.ok(await action.isDisabled())
        assert.equal(await routes.count(),0)
        if(leave)await selectDistance(picker,50)
        else await capture(page,'menu-checking')
      }finally{
        heldCapability=undefined
        hold.resolve()
      }
      if(leave){
        await selectDistance(picker,60)
        await hint.waitFor()
        assert.equal(await routes.count(),0)
        assert.equal(checks,before+2)
      }
    }
    await page.getByRole('link',{name:'Zur Duellkarte',exact:true}).waitFor()
    assert.equal(await action.getAttribute('href'),'/map?distance=60')
    assert.equal(await hint.count(),0)
    assert.equal(checks,before+3)
    assert.equal(boards,0)
    assert.equal(await page.evaluate(()=>window.gpsRequests),0)
    assert.ok(await documentBefore.evaluate(previous=>previous===document))
    assert.equal(page.url(),menu('live'))
    for(const size of sizes){
      await page.setViewportSize(size)
      await capture(page,'menu-confirmed')
      assert.ok(await action.evaluate(reachable),'60 m map link must fit at '+size.width)
    }
  }finally{
    await documentBefore.dispose()
    upgraded=false
  }
}

// Public standings and a device-only ghost are not personal account records.
async function checkHomeHistory(page,distance){
  const tile=page.locator('.sr-records')
  assert.equal(await tile.getAttribute('href'),'/stats?distance='+distance)
  assert.equal(await tile.locator('h2').textContent(),'Deine Läufe')
  assert.equal(await tile.locator('strong[data-record="false"]').textContent(),distance+' m')
  assert.equal(await tile.locator('p').textContent(),'Zum Verlauf')
  assert.ok(await tile.evaluate(reachable),'History obscured at '+page.viewportSize().width)
  assert.ok(await tile.locator('h2,strong,p').evaluateAll(labels=>labels.every(el=>
    el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().height<parseFloat(getComputedStyle(el).fontSize)*1.8
  )),'History label clipped or wrapped at '+page.viewportSize().width)
}

async function inspectSharedPodium(page){
  checkingPodium=true
  for(const distance of [50,100]){
    await page.goto(origin+'/home?distance='+distance+'&mode=solo')
    const board=page.locator('.sr-standings')
    const tie=board.locator('.sr-shared-time')
    await tie.waitFor()
    assert.equal(await tie.getAttribute('href'),'/leaderboard?tab=records&distance='+distance)
    assert.equal(await tie.locator('strong').textContent(),distance===50?'7,30 s':'14,30 s')
    assert.equal(await board.locator('li').count(),distance===50?3:1)
    assert.equal(await board.locator('.sr-me,.sr-split').count(),0)
    assert.doesNotMatch(await board.innerText(),/Flash|AeroPilot|75\s*m/i)
    for(const size of sizes){
      await page.setViewportSize(size)
      await capture(page,'home-tie-'+distance,tie)
      await checkHomeHistory(page,distance)
      assert.ok(await tie.locator('b').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Tie label clipped')
      if(distance===100 && size.width===320)assert.ok(await tie.evaluate(link=>{
        const label=link.querySelector('b').getBoundingClientRect()
        const time=link.querySelector('strong').getBoundingClientRect()
        const row=link.getBoundingClientRect()
        return row.height>=44 && label.right<time.left && time.right<=row.right &&
          time.top<label.bottom && time.bottom>label.top && time.height>label.height
      }),'Single tied time must be prominent beside the label on a compact phone')
    }
    assert.equal(await page.evaluate(()=>window.gpsRequests),0)
    await tie.click()
    const results=page.locator('.account-rankings')
    await results.locator('.soc-row').nth(3).waitFor()
    assert.equal(await results.locator('.soc-line[data-rank="tie"]').count(),distance===50?2:4)
    const comparison=results.getByRole('region',{name:'Direkter Zeitvergleich'})
    assert.equal(await comparison.count(),0)
    const rival=distance===100?'Neo':'Flash'
    await results.getByRole('button',{name:'Mit '+rival+' vergleichen',exact:true}).click()
    await comparison.waitFor()
    assert.match(await comparison.innerText(),new RegExp(rival,'i'))
    assert.equal(await page.evaluate(()=>window.gpsRequests),0)
  }
  checkingPodium=false
  console.log('Home groups ties across the podium cutoff without selecting a runner by past race totals')
}

async function inspectRetiredLinks(page){
  const saved='distance=60&mode=ghost'
  await page.goto(origin+'/home?'+saved)
  await page.waitForFunction(value=>sessionStorage.getItem('runnit.home.sprint')===value,saved)
  for(const [path,query] of [['/home','distance=75'],['/coach','distance=50&distance=75']]){
    await page.goto(origin+path+'?'+query+'&mode=live&start=1')
    await page.waitForURL(origin+path)
    const sprint=page.locator('.sr-sprint')
    await sprint.waitFor()
    assert.deepEqual(await sprint.locator('.sr-distances button').evaluateAll(buttons=>
      buttons.map(button=>[button.getAttribute('aria-label'),button.getAttribute('aria-pressed')])),
      [['50 Meter','false'],['60 Meter','true'],['100 Meter','false']])
    assert.equal(await sprint.getByLabel('Rennmodus').inputValue(),'ghost')
    assert.equal(await sprint.locator('a.aero-cta').getAttribute('href'),'/races?'+saved)
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('runnit.home.sprint')),saved)
  }
  console.log('Old Home and coach links preserved the selected 60 m Ghost')
}

async function inspectTrainingBoard(page,withGhost){
  console.log('Legacy training board',withGhost?'stored':'empty')
  await page.goto(origin+'/home?distance=60&mode=solo')
  const board=page.locator('[data-local-board]')
  await board.waitFor()
  const choice=board.locator('.sr-best-local')
  assert.equal(await board.locator('.sr-local-duel').getAttribute('href'),'/leaderboard?distance=60')
  const mode=withGhost?'ghost':'solo'
  assert.equal(await choice.getAttribute('href'),'/races?distance=60&mode='+mode)
  if(withGhost){
    const trace=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)
    assert.equal(await choice.locator('strong').textContent(),trainingTime(trace.timeMs))
  }else{
    assert.match(await choice.textContent(),/ohne Kontoeintrag/)
  }
  for(const size of sizes){
    await page.setViewportSize(size)
    await capture(page,withGhost?'home-ghost':'home')
    await checkHomeHistory(page,60)
    const issues=await board.locator('a').evaluateAll(links=>links.flatMap(link=>{
      const r=link.getBoundingClientRect()
      const dock=document.querySelector('.aero-dock').getBoundingClientRect()
      return r.height>=43.9 && r.width>=43.9 && r.bottom<=dock.top+1 &&
        link.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))?[]:
        [[link.className,r.width,r.height,r.bottom,dock.top]]
    }))
    assert.deepEqual(issues,[],'Home controls '+size.width+' '+JSON.stringify(issues))
  }
  const before=checks
  await page.goto(origin+'/leaderboard?distance=60')
  const panel=page.locator('.ranking-sprint')
  const status=panel.getByRole('status')
  const retry=panel.getByRole('button',{name:'Server erneut prüfen',exact:true})
  await retry.waitFor()
  assert.equal(checks,before+1)
  assert.equal(await status.getAttribute('aria-atomic'),'true')
  assert.equal(await retry.getAttribute('aria-describedby'),await status.getAttribute('id'))
  assert.equal((await status.innerText()).replace(/\s+/g,' '),
    'Der Server hat 1v1 und Rangliste für 60 m noch nicht bestätigt.')
  assert.equal(await page.locator('.account-rankings a[href^="/map"]').count(),0)
  const more=page.locator('.ranking-more summary')
  await more.click()
  const tools=page.locator('.ranking-more[open] .ranking-tools')
  assert.equal(await tools.getByRole('link').count(),4)
  for(const target of ['solo','ghost']){
    assert.ok(await tools.locator('a[href="/races?mode='+target+'&distance=60"]').evaluate(reachable))
  }
  await more.click()
  for(const size of sizes){
    await page.setViewportSize(size)
    for(const large of withGhost?[false,true]:[false]){
      const previous=await page.evaluate(enlarge=>{
        const style=document.documentElement.style
        const original=style.fontSize
        if(enlarge)style.fontSize='125%'
        return original
      },large)
      try{
        const scene=large?'rankings-125':'rankings'
        await capture(page,scene)
        assert.ok(await status.evaluate(el=>{
          const actions=el.nextElementSibling.getBoundingClientRect()
          return el.scrollWidth<=el.clientWidth+1 && actions.top>=el.getBoundingClientRect().bottom+8
        }),scene+' explanation overlaps the retry button at '+size.width)
        if(large)await retry.scrollIntoViewIfNeeded()
        assert.ok(await retry.evaluate(reachable),scene+' retry button must fit at '+size.width)
      }finally{
        if(large)await page.evaluate(value=>{document.documentElement.style.fontSize=value},previous)
      }
    }
  }
  assert.equal(boards,0)
  if(withGhost)await inspectUpgrade(page,retry)
  await page.goto(origin+'/leaderboard?view=records&distance=60')
  await page.getByRole('link',{name:'Zum 60-m-Training'}).waitFor()
  const contract=page.getByRole('link',{name:'60 m · Serverstatus',exact:true})
  assert.equal(await contract.getAttribute('href'),'/leaderboard?distance=60')
  await capture(page,'records')
  // An old server can still rank 50 and 100 m times but its cross-distance
  // totals are unusable. The request allowlist rejects any aggregate call.
  assert.equal(await page.locator('.record-picker').count(),0)
  await page.getByRole('tab',{name:'Bilanz',exact:true}).click()
  await page.locator('.record-personal[aria-label="Deine Wettkampfbilanz"]').waitFor()
  assert.equal(await page.locator('.record-board').count(),0)
  await page.getByRole('tab',{name:'Rekorde',exact:true}).click()
  const selectRecordDistance=async distance=>{
    await page.locator('.record-filter').click()
    const dialog=page.locator('dialog.record-options[open]')
    await dialog.getByRole('group',{name:'Renndistanz'}).getByRole('button',{name:distance+' m',exact:true}).click()
    await dialog.getByRole('button',{name:'Ergebnisse anzeigen'}).click()
    await dialog.waitFor({state:'hidden'})
  }
  for(const distance of [50,100]){
    await selectRecordDistance(distance)
    const result=page.locator('.record-board').filter({hasText:'Bestzeiten · '+distance+' m'}).locator('.soc-row')
    await checkTiedTimes(page,result,!withGhost && distance===50?'records-tied':null)
    assert.deepEqual(await result.locator('.soc-grow small').allTextContents(),['Zeitgleich','Zeitgleich','Bestzeit'])
  }
  await selectRecordDistance(60)
  await contract.waitFor()
  await contract.tap()
  await retry.waitFor()
  assert.equal(await page.locator('.account-rankings a[href^="/map"]').count(),0)
  if(!withGhost){
    await page.goto(origin+'/leaderboard?distance=50')
    await checkTiedTimes(page,page.locator('.account-rankings .soc-row'),'rankings-tied')
    await page.goto(origin+'/leaderboard?distance=60')
    await retry.waitFor()
  }
}

async function checkTiedTimes(page,rows,scene){
  if(!scene)return checkTieLabels(rows)
  const previous=page.viewportSize()
  try{
    for(const size of sizes){
      await page.setViewportSize(size)
      await checkTieLabels(rows)
      await capture(page,scene)
    }
  }finally{await page.setViewportSize(previous)}
}

async function checkTieLabels(rows){
  await rows.nth(2).waitFor()
  assert.deepEqual(await rows.locator('.soc-rank').allTextContents(),['=','=','3'])
  assert.equal(await rows.locator('.soc-line[data-rank="tie"] .soc-rank[aria-label="Zeitgleich"]').count(),2)
  assert.equal(await rows.locator('.soc-rank svg').count(),0)
  const labels=rows.locator('.soc-line[data-rank="tie"] .soc-grow small')
  assert.deepEqual(await labels.allTextContents(),['Zeitgleich','Zeitgleich'])
  await labels.first().evaluate(()=>document.fonts.ready.then(()=>true))
  const fits=await labels.evaluateAll(items=>{
    const root=document.documentElement.style
    const saved=root.fontSize
    try{
      return [saved,'125%'].every(size=>{
        root.fontSize=size
        return items.every(el=>el.clientHeight>0 && el.scrollWidth<=el.clientWidth+1 &&
          el.getBoundingClientRect().right<=el.closest('.soc-line').querySelector('strong').getBoundingClientRect().left+1)
      })
    }finally{root.fontSize=saved}
  })
  assert.ok(fits,'The tie label must leave both sprint times clear')

  assert.doesNotMatch((await rows.allInnerTexts()).join(' '),/(77|71) (Siege|Duelle)/)
}

function reachable(el){
  const r=el.getBoundingClientRect()
  const dock=document.querySelector('.aero-dock').getBoundingClientRect()
  return r.width>=44 && r.height>=44 && el.scrollWidth<=el.clientWidth+1 &&
    r.top>=0 && r.bottom<=dock.top+1 &&
    el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
}

async function inspectUpgrade(page,retry){
  const before=checks
  const original=await page.evaluate(k=>{
    window.sprintDocument=true
    return localStorage.getItem(k)
  },key)
  const status=page.locator('#ranking-sprint-status')
  const context=page.context()
  // A reconnect must recover in place, even when the user was reading
  // the standings before the connection went down.
  await context.setOffline(true)
  await status.filter({hasText:'Du bist offline'}).waitFor()
  await capture(page,'rankings-offline')
  await retry.tap()
  assert.equal(checks,before)
  await context.setOffline(false)
  await status.filter({hasText:'Noch keine Bestätigung'}).waitFor()
  assert.equal(checks,before+1)
  assert.equal(boards,0)
  assert.equal(await page.locator('.account-rankings a[href^="/map"]').count(),0)
  const endpoint=backend+'/rest/v1/rpc/runnit_sprint_capability'
  // A cached document may appear visible and receive online before pageshow.
  // Only the actual return may retry the read, even without a visibility event.
  await page.evaluate(()=>{
    window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
    window.dispatchEvent(new Event('online'))
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await status.filter({hasText:'Der Server hat'}).waitFor({state:'attached'})
  assert.equal(checks,before+1)
  await Promise.all([page.waitForRequest(endpoint),page.evaluate(()=>{
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
  })])
  await status.filter({hasText:'Noch keine Bestätigung'}).waitFor()
  assert.equal(checks,before+2)
  assert.equal(boards,0)
  assert.equal(await page.locator('.account-rankings a[href^="/map"]').count(),0)
  const held=Promise.withResolvers()
  // Delay the validated response in its sole route handler. A page
  // fallback racing unroute can otherwise complete the request twice.
  try{
    upgraded=true
    heldCapability=held.promise
    try{
      await Promise.all([page.waitForRequest(endpoint),retry.tap()])
      const busy=page.locator('.ranking-sprint button[aria-busy=true]')
      await busy.waitFor()
      assert.ok(await busy.isDisabled())
      await page.evaluate(()=>window.dispatchEvent(new Event('online')))
      await capture(page,'rankings-checking')
      assert.equal(checks,before+3)
      assert.equal(boards,0)
    }finally{
      heldCapability=undefined
      held.resolve()
    }
    const card=page.locator('.soc-unclaimed')
    await card.waitFor()
    assert.equal(await page.evaluate(()=>window.sprintDocument),true)
    assert.equal(page.url(),origin+'/leaderboard?distance=60')
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),original)
    assert.equal(checks,before+3)
    assert.equal(boards,1)
    assert.equal(await retry.count(),0)
    assert.equal(await page.locator('.account-rankings .soc-row').count(),0)
    assert.match(await card.textContent(),/Noch keine öffentliche Zeit über 60 m/)
    const direct=page.getByRole('link',{name:'1v1 · 60 Meter – Duellkarte öffnen',exact:true})
    const empty=card.getByRole('link',{name:'60 m · Duell finden',exact:true})
    const more=page.locator('.ranking-more summary')
    for(const size of sizes){
      await page.setViewportSize(size)
      await capture(page,'rankings-live')
      for(const entry of [empty,direct]){
        if(entry===direct)await more.click()
        assert.equal(await entry.getAttribute('href'),'/map?distance=60')
        assert.ok(await entry.evaluate(reachable),'60 m duel link must fit at '+size.width)
        if(entry===direct)await more.click()
      }
    }
    assert.ok(await page.evaluate(k=>!!localStorage.getItem(k),key))
  }finally{
    upgraded=false
  }
  // No positive capability may leak to a later boot on the old server.
  await page.reload()
  await retry.waitFor()
  assert.equal(checks,before+4)
  assert.equal(boards,1)
  assert.equal(await page.locator('.account-rankings a[href^="/map"]').count(),0)
}

async function inspectStart(page){
  console.log('Legacy training opt-in')
  await page.goto(origin+solo)
  const picker=page.getByRole('group',{name:'Distanz',exact:true})
  const hint=page.locator('[data-legacy-sprint]')
  const local=hint.locator('input[type=checkbox]')
  const account=page.getByRole('checkbox',{name:/Privat im Konto speichern/i})
  for(const size of sizes){
    await page.setViewportSize(size)
    await hint.waitFor()
    assert.match(await hint.textContent(),/Besten 60-m-Ghost nur auf diesem Gerät behalten/)
    assert.equal(await local.isChecked(),false)
    assert.equal(await account.count(),0)
    await capture(page,'start',local)
    for(const meters of [50,100]){
      await selectDistance(picker,meters)
      await account.waitFor()
      assert.equal(await hint.count(),0)
      await selectDistance(picker,60)
      await local.waitFor()
      assert.equal(await local.isChecked(),false)
      assert.equal(await account.count(),0)
    }
  }
  assert.equal(await page.evaluate(()=>window.gpsRequests),0)
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null)
  await local.check()
  assert.equal(await local.isChecked(),true)
}

async function inspectRun(page){
  console.log('Legacy training run')
  await page.getByRole('button',{name:/Sensoren freigeben/i}).tap()
  const start=page.getByRole('button',{name:/Solo starten/i})
  const confirm=page.getByRole('button',{name:/GPS aktivieren/i})
  await start.or(confirm).waitFor()
  if(await confirm.isVisible())await confirm.tap()
  await start.tap()
  await page.locator('[data-sprint=running]').waitFor({timeout:14000})
  const replay=page.locator('[data-sprint=finished] section.account-replay')
  const clock=replay.getByRole('slider',{name:'Zeit im Replay',exact:true})
  await clock.waitFor({timeout:13000})
  assert.equal(await page.locator('.st-repeat-solo').count(),0,'A local-only 60 m run has no account time to select')
  assert.ok(await page.evaluate(()=>window.gpsRequests>0&&window.watches.size===0))
  const trace=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)
  assert.ok(trace)
  assert.deepEqual(trace,decodeGhost(60,trace),'Retain only relative displacement and time')
  assert.equal(Number(await clock.getAttribute('max')),trace.timeMs)
  for(const size of sizes){
    await page.setViewportSize(size)
    await capture(page,'finish')
    await capture(page,'replay',replay)
  }
  await replay.locator('.st-cuts button').last().tap()
  assert.equal(Number(await clock.inputValue()),trace.timeMs)
  assert.equal(await replay.getByRole('slider',{name:'Streckenposition im Replay'}).inputValue(),'60')
  await page.goto(menu('ghost'))
  await page.getByRole('button',{name:'Ghost-Replay ansehen',exact:true}).waitFor()
  await page.reload()
  for(const size of sizes){
    await page.setViewportSize(size)
    await page.getByRole('button',{name:'Ghost-Replay ansehen',exact:true}).waitFor()
    assert.equal(await page.locator('#ghost-summary b').textContent(),trainingTime(trace.timeMs))
    assert.equal(await page.getByRole('link',{name:'Ghost vorbereiten',exact:true}).getAttribute('href'),'/ghost-run?mode=ghost&distance=60')
    await capture(page,'saved-ghost')
    await checkLocation(page,'saved-ghost')
    // Check the browser accessibility tree too. A visually compact summary
    // must still describe the local-only run on the actual start link.
    const cdp=await page.context().newCDPSession(page)
    try{
      const {root}=await cdp.send('DOM.getDocument')
      const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,
        selector:'.sr-race-setup a[aria-describedby="sr-local-sprint"]'})
      assert.ok(nodeId)
      const {nodes}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false})
      const link=nodes.find(n=>!n.ignored&&n.role?.value==='link')
      assert.match(link?.description?.value,/ohne Kontoeintrag.*auf diesem Gerät/)
      assert.equal(await page.locator('#sr-local-sprint[role="status"]').evaluate(el=>getComputedStyle(el).display==='none'),false)
    }finally{await cdp.detach()}
  }
  const mobile=await page.context().newCDPSession(page)
  try{
    for(const [width,height,top,bottom] of [[375,812,44,34],[390,844,47,34],[393,852,59,34],[402,874,62,34],[440,956,62,34]]){
      await page.setViewportSize({width,height})
      await mobile.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,bottom,left:0,right:0}})
      await capture(page,'saved-insets')
      assert.equal(await page.locator('.sr-races').evaluate(el=>parseFloat(getComputedStyle(el).paddingTop)),top)
      await checkLocation(page,'saved Ghost with insets')
    }
  }finally{
    await mobile.send('Emulation.setSafeAreaInsetsOverride',{insets:{}})
    await mobile.detach()
    await page.setViewportSize({width:390,height:844})
  }
  assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),trace)
  assert.equal(await page.evaluate(()=>window.gpsRequests),0)
}

// Booked appointments and incoming requests stay readable while 60 m is pending.
// Keep these read-only fixtures out of the training and rankings intercept.
async function inspectCalendar(browser){
  const context=await browser.newContext({viewport:sizes[1],serviceWorkers:'block',timezoneId:'UTC',
    isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce',
    storageState:{cookies:[],origins:[{origin,localStorage:[{name:'sb-runnit-preview-auth-token',value:JSON.stringify(owner)}]}]}})
  const distances=[50,60,100]
  const contacts=distances.map(m=>({id:crypto.randomUUID(),version:crypto.randomUUID(),name:'Pilot'+m,state:'accepted'}))
  const start=Math.floor(Date.now()/60000)*60000
  const booked=contacts.map(({id:peer_id,version},i)=>{
    const slot=start+(15+i*5)*60000
    return {peer_id,version,plan:{id:crypto.randomUUID(),revision:crypto.randomUUID(),host_id:peer_id,
      distance:distances[i],slot,slots:[slot]}}
  })
  const incoming=booked.with(1,{...booked[1],plan:{...booked[1].plan,revision:crypto.randomUUID(),slot:null}})
  let entries=booked
  const url=origin+'/rivals?tab=calendar'
  const tokens=[...booked,incoming[1]].flatMap(({peer_id,version,plan})=>
    [peer_id,version,plan.id,plan.revision,String(plan.slots[0]),new Date(plan.slots[0]).toISOString().slice(0,16)])
  const reads=[]
  let confirmed=false,holdProbe,holdDetail
  try{
    await context.routeWebSocket('**/*',socket=>socket.close())
    await context.addInitScript(syntheticGPS)
    await context.route('**/*',async route=>{
      const req=route.request(),target=new URL(req.url())
      try{
        if(target.origin===origin)return await intercept(route)
        if(isInboxRPC(target.pathname))return await unavailableInbox(route,owner,'list',errors)
        assert.equal(target.origin,backend)
        assert.equal(target.search,'')
        assert.equal(req.headers().apikey,'preview-not-a-real-key')
        assert.equal(req.headers().authorization,'Bearer '+owner.access_token)
        if(req.method()==='GET' && target.pathname==='/auth/v1/user'){
          reads.push('auth')
          return await route.fulfill({json:owner.user})
        }
        assert.equal(req.method(),'POST')
        assert.equal(req.headers()['x-client-info'],capability)
        const body=req.postDataJSON()
        if(target.pathname==='/rest/v1/rpc/runnit_sprint_capability'){
          assert.deepEqual(body,{})
          reads.push('capability')
          const response=confirmed?{json:capability}:{status:404,json:{code:'PGRST202',message:'Function not found'}}
          if(holdProbe)await holdProbe.promise
          return await route.fulfill(response)
        }
        assert.equal(reads.at(-1),'auth')
        if(target.pathname==='/rest/v1/rpc/rival_contacts'){
          assert.deepEqual(body,{p_user_id:id,p_action:'list',p_peer_id:null,p_version:null})
          reads.push('contacts')
          return await route.fulfill({json:{ok:true,contacts}})
        }
        if(target.pathname==='/rest/v1/rpc/rival_duel_plans'){
          const {peer_id,version,plan}=entries[1]
          assert.deepEqual(body,{p_user_id:id,p_action:'list',p_peer_id:peer_id,p_version:version,
            p_plan_id:null,p_revision:null,p_distance:null,p_slots:null,p_slot:null})
          reads.push('detail')
          if(holdDetail)await holdDetail.promise
          return await route.fulfill({json:{ok:true,plan}})
        }
        assert.equal(target.pathname,'/rest/v1/rpc/rival_calendar')
        assert.deepEqual(body,{p_user_id:id})
        reads.push('calendar')
        return await route.fulfill({json:{ok:true,entries}})
      }catch{
        errors.push(req.method()+' '+target.pathname)
        await route.abort().catch(()=>{})
      }
    })
    const page=await context.newPage()
    page.on('pageerror',err=>errors.push(err.message))
    page.setDefaultTimeout(7500)
    const cards=page.locator('main.account-calendar button.calendar-event')
    const sixty=cards.filter({hasText:'1v1 · 60 m'})
    const detail=page.locator('main.account-plans')
    const status=detail.getByRole('button',{name:'Serverstatus prüfen',exact:true})
    const retry=status.and(detail.locator('button:enabled'))
    const probeURL=backend+'/rest/v1/rpc/runnit_sprint_capability'
    const planURL=backend+'/rest/v1/rpc/rival_duel_plans'
    for(const [fixture,available] of [[incoming,false],[incoming,true],[booked,false],[booked,true]]){
      entries=fixture
      confirmed=available
      reads.length=0
      await page.goto(url)
      await cards.first().waitFor()
      assert.deepEqual(reads.filter(read=>read!=='auth'),['capability','contacts','calendar'])
      assert.equal(await cards.count(),3)
      for(const {plan} of entries){
        const row=cards.filter({hasText:'1v1 · '+plan.distance+' m'})
        const ready=confirmed||plan.distance!==60
        assert.equal(await row.locator('time').getAttribute('datetime'),new Date(plan.slot??plan.slots[0]).toISOString())
        assert.equal(await row.getAttribute('data-choice'),plan.slot===null?'open':ready?'window':'agreed')
        assert.equal(await row.locator('.soc-grow small').last().textContent(),
          !ready?'Termin ansehen':plan.slot===null?'Zeit wählen':'Zum Check-in')
        assert.ok(await row.isEnabled())
      }
      assert.equal(page.url(),url)
      const proposal=fixture===incoming
      const suffix=(proposal?'-request':'')+(confirmed?'-live':'-pending')
      await capture(page,'calendar'+suffix,sixty)
      await sixty.tap()
      await detail.locator('.plan-track strong').filter({hasText:'1v1 · 60 m'}).waitFor()
      assert.equal(page.url(),url+'&plan=1')
      assert.deepEqual(reads.filter(read=>read!=='auth'),['capability','contacts','calendar','detail'])
      const enter=detail.getByRole('button',{name:'Zum Check-in',exact:true})
      const accept=detail.getByRole('button',{name:'Zusagen',exact:true})
      assert.equal(await enter.count(),!proposal&&confirmed?1:0)
      assert.equal(await accept.count(),proposal?1:0)
      if(proposal)assert.equal(await accept.isEnabled(),confirmed)
      else if(confirmed)assert.ok(await enter.isEnabled())
      if(confirmed)assert.equal(await status.count(),0)
      else await retry.waitFor()
      await capture(page,'appointment'+suffix,!confirmed?status:proposal?accept:enter)
      if(!confirmed){
        for(const viewport of [sizes[0],{width:440,height:956},sizes[1]]){
          await page.setViewportSize(viewport)
          await capture(page,'appointment'+suffix,status)
          if(proposal)assert.ok(await accept.evaluate(el=>{
            const text=document.createRange()
            text.selectNodeContents(el)
            return text.getClientRects().length===1 && el.scrollWidth<=el.clientWidth+1
          }),'Split acceptance label at '+viewport.width)
          assert.ok(await status.evaluate(el=>{
            const r=el.getBoundingClientRect()
            return r.height>=44 && r.bottom<=innerHeight && r.top>=0 &&
              el.contains(document.elementFromPoint(r.x+r.width/2,r.bottom-6))
          }),'Status action is behind the dock at '+viewport.width)
        }
        const original=await page.evaluateHandle(()=>document)
        const samePlan=async(expected=fixture[1].plan.slots[0])=>{
          assert.equal(page.url(),url+'&plan=1')
          assert.ok(await original.evaluate(doc=>doc===document),'The check must not reload the appointment')
          assert.equal(await detail.locator('.plan-slot time').getAttribute('datetime'),new Date(expected).toISOString())
        }
        const scene=proposal?'invitation':'booking'
        if(proposal){
          // A late positive reply after leaving the plan must neither admit
          // 60 m in this document nor cause another lookup of that contact.
          const gate=holdProbe=Promise.withResolvers()
          confirmed=true
          reads.length=0
          let stale
          try{
            const [probe]=await Promise.all([page.waitForRequest(probeURL),retry.tap()])
            stale=probe
            assert.ok(await status.isDisabled())
            await detail.getByRole('link',{name:'Zurück',exact:true}).tap()
            await sixty.waitFor()
          }finally{
            confirmed=false
            holdProbe=undefined
            gate.resolve()
          }
          // An aborted fetch has no response. A delivered one must be ignored.
          await stale.response()
          assert.equal(page.url(),url)
          assert.deepEqual(reads.filter(read=>read!=='auth'),['capability','contacts','calendar'])
          await sixty.tap()
          await retry.waitFor()
          await samePlan()
          assert.deepEqual(reads.filter(read=>read!=='auth'),['capability','contacts','calendar','detail'])
        }
        // An unavailable contract leaves the same detail open for a retry.
        reads.length=0
        await Promise.all([page.waitForResponse(probeURL),retry.tap()])
        await detail.locator('#plan-sprint-status').filter({hasText:'weiterhin nicht bestätigt'}).waitFor()
        await retry.waitFor()
        await samePlan()
        assert.equal(await enter.count(),0)
        if(proposal)assert.ok(await accept.isDisabled())
        await capture(page,scene+'-unconfirmed',retry)
        assert.deepEqual(reads,['capability'])
        // Change the proposed time while the user is reviewing the old one.
        // The successful capability probe alone must not enable that old slot.
        const updated=start+35*60000
        const revised={...fixture[1].plan,revision:crypto.randomUUID(),slots:[updated],slot:proposal?null:updated}
        entries=fixture.with(1,{...fixture[1],plan:revised})
        tokens.push(revised.revision,String(updated),new Date(updated).toISOString().slice(0,16))
        const gate=holdDetail=Promise.withResolvers()
        confirmed=true
        reads.length=0
        try{
          await Promise.all([page.waitForRequest(planURL),retry.tap()])
          await detail.locator('.plan-board[aria-busy=true]').waitFor()
          const actions=detail.getByRole('button',{name:/^(Zusagen|Zum Check-in)$/})
          assert.equal(await actions.and(detail.locator('button:enabled')).count(),0)
          await capture(page,scene+'-rechecking')
        }finally{
          holdDetail=undefined
          gate.resolve()
        }
        const action=proposal?accept:enter
        await action.and(detail.locator('button:enabled')).waitFor()
        await samePlan(updated)
        assert.equal(await status.count(),0)
        assert.equal(await (proposal?enter:accept).count(),0)
        await capture(page,scene+'-confirmed',action)
        assert.deepEqual(reads,['capability','auth','detail'])
        await original.dispose()
      }
      assert.ok(await page.evaluate(privateTokens=>{
        const stored=JSON.stringify([localStorage,sessionStorage,history.state])
        return privateTokens.every(token=>!stored.includes(token))
      },tokens),'Calendar data leaked into storage or history')
      assert.equal(await page.evaluate(()=>window.gpsRequests),0)
    }
    // The appointment disappeared after loading the calendar. A new draft
    // must allow a return to 60 m without losing a time entered for 50 m.
    confirmed=false
    entries=booked
    await page.goto(url)
    await sixty.waitFor()
    entries=booked.with(1,{...booked[1],plan:null})
    await sixty.tap()
    await retry.waitFor()
    reads.length=0
    const picker=detail.getByRole('group',{name:'Distanz'})
    const time=detail.getByLabel('Termin 1',{exact:true})
    const send=detail.getByRole('button',{name:'Anfrage senden',exact:true}).and(detail.locator('button:enabled'))
    const value=new Date(start+90*60000).toISOString().slice(0,16)
    await selectDistance(picker,50)
    await time.fill(value)
    await send.waitFor()
    await selectDistance(picker,60)
    await retry.tap()
    await detail.locator('#plan-sprint-status').filter({hasText:'weiterhin nicht bestätigt'}).waitFor()
    assert.equal(await send.count(),0)
    assert.deepEqual(reads,['capability'])
    await detail.getByText('Beim Distanzwechsel bleiben deine Zeiten erhalten.',{exact:true}).waitFor()
    for(const viewport of sizes){
      await page.setViewportSize(viewport)
      await capture(page,'draft-unconfirmed',retry)
    }
    confirmed=true
    const gate=holdDetail=Promise.withResolvers()
    try{
      await Promise.all([page.waitForRequest(planURL),retry.tap()])
      await detail.locator('.plan-board[aria-busy=true]').waitFor()
      assert.equal(await send.count(),0)
    }finally{
      holdDetail=undefined
      gate.resolve()
    }
    await send.waitFor()
    assert.equal(await time.inputValue(),value)
    assert.equal(await picker.locator('[aria-pressed=true]').textContent(),'60 m')
    assert.deepEqual(reads,['capability','capability','auth','detail'])
    assert.equal(await page.evaluate(()=>window.gpsRequests),0)
    for(const viewport of sizes){
      await page.setViewportSize(viewport)
      await capture(page,'draft-confirmed',send)
    }
    console.log('Calendar · 60 m drafts, acceptance and check-in only after confirmation · 50/100 m unchanged')
  }finally{await context.close()}
}

const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const timeout=setTimeout(()=>void browser.close({reason:'Legacy sprint rehearsal exceeded 60 seconds'}),60000)
try{
  const context=await browser.newContext({viewport:sizes[0],serviceWorkers:'block',timezoneId:'UTC',
    isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce',
    storageState:{cookies:[],origins:[{origin,localStorage:[{name:'sb-runnit-preview-auth-token',value:JSON.stringify(owner)}]}]}})
  await context.routeWebSocket('**/*',socket=>socket.close())
  await context.route('**/*',intercept)
  await context.addInitScript(syntheticGPS)
  const page=await context.newPage()
  page.on('pageerror',err=>errors.push(err.message))
  page.setDefaultTimeout(7500)
  try{
    for(const mode of ['ghost','live','solo'])await inspectMenu(page,mode)
    await inspectSharedPodium(page)
    await inspectRetiredLinks(page)
    await inspectTrainingBoard(page,false)
    await inspectStart(page)
    await inspectRun(page)
    await inspectTrainingBoard(page,true)
    assert.deepEqual(errors,[])
    console.log('Legacy 60 m · local replay and Ghost after reload · no account writes')
  }catch(error){
    console.error(errors)
    await page.screenshot({path:resolve(output,'failure.png')}).catch(()=>{})
    throw error
  }
  clearTimeout(timeout)
  await context.close()
  const limit=setTimeout(()=>void browser.close({reason:'Calendar admission exceeded 25 seconds'}),25000)
  try{await inspectCalendar(browser)}finally{clearTimeout(limit)}
}finally{
  clearTimeout(timeout)
  await browser.close()
}
