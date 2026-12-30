// node scripts/qa-account-rankings.mjs dist /tmp/account-rankings
// Production entry, synthetic sessions, intercepted HTTP only. Consent changes only in the local double. No live services.
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
import { teamLook } from '../src/street/motion/settings.ts'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const [dist, output] = process.argv.slice(2)
assert.ok(dist && output, 'Expected offline preview dist and screenshot directory')
await mkdir(output, {recursive:true})
const root = resolve(dist)
const origin = 'http://127.0.0.1:4173'
const sessionKey = 'sb-runnit-preview-auth-token'
function account(n, display_name) {
  const id = '10000000-0000-4000-8000-00000000000'+n
  const session_id = '20000000-0000-4000-8000-00000000000'+n
  const payload = Buffer.from(JSON.stringify({sub:id,session_id})).toString('base64url')
  return {
    access_token:'header.'+payload+'.sig', refresh_token:'fixture-'+n, expires_at:Math.floor(Date.now()/1000)+3600,
    user:{id,user_metadata:{display_name},app_metadata:{provider:'email'},aud:'authenticated'}
  }
}
const owner = account(1, 'AeroPilot')
const neon = account(2, 'NeonRush')
const sky = account(3, 'Skyline')
function score(rank_position, runner, metric_value) {
  return {rank_position, user_id:runner.user.id, username:runner.user.user_metadata.display_name,
    metric_value, races_count:1, wins_count:1}
}
const rpc = '/rest/v1/rpc/list_beta_runnit_records'
const standings = new Map([
  [50,[score(1,owner,7020),score(2,sky,7230)]],
  [60,[]],
  [100,[score(1,sky,13200),score(1,neon,13900)]], // Duplicate place must never be shown.
])
const race = [score(1,neon,8100),score(2,owner,8104),score(3,sky,8420)]
const duel={id:'30000000-0000-4000-8000-000000000001',host_user_id:owner.user.id,challenger_user_id:neon.user.id,
  status:'completed',created_at:new Date(Date.now()-60000).toISOString(),target_distance_m:60}
const pair=race.slice(0,2).map(({user_id,username,metric_value})=>({user_id,username,time_ms:metric_value}))
let showPair=false
const distances = []
let viewer = owner
let listed=true, mismatch=false
const changes=[]
let holdFifty = null, holdConsent = null, consentReads = 0
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
    timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
  const errors = []
  await context.routeWebSocket('**/*', socket=>socket.close())
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    if (isInboxRPC(path)) return unavailableInbox(route, viewer, 'summary', errors)
    if(url.origin===origin&&req.method()==='GET'&&!path.startsWith('/api/')){
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
    }
    if(url.origin==='https://runnit-preview.invalid'&&req.headers().authorization==='Bearer '+(viewer?.access_token ?? 'preview-not-a-real-key')){
      if(viewer && req.method()==='PATCH' && path==='/rest/v1/users'){
        const data=req.postDataJSON()
        assert.deepEqual(Object.keys(data),['leaderboard_opt_in'])
        assert.equal(typeof data.leaderboard_opt_in,'boolean')
        assert.equal(url.searchParams.get('id'),'eq.'+owner.user.id)
        assert.equal(url.searchParams.get('select'),'id,leaderboard_opt_in')
        changes.push(data.leaderboard_opt_in)
        if(holdConsent)await holdConsent.promise
        if(!mismatch)listed=data.leaderboard_opt_in
        return route.fulfill({json:{id:mismatch?sky.user.id:owner.user.id,...data}})
      }
      if(viewer&&req.method()==='GET'){
        if(path==='/auth/v1/user')return route.fulfill({json:viewer.user})
        if(path==='/rest/v1/users'){
          if(url.searchParams.get('select')==='id,leaderboard_opt_in')consentReads++
          return route.fulfill({json:[{id:viewer.user.id,leaderboard_opt_in:listed}]})
        }
        if(path==='/rest/v1/duels'&&url.searchParams.get('or')?.includes(viewer.user.id))return route.fulfill({json:[]})
        if(showPair&&viewer===owner){
          if(path==='/rest/v1/duel_results'&&url.searchParams.get('user_id')==='eq.'+owner.user.id)
            return route.fulfill({json:[{...pair[1],duel_id:duel.id,created_at:duel.created_at}]})
          if(path==='/rest/v1/duels'&&url.searchParams.get('id')==='in.('+duel.id+')')return route.fulfill({json:[duel]})
        }
        if(['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path)&&
          url.searchParams.get('user_id')==='eq.'+viewer.user.id)return route.fulfill({json:[]})
      }
      if(showPair&&viewer===owner&&req.method()==='POST'){
        if(path==='/rest/v1/rpc/get_duel_results'){
          assert.deepEqual(req.postDataJSON(),{p_duel_id:duel.id})
          return route.fulfill({json:pair})
        }
        if(path==='/rest/v1/rpc/get_duel_history_pairs'){
          assert.deepEqual(req.postDataJSON(),{p_duel_ids:[duel.id]})
          return route.fulfill({json:[{duel_id:duel.id,results:pair}]})
        }
      }
      if(req.method()==='POST'&&path==='/rest/v1/rpc/list_beta_duel_leaderboard'){
        assert.deepEqual(req.postDataJSON(),{p_target_distance_m:null,p_limit:100})
        return route.fulfill({json:[{...score(1,owner,1),best_time_ms:null}]})
      }
      if(req.method()==='POST'&&path===rpc){
        const args=req.postDataJSON()
        const distance=args.p_distance_m
        assert.notEqual(distance,75,'Retired distance reached the public leaderboard')
        if(new URL(req.frame().url()).pathname==='/home'&&distance===60&&args.p_metric==='times'&&
          args.p_limit===3&&Object.keys(args).length===3)return route.fulfill({json:race})
        if(distance===50&&args.p_limit===100&&['speed','acceleration','wins','duels','streak'].includes(args.p_metric)){
          return route.fulfill({json:[score(1,owner,1)]})
        }
        if(standings.has(distance)&&args.p_limit===100&&args.p_metric==='times'&&Object.keys(args).length===3){
          distances.push(distance)
          const json=standings.get(distance)
          if(distance===50&&holdFifty)await holdFifty.promise
          return route.fulfill({json})
        }
      }
    }
    errors.push(req.method()+' '+url.origin+' '+path+' '+req.resourceType())
    return route.abort()
  })
  const page=await context.newPage()
  page.on('pageerror',err=>errors.push(err.message))
  page.setDefaultTimeout(7500)
  const requestBounds=new Map()
  const distanceBounds=new Map()
  async function capture(scene){
    const allSizes=scene==='rankings-100'||scene==='rankings-records'||scene==='rankings-loading'||scene.startsWith('dna-')||scene==='rankings-error'||scene==='rankings-empty'
    for(const [width,height] of (allSizes?[[390,844],[320,568],[440,956],[844,390]]:[[390,844],[320,568]])){
      await page.setViewportSize({width,height})
      await page.evaluate(async()=>{
        scrollTo(0,0)
        await document.fonts.ready
        await Promise.all([...document.images].filter(el=>el.currentSrc).map(el=>el.decode()))
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
      })
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      if(scene==='rankings-ladder'||scene==='rankings-rivals'||scene==='rankings-return'){
        const note=page.locator('.account-records .soc-results > .soc-note')
        assert.ok(await note.evaluate(el=>{
          const panel=el.closest('.soc-results')
          const before=panel.scrollTop
          panel.scrollTop=panel.scrollHeight
          const top=(panel.querySelector('.ranking-podium')||panel).getBoundingClientRect().bottom
          const bottom=panel.querySelector('.ranking-self')?.getBoundingClientRect().top??panel.getBoundingClientRect().bottom
          const range=document.createRange()
          range.selectNodeContents(el)
          const text=range.getBoundingClientRect()
          panel.scrollTop=before
          return text.top>=(panel.querySelector('.ranking-podium')?top:panel.getBoundingClientRect().top)-1 && text.bottom<=bottom+1
        }),'Clipped record note at '+width+' in '+scene)
      }
      if(['rankings','rankings-picked','rankings-versus'].includes(scene)){
        // With the top three and personal result pinned, the comparison
        // has priority. The complete note must fit after scrolling to it.
        assert.ok(await board.locator('.soc-results').evaluate(panel=>{
          const podium=panel.querySelector('.ranking-podium')
          const top=podium.getBoundingClientRect().bottom
          const bottom=panel.querySelector('.ranking-self').getBoundingClientRect().top
          const match=panel.querySelector('.soc-match')
          const visible=el=>el.getBoundingClientRect().top>=top-1 && el.getBoundingClientRect().bottom<=bottom+1
          if(match && !visible(match))return false
          const offset=panel.scrollTop
          if(match)panel.scrollTop=panel.scrollHeight
          const readable=visible(panel.querySelector('.soc-note')) && Math.abs(podium.getBoundingClientRect().bottom-top)<=1
          panel.scrollTop=offset
          return readable
        }),'Clipped comparison or three-runner note at '+width+' in '+scene)
        assert.ok(await board.locator('.ranking-podium').evaluate(podium=>{
          const times=Array.from(podium.querySelectorAll('.podium-plinth strong'))
          const panel=podium.closest('.soc-results')
          const limit=Math.min(panel.getBoundingClientRect().bottom,panel.querySelector('.soc-note').getBoundingClientRect().top,
            podium.closest('.ranking-board').getBoundingClientRect().bottom)
          return times.length===3&&times.every(t=>t.getBoundingClientRect().bottom<=limit+1)
        }),'Clipped podium time at '+width+' in '+scene)
        assert.ok(await more.evaluate(el=>{
          const box=el.getBoundingClientRect()
          return box.height>=44 && el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
        }),'Ranking options obscured at '+width)
        if(scene==='rankings'){
          await openTools()
          assert.ok(await tools.locator('a[href="/routes"]').evaluate(el=>{
            const box=el.getBoundingClientRect()
            return box.height>=44 && el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
          }),'Route shortcut at '+width)
          await more.press('Escape')
          await tools.waitFor({state:'hidden'})
        }
      }
      if(['rankings-error','rankings-loading','rankings-empty'].includes(scene)){
        const meters={'rankings-error':100,'rankings-loading':50,'rankings-empty':60}[scene]
        const targets=await tabs.evaluateAll(buttons=>buttons.map(button=>{
          const {x,y,width,height}=button.getBoundingClientRect()
          const reachable=[y+2,y+height-2].every(top=>button.contains(document.elementFromPoint(x+width/2,top)))
          return {x,width,height,reachable}
        }))
        assert.equal(targets.length,3)
        assert.ok(targets.every(t=>t.reachable&&t.height>=44&&t.width>=44&&Math.abs(t.width-targets[0].width)<1),
          'Unequal or clipped distance targets at '+width+' in '+scene)
        const columns=targets.map(({x,width})=>[x,width])
        if(scene==='rankings-empty')distanceBounds.set(width,columns)
        else assert.deepEqual(columns,distanceBounds.get(width),'Distance columns moved at '+width+' in '+scene)
        assert.ok(await page.locator('.soc-results > .soc-league').evaluate((card,m)=>{
          const panel=card.closest('.soc-results').getBoundingClientRect()
          const box=card.getBoundingClientRect()
          return Math.abs(box.top-panel.top)<=2 && card.querySelector('h2').textContent.includes(m+' m')
        },meters),'Unexpected gap or heading at '+width+' in '+scene)
      }
      if(scene==='rankings-loading'||scene==='rankings-error'){
        const card=board.locator('.ranking-request')
        const box=await card.boundingBox()
        if(scene==='rankings-loading')requestBounds.set(width,box)
        else assert.deepEqual(box,requestBounds.get(width),'Request card moved at '+width)
        assert.match(await card.textContent(),scene==='rankings-loading'?/freigegebene 1v1-Zeiten/:/Prüfe deine Verbindung/)
        assert.ok(await card.evaluate(el=>{
          const panel=el.closest('.soc-results')
          return panel.scrollWidth===panel.clientWidth &&
            el.getBoundingClientRect().bottom<=panel.getBoundingClientRect().bottom+1
        }),'Clipped ranking status at '+width)
      }
      if(scene==='rankings-error'){
        assert.ok(await page.locator('.ranking-retry').evaluate(panel=>{
          const line=panel.querySelector('p').getBoundingClientRect()
          const retry=panel.querySelector('button')
          const box=retry.getBoundingClientRect()
          return box.top-line.bottom>=8&&box.height>=44&&
            [box.top+3,box.bottom-3].every(y=>retry.contains(document.elementFromPoint(box.x+box.width/2,y)))
        }),'Retry is hidden or crowded at '+width)
      }
      if(scene==='rankings-100'||scene==='rankings-records'){
        assert.equal(await page.locator('.aero-dock').count(),1)
        assert.equal(await page.locator('.runnit-legends,.runnit-game-dock').count(),0)
        assert.ok(await records.evaluate(el=>{
          const targets=[...el.querySelectorAll('button')]
          const panel=el.querySelector('.soc-results')
          const row=el.querySelector('.soc-row')
          return panel.scrollWidth===panel.clientWidth&&
            row.getBoundingClientRect().bottom<=panel.getBoundingClientRect().bottom+1&&
            targets.every(button=>{
              const r=button.getBoundingClientRect()
              return r.height>=44&&r.width>=44&&button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
            })
        }),'Record controls or first result cropped at '+width)
        await openFilters()
        assert.ok(await filters.evaluate(dialog=>{
          const choices=[...dialog.querySelectorAll('[aria-label="Renndistanz"] button')]
          const label=dialog.querySelector('.record-picker span')
          return choices.map(button=>button.textContent).join('|')==='50 m|60 m|100 m' &&
            choices.every(button=>button.offsetTop===choices[0].offsetTop) &&
            label.offsetHeight<=Math.ceil(parseFloat(getComputedStyle(label).lineHeight)) &&
            dialog.scrollWidth<=dialog.clientWidth+1 &&
            [...dialog.querySelectorAll('button,select')].every(button=>{
              const r=button.getBoundingClientRect()
              return r.height>=44 && r.width>=44 && button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
            })
        }),'Record filter targets cropped at '+width)
        await applyFilters()
      }
      if(scene==='dna-form'){
        assert.ok(await page.locator('.account-dna .soc-access').evaluate(link=>{
          const box=link.getBoundingClientRect()
          const back=link.closest('header').querySelector('a[href="/profile"]').getBoundingClientRect()
          const aligned=innerHeight>605 || (Math.abs(back.left-box.left)<2 && box.top>=back.bottom)
          return aligned && box.height>=44 && box.width>=44 && [box.top+4,box.bottom-4].every(y=>
            link.contains(document.elementFromPoint(box.x+box.width/2,y)))
        }),'Consent shield obscured at '+width)
      }
      if(['ranking-consent','ranking-private','dna-consent','ranking-uncertain'].includes(scene)){
        const uncertain=scene==='ranking-uncertain'
        assert.equal(await page.locator('.ranking-consent input').evaluate(el=>el.indeterminate),uncertain)
        if(uncertain){
          const card=page.locator('.ranking-consent')
          assert.equal(await card.getByRole('status').textContent(),'Freigabe nicht bestätigt')
          assert.ok(await card.evaluate(el=>{
            const status=el.querySelector('[role=status]'),alert=el.querySelector('[role=alert]')
            const retry=el.querySelector('button'),box=retry.getBoundingClientRect()
            return getComputedStyle(status).color===getComputedStyle(alert).color&&
              box.height>=44&&[box.top+2,box.bottom-2].every(y=>retry.contains(document.elementFromPoint(box.x+box.width/2,y)))
          }),'Unknown consent must clearly offer a retry at '+width)
        }
        assert.ok(await page.locator('.ranking-consent .aero-cta').evaluate(link=>{
          const box=link.getBoundingClientRect()
          return [box.top+2,box.bottom-2].every(y=>link.contains(document.elementFromPoint(box.x+box.width/2,y)))
        }),scene+' return link clipped at '+width)
      }
      await page.screenshot({path:resolve(output,scene+'-'+width+'.png'),animations:'disabled'})
      if(scene==='rankings-error'&&width===320){
        assert.ok(await board.locator('.ranking-retry').evaluate(panel=>{
          const root=document.documentElement
          const previous=root.style.fontSize
          try {
            root.style.fontSize='130%'
            const message=panel.querySelector('p')
            const retry=panel.querySelector('button').getBoundingClientRect()
            return message.clientWidth>=panel.clientWidth*.9 && message.scrollWidth<=message.clientWidth+1 &&
              retry.top>=message.getBoundingClientRect().bottom+8 && retry.height>=44
          } finally { root.style.fontSize=previous }
        }),'Enlarged text lost space to the artwork or covered retry')
      }
      assert.deepEqual(errors,[])
    }
    await page.setViewportSize({width:390,height:844})
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    console.log(scene,'ok')
  }
  const board=page.locator('.account-rankings')
  const more=board.locator('.ranking-more summary')
  const tools=board.locator('.ranking-tools')
  const openTools=async()=>{
    await more.click()
    await tools.waitFor()
    assert.equal(await tools.getByRole('link').count(),4)
  }
  const records=page.locator('.account-records')
  // The dialog is portalled to document.body, outside the records screen.
  const filters=page.locator('dialog.record-options[open]')
  const openFilters=async()=>{
    await records.locator('.record-filter').click()
    await filters.waitFor()
  }
  const applyFilters=async()=>{
    await filters.getByRole('button',{name:'Ergebnisse anzeigen'}).click()
    await filters.waitFor({state:'hidden'})
    assert.ok(await records.locator('.record-filter').evaluate(el=>el===document.activeElement))
  }
  const recordDistance=async meters=>{
    await openFilters()
    const option=filters.getByRole('button',{name:meters+' m',exact:true})
    await option.click()
    await filters.getByRole('button',{name:meters+' m',exact:true,pressed:true}).waitFor()
    await applyFilters()
  }
  const rows=board.locator('.soc-row .soc-line[data-rank]')
  const match=board.locator('.soc-match')
  const standing=board.locator('.soc-standing')
  const tabs=board.locator('.soc-tabs button[aria-pressed]')
  const tab=distance=>tabs.filter({hasText:new RegExp('^'+distance+'\\s*m$','i')})
  const noComparison=async()=>{
    assert.equal(await match.count(),0)
    assert.equal(await board.locator('.soc-versus').count(),0)
    assert.equal(await standing.count(),0)
  }
  await page.goto(origin+'/?classic=1')
  async function login(session,look){
    await page.evaluate(([key,session,look])=>{
      localStorage.setItem(key,JSON.stringify(session))
      localStorage.setItem('runnit:street:v1:'+JSON.stringify([session.user.id,'runner']),JSON.stringify(look))
    },[sessionKey,session,look])
    viewer=session
  }
  const head='svg.soc-badge[data-view="head"] image'
  const portrait=athlete=>'/street/athletes/'+athlete+'-portrait.webp'
  async function checkFaces(container,athlete,rank){
    const lines=container.locator('.soc-row')
    const mine=container.locator('.soc-row.soc-earned')
    if(athlete){
      assert.equal(await mine.count(),1)
      assert.equal(await mine.locator('[data-rank]').getAttribute('data-rank'),String(rank))
      if(await mine.locator('.podium-figure').count()){
        // The podium uses the full Creator capture. A WebGL salute can
        // overlay it, while the comparison retains the same account's head.
        const body='svg.podium-runner[data-view="body"] image'
        assert.equal(await mine.locator(body).getAttribute('href'),'/street/athletes/'+athlete+'-body.webp')
        if(container===board)assert.equal(await match.locator(head).getAttribute('href'),portrait(athlete))
        assert.equal(await lines.locator(body).count(),1)
        assert.equal(await lines.locator(head).count(),0)
        const others=container.locator('.soc-row:not(.soc-earned)')
        assert.equal(await others.locator('.podium-runner,.podium-champion').count(),0)
        assert.equal(await others.locator('.sr-crest').count(),await others.count())
        return
      }
      assert.equal(await mine.locator(head).getAttribute('href'),portrait(athlete))
    }else assert.equal(await mine.count(),0)
    assert.equal(await lines.locator(head).count(),athlete?1:0)
    assert.equal(await lines.locator('.sr-crest').count(),await lines.count()-(athlete?1:0))
  }
  await login(owner,teamLook(1,false))
  // The standard, non-paged endpoint can supply 100 verified records.
  // Never discard places 11–100 or let the pinned surfaces cover a row.
  const field=Array.from({length:100},(_,i)=>{
    const rank=i+1
    const runner=rank===82?owner:rank===1?neon:rank===2?sky:account(100+rank,'Sprint'+rank)
    return score(rank,runner,8170+rank*11)
  })
  standings.set(60,field)
  await page.goto(origin+'/leaderboard?view=records&distance=60')
  const fieldPanel=records.locator('.soc-results')
  const fieldBoard=fieldPanel.locator('.record-board[aria-busy=false]')
  await fieldBoard.locator('.soc-row').first().waitFor()
  await page.screenshot({path:resolve(output,'field-start.png')})
  assert.equal(await fieldBoard.locator('.soc-row').count(),100,'Missing scores beyond the first ten')
  assert.equal(await fieldBoard.locator('.podium-place').count(),3)
  assert.equal(await fieldBoard.locator('ol .soc-row').count(),97)
  assert.equal(await fieldBoard.locator('ol .soc-line').first().getAttribute('data-rank'),'4')
  const jump=records.getByRole('button',{name:/Zu deinem Rang 82/})
  for(const [width,height] of [[320,568],[390,844],[440,956],[568,320],[844,390]]){
    await page.setViewportSize({width,height})
    const measure=()=>fieldPanel.evaluate(panel=>{
      const rect=selector=>panel.querySelector(selector).getBoundingClientRect()
      const top=rect('.ranking-podium'),foot=rect('.ranking-self'),row=rect('.soc-earned')
      return {y:top.top,bottom:foot.top,space:foot.top-top.bottom,
        inside:row.top>=top.bottom-1&&row.bottom<=foot.top+1,clipped:panel.scrollWidth>panel.clientWidth+1}
    })
    await fieldPanel.evaluate(panel=>{panel.scrollTop=0})
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    const start=await measure()
    assert.ok(!start.clipped && start.space>=44,'No room for a record at '+width+' '+JSON.stringify(start))
    const button=await jump.boundingBox()
    await page.touchscreen.tap(button.x+button.width/2,button.y+button.height/2)
    const mid=await measure()
    assert.ok(mid.inside && Math.abs(mid.y-start.y)<=1 && Math.abs(mid.bottom-start.bottom)<=1,
      'Jump or podium obscured at '+width+' '+JSON.stringify({start,mid}))
    if(width===390)await page.screenshot({path:resolve(output,'field-mine.png')})
    await fieldPanel.evaluate(panel=>{panel.scrollTop=panel.scrollHeight})
    const end=await measure()
    assert.ok(Math.abs(end.y-start.y)<=1 && Math.abs(end.bottom-start.bottom)<=1,'Podium moved at end '+width)
    await fieldBoard.locator('[data-rank="100"]').evaluate(line=>line.scrollIntoView({block:'nearest'}))
    assert.ok(await fieldBoard.locator('[data-rank="100"]').evaluate(line=>{
      const rect=line.getBoundingClientRect(),panel=line.closest('.soc-results')
      return rect.bottom<=panel.querySelector('.ranking-self').getBoundingClientRect().top+1 &&
       rect.top>=panel.querySelector('.ranking-podium').getBoundingClientRect().bottom-1
    }),'Last row is covered at '+width)
  }
  console.log('100 records, pinned podium and personal jump OK')
  standings.set(60,[])
  await page.setViewportSize({width:390,height:844})
  await page.goto(origin+'/?classic=1')
  // Exercise the profile shortcut without inferring or changing consent.
  await page.goto(origin+'/dna?distance=60&tab=form')
  const dna=page.locator('.account-dna')
  await dna.locator('.soc-lens').waitFor()
  await capture('dna-form')
  await dna.getByRole('link',{name:'Ranglistenfreigabe verwalten'}).click()
  await page.locator('.ranking-privacy').getByText('Veröffentlichung erlaubt',{exact:true}).waitFor()
  await capture('dna-consent')
  await page.getByRole('link',{name:'Zur Runner DNA · 60 m'}).click()
  await page.waitForURL(origin+'/dna?distance=60&tab=form')
  await dna.locator('.soc-lens').waitFor()
  for (const name of ['Form','60 m'])
    assert.equal(await dna.getByRole('button',{name,exact:true}).getAttribute('aria-pressed'),'true')
  assert.deepEqual(changes,[])
  await page.goto(origin+'/leaderboard?all=1')
  await board.locator('.soc-unclaimed').waitFor()
  assert.equal(distances.at(-1),60)
  assert.equal(await tabs.count(),3)
  for(const distance of [50,60,100])assert.equal(await tab(distance).getAttribute('aria-pressed'),String(distance===60))
  await noComparison()
  assert.match(await board.textContent(),/Noch keine öffentliche Zeit über 60 m/)
  assert.doesNotMatch(await board.textContent(),/Platz 1/)
  await capture('rankings-empty')

  // No inference from absence on the board. The actual consent is on.
  assert.doesNotMatch(await board.textContent(),/Profil ist privat/)
  await board.getByText('Freigaben prüfen').click()
  const privacy=page.locator('.ranking-privacy')
  const toggle=privacy.getByRole('checkbox')
  await privacy.getByText('Veröffentlichung erlaubt',{exact:true}).waitFor()
  assert.equal(await toggle.isChecked(),true)
  assert.deepEqual(changes,[])
  await capture('ranking-consent')
  // Leave the screen with a pending opt-out. Reopening must not issue an
  // early GET that could confirm the previous setting or enable a second PATCH.
  holdConsent=Promise.withResolvers()
  const before=consentReads, priorBoards=distances.length
  try {
    const patch=page.waitForRequest(req=>req.method()==='PATCH' && new URL(req.url()).pathname==='/rest/v1/users')
    await toggle.click()
    await patch
    await privacy.getByText('Wird gespeichert …',{exact:true}).waitFor()
    await privacy.getByText('Zur Rangliste · 60 m').click()
    await board.locator('.soc-rank-loading').waitFor()
    await openTools()
    await tools.getByRole('link',{name:'Freigaben',exact:true}).click()
    await toggle.waitFor()
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    assert.equal(distances.length,priorBoards,'Board read raced an outstanding privacy change')
    assert.equal(consentReads,before,'Read raced an outstanding privacy change')
    assert.ok(await toggle.isDisabled(),'Consent control must wait for the pending write')
    assert.ok(await toggle.evaluate(el=>el.indeterminate),'An outstanding write must stay visibly unconfirmed')
    assert.deepEqual(changes,[false])
  } finally {holdConsent.resolve();holdConsent=null}
  await privacy.getByText('Privat',{exact:true}).waitFor()
  assert.equal(consentReads,before+1)
  assert.equal(await toggle.isChecked(),false)
  await capture('ranking-private')
  mismatch=true
  await toggle.click()
  await privacy.getByRole('alert').waitFor()
  assert.equal(await toggle.isDisabled(),true)
  await capture('ranking-uncertain')
  mismatch=false
  await privacy.getByText('Erneut laden').click()
  await privacy.getByText('Privat',{exact:true}).waitFor()
  assert.equal(await toggle.evaluate(el=>el.indeterminate),false)
  assert.deepEqual(changes,[false,true])
  await toggle.click()
  await privacy.getByText('Veröffentlichung erlaubt',{exact:true}).waitFor()
  assert.equal(await toggle.isChecked(),true)
  await privacy.getByText('Zur Rangliste · 60 m').click()
  await board.locator('.soc-unclaimed').waitFor()
  assert.deepEqual(changes,[false,true,true])

  async function checkComparisonState(){
    await page.waitForURL(url=>url.pathname==='/leaderboard')
    const [href,state]=await page.evaluate(()=>[location.href,history.state])
    assert.deepEqual(Object.keys(state.usr),['rankingTicket'])
    assert.match(state.usr.rankingTicket,/^[a-f0-9-]{36}$/)
    for(const {user} of [owner,neon,sky]){
      assert.ok(!JSON.stringify([href,state]).includes(user.id),'Account ID in navigation state')
    }
  }
  // The selected third row wins over the nearest time. Revocation during
  // navigation must not silently replace this runner with another.
  for(const available of [true,false]){
    standings.set(60,available?race:race.slice(0,2))
    await page.goto(origin+'/home?distance=60&mode=solo')
    await page.locator('.sr-board-body a').filter({hasText:'Skyline'}).click()
    await checkComparisonState()
    if(available){
      await match.filter({hasText:'Skyline'}).waitFor()
      assert.match(await match.textContent(),/316\s*ms/)
      await capture('rankings-picked')
      await page.reload()
      await checkComparisonState()
      await board.getByText('Dieser Vergleich ist nicht mehr verfügbar.').waitFor()
      assert.equal(await match.count(),0)
      await board.getByRole('button',{name:'Mit Skyline vergleichen'}).click()
      await match.filter({hasText:'Skyline'}).waitFor()
    }else{
      await board.getByText('Dieser Vergleich ist nicht mehr verfügbar.').waitFor()
      assert.equal(await match.count(),0)
      assert.doesNotMatch(await board.textContent(),/Skyline/)
    }
  }

  // A rival visible on Home has opted out by the time the full list arrives.
  standings.set(60,[score(1,owner,8104),score(2,sky,8420)])
  await page.goto(origin+'/home?distance=60&mode=solo')
  await page.locator('.sr-board-title[aria-label*="NeonRush"]').click()
  await checkComparisonState()
  await board.getByText('Dieser Vergleich ist nicht mehr verfügbar.').waitFor()
  assert.equal(await match.count(),0)
  assert.equal(await rows.count(),2)
  assert.doesNotMatch(await board.textContent(),/NeonRush/)
  await capture('rankings-unavailable')

  standings.set(60,race)
  await page.goto(origin+'/leaderboard?distance=60&all=1')
  await standing.waitFor()
  assert.equal(await match.count(),0)
  assert.match(await standing.textContent(),/#2/)
  assert.deepEqual(await rows.evaluateAll(lines=>lines.map(line=>line.dataset.rank)),['1','2','3'])
  await capture('rankings')
  const neonChoice=board.getByRole('button',{name:'Mit NeonRush vergleichen',exact:true})
  await neonChoice.click()
  await match.filter({hasText:'NeonRush'}).waitFor()
  assert.match(await match.textContent(),/4\s*ms/)
  assert.deepEqual(await match.locator('.soc-duo strong').allTextContents(),['8,104 s','8,100 s'])
  await match.getByRole('button',{name:'Vergleich schließen'}).click()
  await match.waitFor({state:'detached'})
  assert.ok(await neonChoice.evaluate(el=>el===document.activeElement))
  assert.equal(await neonChoice.getAttribute('aria-pressed'),'false')
  // Keep the direct switch from an open comparison in the smoke as well.
  await neonChoice.click()
  await match.filter({hasText:'NeonRush'}).waitFor()
  const versus=board.locator('.soc-versus[aria-label="Mit Skyline vergleichen"]')
  const beforeChoice=distances.length
  const historyLength=await page.evaluate(()=>history.length)
  await versus.click()
  await match.filter({hasText:'Skyline'}).waitFor()
  assert.equal(await versus.getAttribute('aria-pressed'),'true')
  assert.match(await match.textContent(),/316\s*ms/)
  await capture('rankings-versus')
  await checkComparisonState()
  assert.equal(await page.evaluate(()=>history.length),historyLength)
  assert.equal(distances.length,beforeChoice,'Selecting another runner refetched the board')
  assert.ok(await match.evaluate(el=>document.activeElement===el))
  await page.reload()
  await board.getByText('Dieser Vergleich ist nicht mehr verfügbar.').waitFor()
  assert.equal(await match.count(),0)
  assert.equal(await board.locator('.soc-versus[aria-pressed=true]').count(),0)
  await page.evaluate(()=>{Object.defineProperty(crypto,'randomUUID',{value:undefined,configurable:true})})
  try {
    await versus.click()
    await match.filter({hasText:'Skyline'}).waitFor()
    assert.match(await page.evaluate(()=>history.state.usr.rankingTicket),/^[0-9a-f]{32}$/)
  } finally {
    await page.evaluate(()=>Reflect.deleteProperty(crypto,'randomUUID'))
  }

  // Another board entry for the same distance must not inherit this pick.
  await page.locator('.aero-dock a[href="/leaderboard"]').click()
  await page.waitForURL(origin+'/leaderboard')
  // The URL changes before React commits the new visit. The previous
  // board already has the same NeonRush button, so it cannot signal that
  // the old comparison has been removed.
  await match.waitFor({state:'detached'})
  await neonChoice.waitFor()
  assert.equal(await match.count(),0)
  await neonChoice.click()
  await page.waitForFunction(()=>!!history.state?.usr?.rankingTicket)
  await checkComparisonState()
  await page.goBack()
  await board.getByText('Dieser Vergleich ist nicht mehr verfügbar.').waitFor()
  assert.equal(await match.count(),0)
  await page.goForward()
  await match.filter({hasText:'NeonRush'}).waitFor()

  // Hold 50 m while switching again. Neither stale data nor invalid ranks can be displayed.
  holdFifty=Promise.withResolvers()
  try {
    await Promise.all([
      page.waitForRequest(req=>req.method()==='POST'&&new URL(req.url()).pathname===rpc&&req.postDataJSON().p_distance_m===50),
      tab(50).click()
    ])
    await board.locator('.soc-rank-loading').waitFor()
    await board.getByRole('status').filter({hasText:'Rangliste wird geladen'}).waitFor()
    await capture('rankings-loading')
    assert.equal(await rows.count(),0)
    await noComparison()
    await tab(100).click()
    await board.getByRole('alert').filter({hasText:'Rangliste konnte nicht geladen werden'}).waitFor()
  } finally {
    holdFifty.resolve()
    holdFifty=null
  }
  assert.equal(await board.locator('.soc-unclaimed').count(),0)
  assert.equal(await rows.count(),0)
  await noComparison()
  await capture('rankings-error')
  standings.set(100,[score(1,sky,13200),score(2,neon,13900)])
  await board.getByRole('button',{name:/Erneut laden/i}).press('Enter')
  await rows.first().filter({hasText:'Skyline'}).waitFor()
  assert.ok(await board.locator('.soc-results').evaluate(el=>el===document.activeElement),
    'Retry lost focus when the button was removed')
  assert.equal(await tab(100).getAttribute('aria-pressed'),'true')
  await noComparison()
  await tab(50).click()
  await rows.first().filter({hasText:'AeroPilot'}).waitFor()
  assert.equal(await match.count(),0)
  await versus.click()
  await match.filter({hasText:'Skyline'}).waitFor()
  await checkFaces(board,'zoe',1)
  assert.match(await standing.textContent(),/#1/)
  assert.equal(distances.at(-1),50)
  assert.ok(!distances.includes(75))

  await openTools()
  await tools.getByRole('link',{name:'Rekorde'}).click()
  const ready=records.locator('.record-board[aria-busy=false]')
  const own=ready.locator('.soc-row.soc-earned').filter({hasText:'AeroPilot'})
  await own.waitFor()
  assert.equal(await board.count(),0)
  assert.match(await ready.getAttribute('aria-label'),/50 m/)
  // The storage order can differ from the validated public rank order.
  standings.set(60,[...race].reverse())
  await recordDistance(60)
  await ready.and(records.locator('[aria-label*="60 m"]')).waitFor()
  await own.waitFor()
  assert.deepEqual(await ready.locator('.soc-row strong').allTextContents(),['8,100 s','8,104 s','8,42 s'])
  await checkFaces(ready,'zoe',2)
  standings.set(60,race)
  await capture('rankings-records')
  for(const metric of ['speed','acceleration','wins','streak','duels']){
    await openFilters()
    await filters.getByRole('combobox',{name:/Kategorie/}).selectOption(metric)
    await applyFilters()
    await own.waitFor()
    const value=await own.locator('strong').textContent()
    assert.equal(value,metric==='speed'?'3,6 km/h':metric==='acceleration'?'1,00 m/s²':'1')
  }
  await records.getByRole('tab',{name:'Wertung'}).click()
  await ready.and(records.locator('[aria-label*="Duellsiege"]')).waitFor()
  await own.waitFor()
  assert.match(await ready.getAttribute('aria-label'),/Duellsiege/)
  await checkFaces(ready,'zoe',1)
  // A public aggregate can cover duels outside the loaded private history.
  const personal=records.locator('.record-personal')
  await personal.getByText('Kein abgeschlossenes Duell im geladenen Verlauf (max. 150 Einträge).',{exact:true}).waitFor()
  assert.equal(await own.locator('small').textContent(),'Du · 1 Duell')
  assert.doesNotMatch(await personal.textContent(),/0 Siege|0 Duelle/)
  await capture('rankings-ladder')
  await page.goto(origin+'/leaderboard?classic=1')
  await records.getByRole('tab',{name:'Rivalen',selected:true}).waitFor()
  await records.getByRole('link',{name:'Meine Rennen',exact:true}).waitFor()
  assert.equal(await records.locator('.record-totals').count(),0)
  assert.equal(await records.getByRole('link',{name:'Meine Rennen'}).getAttribute('href'),'/stats?history=1')
  await records.getByText('Im geladenen Verlauf fehlt ein 1v1 mit beiden Zielzeiten.',{exact:true}).waitFor()
  assert.equal(await page.locator('.runnit-legends,.runnit-game-dock').count(),0)
  await records.getByText(/bis zu 150 geladenen Verlaufseinträgen/).waitFor()
  await capture('rankings-rivals')
  showPair=true
  await page.reload()
  const showdown=records.locator('.record-pair')
  await showdown.waitFor()
  await records.locator('.record-totals').waitFor()
  assert.equal(await records.getByRole('link',{name:'Meine Rennen'}).count(),0)
  assert.equal(await showdown.locator(head).getAttribute('href'),portrait('zoe'))
  assert.equal(await showdown.locator('.sr-crest').count(),1)
  assert.equal(await showdown.locator('div').last().locator('.sr-crest').count(),1)
  showPair=false
  standings.set(100,[score(1,owner,13210)])
  await records.getByRole('tab',{name:'Rekorde'}).click()
  await recordDistance(100)
  await ready.and(records.locator('[aria-label*="100 m"]')).waitFor()
  await own.waitFor()
  assert.match(await records.locator('.record-filter').getAttribute('aria-label'),/100 m/)
  assert.equal(await board.count(),0)
  assert.equal(distances.at(-1),100)
  await capture('rankings-100')
  await checkFaces(ready,'zoe',1)
  await records.getByRole('tab',{name:'Rivalen'}).click()
  assert.equal(await records.getByRole('link',{name:'Neues Duell'}).getAttribute('href'),'/map?distance=100')
  await records.getByRole('tab',{name:'Rekorde'}).click()
  await records.getByRole('link',{name:'Zeitvergleich'}).click()
  await rows.first().filter({hasText:'AeroPilot'}).waitFor()
  assert.equal(distances.at(-1),100)

  // Old bookmarks must leave neither an archive selector nor a private query behind.
  async function checkRetiredLink(query){
    const from=distances.length
    await page.goto(origin+'/leaderboard?'+query)
    await page.waitForURL(origin+'/leaderboard')
    await rows.nth(1).waitFor()
    assert.equal(await records.count(),0)
    assert.equal(await tab(60).getAttribute('aria-pressed'),'true')
    assert.doesNotMatch(await board.textContent(),/75 m|Archiv/)
    assert.equal(await board.locator('a[href*="distance=75"]').count(),0)
    assert.deepEqual(distances.slice(from),[60])
  }
  await checkRetiredLink('distance=75&tab=records')

  // Same board, same device and two identical public names. Only the live
  // session ID can select a private portrait, including after switching.
  standings.set(60,[{...race[0],username:'AeroPilot'},race[1],race[2]])
  await login(neon,teamLook(0,false))
  const recordURL=origin+'/leaderboard?view=records&distance=60'
  await page.goto(recordURL)
  await ready.locator('.soc-row').nth(2).waitFor()
  await checkFaces(ready,'zak',1)
  assert.equal(await ready.locator('.soc-row').nth(1).locator('.sr-crest').count(),1)

  // Also expire this session while the result is still mounted. A reload
  // would hide stale portraits by clearing the entire React tree.
  const signedInDocument=await page.evaluateHandle(()=>document)
  viewer=null
  await page.evaluate(key=>{
    localStorage.removeItem(key)
    const channel=new BroadcastChannel(key)
    channel.postMessage({event:'SIGNED_OUT',session:null})
    channel.close()
  },sessionKey)
  await records.locator('.soc-row.soc-earned').waitFor({state:'detached'})
  // A real sign-out takes the guest to Home. Check removal in the same
  // document before reopening the three public records as a guest.
  await page.waitForURL(origin+'/home')
  await records.waitFor({state:'detached'})
  assert.ok(await signedInDocument.evaluate(doc=>doc===document))
  await signedInDocument.dispose()
  assert.equal(await page.locator(head).count(),0)
  await page.goto(recordURL)
  await ready.locator('.soc-row').nth(2).waitFor()
  await checkFaces(ready)
  standings.set(60,race)
  await page.goto(origin+'/leaderboard?distance=60&all=1')
  await rows.nth(1).filter({hasText:'AeroPilot'}).waitFor()
  await noComparison()
  assert.equal(distances.at(-1),60)
  await capture('rankings-guest')
  // Only public tab and distance survive the login boundary. A guest may
  // back out of login or resume it with a session after a browser reload.
  await checkRetiredLink('view=records&distance=75&invite=discard')
  const signIn=records.getByRole('link',{name:'Anmelden',exact:true})
  await page.goto(origin+'/leaderboard?view=records&distance=50&invite=discard')
  await recordDistance(100)
  await page.waitForURL(origin+'/leaderboard?view=records&distance=100')
  await page.reload()
  await openFilters()
  await filters.getByRole('button',{name:'100 m',pressed:true}).waitFor()
  await applyFilters()
  for(const [name,id,link] of [
    ['Wertung','ladder',records.getByRole('link',{name:'Für deine Bilanz anmelden'})],
    ['Rivalen','rivals',signIn]
  ]){
    const path='/leaderboard?view=records&tab='+id+'&distance=100'
    const loginPath='/login?next='+encodeURIComponent(path)
    await records.getByRole('tab',{name}).click()
    await page.waitForURL(origin+path)
    assert.equal(await link.getAttribute('href'),loginPath)
    await link.click()
    await page.waitForURL(origin+loginPath)
    await page.locator('#account-password').waitFor()
    if(id==='ladder')await page.goBack()
    else{
      await login(owner,teamLook(1,false))
      await page.reload()
    }
    await page.waitForURL(origin+path)
    await records.getByRole('tab',{name,selected:true}).waitFor()
  }
  assert.equal(await records.getByRole('link',{name:'Neues Duell'}).getAttribute('href'),'/map?distance=100')
  await capture('rankings-return')
  // The same two accounts also share this device at the finish. Exercise
  // a replacement while mounted and a sign-out without reloading the tab.
  const now=Date.now()
  await page.clock.install({time:new Date(now)})
  await page.clock.pauseAt(new Date(now+1000))
  await page.goto(origin+'/demo?distance=60')
  const sameDocument=await page.evaluateHandle(()=>document)
  const finish=page.locator('.sr-preview[data-sprint=finished]')
  async function checkFinish(model){
    await page.locator('.sr-preview[data-sprint=countdown]').waitFor()
    assert.equal(await page.locator('.st-clock-runner image').getAttribute('href'),portrait(model))
    await page.clock.fastForward(11500)
    await finish.waitFor({state:'attached'})
    assert.equal(await finish.locator('.demo-finish-portrait').count(),0)
    assert.match(await finish.evaluate(el=>getComputedStyle(el).backgroundImage),/street\/finish\.webp/)
    await page.screenshot({path:resolve(output,'profile-finish-'+model+'.png'),animations:'disabled'})
  }
  async function changeSession(session){
    viewer=session
    await page.evaluate(([key,session])=>{
      if(session)localStorage.setItem(key,JSON.stringify(session))
      else localStorage.removeItem(key)
      const channel=new BroadcastChannel(key)
      channel.postMessage({event:session?'SIGNED_IN':'SIGNED_OUT',session})
      channel.close()
    },[sessionKey,session])
    await finish.waitFor({state:'detached'})
    assert.ok(await sameDocument.evaluate(doc=>doc===document))
  }
  await checkFinish('zoe')
  await changeSession(neon)
  await checkFinish('zak')
  await changeSession(null)
  await page.waitForURL(origin+'/home')
  await sameDocument.dispose()
  await context.close()
  assert.deepEqual(errors,[])
} finally { await browser.close() }
