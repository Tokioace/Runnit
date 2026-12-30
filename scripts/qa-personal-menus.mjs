import {sceneOffset,setSceneTime} from './qa-scene-time.mjs'
// Offline integrated test, built with VITE_RUNNIT_PODIUM_ENABLED=true.
// No real account, data, location, ranking changes or notifications.
import { createRequire } from 'node:module'
import { mkdir } from 'node:fs/promises'
import { resolve,sep } from 'node:path'
import assert from 'node:assert/strict'
import { teamLook,preferenceKey,runnerArtVersion } from '../src/street/motion/settings.ts'
import { encodePodiumLook } from '../src/db/sprintPages.ts'

const journey=process.argv.includes('--journey')
const savedLook=process.argv.includes('--look')
const medals=process.argv.includes('--medals')
const comparisonReturn=process.argv.includes('--return')
const scrollbar=process.argv.includes('--scrollbar')
const largeBoard=process.argv.includes('--large-board')
const pinned=process.argv.includes('--pinned')
const regionConsent=process.argv.includes('--region-consent')
const regions=regionConsent||process.argv.includes('--regions')
const regionsOff=process.argv.includes('--regions-off')
const noWebGL=process.argv.includes('--no-webgl')
const weather=process.argv.includes('--weather')
const relief=process.argv.includes('--relief')
const trafficClip=process.argv.includes('--traffic')
const monaco=process.argv.includes('--monaco')
const climate=monaco||weather||relief||trafficClip||process.argv.includes('--sky')
const follow=process.argv.includes('--follow')
const lights=process.argv.includes('--lights')
const turning=process.argv.includes('--turn')
const eventFlight=journey || process.argv.includes('--event')
const collide=process.argv.includes('--collide')
if(collide)assert.ok(eventFlight && process.argv.includes('--rotate') && process.argv.includes('--locate'),
  'Use --collide with --event --rotate --locate')
const eventGroup=eventFlight && process.argv.includes('--group')
const ownEvent=eventFlight && process.argv.includes('--own')
const still=eventFlight && process.argv.includes('--still')
const editorMap=process.argv.includes('--editor-map')
const guidance=process.argv.includes('--guidance')
const portrait=(eventFlight||editorMap) && process.argv.includes('--compact')?{width:320,height:568}:
  eventFlight && process.argv.includes('--large')?{width:440,height:956}:{width:390,height:844}
const wide=eventFlight && process.argv.includes('--landscape')
const viewport=wide?{width:portrait.height,height:portrait.width}:portrait
const streetNames=climate||editorMap||process.argv.includes('--street-names')
const alley=eventFlight||turning||streetNames||process.argv.includes('--alley')
const root=resolve(process.argv[2]||'dist')
const out=resolve(process.argv[3])
await mkdir(out,{recursive:true})
const origin='http://127.0.0.1:4173'
const service='https://runnit-preview.invalid'
const sub='10000000-0000-4000-8000-000000000001'
const otherSub='10000000-0000-4000-8000-000000000004'
const eventHost=ownEvent?sub:'10000000-0000-4000-8000-000000000002'
const session_id='20000000-0000-4000-8000-000000000001'
const session={access_token:'header.'+Buffer.from(JSON.stringify({sub,session_id})).toString('base64url')+'.sig',
  refresh_token:'local-fixture',expires_at:Math.floor(Date.now()/1000)+3600,
  user:{id:sub,user_metadata:{display_name:'AeroPilot'},app_metadata:{provider:'email'},aud:'authenticated'}}
const neon=climate&&process.argv.includes('--neon')
const look=neon?{...teamLook(0,false),face:5,hair:8,tint:5,top:4,legs:2,shoes:5,fabric:4,accent:3}:
  {...teamLook(1,true),face:3,hair:7,tint:1,skin:2,accent:1}
const leaders=[teamLook(0,false),look,{...teamLook(1,false),skin:4,hair:9,face:4,top:4,accent:2,fabric:1}]
const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  const context=await browser.newContext({viewport,hasTouch:true,isMobile:true,
    reducedMotion:follow||lights||turning||(eventFlight&&!still)?'no-preference':'reduce',serviceWorkers:'block',deviceScaleFactor:medals?3:turning?1.5:alley||savedLook||scrollbar?2:1})
  const page=await context.newPage()
  if(sceneOffset)await page.addInitScript(setSceneTime,sceneOffset)
  page.setDefaultTimeout(eventFlight||streetNames?90000:25000)
  let viewer=session
  let published=null,own=2,navigationOnly=false,total=291
  const errors=[],offsets=[]
  const reads=[]
  let rejectCity=false,recordUpdate=false
  const requests=[]
  if(noWebGL)await context.addInitScript(()=>
    Object.defineProperty(window,'WebGL2RenderingContext',{value:undefined}))
  if(regions)await context.addInitScript(consent=>{
    window.mockLocation=consent?'ok':'denied'
    if(consent){
      window.locationChecks=0
      Object.defineProperty(navigator,'permissions',{configurable:true,value:{query:async()=>({state:'granted'})}})
    }
    Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(done,fail){
      if(consent)window.locationChecks++
      if(window.mockLocation==='denied')return fail({code:1})
      const fix=()=>done({timestamp:Date.now(),coords:{latitude:52.520419,longitude:13.408067}})
      if(consent&&window.mockLocation==='hold')window.releaseFix=fix
      else fix()
    }}})
  },regionConsent)
  const names=['NeonRush','BlueSky','Skyline']
  page.on('pageerror',err=>errors.push(err.message))
  await context.routeWebSocket('**/*',ws=>ws.close())
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    const send=json=>route.fulfill({json})
    if(regions && url.origin==='https://photon.komoot.io' && path==='/reverse'){
      requests.push([url.searchParams.get('lat'),url.searchParams.get('lon')])
      return send({features:[{properties:{name:'Berlin',country:'Deutschland',countrycode:'DE',osm_type:'R',osm_id:62422,type:'city'}}]})
    }
    if(regions && url.origin==='https://photon.komoot.io' && path==='/api/' &&
       url.searchParams.get('q')==='Berlin' && url.searchParams.get('layer')==='city')
      return send({features:[{properties:{name:'Berlin',country:'Deutschland',countrycode:'DE',osm_type:'R',osm_id:62422,type:'city'}}]})
    if(regions && url.origin==='https://photon.komoot.io' && path==='/api/' &&
       url.searchParams.get('q')==='Frankreich' && url.searchParams.get('layer')==='country')
      return send({features:[{properties:{name:'Frankreich',countrycode:'FR',type:'country'}}]})
    if(url.origin===origin && req.method()==='GET' && !path.startsWith('/api/')){
      if(path==='/init')return route.fulfill({body:'<!doctype html>',contentType:'text/html'})
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
    }
    if(url.origin===service && req.headers().authorization==='Bearer '+(viewer?.access_token??'preview-not-a-real-key')){
      if(req.method()==='GET'){
        if(viewer&&path==='/auth/v1/user')return send(viewer.user)
        if(eventFlight && path==='/rest/v1/users' && url.searchParams.get('id')==='in.('+eventHost+')')
          return send([{id:eventHost,username:ownEvent?'AeroPilot':'NeonRush'}])
        if(viewer&&path==='/rest/v1/users')return send([{id:viewer.user.id,leaderboard_opt_in:true}])
        if(editorMap&&path==='/rest/v1/private_courses')return send([])
        if(['/rest/v1/duels','/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path))return send([])
      }
      if(req.method()==='POST' && path.startsWith('/rest/v1/rpc/')){
        const args=req.postDataJSON()
        if(journey && args.p_user_id===sub && args.p_action==='list'){
          const version='30000000-0000-4000-8000-000000000022'
          if(path.endsWith('/rival_contacts'))return send({ok:true,contacts:[
            {id:otherSub,name:'Skyline',state:'accepted',version},
          ]})
          if(path.endsWith('/rival_inbox'))return send({ok:true,requests:0,plans:0,unread:1,
            threads:[{peer_id:otherSub,version,unread:1,plan:false}]})
        }
        if(path.endsWith('/rival_crew_inbox') && viewer){
          assert.deepEqual(args,{p_user_id:viewer.user.id,p_action:'list',p_delivery:[]})
          return send({ok:true,crews:[],delivery:[]})
        }
        if(path.endsWith('/rival_inbox') && ['activity','activity_preview'].includes(args.p_action) && viewer && args.p_user_id===viewer.user.id)
          return send({ok:true,requests:0,plans:0,unread:1,latest_us:1798560000000000,threads:[],
            ...(args.p_action==='activity_preview'?{preview:'Bereit für 60 m?'}:{})})
        if(path.endsWith('/list_beta_runnit_records'))return send([])
        if(regions && path.endsWith('/list_runnit_record_page')){
          const offset=args.p_offset
          assert.deepEqual(args,{p_metric:'speed',p_scope:'country',p_country:'DE',p_city:null,p_offset:offset})
          const rows=Array.from({length:100},(_,i)=>{
            const rank=offset+i+1
            // One return to the app swaps the leaders. The viewer overtakes
            // two neighbours, while every other row keeps its original ID.
            const runner=recordUpdate?({1:2,2:1,278:280,279:278,280:279}[rank]??rank):rank
            return {rank_position:rank,user_id:runner===280?sub:'speed-'+runner,
              username:runner===280?'AeroPilot':'Runner'+runner,
              metric_value:rank<280?5+(280-rank)/50:5-(rank-280)/300,races_count:8,wins_count:4}
          })
          return send({total:1000,revision:(recordUpdate?'c':'b').repeat(32),rows})
        }
        if(path.endsWith('/list_runnit_sprint_page')){
          if(regions||regionsOff){
            const {p_distance_m,p_scope,p_country,p_city}=args
            reads.push([p_distance_m,p_scope,p_country,p_city])
            if(p_scope==='city' && rejectCity)return route.fulfill({status:403,json:{message:'Offline fixture'}})
            const start={global:0,country:1,city:2}[p_scope]
            const rows=Array.from({length:8-start},(_,i)=>{
              const n=i+start
              const other=regionConsent&&n===1
              return {rank_position:i+1,user_id:n===2?sub:other?otherSub:'user-'+n,
                username:n===2?'AeroPilot':other?'BlueSky':'Runner'+n,
                metric_value:8100+13*n,races_count:1,wins_count:1,look:null}
            })
            return send({total:rows.length,rows,revision:'a'.repeat(32)})
          }
          offsets.push(args.p_offset)
          if(largeBoard){
            assert.equal(args.p_limit,args.p_offset?1000:undefined)
            await new Promise(done=>setTimeout(done,500))
          }
          const rows=Array.from({length:Math.min(args.p_limit??100,total-args.p_offset)},(_,i)=>{
            const n=args.p_offset+i+1
            // Only the viewer improves. The previous winner keeps the same id, time and shared look.
            const overtaken=medals&&own===1&&n===2
            const other=overtaken?1:n
            const ms=medals&&own===1&&n<=2?8100+13*(n-2):8100+13*(n-1)
            return {rank_position:n,user_id:n===own?sub:'user-'+other,username:n===own?'AeroPilot':names[other-1]??'Run'+other,
              metric_value:ms,races_count:1,wins_count:1,look:!pinned&&n<=3&&leaders[n-1]?encodePodiumLook(leaders[n-1]):null}
          })
          return send({total,rows,revision:(medals&&own===1?'d':'a').repeat(32),...(largeBoard?{max_page_size:1000}:{})})
        }
        if(path.endsWith('/runnit_podium_look') && viewer && args.p_user_id===viewer.user.id){
          if(args.p_action==='share')published=args.p_look
          if(args.p_action==='remove')published=null
          return send({look:published})
        }
      }
    }
    // On secondary screens simulate unavailable unrelated services (tiles,
    // race invitations etc.). Only asserting chat navigation on those pages.
    if(navigationOnly && !path.endsWith('/rival_inbox'))return route.abort()
    errors.push(req.method()+' '+path)
    return route.abort()
  })
  await page.goto(origin+'/init')
  await page.evaluate(values=>{for(const [k,v] of values)localStorage.setItem(k,v)},[
    ['sb-runnit-preview-auth-token',JSON.stringify(session)],
    [preferenceKey(sub,'runner'),JSON.stringify(look)],
    [preferenceKey(sub,'chatPreview'),'on'],
  ])
  // A legal portrait drop puts the badge over the GPS button after a
  // 390×844 → 844×390 rotation. Only project it clear for this layout.
  const preferred=JSON.stringify({x:.935,y:.215})
  const positionKey=preferenceKey(sub,'chatPosition')
  if(collide)await page.evaluate(([key,value])=>localStorage.setItem(key,value),[positionKey,preferred])
  const orb=page.locator('.chat-orb')
  const point=async()=>{
    await orb.waitFor()
    return orb.evaluate(el=>{
      const b=el.getBoundingClientRect()
      return {x:b.x+b.width/2,y:b.y+b.height/2}
    })
  }
  const capture=async name=>{
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(300)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.screenshot({path:resolve(out,name+'.jpg'),quality:92,animations:'disabled'})
  }
  const checkNames=async tag=>{
    if(!streetNames)return
    const labels=page.locator('.runnit-street-names span')
    await labels.first().waitFor({timeout:15000})
    const visible=await labels.evaluateAll(elements=>elements.map(el=>({
      name:el.textContent,size:parseFloat(getComputedStyle(el).fontSize),
      events:getComputedStyle(el).pointerEvents,
    })))
    const keys=visible.map(item=>item.name.normalize('NFC').toLowerCase())
    console.log(tag,keys)
    assert.equal(new Set(keys).size,keys.length,'Duplicate street names')
    assert.ok(visible.every(item=>item.size<=12 && item.events==='none'))
  }
  const checkCircle=async(tag,marker)=>{
    if(!guidance)return
    const circle=page.locator('.map-gps-circle path:first-child')
    await circle.waitFor({timeout:5000})
    assert.equal(await circle.count(),1)
    const box=await circle.boundingBox(),pin=await page.locator(marker).boundingBox()
    const dx=Math.abs(box.x+box.width/2-pin.x-pin.width/2)
    const dy=Math.abs(box.y+box.height/2-pin.y-pin.height/2)
    console.log(tag,'GPS area',box.width,box.height,dx,dy)
    assert.ok(box.width>=8 && box.height>0 && dx<2 && dy<box.height*.16+2)
    assert.equal(await circle.evaluate(el=>getComputedStyle(el).pointerEvents),'none')
    if(tag==='flat')assert.ok(Math.abs(box.width-box.height)<1)
    if(tag==='alley')assert.ok(box.height<box.width*.8)
  }
  const reachable=async target=>assert.ok(await target.evaluate(el=>{
    const b=el.getBoundingClientRect()
    return b.top>=0 && b.left>=0 && b.bottom<=innerHeight && b.right<=innerWidth &&
      el.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2))
  }),String(target)+' outside the screen or obstructed')
  const near=async(x,y)=>{
    const p=await point()
    assert.ok(Math.abs(p.x-x)<4 && Math.abs(p.y-y)<4,'position '+JSON.stringify(p)+' expected '+[x,y])
  }
  const crew='.sr-bar a[href="/rivals?tab=crew"]'
  const more='.ranking-more summary'
  const hundred='.ranking-rail .soc-tabs button:last-child'
  const sets='.kit-studio .kit-collection'
  const unobstructed=async(...selectors)=>{
    for(const selector of selectors){
      const control=page.locator(selector)
      await control.waitFor()
      assert.ok(await control.evaluate(el=>{
        const box=el.getBoundingClientRect()
        const hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)
        const parts=document.querySelectorAll('.chat-orb,.chat-orb-tail,.chat-orb>strong')
        return el.contains(hit) && [...parts].every(part=>{
          const b=part.getBoundingClientRect()
          return b.right<=box.left || b.left>=box.right || b.bottom<=box.top || b.top>=box.bottom
        })
      }),'Obstructed control '+selector)
    }
  }
  const cdp=await context.newCDPSession(page)
  const drag=async(x,y,avoid=[])=>{
    const before=page.url(),start=await point()
    const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points})
    await touch('touchStart',[start])
    for(let i=1;i<=6;i++)await touch('touchMove',[{x:start.x+(x-start.x)*i/6,y:start.y+(y-start.y)*i/6}])
    if(avoid.length){
      await page.waitForTimeout(80)
      await near(x,y) // even a colliding destination stays under the fingertip
    }
    await touch('touchEnd',[])
    await page.waitForTimeout(260)
    assert.equal(page.url(),before)
    if(avoid.length)await unobstructed(...avoid)
    else await near(x,y)
  }
  async function savePrivateRunner(){
    // Switch the body and save an unmistakable local look. Capture the
    // notification synchronously, before any navigation or second render.
    const keys=[preferenceKey(sub,'runner'),preferenceKey(sub,'runnerArt')]
    await page.goto(origin+'/runner')
    await orb.locator('strong').waitFor()
    await unobstructed(sets,'.kit-samples')
    await drag(viewport.width-56,56,[sets,'.kit-samples'])
    await page.locator('.kit-models').getByRole('button',{name:'Mann',exact:true}).click()
    const select=async(section,name)=>{
      await page.locator('.kit-options').getByRole('button',{name:section,exact:true}).click()
      await page.locator('.kit-samples').getByRole('button',{name,exact:true}).click()
    }
    await select('Gesicht','Kantig')
    await select('Haare','Mohawk')
    await page.locator('.kit-tabs').getByRole('button',{name:'Haarfarbe'}).click()
    await page.locator('.kit-samples').getByRole('button',{name:'Rot',exact:true}).click()
    await page.locator('.kit-canvas[data-team=Zak]:visible').waitFor({timeout:60000})
    await page.evaluate(([runner,art])=>{
      window.addEventListener('runnit:outfit',()=>{
        const saved=JSON.parse(localStorage.getItem(runner))
        const image=JSON.parse(localStorage.getItem(art))
        window.sameLook=!!image?.portrait && Object.keys(saved).every(k=>image.look[k]===saved[k])
      },{once:true})
    },keys)
    await page.getByRole('button',{name:'Look speichern'}).click({timeout:60000})
    await page.getByText('Auf diesem Gerät gespeichert.',{exact:true}).waitFor()
    const kit=await page.evaluate(([runner])=>JSON.parse(localStorage.getItem(runner)),keys)
    assert.deepEqual([kit.model,kit.face,kit.hair,kit.tint],[0,5,8,5])
    assert.equal(await page.evaluate(()=>window.sameLook),true,'Stale portrait on the first change notification')
    const portrait=()=>page.waitForFunction(key=>{
      const image=document.querySelector('.chat-orb-runner image')
      return image?.href.baseVal===JSON.parse(localStorage.getItem(key))?.portrait
    },keys[1])
    await portrait()
    await unobstructed(sets,'.kit-samples button[aria-pressed=true]')
    await capture('saved')
    // Simulate an updated locker on the same account while a confirmation
    // dialog is open. The old view must never delete the replacement.
    await page.getByRole('button',{name:'Meine Looks'}).click()
    const locker=page.getByRole('dialog',{name:'Meine Looks'})
    await locker.getByRole('button',{name:'Look 1 ablegen'}).tap()
    await locker.getByRole('button',{name:'Look 1 entfernen'}).tap()
    const slot=preferenceKey(sub,'locker-1')
    const broken=process.argv.includes('--broken-preview')
    const changed=JSON.stringify({look:teamLook(1,false),...(broken?
      {art:'data:image/webp;base64,AAAA',...runnerArtVersion}:{})})
    if(broken)await page.evaluate(()=>{
      window.badThumbnail=false
      document.addEventListener('error',event=>{
        if(event.target instanceof HTMLImageElement && event.target.src==='data:image/webp;base64,AAAA')
          window.badThumbnail=true
      },true)
    })
    await page.evaluate(([key,raw])=>localStorage.setItem(key,raw),[slot,changed])
    await locker.getByRole('button',{name:'Ja',exact:true}).tap()
    await locker.getByRole('status').filter({hasText:'Platz geändert'}).waitFor()
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),slot),changed)
    await locker.getByRole('button',{name:'Look 2 ablegen'}).tap()
    await locker.getByRole('button',{name:'Look 2 anprobieren'}).waitFor()
    if(broken){
      await page.waitForFunction(()=>window.badThumbnail)
      const replacement=locker.getByRole('button',{name:'Look 1 anprobieren'}).locator('svg[data-view="body"] image')
      await replacement.waitFor({timeout:30000})
      assert.equal(await page.evaluate(key=>localStorage.getItem(key),slot),changed)
      assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),keys[0]),kit)
      console.log('Truncated preview regenerated, stored slot and active runner unchanged')
    }
    await capture('locker')
    await locker.getByRole('button',{name:'Looks schließen'}).tap()
    await portrait()
    await page.setViewportSize({width:320,height:568})
    await page.waitForTimeout(300)
    await unobstructed(sets,'.kit-samples button[aria-pressed=true]')
    await capture('saved-small')
    await page.setViewportSize(viewport)
    leaders[own-1]=null
    await page.locator('.aero-dock a[aria-label="Rangliste"]').click()
    await page.locator('.podium-place[data-place="2"] .podium-pose[data-model="0"]').waitFor({timeout:60000})
    await page.waitForFunction(()=>document.querySelectorAll('.podium-pose').length===3,null,{timeout:60000})
    await page.getByText('Dein Look · Nur für dich',{exact:true}).waitFor()
    await portrait()
    await capture('private')
    assert.equal(published,null)
    // An updated local portrait does not change the body on the podium.
    // Recreating even identical pixels briefly drops the pose on WebKit.
    const pose=page.locator('.podium-place.soc-earned .podium-pose')
    await pose.evaluate(el=>el.decode())
    const stayed=await pose.evaluate(async(el,key)=>{
      const source=el.currentSrc
      const nextPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      window.dispatchEvent(new StorageEvent('storage',{key}))
      await nextPaint()
      if(!el.isConnected || source!==el.currentSrc)return false
      window.dispatchEvent(new Event('runnit:outfit'))
      await nextPaint()
      return el.isConnected && source===el.currentSrc
    },keys[1])
    assert.ok(stayed,'Unchanged outfit discarded the rendered podium pose')
    await portrait()
    return kit
  }
  if(comparisonReturn){
    total=1000
    own=280
    const panel=page.locator('.soc-results')
    const stage=page.locator('.ranking-podium')
    const self=page.locator('.ranking-self')
    const match=page.locator('.ranking-match')
    const close=page.getByRole('button',{name:'Vergleich schließen'})
    const target=rank=>'.soc-row [data-rank="'+rank+'"] + button'
    const compare=async(rank,label)=>{
      const selector=target(rank)
      await unobstructed(selector)
      const before=await panel.evaluate(el=>el.scrollTop)
      const top=(await stage.boundingBox()).y
      const bottom=(await self.boundingBox()).y
      const button=page.locator(selector)
      const name=await button.getAttribute('aria-label')
      await capture(label+'-list')
      // A real finger does not scroll sticky elements into view before tapping.
      const bounds=await button.boundingBox()
      await page.touchscreen.tap(bounds.x+bounds.width/2,bounds.y+bounds.height/2)
      await match.waitFor()
      assert.equal(await match.locator('bdi').last().textContent(),name.replace(/^Mit | vergleichen$/g,''))
      await page.waitForTimeout(250)
      await capture(label+'-comparison')
      const clocksFit=()=>match.locator('.ranking-side strong').evaluateAll(nodes=>nodes.length===2 && nodes.every(el=>{
        const text=document.createRange()
        text.selectNodeContents(el)
        const box=text.getBoundingClientRect()
        const side=el.closest('.ranking-side').getBoundingClientRect()
        return text.getClientRects().length===1 && box.left>=side.left-1 && box.right<=side.right+1
      }))
      assert.ok(await clocksFit(),'Split or clipped clock in '+label)
      if(label==='resume'||label==='records-resume'){
        // Make sure this exercises a complete new response, not the original
        // comparison still visible immediately after a native foreground event.
        const previous=await match.elementHandle()
        const readsBefore=offsets.length
        await page.evaluate(()=>{
          document.dispatchEvent(new Event('pause'))
          document.dispatchEvent(new Event('resume'))
        })
        await page.waitForFunction(el=>!el.isConnected,previous)
        await match.waitFor()
        assert.ok(offsets.length>readsBefore,'Returning to the app did not refresh the ranking')
        assert.equal(await match.locator('bdi').last().textContent(),name.replace(/^Mit | vergleichen$/g,''))
        await self.getByText('#280').waitFor()
      }
      if(label==='middle'){
        for(const [width,height] of [[320,568],[375,812],[440,956],[844,390],[390,844]]){
          await page.setViewportSize({width,height})
          await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
          assert.ok(await clocksFit(),'Split or clipped clock at '+width)
        }
      }
      await close.tap()
      await match.waitFor({state:'detached'})
      await capture(label+'-return')
      const after=await panel.evaluate(el=>el.scrollTop)
      console.log(label,'picked',rank,'offset before',before,'after',after)
      assert.ok(Math.abs(before-after)<=1,'Lost scroll position after closing comparison')
      await unobstructed(selector)
      assert.ok(await button.evaluate(el=>el===document.activeElement),'Comparison lost keyboard focus')
      assert.ok(Math.abs((await stage.boundingBox()).y-top)<=1)
      assert.ok(Math.abs((await self.boundingBox()).y-bottom)<=1)
    }
    await page.goto(origin+'/leaderboard?distance=60')
    await self.getByText('#280').waitFor()
    if(!pinned)await page.locator('.podium-pose').nth(2).waitFor({timeout:75000})
    await page.locator('.chat-orb-hint').waitFor({state:'hidden'})
    await panel.evaluate(el=>el.scrollTop=494*44)
    await compare(502,'middle')
    await compare(502,'resume')
    await compare(1,'winner')
    await self.tap()
    await compare(279,'ahead')
    await panel.evaluate(el=>el.scrollTop=el.scrollHeight)
    await compare(1000,'end')
    await page.locator(more).tap()
    await page.getByRole('link',{name:'Rekorde',exact:true}).tap()
    await page.locator('.account-records .ranking-self').getByText('#280').waitFor()
    await panel.evaluate(el=>el.scrollTop=494*44)
    await compare(502,'records')
    await compare(502,'records-resume')
    assert.deepEqual(errors,[])
    console.log('Return from comparison OK at distant places, from the podium and next to personal rank.')
  }else if(largeBoard){
    total=10000
    own=9983
    const started=performance.now()
    await page.goto(origin+'/leaderboard?distance=60')
    const mine=page.locator('.ranking-self')
    await mine.getByText('#9983',{exact:true}).waitFor()
    const elapsed=performance.now()-started
    assert.deepEqual(offsets.slice().sort((a,b)=>a-b),[0,...Array.from({length:10},(_,i)=>100+i*1000)])
    const podium=page.locator('.ranking-podium')
    const header=await podium.boundingBox()
    await mine.tap()
    await unobstructed('.ranking-board [data-rank="9982"] + button')
    await capture('rank-9983')
    await page.getByRole('scrollbar').press('End')
    await unobstructed('.ranking-board [data-rank="10000"] + button')
    await capture('rank-10000')
    assert.ok(Math.abs((await podium.boundingBox()).y-header.y)<1)
    assert.deepEqual(errors,[])
    console.log('10,000 places at 500 ms per request, rank 9983 after',Math.round(elapsed),'ms, 11 calls. Reached 9982 and 10000.')
  }else if(scrollbar){
    const panel=page.locator('.soc-results')
    const rail=page.getByRole('scrollbar')
    const grip=rail.locator('.ranking-thumb')
    const stage=page.locator('.ranking-podium')
    const load=async(count,rank)=>{
      total=count
      own=rank
      await page.goto(origin+'/leaderboard?distance=60')
      await page.locator('.ranking-self').getByText('#'+rank,{exact:true}).waitFor()
      if(noWebGL){
        assert.equal(await stage.locator('.podium-pose').count(),0)
        assert.equal(await stage.locator('.podium-place').count(),3)
      }else{
        await page.locator('.podium-pose').nth(2).waitFor({timeout:75000})
        await stage.locator('.podium-pose').evaluateAll(nodes=>Promise.all(nodes.map(el=>el.decode())))
      }
      await page.locator('.chat-orb-hint').waitFor({state:'hidden'})
      await page.evaluate(()=>document.fonts.ready)
      assert.equal(await rail.getAttribute('aria-valuenow'),'0')
      const track=await rail.boundingBox()
      const thumb=await grip.boundingBox()
      const podium=await stage.boundingBox()
      const self=await page.locator('.ranking-self').boundingBox()
      assert.ok(track.y>=podium.y+podium.height && track.y+track.height<=self.y)
      assert.ok(thumb.x+thumb.width<=page.viewportSize().width)
      assert.ok(Math.abs(thumb.y-track.y)<1)
      console.log(count,'places, thumb',thumb.height,'of',track.height)
      return {track,thumb,podium}
    }
    const short=await load(16,15)
    assert.ok(short.thumb.height>short.track.height*.4 && short.thumb.height<short.track.height)
    await capture('short')
    const {track,thumb,podium}=await load(1000,280)
    assert.ok(thumb.height<short.thumb.height/4 && thumb.height>=20)
    await capture('long')
    const x=thumb.x+thumb.width/2
    const touch=(type,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:y?[{x,y}]:[]})
    await touch('touchStart',thumb.y+thumb.height/2)
    for(let i=1;i<=5;i++)await touch('touchMove',thumb.y+thumb.height/2+(track.height-thumb.height)*i/10)
    await touch('touchEnd')
    await page.waitForTimeout(300)
    assert.ok(Math.abs(Number(await rail.getAttribute('aria-valuenow'))-50)<=1,'Drag must reach the middle')
    assert.ok(Math.abs(podium.y-(await stage.boundingBox()).y)<=1)
    assert.ok(await panel.locator('[data-rank="500"]').count())
    await capture('middle')
    await rail.press('End')
    await page.waitForTimeout(200)
    const end=await grip.boundingBox()
    assert.ok(Math.abs(end.y+end.height-track.y-track.height)<=1)
    assert.equal(await rail.getAttribute('aria-valuenow'),'100')
    assert.ok(Math.abs(podium.y-(await stage.boundingBox()).y)<=1)
    await unobstructed('.ranking-board [data-rank="1000"] + button')
    await capture('end')
    await page.locator('.ranking-self').tap()
    await unobstructed('.ranking-to-top')
    await capture('jump')
    await page.locator('.ranking-to-top').tap()
    await page.waitForTimeout(100)
    assert.equal(await rail.getAttribute('aria-valuenow'),'0')
    await page.touchscreen.tap(x,track.y+track.height*.75)
    await page.waitForTimeout(150)
    assert.ok(Math.abs(Number(await rail.getAttribute('aria-valuenow'))-75)<4)
    assert.ok(Math.abs(podium.y-(await stage.boundingBox()).y)<=1)
    assert.deepEqual(errors,[])
    console.log('Fixed podium and proportional thumb verified with touch, keyboard, jump and 1000 virtualized places.')
  }else if(pinned){
    const mine=page.locator('.ranking-self')
    const panel=page.locator('.soc-results')
    own=280
    await page.goto(origin+'/leaderboard?distance=60')
    await mine.getByText('#280').waitFor()
    await page.locator('.chat-orb-hint').waitFor({state:'hidden'})
    const pinnedAtBottom=async()=>{
      await unobstructed('.ranking-self')
      const box=await mine.boundingBox()
      const region=await panel.boundingBox()
      const dock=await page.locator('.aero-dock').boundingBox()
      assert.ok(Math.abs(box.y+box.height-region.y-region.height)<=2,'Personal place moved from the foot of the list')
      assert.ok(box.y+box.height<=dock.y+1,'Personal place covered by navigation')
      assert.equal(await mine.locator('bdi').textContent(),'AeroPilot')
      assert.equal(await mine.locator('.self-position strong').textContent(),'#280')
      assert.equal(await mine.locator('.self-time').textContent(),await page.locator('.soc-row.soc-earned strong').textContent())
      return box.y
    }
    // One tap should suffice, even when the height of the moving field
    // changes substantially. Do not have Playwright auto-scroll the target.
    await mine.tap()
    const jumped=page.locator('.ranking-board > .soc-earned')
    for(const [width,height] of [[390,844],[844,390],[568,320],[320,568]]){
      await page.setViewportSize({width,height})
      await capture('rotated-rank-'+width)
      const top=await page.locator('.ranking-crown').evaluate(el=>el.getBoundingClientRect().bottom)
      const bottom=await pinnedAtBottom()
      const box=await jumped.boundingBox()
      console.log(width,'own row',box.y,box.y+box.height,'between',top,bottom)
      assert.ok(box.y>=top-1 && box.y+box.height<=bottom+1,'Own row obscured after rotation to '+width)
      await unobstructed('.ranking-board > .soc-earned .ranking-to-top')
    }
    for(const [width,height] of [[390,844],[320,568],[440,956],[844,390],[568,320]]){
      await page.setViewportSize({width,height})
      await panel.evaluate(el=>el.scrollTo(0,0))
      await capture('pinned-'+width)
      const before=await pinnedAtBottom()
      const crown=page.locator('.ranking-podium')
      const top=(await crown.boundingBox()).y
      const checkStage=async()=>{
        const stage=await crown.boundingBox()
        const rail=await page.getByRole('scrollbar').boundingBox()
        assert.ok(Math.abs(top-stage.y)<=1,'Podium shifted at '+width)
        assert.ok(rail.y>=stage.y+stage.height && rail.y+rail.height<=before,'Rail crosses fixed content')
        assert.ok(before-stage.y-stage.height>=44,'No room for a full place at '+width)
      }
      await checkStage()
      for(const y of [1850,6400,50000]){
        await panel.evaluate((el,y)=>el.scrollTo(0,y),y)
        await page.waitForTimeout(100)
        await checkStage()
        assert.ok(Math.abs(before-await pinnedAtBottom())<=1)
      }
      await mine.tap()
      await page.waitForTimeout(200)
      await unobstructed('.ranking-board > .soc-earned .ranking-to-top')
      await pinnedAtBottom()
      await checkStage()
      await capture('jump-'+width)
    }
    await page.setViewportSize({width:390,height:844})
    own=0
    await page.getByRole('button',{name:'50 m',exact:true}).tap()
    await page.locator('.ranking-rail button[aria-pressed=true]').filter({hasText:'50 m'}).waitFor()
    await page.locator('.soc-board-lock').waitFor()
    assert.equal(await mine.count(),0)
    await capture('unranked')
    assert.deepEqual(errors,[])
    console.log('Own rank fixed at start, middle, end and after jump on five viewports. No row when unranked.')
  }else if(regionConsent){
    // Reopen the same installation. OS permission alone or a different
    // account's preference may not initiate a lookup or a reverse request.
    const payload={sub:otherSub,session_id:'20000000-0000-4000-8000-000000000004'}
    const other={...session,access_token:'header.'+Buffer.from(JSON.stringify(payload)).toString('base64url')+'.sig',
      user:{...session.user,id:otherSub,user_metadata:{display_name:'BlueSky'}}}
    await page.evaluate(([key,kit])=>localStorage.setItem(key,JSON.stringify(kit)),
      [preferenceKey(otherSub,'runner'),teamLook(0,false)])
    const filter=page.locator('.record-filter')
    const auto=page.getByRole('checkbox',{name:/Standort beim Öffnen/})
    const open=async(account,city=false)=>{
      await page.goto(origin+'/init')
      viewer=account
      await page.evaluate(user=>{
        const key='sb-runnit-preview-auth-token'
        if(user)localStorage.setItem(key,JSON.stringify(user))
        else localStorage.removeItem(key)
      },account)
      const before=requests.length
      await page.goto(origin+'/leaderboard?view=records&distance=60')
      await page.locator('.account-records .ranking-board h2').waitFor()
      await page.locator('.chat-orb-hint').waitFor({state:'hidden'})
      const tag=account?.user.user_metadata.display_name??'guest'
      const checks=await page.evaluate(()=>window.locationChecks)
      assert.equal(checks,city?1:0,'geolocation reads for '+tag)
      assert.deepEqual(requests.slice(before),city?[['52.520','13.408']]:[],'transmissions for '+tag)
      assert.deepEqual(reads.at(-1),city?[60,'city','DE','osm:R:62422']:[60,'global',null,null])
      assert.match(await filter.textContent(),city?/Berlin/:/Global/)
      const mine=page.locator('.ranking-self')
      if(account)assert.ok((await mine.textContent()).includes(tag))
      else assert.equal(await mine.count(),0)
      assert.equal(await page.locator('.rank-change').count(),0)
      assert.doesNotMatch(page.url(),/Berlin|62422/)
    }
    const edit=async city=>{
      await filter.tap()
      if(city)await page.locator('.record-place').tap()
      else await page.getByRole('button',{name:'Stadt',exact:true}).tap()
    }
    const checkPodium=async(model,rank)=>{
      const podium=page.locator('.ranking-podium')
      const own=podium.locator('.soc-earned[data-place="'+rank+'"]')
      await own.waitFor()
      if(!noWebGL){
        await own.locator('.podium-pose[data-model="'+model+'"]').waitFor({timeout:60000})
        await own.locator('.podium-pose').evaluate(el=>el.decode())
      }
      // Neither account shared their outfit. Even when both appear in
      // the same standings, the local preview is exclusive to its owner.
      assert.equal(await podium.locator('.podium-place:not(.soc-earned) :is(.podium-pose,.podium-runner)').count(),0)
    }
    await open(session)
    await edit(false)
    assert.equal(await auto.isChecked(),false)
    await auto.check()
    await page.locator('.record-done:enabled').waitFor()
    await page.locator('.record-done').tap()
    await page.locator('.ranking-board h2').filter({hasText:/Berlin/i}).waitFor()
    await checkPodium(1,1)
    await capture('location-opted-in')
    await open(other)
    await checkPodium(0,2)
    await capture('location-other')
    await edit(false)
    assert.equal(await auto.isChecked(),false)
    await open(null)
    assert.equal(await page.locator('.podium-pose,.podium-runner').count(),0)
    await capture('location-guest')
    await edit(false)
    assert.equal(await auto.count(),0)
    await page.getByRole('button',{name:'Mein Standort',exact:true}).tap()
    await page.locator('.record-done:enabled').waitFor()
    await open(session,true)
    await edit(true)
    assert.equal(await auto.isChecked(),true)
    await auto.uncheck()
    await open(session)
    // An unowned preference from an old version can belong to anyone.
    await page.evaluate(()=>localStorage.setItem('runnit:legends:auto-region:v1','yes'))
    await open(other)
    await open(null)
    // Keep the document open while the OS still owes the first account
    // a position. A late fix cannot reach Photon or select an area for B.
    await open(session)
    await edit(false)
    await page.evaluate(()=>{window.mockLocation='hold'})
    await page.getByRole('button',{name:'Mein Standort',exact:true}).tap()
    await page.waitForFunction(()=>typeof window.releaseFix==='function')
    const before=requests.length
    viewer=other
    await page.evaluate(next=>{
      const key='sb-runnit-preview-auth-token'
      localStorage.setItem(key,JSON.stringify(next))
      const channel=new BroadcastChannel(key)
      channel.postMessage({event:'SIGNED_IN',session:next})
      channel.close()
    },other)
    await page.locator('.ranking-self').filter({hasText:'BlueSky'}).waitFor()
    await page.evaluate(async()=>{
      window.releaseFix()
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
    })
    await page.locator('.chat-orb-hint').waitFor({state:'hidden'})
    assert.equal(requests.length,before)
    assert.equal(await page.evaluate(()=>window.locationChecks),1)
    assert.match(await filter.textContent(),/Global/)
    assert.equal(await page.getByRole('dialog').count(),0)
    assert.deepEqual(errors,[])
    console.log('Location opt-in isolated across two accounts, guest, revocation and legacy storage')
  }else if(regions||regionsOff){
    const filter=page.locator('.ranking-area')
    const panel=page.getByRole('dialog')
    const choice=text=>panel.locator('.area-choice').filter({hasText:text}).first()
    const waitForBoard=async(label,rank,meters=60)=>{
      await page.locator('.ranking-rail button[aria-pressed=true]').filter({hasText:meters+' m'}).waitFor()
      await page.locator('.ranking-self .self-position strong').filter({hasText:'#'+rank}).waitFor()
      assert.equal(await page.locator('.rank-change').count(),0)
      assert.doesNotMatch(page.url(),/Berlin|62422/)
      const expected=rank===3?['global',null,null]:rank===2?['country','DE',null]:['city','DE','osm:R:62422']
      assert.deepEqual(reads.at(-1),[meters,...expected])
      if(regionsOff)return
      assert.equal(await filter.innerText().then(s=>s.toLowerCase()),label.toLowerCase())
      await unobstructed('.ranking-area','.ranking-self')
    }
    await page.goto(origin+'/leaderboard?distance=60')
    await page.locator('.chat-orb-hint').waitFor({state:'hidden'})
    await waitForBoard('Global',3)
    assert.equal(await page.locator('.soc-match').count(),0)
    await page.locator(more).tap()
    assert.equal(await page.locator('.ranking-tools a:visible').count(),4)
    await page.keyboard.press('Escape')
    await page.locator('.ranking-tools').waitFor({state:'hidden'})
    await page.locator('.ranking-podium .soc-versus').first().tap()
    await page.locator('.soc-match').waitFor()
    await page.getByRole('button',{name:'Vergleich schließen'}).tap()
    await page.locator('.soc-match').waitFor({state:'detached'})
    if(regionsOff)assert.equal(await filter.count(),0)
    else {
      await filter.tap()
      await panel.locator('.area-near').tap()
      await panel.getByRole('status').filter({hasText:'Kein Standort'}).waitFor()
      assert.deepEqual(requests,[])
      await choice('Stadt').tap()
      await panel.getByRole('searchbox').fill('Berlin')
      await panel.getByRole('button',{name:'Suchen',exact:true}).tap()
      await choice('Berlin').tap()
      await waitForBoard('Berlin',1)
      for(const [width,height] of [[320,568],[440,956],[390,844]]){
        await page.setViewportSize({width,height})
        await page.waitForTimeout(300)
        await capture('board-'+width)
        await waitForBoard('Berlin',1)
        await filter.tap()
        await capture('area-'+width)
        await choice('Deutschland').tap()
        await waitForBoard('Deutschland',2)
        const label=filter.locator('bdi')
        assert.ok(await label.evaluate(el=>el.clientWidth>=el.scrollWidth),
          'Country name truncated at '+width)
        assert.ok(await page.locator('.ranking-rail .soc-tabs button').evaluateAll(nodes=>
          nodes.length===3&&nodes.every(el=>{
            const box=el.getBoundingClientRect()
            return box.width>=44&&box.height>=44&&el.scrollWidth<=el.clientWidth
          })),'Distance target too small at '+width)
        await filter.tap()
        await choice('Global').tap()
        await waitForBoard('Global',3)
        await filter.tap()
        await choice('Berlin').tap()
        await waitForBoard('Berlin',1)
      }
      await page.getByRole('button',{name:'100 m',exact:true}).tap()
      await waitForBoard('Berlin',1,100)
      await filter.tap()
      await panel.getByRole('button',{name:'Stadt ändern'}).tap()
      await page.keyboard.press('Escape')
      await panel.waitFor({state:'hidden'})
      await waitForBoard('Berlin',1,100)
      await filter.tap()
      await choice('Global').tap()
      await waitForBoard('Global',3,100)
      rejectCity=true
      await filter.tap()
      await choice('Berlin').tap()
      await page.locator('.ranking-retry').waitFor()
      assert.equal(await page.locator('.ranking-board').count(),0)
      assert.equal((await filter.innerText()).toLowerCase(),'berlin')
      assert.deepEqual(reads.at(-1),[100,'city','DE','osm:R:62422'])
      await filter.tap()
      await choice('Global').tap()
      await waitForBoard('Global',3,100)
      assert.deepEqual(requests,[])
      rejectCity=false
      await page.evaluate(()=>{window.mockLocation='ok'})
      await filter.tap()
      await panel.locator('.area-near').tap()
      await waitForBoard('Berlin',1,100)
      assert.deepEqual(requests,[['52.520','13.408']])
      await filter.tap()
      await panel.getByRole('button',{name:'Stadt ändern'}).tap()
      await panel.getByText('Zuletzt angesehen',{exact:false}).tap()
      await waitForBoard('Berlin',1,100)
      await page.locator(more).tap()
      await page.getByRole('link',{name:'Rekorde',exact:true}).tap()
      await page.locator('.account-records .ranking-board h2').filter({hasText:/Berlin/i}).waitFor()
      assert.deepEqual(reads.at(-1),[100,'city','DE','osm:R:62422'])
      if(process.argv.includes('--cancel-city')){
        await page.locator('.record-filter').tap()
        await panel.getByRole('button',{name:'Land',exact:true}).tap()
        await panel.locator('.record-place').tap()
        await panel.locator('#legends-region-search').fill('Frankreich')
        await panel.getByRole('button',{name:'Suchen',exact:true}).tap()
        await panel.locator('.record-hit').filter({hasText:'Frankreich'}).tap()
        await panel.getByRole('button',{name:'Stadt',exact:true}).tap()
        await panel.locator('#legends-region-search').waitFor()
        await panel.getByRole('button',{name:'Schließen',exact:true}).tap()
        await page.locator('.account-records .ranking-board h2').filter({hasText:/Frankreich/i}).waitFor({timeout:6000})
        await page.locator('.account-records .ranking-podium').waitFor({timeout:6000})
        assert.deepEqual(reads.at(-1),[100,'country','FR',null])
        await capture('cancel-city-france')
        await page.locator('.record-filter').tap()
        await panel.getByRole('button',{name:'Stadt',exact:true}).tap()
        await panel.locator('#legends-region-search').fill('Berlin')
        // The real search client rate-limits successive different queries.
        await page.waitForTimeout(1050)
        await panel.getByRole('button',{name:'Suchen',exact:true}).tap()
        await panel.locator('.record-hit').filter({hasText:'Berlin'}).tap()
        await panel.locator('.record-done').tap()
        await page.locator('.account-records .ranking-board h2').filter({hasText:/Berlin/i}).waitFor()
        console.log('City search cancelled to the new country and resumed with a new city')
      }
      await page.locator('.record-filter').tap()
      await panel.getByRole('button',{name:'Land',exact:true}).tap()
      await panel.locator('.record-done').tap()
      await page.locator('.account-records .ranking-board h2').filter({hasText:/Deutschland/i}).waitFor()
      // Country records now keep a verified continuous field, including
      // the person one place ahead of an owner outside the first page.
      await page.locator('.record-filter').tap()
      await panel.getByRole('combobox',{name:/Kategorie/}).selectOption('speed')
      await panel.locator('.record-done').tap()
      const speed=page.locator('.record-board')
      await speed.locator('[data-rank="1000"]').waitFor()
      assert.ok(await speed.locator('.soc-row').count()<160,'The full field must be windowed')
      assert.equal(await speed.locator('.soc-versus').count(),0)
      assert.equal(await speed.locator('.podium-place').count(),3)
      const ownPlace=page.getByRole('button',{name:/Zu deinem Rang 280/})
      assert.match(await ownPlace.textContent(),/#280.*AeroPilot.*18,00 km\/h/)
      const stage=speed.locator('.ranking-podium')
      const top=(await stage.boundingBox()).y
      const bottom=(await ownPlace.boundingBox()).y
      await capture('country-speed')
      await ownPlace.tap()
      await capture('country-mine')
      const ahead=speed.locator('[data-rank="279"]'),self=speed.locator('[data-rank="280"]')
      assert.match(await ahead.textContent(),/Runner279.*18,07 km\/h/)
      assert.match(await self.textContent(),/AeroPilot.*18,00 km\/h/)
      const podiumBox=await stage.boundingBox()
      assert.ok(Math.abs(top-podiumBox.y)<1 && Math.abs(bottom-(await ownPlace.boundingBox()).y)<1)
      assert.ok((await ahead.boundingBox()).y>=podiumBox.y+podiumBox.height)
      const mine=await self.boundingBox()
      assert.ok(mine.y+mine.height<=bottom)
      await page.getByRole('scrollbar').press('End')
      await capture('country-end')
      const last=await speed.locator('[data-rank="1000"]').boundingBox()
      assert.ok(last.y>=podiumBox.y+podiumBox.height && last.y+last.height<=bottom+1)
      assert.ok(Math.abs(top-(await stage.boundingBox()).y)<1 && Math.abs(bottom-(await ownPlace.boundingBox()).y)<1)
      assert.equal(await page.locator('.rank-change').count(),0)
      recordUpdate=true
      await page.evaluate(()=>window.dispatchEvent(new Event('online')))
      const climbed=page.getByRole('button',{name:/Zu deinem Rang 278.*2 Plätze gestiegen/})
      await climbed.waitFor()
      assert.match(await climbed.textContent(),/#278.*AeroPilot.*18,14 km\/h/)
      const change=async(rank,direction,count)=>{
        const icon=speed.locator('[data-rank="'+rank+'"] .rank-change')
        assert.equal(await icon.getAttribute('data-up'),String(direction))
        assert.equal(await icon.textContent(),String(count))
      }
      await change(1,true,1)
      await change(2,false,1)
      await change(278,true,2)
      await change(279,false,1)
      await change(280,false,1)
      assert.equal(await page.locator('.rank-change').count(),6)
      for(const [width,height] of [[390,844],[320,568],[440,956]]){
        await page.setViewportSize({width,height})
        await page.waitForTimeout(300)
        await climbed.tap()
        await capture('movement-'+width)
        const up=speed.locator('[data-rank="278"]')
        const box=await up.boundingBox()
        const podiumBox=await stage.boundingBox()
        const bottom=await climbed.boundingBox()
        assert.ok(box.y>=podiumBox.y+podiumBox.height-1 && box.y+box.height<=bottom.y+1,'Own place obscured at '+width)
        for(const row of [up,climbed,speed.locator('[data-rank="279"]')]){
          assert.ok(await row.evaluate(el=>{
            const name=el.querySelector('.soc-grow b')??el.querySelector('bdi')
            return el.scrollWidth<=el.clientWidth+1 && name.clientWidth>38 &&
              name.scrollWidth<=name.clientWidth+1
          }),
            'Name, result or change clipped at '+width)
        }
      }
      await page.setViewportSize(viewport)
      await page.evaluate(()=>window.dispatchEvent(new Event('online')))
      await page.locator('.ranking-self .rank-change').waitFor({state:'detached'})
      await page.getByRole('button',{name:/Zu deinem Rang 278/}).waitFor()
      assert.equal(await page.locator('.rank-change').count(),0,'An unchanged refresh must not repeat old movements')
      await page.locator('.record-filter').tap()
      await panel.getByRole('combobox',{name:/Kategorie/}).selectOption('times')
      await panel.locator('.record-done').tap()
      await page.locator('.account-records .ranking-board h2').filter({hasText:/Deutschland/i}).waitFor()
      await page.locator('.account-records .soc-head > a').tap()
      await waitForBoard('Deutschland',2,100)
      assert.deepEqual(requests,[['52.520','13.408']])
      await page.reload()
      await waitForBoard('Global',3,100)
    }
    assert.deepEqual(errors,[])
    console.log('Direct regional ranking checks OK',regions?'enabled':'disabled',reads.length)
  }else if(process.argv.includes('--conflict')){
    // Two views in one browser share only this signed-in account's local
    // storage. Trigger actual storage events, including one during approval.
    const key=preferenceKey(sub,'runner')
    const sibling=await context.newPage()
    await sibling.goto(origin+'/init')
    const replaceSaved=kit=>sibling.evaluate(([key,kit])=>localStorage.setItem(key,JSON.stringify(kit)),[key,kit])
    const saved=()=>sibling.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
    await page.goto(origin+'/runner')
    const save=page.getByRole('button',{name:'Look speichern',exact:true})
    const dialog=page.getByRole('dialog',{name:'Look ersetzen?'})
    const confirm=dialog.getByRole('button',{name:'Look ersetzen',exact:true})
    await page.locator('.kit-models').getByRole('button',{name:'Mann',exact:true}).tap()
    await page.locator('.kit-options').getByRole('button',{name:'Gesicht',exact:true}).tap()
    await page.locator('.kit-samples').getByRole('button',{name:'Kantig',exact:true}).tap()
    await page.locator('.kit-canvas[data-team=Zak]:visible').waitFor({timeout:60000})
    await page.locator('.kit-render-panel').waitFor({state:'hidden',timeout:60000})
    const other=teamLook(1,false)
    await replaceSaved(other)
    await save.tap()
    await dialog.waitFor()
    await capture('look-conflict')
    await dialog.getByRole('button',{name:'Abbrechen'}).tap()
    await dialog.waitFor({state:'detached'})
    assert.deepEqual(await saved(),other)
    await page.setViewportSize({width:320,height:568})
    await save.tap()
    await dialog.waitFor()
    await capture('look-conflict-small')
    const another={...other,tint:5,face:4}
    await replaceSaved(another)
    await confirm.tap()
    await page.getByText('Look erneut geändert. Bitte nochmals speichern.',{exact:true}).waitFor()
    assert.deepEqual(await saved(),another)
    await save.tap()
    await confirm.tap()
    await page.getByText('Auf diesem Gerät gespeichert.',{exact:true}).waitFor()
    const result=await saved()
    assert.deepEqual([result.model,result.face],[0,5])
    await capture('look-confirmed')
    await save.tap()
    assert.equal(await dialog.count(),0)
    assert.equal(published,null)
    assert.deepEqual(errors,[])
    await sibling.close()
    console.log('Creator conflict: cancelled, intervening change protected, explicitly replaced on the same account')
  }else if(process.argv.includes('--fitting')){
    const {collection}=await import('../src/street/motion/studio/collection.ts')
    const {creatorOptions}=await import('../src/street/motion/creatorChoices.ts')
    const {teamColors}=await import('../src/street/motion/studio/teamLook.ts')
    const key=preferenceKey(sub,'runner'),legacy={...look,face:8,hair:1}
    await page.evaluate(([key,kit])=>localStorage.setItem(key,JSON.stringify(kit)),[key,legacy])
    await cdp.send('Emulation.setDeviceMetricsOverride',{...viewport,mobile:true,deviceScaleFactor:2})
    await page.goto(origin+'/runner')
    const button=name=>page.getByRole('button',{name,exact:true})
    const saved=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
    const apply=button('Runner übernehmen')
    await page.locator('.kit-canvas[data-team=Zoe]:visible').waitFor({timeout:60000})
    await button('Look speichern').waitFor()
    await page.locator('.kit-render-panel').waitFor({state:'hidden',timeout:60000})
    await button('Meine Looks').tap()
    await button('Zufalls-Runner mit neuer Identität').tap()
    // Read the active studio program, never a catalogue thumbnail. The old
    // combination cannot be drawn by a new roll on this model.
    async function identity(outfit){
      await apply.waitFor()
      assert.ok(await apply.isEnabled())
      await unobstructed('.kit-actions .aero-cta')
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
      return page.locator('.kit-canvas:visible').evaluate((canvas,expected)=>{
        const gl=canvas.getContext('webgl2'),program=gl.getParameter(gl.CURRENT_PROGRAM)
        const uniform=name=>gl.getUniform(program,gl.getUniformLocation(program,name))
        const [hair,face,build,accessory]=uniform('features')
        const [top,legs,shoes]=uniform('outfit')
        if(expected&&Object.entries({top,legs,shoes,accessory}).some(([k,v])=>expected[k]!==v))
          throw Error('Unexpected fitting on the live runner')
        const rgb=name=>[...uniform(name)].map(c=>Math.round(c*255))
        return {model:uniform('model'),hair,face,build,skin:rgb('skinColor'),tint:rgb('hairColor')}
      },outfit)
    }
    const candidate=await identity()
    assert.equal(candidate.model,1)
    for(const field of ['hair','face'])assert.ok(creatorOptions(1,field).includes(candidate[field]))
    await button('Kleidung mischen').tap()
    assert.deepEqual(await identity(),candidate)
    for(const [name,file] of [['Sunset Club','01-sunset-club'],['Midnight Jam','02-midnight-jam'],['Coastline','03-coastline']]){
      await button(name).tap()
      assert.deepEqual(await identity(collection.find(set=>set.name===name).outfit),candidate)
      assert.deepEqual(await saved(),legacy)
      await capture(file)
    }
    await apply.tap()
    assert.deepEqual(await saved(),legacy)
    await button('Look speichern').tap({timeout:60000})
    await page.getByText('Auf diesem Gerät gespeichert.',{exact:true}).waitFor()
    const kit=await saved(),colors=teamColors(kit)
    const rgb=value=>(value??'#000000').slice(1).match(/../g).map(c=>parseInt(c,16))
    const {model,hair,face,build}=kit
    assert.deepEqual({model,hair,face,build,skin:rgb(colors.skin),tint:rgb(colors.hair)},candidate)
    assert.deepEqual(kit,{...kit,...collection.find(set=>set.name==='Coastline').outfit})
    assert.deepEqual(errors,[])
    console.log('Creator fitting OK',candidate,'three sets and explicit save')
  }else if(savedLook){
    const kit=await savePrivateRunner()
    // Simulate reopening the board on the same device without 3D support.
    // Sharing the same outfit must not replace the owner's image by initials.
    leaders[own-1]=kit
    published=encodePodiumLook(kit)
    await page.addInitScript(()=>Object.defineProperty(window,'WebGL2RenderingContext',{value:undefined}))
    await page.reload()
    await page.getByText('Dein Look · Öffentliche Momentaufnahme',{exact:true}).waitFor()
    const savedBody=page.locator('.podium-place[data-place="2"] .podium-runner image')
    await savedBody.waitFor()
    assert.ok(await savedBody.evaluate((el,key)=>el.href.baseVal===JSON.parse(localStorage.getItem(key)).body,preferenceKey(sub,'runnerArt')))
    assert.equal(await page.locator('.podium-pose').count(),0)
    await capture('shared-no-webgl')
    assert.deepEqual(errors,[])
    console.log('Creator OK: saved look in bubble, private silver pose and matching shared image without WebGL2')
  }else if(medals){
    const podium=page.locator('.ranking-podium')
    const verify=async(hasRunner)=>{
      await unobstructed(more,hundred,'.soc-standing')
      const visible=await podium.evaluate(stage=>{
        const panel=stage.closest('.soc-results').getBoundingClientRect()
        return [...stage.querySelectorAll('.podium-plinth strong')].every(el=>{
          const rect=el.getBoundingClientRect()
          return rect.top>=panel.top && rect.bottom<=panel.bottom+1 && el.scrollWidth<=el.clientWidth+1
        })
      })
      assert.ok(visible,'Podium time clipped at '+page.viewportSize().width)
      const awards=await podium.locator('.podium-place').evaluateAll(places=>places.map(place=>{
        const medal=place.querySelector('.podium-medal')
        const figure=place.querySelector('.podium-figure').getBoundingClientRect()
        const box=medal.getBoundingClientRect()
        const button=place.querySelector('.soc-versus svg')?.getBoundingClientRect()
        return {
          rank:Number(place.dataset.place),name:medal.getAttribute('aria-label'),
          cups:place.querySelectorAll('.podium-trophy').length,
          ribbon:getComputedStyle(medal.querySelector('.podium-band')).display!=='none',
          overlaps:!!button && box.right>button.left && box.left<button.right && box.bottom>button.top && box.top<button.bottom,
          centre:(box.top+box.height*.61-figure.top)/figure.height,
          offset:Math.abs(box.left+box.width/2-figure.left-figure.width/2)/figure.height,
        }
      }))
      assert.equal(awards.length,3)
      for(const {rank,name,cups,ribbon,overlaps,centre,offset} of awards){
        assert.equal(name,['Goldmedaille','Silbermedaille','Bronzemedaille'][rank-1])
        assert.equal(cups,rank===1?1:0)
        assert.equal(ribbon,hasRunner)
        assert.equal(overlaps,false,'Medal overlaps the comparison button at rank '+rank)
        if(hasRunner)assert.ok(centre>.29 && centre<.4 && offset<.065,'Check neckline at rank '+rank)
      }
    }
    const ceremony=async(name,model)=>{
      await page.goto(origin+'/leaderboard?distance=60&all=1')
      await podium.waitFor()
      if(model!==null){
        const winner=page.locator('.podium-champion[data-model="'+model+'"]')
        // The three meshes and raised-arm pose share the software GPU.
        await Promise.all([
          winner.waitFor({timeout:60000}),
          page.waitForFunction(()=>document.querySelectorAll('.podium-pose').length===3,null,{timeout:60000}),
        ])
        await podium.locator('.podium-pose').evaluateAll(nodes=>Promise.all(nodes.map(el=>el.decode())))
      }else await page.locator('.podium-crest:visible').nth(2).waitFor()
      await page.evaluate(()=>document.fonts.ready)
      await page.locator('.chat-orb-hint').waitFor({state:'hidden'})
      await page.waitForTimeout(300)
      await verify(model!==null)
      await podium.screenshot({path:resolve(out,name+'.jpg'),quality:96})
    }
    await ceremony('gold',0)
    await capture('ranking')
    await page.setViewportSize({width:320,height:568})
    await page.waitForTimeout(300)
    await verify(true)
    await podium.screenshot({path:resolve(out,'compact.jpg'),quality:96})
    await capture('ranking-small')
    assert.equal(await page.locator('.rank-change').count(),0)
    leaders.splice(0,2,leaders[1],leaders[0])
    own=1
    await page.evaluate(()=>window.dispatchEvent(new Event('online')))
    await page.getByRole('button',{name:/Zu deinem Rang 1.*1 Platz gestiegen/}).waitFor()
    await podium.locator('.podium-champion[data-model="1"]').waitFor({timeout:60000})
    await podium.locator('.podium-pose').nth(2).waitFor({timeout:60000})
    await podium.locator('.podium-pose').evaluateAll(nodes=>Promise.all(nodes.map(el=>el.decode())))
    assert.equal(await podium.locator('.rank-change').count(),2)
    for(const [rank,up] of [[1,true],[2,false]]){
      const icon=podium.locator('[data-place="'+rank+'"] .rank-change')
      assert.equal(await icon.getAttribute('data-up'),String(up))
      assert.equal(await icon.textContent(),'1')
    }
    for(const [width,height] of [[320,568],[390,844],[440,956]]){
      await page.setViewportSize({width,height})
      await capture('climb-'+width)
      await verify(true)
    }
    await ceremony('gold-alt',1)
    assert.equal(await page.locator('.rank-change').count(),0)
    leaders.fill(null)
    own=280
    await ceremony('initials',null)
    assert.deepEqual(errors,[])
    console.log('Podium 390, 320, 440 and private looks OK')
  }else if(editorMap){
    const {createDistrict}=await import('./street-qa-district.mjs')
    const seam=process.argv.includes('--seam')
    const details=seam||process.argv.includes('--details')
    const base={latitude:48.761,longitude:10.237,accuracy:guidance?12:3}
    // Put the middle of the same lane 0.73 m west of a rounding boundary.
    if(seam)base.longitude=10.23499+302/(111195*Math.cos(base.latitude*Math.PI/180))
    const center=details?{...base,latitude:base.latitude+65/111195,
      longitude:base.longitude-302/(111195*Math.cos(base.latitude*Math.PI/180))}:base
    const district=createDistrict(origin,base,{labels:true,places:details||process.argv.includes('--places')})
    let queries=0
    let expectedDetails
    const detailKey=preferenceKey(sub,'localMapDetails-v1')
    if(details){
      const {yardSurvey}=await import('./qa-city-blocks.mjs')
      const survey=yardSurvey(base.longitude)
      // Check the entire source, including the coordinates of each trunk,
      // garage wall, garden, hedge and alley, before tile quantisation.
      expectedDetails=survey.elements.map(({type,lon,lat,geometry,tags})=>{
        const area=tags.leisure==='garden'||!!tags.building
        const points=geometry?.map(p=>[p.lon,p.lat])
        return {properties:tags,geometry:type==='node'?{type:'Point',coordinates:[lon,lat]}:
          area?{type:'Polygon',coordinates:[points]}:{type:'LineString',coordinates:points}}
      })
      await page.evaluate(key=>localStorage.setItem(key,'on'),detailKey)
      await page.route('https://overpass-api.de/api/interpreter',route=>{
        ++queries
        assert.match(new URLSearchParams(route.request().postData()).get('data'),/bbox:48\.7535,10\.2235,48\.7665,10\.2365/)
        return route.fulfill({json:survey})
      })
    }
    navigationOnly=true
    await context.route('https://tiles.openfreemap.org/styles/liberty',r=>district.handle(r))
    await context.route(origin+'/qa/**',r=>district.handle(r))
    await page.addInitScript(coords=>{
      window.qaFixes=0
      Object.defineProperty(navigator,'geolocation',{value:{
        getCurrentPosition(success){window.qaFixes++;window.qaFixTime=Date.now();success({timestamp:window.qaFixTime,coords})},
        watchPosition(){throw Error('The editor must use an explicit single fix')}
      }})
    },center)
    await page.goto(origin+'/routes?create=1')
    await page.locator('.rt-map[data-map=sketch]').waitFor()
    assert.equal(await page.evaluate(()=>window.qaFixes),0)
    const press=name=>page.getByRole('button',{name,exact:true}).tap()
    await press('Manuell')
    await press('Standort zentrieren')
    await page.locator('.rt-view[data-position]').waitFor()
    assert.equal(district.tiles,0)
    assert.equal(queries,0)
    await press('Karte laden')
    const canvas=page.locator('.rt-surface canvas.maplibregl-canvas')
    const mapped=()=>page.locator('.rt-map[data-map=mapped]').waitFor()
    await mapped()
    await page.locator('.chat-orb-hint').waitFor({state:'hidden'})
    await capture('editor')
    await checkNames('editor')
    await page.locator('.rt-position .map-athlete[data-live]').waitFor({timeout:8000})
    await checkCircle('editor','.rt-position')
    assert.ok(district.buildings>0)
    const editorDetails=async(label,empty=false,longitude)=>{
      if(!details)return
      await mapped()
      const age=await page.evaluate(()=>Date.now()-window.qaFixTime)
      assert.equal(await page.locator('.rt-position .map-athlete').count(),1,
        'Runner missing at '+label+' with a '+age+' ms old single fix. Run this browser check in isolation.')
      const map=await page.locator('.rt-position .map-athlete').evaluateHandle(el=>{
        const key=Object.keys(el).find(k=>k.startsWith('__reactFiber$'))
        for(let node=el[key];node;node=node.return){
          const map=node.memoizedProps?.map
          if(map?.querySourceFeatures&&map.getCanvas()===document.querySelector('.rt-surface canvas.maplibregl-canvas'))return map
        }
        throw Error('Cannot inspect the existing route map')
      })
      try{
        if(longitude!==undefined){
          const actual=await map.evaluate((m,lng)=>{
            m.jumpTo({center:[lng,m.getCenter().lat]})
            return m.getCenter().lng
          },longitude)
          assert.ok(Math.abs(actual-longitude)<.000001)
          await page.waitForTimeout(500)
        }
        await page.waitForFunction(({map,empty})=>{
          const id='runnit-osm-details'
          if(!map.getSource(id)||!map.isSourceLoaded(id)||map.isMoving())return false
          const tags=map.querySourceFeatures(id).flatMap(f=>Object.values(f.properties))
          return empty?!tags.length:['alley','garage','garden','fence','tree'].every(tag=>tags.includes(tag))
        },{map,empty},{timeout:13000,polling:150})
        assert.equal(queries,1)
        const actual=await map.evaluate(async m=>{
          const data=await m.getSource('runnit-osm-details').getData()
          return data.features.map(({properties,geometry})=>({properties,geometry}))
        })
        assert.deepEqual(actual,empty?[]:expectedDetails)
        console.log('Editor survey OK',label,queries,'fix age',age,'exact geometries',actual.length)
      }catch(error){
        if(seam)await capture('editor-failed')
        console.log('Editor survey failed',label,queries)
        throw error
      }
      finally{await map.dispose()}
    }
    if(details){
      await editorDetails('initial')
      await press('Vergrößern')
      await page.waitForTimeout(800)
      await editorDetails('zoom')
      await capture('editor-yards')
      if(seam){
        await editorDetails('across cell boundary',false,10.23501)
        await capture('editor-seam')
        await editorDetails('back to previous cell',false,10.23499)
      }
    }
    const size=await canvas.boundingBox()
    await canvas.tap({position:{x:size.width*(guidance ? .105 : .22),y:size.height*.72}})
    await page.locator('.rt-pin.is-start').waitFor()
    await canvas.tap({position:{x:size.width*(guidance ? .88 : .71),y:size.height*(guidance ? .72 : .35)}})
    await page.locator('.rt-pin.is-end').waitFor()
    const pins=page.locator('.rt-pin.is-start,.rt-pin.is-end')
    const checkPins=async()=>{
      assert.equal(await pins.count(),2)
      for(const pin of await pins.all())await reachable(pin)
      await unobstructed('.rt-manual summary','.rt-map-tools','.rt-locate')
    }
    if(lights){
      const flow=page.locator('.rt-route-lights .rt-course-flow path').first()
      for(const type of ['start','finish'])await page.locator('.rt-gate-'+type).waitFor({timeout:8000})
      await flow.waitFor({timeout:8000})
      assert.equal(await flow.evaluate(el=>getComputedStyle(el).animationName),'rt-route-light-run')
      const lead=await flow.evaluate(el=>getComputedStyle(el).strokeDashoffset)
      await page.waitForTimeout(300)
      assert.notEqual(await flow.evaluate(el=>getComputedStyle(el).strokeDashoffset),lead)
      console.log('Both glass gates visible and A to B pulse advancing')
    }
    await capture('editor-ab')
    await checkNames('editor-ab')
    await checkPins()
    await editorDetails('A and B')
    if(guidance){
      const direction=async()=>{
        const arrows=page.locator('.rt-directions .rt-direction')
        await arrows.first().waitFor({timeout:5000})
        const marks=await arrows.evaluateAll(items=>items.map(p=>p.getCTM().a))
        assert.ok(marks.length>=1 && marks.length<=3)
        return marks
      }
      assert.ok((await direction()).every(x=>x>.9))
      await capture('hin')
      await press('Richtung umkehren')
      await page.waitForTimeout(600)
      assert.ok((await direction()).every(x=>x<-.9))
      await capture('zurueck')
      await checkPins()
      // Move the bubble onto the only arrow without touching the map.
      // The mark must shift to another free section or yield to the bubble.
      const arrow=await page.locator('.rt-directions .rt-direction').first().boundingBox()
      await drag(arrow.x+arrow.width/2,arrow.y+arrow.height/2)
      const bubble=await orb.boundingBox()
      for(const path of await page.locator('.rt-directions .rt-direction').all()){
        const r=await path.boundingBox()
        assert.ok(r.x+r.width<=bubble.x || r.x>=bubble.x+bubble.width ||
          r.y+r.height<=bubble.y || r.y>=bubble.y+bubble.height,'Arrow still behind bubble')
      }
      await checkNames('orb-drop')
      await checkPins()
    }
    // The first tap straight after dragging must still reach the control.
    await press('In 2D anzeigen')
    await page.getByLabel('In 3D anzeigen').waitFor({timeout:8000})
    await mapped()
    await capture('editor-flat')
    await checkNames('editor-flat')
    await checkPins()
    if(details){
      await editorDetails('2D')
      await page.evaluate(key=>{
        localStorage.setItem(key,'off')
        window.dispatchEvent(new StorageEvent('storage',{key,oldValue:'on',newValue:'off'}))
      },detailKey)
      await editorDetails('permission withdrawn',true)
      await checkPins()
    }
    assert.equal(await page.evaluate(()=>window.qaFixes),1)
    assert.deepEqual(errors,[])
    console.log('Offline app OK: route editor, explicit location and map consent, personal runner, A/B and named roads in 3D and 2D')
  }else if(alley){
    // Use one signed-in browser and the real Creator save. The map opens
    // after a full navigation, with no re-seeding of storage or artwork.
    const kit=journey?await savePrivateRunner():undefined
    if(kit){
      await orb.tap()
      await page.locator('.chat-lobby[data-inbox-ready] .chat-lobby-row strong').filter({hasText:'1 neu'}).waitFor()
      await page.locator('.orb-passage').waitFor({state:'detached'})
      assert.ok(await page.locator('.lobby-portrait image').evaluate((el,key)=>
        el.href.baseVal===JSON.parse(localStorage.getItem(key)).portrait,preferenceKey(sub,'runnerArt')))
      assert.equal(await page.locator('.account-chat').count(),0)
      await capture('lobby')
      assert.deepEqual(errors,[])
    }
    const {createDistrict}=await import('./street-qa-district.mjs')
    const {crownVertices}=await import('../src/lib/mapArchitectureShader.ts')
    const {mapCanvasSize}=await import('../src/components/map/mapSun.ts')
    const archive=monaco?(await import('./qa-monaco.mjs')).monacoFixture():undefined
    const center=archive?.center??{latitude:48.761,longitude:10.237,accuracy:guidance?12:3}
    const district=createDistrict(origin,center,{archive,alley:!streetNames,labels:streetNames})
    navigationOnly=true
    await context.route('https://tiles.openfreemap.org/styles/liberty',r=>district.handle(r))
    await context.route(origin+'/qa/**',r=>district.handle(r))
    // The eastbound road at 64 m north crosses a gap between the second
    // and third rows of buildings, away from both the river and the runner.
    const offers=eventFlight?[{
      id:'30000000-0000-4000-8000-000000000001',host_user_id:eventHost,status:'open',target_distance_m:60,
      location:{type:'Point',coordinates:[center.longitude+64/(111195*Math.cos(center.latitude*Math.PI/180)),center.latitude+64/111195]},
      created_at:new Date().toISOString(),expires_at:new Date(Date.now()+3600000).toISOString()
    }]:[]
    if(eventGroup){
      // The outside flags are more than one badge width apart. Both fit
      // under the host's middle badge, which arrives second in the feed.
      const hosts=['10000000-0000-4000-8000-000000000002',sub,'10000000-0000-4000-8000-000000000003']
      const start=offers[0]
      offers.splice(0,1,...[8,25,42].map((east,i)=>({...start,
        id:'30000000-0000-4000-8000-00000000000'+(i+1),host_user_id:hosts[i],
        location:{type:'Point',coordinates:[center.longitude+east/(111195*Math.cos(center.latitude*Math.PI/180)),center.latitude+64/111195]}
      })))
      await context.route(service+'/rest/v1/users**',route=>{
        const req=route.request()
        if(req.method()!=='GET'||!new URL(req.url()).searchParams.get('id')?.startsWith('in.('))return route.fallback()
        return route.fulfill({json:hosts.map((id,i)=>({id,username:['NeonRush','AeroPilot','Skyline'][i]}))})
      })
    }
    const fixes=[]
    if(eventFlight)page.on('request',req=>{
      const {pathname}=new URL(req.url())
      if(!['GET','OPTIONS'].includes(req.method()) &&
         !['get_duels_nearby','get_top_ghost_runs','duel_server_clock','rival_inbox','rival_crew_inbox'].some(name=>pathname==='/rest/v1/rpc/'+name)){
        errors.push(req.method()+' '+pathname)
      }
    })
    await context.route(service+'/rest/v1/rpc/get_duels_nearby',r=>{
      if(eventFlight){
        const {lat,lng}=r.request().postDataJSON()
        fixes.push([lat,lng])
      }
      return r.fulfill({json:offers})
    })
    await page.addInitScript(({position,crownVertices,turning})=>{
      let east=0
      window.qaWalk=meters=>{east=meters}
      const send=success=>success({timestamp:Date.now(),coords:{...position,heading:null,speed:null,altitude:null,altitudeAccuracy:null,
        longitude:position.longitude+east/(111195*Math.cos(position.latitude*Math.PI/180))}})
      Object.defineProperty(navigator,'geolocation',{value:{
        getCurrentPosition:send,
        watchPosition(success){
          setTimeout(()=>send(success),0)
          const timer=setInterval(()=>send(success),1000)
          if(turning)window.qaTrack=(steps,lastGap=1000)=>{
            clearInterval(timer)
            window.qaAngle=null
            const now=Date.now()
            steps.forEach((north,i)=>success({
              timestamp:now-(i===steps.length-2?lastGap:(steps.length-i-1)*1000),
              coords:{...position,latitude:position.latitude+north/111195,accuracy:1,
                heading:null,speed:null,altitude:null,altitudeAccuracy:null}
            }))
          }
          return timer
        },
        clearWatch(id){clearInterval(id)}
      }})
      window.qaDraws=0
      window.qaCrowns=0
      window.qaRunnerPasses=0
      const draw=WebGL2RenderingContext.prototype.drawArraysInstanced
      WebGL2RenderingContext.prototype.drawArraysInstanced=function(mode,start,count,instances){
        if(mode===this.TRIANGLE_STRIP && count===32 && instances>0)window.qaDraws++
        if(mode===this.TRIANGLE_STRIP && count===crownVertices && instances>0)window.qaCrowns++
        return draw.call(this,mode,start,count,instances)
      }
      const mesh=WebGL2RenderingContext.prototype.drawElements
      WebGL2RenderingContext.prototype.drawElements=function(...args){
        if((turning||window.qaRunnerPasses!==3) && this.canvas.closest?.('.map-athlete') && args[1]>0){
          const program=this.getParameter(this.CURRENT_PROGRAM)
          const shadow=this.getUniformLocation(program,'mapShadow')
          if(turning && shadow && !this.getUniform(program,shadow)){
            const camera=this.getUniformLocation(program,'camera')
            window.qaAngle=this.getUniform(program,camera)[0]
          }
          if(shadow)window.qaRunnerPasses|=this.getUniform(program,shadow)?2:1
        }
        return mesh.apply(this,args)
      }
    },{position:center,crownVertices,turning})
    let code=0,count=0
    if(climate)await page.route('https://api.open-meteo.com/**',r=>{
      const req=r.request(),url=new URL(req.url()),q=url.searchParams
      count++
      assert.equal(req.method(),'GET')
      assert.equal(url.pathname,'/v1/forecast')
      assert.equal(q.get('latitude'),'48.8')
      assert.equal(q.get('longitude'),'10.2')
      assert.ok(!req.headers().authorization&&!req.headers().cookie&&!req.headers().referer)
      return r.fulfill({json:{current:{weather_code:code,time:Math.floor(Date.now()/1000),
        temperature_2m:code===73?-2:14,wind_speed_10m:17.2}}})
    })
    await page.goto(origin+'/map')
    await page.locator('.map-athlete[data-live]').waitFor()
    await page.waitForFunction(()=>window.qaDraws>0 && window.qaCrowns>0 && window.qaRunnerPasses===3)
    const athlete=page.locator('.map-athlete[data-live] canvas')
    assert.deepEqual(await athlete.evaluate(el=>[el.width,el.height]),[mapCanvasSize,mapCanvasSize])
    assert.doesNotMatch(await athlete.evaluate(el=>getComputedStyle(el).filter+getComputedStyle(el.parentElement).filter),/drop-shadow/)
    assert.ok(district.buildings>0)
    if(kit||neon){
      // Check the drawn uniforms rather than a second copy of storage.
      const {teamColors}=await import('../src/street/motion/studio/teamLook.ts')
      const selected=kit??look
      const colors=teamColors(selected)
      const rgb=hex=>(hex??'#000000').slice(1).match(/../g).map(channel=>parseInt(channel,16))
      const drawn=await athlete.evaluate(canvas=>{
        const gl=canvas.getContext('webgl2'),program=gl.getParameter(gl.CURRENT_PROGRAM)
        const uniform=name=>gl.getUniform(program,gl.getUniformLocation(program,name))
        const color=name=>[...uniform(name)].map(value=>Math.round(value*255))
        return {model:uniform('model'),features:[...uniform('features')],outfit:[...uniform('outfit')].slice(0,3),
          skin:color('skinColor'),hair:color('hairColor'),accent:color('accentColor'),fabric:color('fabricColor')}
      })
      assert.deepEqual(drawn,{model:selected.model,features:[selected.hair,selected.face,selected.build,selected.accessory],
        outfit:[selected.top,selected.legs,selected.shoes],skin:rgb(colors.skin),hair:rgb(colors.hair),
        accent:rgb(colors.accent),fabric:rgb(colors.fabric)})
      assert.equal(published,null)
      console.log(neon?'Personal kit colours and outfit retained on the map':
        'Same private runner confirmed in the Creator, bubble, podium, lobby and map shader')
    }
    await page.locator('.chat-orb-hint').waitFor({state:'hidden'})
    await page.locator('.runnit-gl-gps:not([data-warning])').waitFor()
    if(sceneOffset)assert.equal(await page.locator('.maplibregl-canvas-container').first()
      .evaluate(el=>el.hasAttribute('data-city-night')),['--night','--dusk','--quarter'].some(v=>process.argv.includes(v)))
    if(archive){
      assert.equal(count,0)
      await archive.check(page,capture)
      assert.deepEqual(errors,[])
    }else if(climate){
      const chip=page.locator('.map-weather-switch')
      await chip.waitFor({timeout:20000})
      await reachable(chip)
      await checkNames('sky')
      await page.waitForTimeout(1700)
      assert.equal(count,0)
      if(process.argv.includes('--sunrise'))await page.locator('.map-sun[data-phase=rise]').waitFor()
      if(process.argv.includes('--sunset'))await page.locator('.map-sun[data-phase=set]').waitFor()
      if(process.argv.includes('--night')||process.argv.includes('--quarter'))await page.locator('.map-moon').waitFor()
      await capture('sky')
      if(process.argv.includes('--places')){
        const {cityViews}=await import('./qa-city-views.mjs')
        await cityViews(page,out)
      }
      if(relief){
        const {checkRelief,stopRelief}=await import('./qa-map-relief.mjs')
        console.log('Relief',await checkRelief(page))
        await capture('relief')
        await stopRelief(page)
      }
      const traffic=page.locator('.map-air-traffic')
      const checkTraffic=()=>traffic.evaluate(el=>{
        const ctx=el.getContext('2d')
        const pixels=ctx.getImageData(0,0,el.width,el.height).data
        let lit=0,hash=0
        for(let i=3;i<pixels.length;i+=4)if(pixels[i]){lit++;hash=(hash+i*pixels[i])>>>0}
        return {lit,hash,events:getComputedStyle(el).pointerEvents}
      })
      const frame=await checkTraffic()
      console.log('Air traffic',frame,errors)
      assert.equal(frame.events,'none')
      assert.ok(frame.lit>20)
      const choose=async on=>{
        await chip.tap()
        const control=page.getByRole('button',{name:on?'Wetter einschalten':'Wetter ausschalten',exact:true})
        await reachable(control)
        await control.tap()
      }
      if(trafficClip){
        const {recordStorm}=await import('./qa-map-storm.mjs')
        code=95
        await recordStorm(page,out,choose)
      }else if(weather){
        for(const [index,[kind,wmo]] of [['rain',61],['snow',73],['storm',95],['fog',45],['overcast',3],['clouds',2],['drizzle',51],['clear',0]].entries()){
          code=wmo
          await choose(true)
          const sky=page.locator('.map-weather-sky')
          await chip.getByText(code===73?'-2 °C':'14 °C',{exact:false}).waitFor({timeout:18000})
          assert.equal(count,index+1)
          if(kind==='clear'){
            assert.equal(await sky.count(),0)
          }else{
            await page.locator('.map-weather-sky[data-kind='+kind+']').waitFor({timeout:5000})
            assert.equal(await page.locator('.map-sun,.map-moon').count(),0)
            assert.equal(await sky.evaluate(el=>getComputedStyle(el).pointerEvents),'none')
            if(kind==='storm')assert.equal(await sky.locator('.map-weather-bolt').count(),1)
            if(kind==='snow'||kind==='rain')assert.equal(await sky.locator('.map-weather-drops').count(),2)
          }
          await capture(kind)
          await choose(false)
          await sky.waitFor({state:'detached'})
          console.log('Weather',kind,'OK')
        }
      }
      assert.deepEqual(errors,[])
      console.log('Weather consent, simulated conditions and sky OK')
    }else if(follow){
      const pin=page.locator('.runnit-gl-gps')
      const pixel=()=>pin.evaluate(el=>{const b=el.getBoundingClientRect();return b.x+b.width/2})
      const until=async(target,check)=>{
        await page.waitForFunction(({target,check})=>{
          const el=document.querySelector('.runnit-gl-gps')
          if(!el)return false
          const b=el.getBoundingClientRect()
          return (b.x+b.width/2-target)*check>14
        },{target,check},{timeout:13000,polling:50})
      }
      const locate=page.getByRole('button',{name:'Meinen Standort anzeigen'})
      await page.waitForTimeout(1200)
      const mid=await pixel()
      const names=()=>page.locator('.runnit-street-names span').evaluateAll(nodes=>
        Object.fromEntries(nodes.map(el=>[el.textContent,el.getBoundingClientRect().x])))
      const before=await names()
      await page.evaluate(()=>window.qaWalk(16))
      // Track the actual street movement instead of trying to sample a
      // transient marker position within a single software-rendered frame.
      await page.waitForFunction(prev=>[...document.querySelectorAll('.runnit-street-names span')].some(el=>
        el.getBoundingClientRect().x<prev[el.textContent]-12),before,{timeout:18000})
      await page.waitForTimeout(1200)
      console.log('GPS follow px',mid,await pixel(),before,await names())
      assert.ok(Math.abs((await pixel())-mid)<4,'Runner was not followed')
      await page.mouse.move(128,321)
      await page.mouse.down()
      await page.mouse.move(78,321,{steps:9})
      await page.waitForTimeout(300)
      await page.mouse.up()
      await page.waitForTimeout(1100)
      await until(mid,-1)
      const dragged=await pixel()
      await page.evaluate(()=>window.qaWalk(8))
      await until(dragged,-1)
      await page.waitForTimeout(1450)
      assert.ok((await pixel())<dragged-14,'A new sample undid the drag')
      await locate.tap()
      await page.waitForTimeout(2300)
      assert.ok(Math.abs((await pixel())-mid)<4,'Locate failed to resume tracking')
      assert.deepEqual(errors,[])
      console.log('Followed GPS, released camera after a drag, resumed via locate')
    }else if(eventGroup){
      const live='button.runnit-gl-run.event-beacon:not(.is-demo)'
      const group=page.locator(live+'.is-own.is-run-group[data-group-count="3"]')
      const separate=page.locator(live+':not(.is-run-group):visible')
      const verifyGroup=async()=>{
        await group.waitFor({timeout:8000})
        assert.equal(await page.locator(live+':visible').count(),1)
        assert.equal(await group.locator('.runnit-gl-run-group-count').textContent(),'3')
      }
      await verifyGroup()
      await capture('event-group')
      await group.tap()
      await separate.nth(2).waitFor({timeout:8000})
      await capture('event-split')
      const flags=await separate.evaluateAll(buttons=>buttons.map(button=>{
        const b=button.querySelector('.event-beacon-lens').getBoundingClientRect()
        const x=b.left+b.width/2,y=b.top+b.height/2
        return {x,own:button.classList.contains('is-own'),hit:button.contains(document.elementFromPoint(x,y))}
      }).sort((a,b)=>a.x-b.x))
      assert.deepEqual(flags.map(f=>f.own),[false,true,false])
      assert.ok(flags.every(f=>f.hit),'Every individual flag must be tappable '+JSON.stringify(flags))
      assert.equal(await page.locator('.runnit-gl-race-popup').count(),0)
      // Use the real zoom control from MapLibre with a stationary pointer.
      // The group itself should get smaller, its hit area should not.
      const canvas=page.locator('.runnit-gl-canvas .maplibregl-canvas')
      await canvas.press('Shift+Minus')
      await verifyGroup()
      await canvas.press('Shift+Minus')
      await canvas.press('Minus')
      await page.waitForFunction(selector=>{
        const b=document.querySelector(selector)?.getBoundingClientRect()
        return b && b.width>0 && b.width<18
      },live+'.is-own.is-run-group',{timeout:8000})
      await capture('event-group-distant')
      const target=await group.evaluate(button=>{
        const box=button.getBoundingClientRect()
        const x=box.x+box.width/2,y=box.y+box.height/2
        return {x,y,width:box.width,covered:[[21,0],[-21,0],[0,21],[0,-21]].every(([dx,dy])=>
          button.contains(document.elementFromPoint(x+dx,y+dy)))}
      })
      assert.ok(target.width<18 && target.covered,'44px group target '+JSON.stringify(target))
      await page.touchscreen.tap(target.x+18,target.y)
      await page.waitForFunction(({selector,width})=>
        document.querySelector(selector)?.getBoundingClientRect().width>width+5,
        {selector:live+'.is-own',width:target.width},{timeout:8000})
      assert.equal(await page.locator('.runnit-gl-race-popup').count(),0)
      assert.ok(fixes.length && fixes.every(([lat,lng])=>lat===center.latitude && lng===center.longitude))
      assert.deepEqual(errors,[])
      console.log('Event group, separate flags and edge tap OK',flags,target)
    }else if(eventFlight){
      const flag=page.locator('button.runnit-gl-run.event-beacon:not(.is-demo)'+(ownEvent?'.is-own':':not(.is-own)'))
      const popup=page.locator('.runnit-gl-race-popup')
      await flag.waitFor()
      await capture('event-before')
      const mapControls=['.runnit-arcade-map-back','.runnit-arcade-map-switch button:first-child',
        '.runnit-arcade-map-switch button:last-child']
      await unobstructed(...mapControls)
      const restingOrb=await point()
      await reachable(flag)
      const compass=page.locator('.map-compass')
      if(!collide)await reachable(compass)
      if(viewport.width===320)assert.ok(await compass.evaluate(el=>{
        const tool=el.getBoundingClientRect()
        const gps=document.querySelector('[data-street-map]>span[role=status]').getBoundingClientRect()
        const runner=document.querySelector('.map-athlete[data-live]').getBoundingClientRect()
        return gps.right<tool.left && tool.right<runner.left+runner.width/2
      }),'Leave space between the GPS status and the runner on compact screens')
      if(!still && process.argv.includes('--interrupt')){
        const interrupted=await flag.evaluate(button=>{
          button.click()
          const started=button.classList.contains('is-approaching')
          document.dispatchEvent(new Event('pause'))
          const stopped=!button.matches('.is-approaching,.is-viewing')
          document.dispatchEvent(new Event('resume'))
          return started && stopped
        })
        assert.ok(interrupted)
        await page.waitForTimeout(1300)
        assert.equal(await popup.count(),0,'An interrupted flight must never reveal an event later')
        await reachable(flag)
      }
      const before=await flag.evaluate(button=>{
        const gps=document.querySelector('.runnit-gl-gps')
        const read=()=>{
          const a=button.getBoundingClientRect(),b=gps.getBoundingClientRect()
          return [a.left+a.width/2,a.bottom,b.left+b.width/2,b.top+b.height/2]
        }
        const start=read()
        const flight={approach:0,arrival:0,early:false}
        // Observe in the page: the entire transition can fit between two
        // Playwright queries on a software-rendered WebGL map.
        const observer=new MutationObserver(()=>{
          const approaching=button.classList.contains('is-approaching')
          if(approaching && !flight.approach)flight.approach=performance.now()
          if(document.querySelector('.runnit-gl-race-popup')){
            if(approaching || !flight.approach)flight.early=true
            if(!flight.arrival)flight.arrival=performance.now()
          }
        })
        observer.observe(button,{attributes:true,attributeFilter:['class']})
        observer.observe(document.querySelector('.runnit-gl-canvas'),{childList:true,subtree:true})
        window.qaFlight={read,flight,stop:()=>observer.disconnect()}
        return start
      })
      assert.ok(Math.hypot(before[0]-before[2],before[1]-before[3])>70)
      assert.equal(await popup.count(),0)
      if(still)await flag.evaluate(button=>{
        button.addEventListener('click',()=>{
          window.qaInstant=!!document.querySelector('.runnit-gl-race-popup')
        },{once:true})
      })
      const rotateInFlight=process.argv.includes('--rotate-flight')
      if(rotateInFlight){
        assert.ok(!still && !process.argv.includes('--rotate'))
        await page.evaluate(()=>window.addEventListener('resize',()=>{
          const {flight}=window.qaFlight
          flight.rotatedInFlight=!!flight.approach&&!flight.arrival
        },{once:true}))
        await Promise.all([flag.tap(),page.waitForFunction(()=>window.qaFlight.flight.approach>0)
          .then(()=>page.setViewportSize({width:viewport.height,height:viewport.width}))])
        await page.waitForFunction(()=>document.querySelector('.runnit-gl-canvas .maplibregl-canvas')?.clientWidth===innerWidth)
        assert.ok(await page.evaluate(()=>window.qaFlight.flight.rotatedInFlight),'Rotation did not occur on approach')
      }else await flag.tap()
      await popup.waitFor({timeout:rotateInFlight?15000:90000})
      await capture('event-open')
      const {flight,at}=await page.evaluate(()=>{
        window.qaFlight.stop()
        return {flight:window.qaFlight.flight,at:window.qaFlight.read()}
      })
      console.log('Flight',flight,'event pixels',before.slice(0,2),at.slice(0,2))
      if(still){
        assert.ok(await page.evaluate(()=>window.qaInstant),'Reduced motion must open the event on the same click')
        assert.equal(await popup.evaluate(el=>el.getAnimations({subtree:true}).length),0)
      }else assert.ok(flight.approach && !flight.early && flight.arrival-flight.approach>500)
      const finalWidth=rotateInFlight?viewport.height:viewport.width
      const expectedX=finalWidth*((rotateInFlight?!wide:wide) ? .63 : .5)
      assert.ok(Math.abs(at[0]-expectedX)<3 && Math.hypot(at[0]-before[0],at[1]-before[1])>50)
      await reachable(flag)
      await reachable(popup.locator('.maplibregl-popup-close-button'))
      await reachable(popup.locator('.runnit-gl-run-cta'))
      await unobstructed('.event-landing .maplibregl-popup-close-button','.event-landing .runnit-gl-run-cta')
      assert.ok(await flag.evaluate(el=>el.classList.contains('is-viewing') && !el.classList.contains('is-approaching')))
      const details=await popup.innerText()
      assert.match(details,/\b60\s*m\b/i)
      assert.match(details,ownEvent?/DEIN OFFENES RENNEN/i:/@NeonRush/i)
      assert.equal(await popup.locator('.runnit-gl-run-cta').textContent(),ownEvent?'ABSAGEN':'BEITRETEN »')
      assert.match(details,/\b91\s*m\s+entfernt\b/i)
      assert.ok(await popup.locator('.runnit-gl-run-cta').isEnabled())
      const rotateEvent=process.argv.includes('--rotate')
      if(rotateEvent){
        await page.setViewportSize({width:viewport.height,height:viewport.width})
        await page.waitForFunction(()=>document.querySelector('.runnit-gl-canvas .maplibregl-canvas')?.clientWidth===innerWidth)
        await capture('event-rotated')
        assert.equal(await popup.count(),1,'Rotating the phone must keep the event open')
        assert.ok(await flag.evaluate(el=>el.classList.contains('is-viewing')))
        const [x,y]=await page.evaluate(()=>window.qaFlight.read())
        assert.ok(Math.hypot(x-at[0],y-at[1])>50,'The beacon must reproject in the rotated viewport')
        await reachable(flag)
        await reachable(popup.locator('.maplibregl-popup-close-button'))
        await reachable(popup.locator('.runnit-gl-run-cta'))
      }
      const locate=process.argv.includes('--locate')
      if(locate){
        const button=page.getByRole('button',{name:'Meinen Standort anzeigen'})
        if(collide){
          assert.ok(await button.evaluate((el,point)=>{
            const button=el.getBoundingClientRect()
            const area=document.querySelector('.chat-orb-area').getBoundingClientRect()
            const orb=document.querySelector('.chat-orb').getBoundingClientRect()
            const x=area.left+area.width*point.x+orb.width/2
            const y=area.top+area.height*point.y+orb.height/2
            return x>button.left && x<button.right && y>button.top && y<button.bottom
          },JSON.parse(preferred)),'Fixture must target the location button before projection')
          await unobstructed('.runnit-map-locate-slot button')
        }
        await reachable(button)
        await button.tap()
      }else await popup.locator('.maplibregl-popup-close-button').tap()
      await popup.waitFor({state:'detached'})
      if(rotateEvent||rotateInFlight){
        // The dock is outside the map. Use the actual canvas center, then
        // rotate back and compare the entire projection with the initial one.
        await page.waitForFunction(()=>{
          const [,,x,y]=window.qaFlight.read()
          const box=document.querySelector('.runnit-gl-canvas .maplibregl-canvas').getBoundingClientRect()
          return Math.abs(x-box.left-box.width/2)<2 && Math.abs(y-box.top-box.height/2)<2
        })
        await page.locator('.runnit-gl-gps:not([data-warning]) .map-athlete[data-live]').waitFor()
        await capture('event-rotated-return')
        await page.setViewportSize(viewport)
      }
      // Locate preserves the new zoom. Only the GPS pin should be back at
      // its original position, whereas the X restores the entire camera.
      await page.waitForFunction(({before,locate})=>window.qaFlight.read().every((n,i)=>
        (locate && i<2) || Math.abs(n-before[i])<2),{before,locate})
      await page.locator('.runnit-gl-gps:not([data-warning]) .map-athlete[data-live]').waitFor()
      await capture('event-return')
      await near(restingOrb.x,restingOrb.y)
      await unobstructed(...mapControls)
      if(collide){
        await unobstructed('.map-compass','.runnit-gl-tilt-button','.runnit-map-locate-slot button')
        assert.equal(await page.evaluate(key=>localStorage.getItem(key),positionKey),preferred)
      }
      assert.ok(await flag.evaluate(el=>!el.matches('.is-approaching,.is-viewing')))
      assert.ok(fixes.length && fixes.every(([lat,lng])=>lat===center.latitude && lng===center.longitude))
      assert.deepEqual(errors,[])
      console.log('Event flight, popup and return to GPS via',locate?'locate':'close','OK')
    }else if(turning){
      const {BEARING_DEGREES}=await import('../src/lib/mapDaylight.ts')
      // Send real browser geolocation callbacks, without speed or bearing.
      // Compare the camera actually sent to the runner shader after each fix.
      await page.evaluate(()=>window.qaTrack([]))
      // Hold the observation time for readback on software WebGL. Only the
      // wall clock is fixed. Each next track starts with the old fixes expired.
      let time=await page.evaluate(()=>Date.now())
      for(const [name,steps,angle,lastGap] of [
        ['north',[0,10],(180+BEARING_DEGREES)*Math.PI/180],
        ['turn',[0,10,5],BEARING_DEGREES*Math.PI/180],
        ['stand',[0,8,8],-.34],
        ['quick-stop',[0,8,8],-.34,250],
      ]){
        time+=4000
        await page.clock.setFixedTime(new Date(time))
        await page.evaluate(({steps,lastGap})=>window.qaTrack(steps,lastGap),{steps,lastGap})
        await page.waitForFunction(a=>window.qaAngle!=null && Math.abs(window.qaAngle-a)<.001,angle,{timeout:6000})
        await capture(name)
        const rendered=await page.evaluate(()=>window.qaAngle)
        assert.ok(Math.abs(rendered-angle)<.001,'Unexpected heading at capture')
        console.log('Map',name,steps,'shader yaw',rendered)
      }
      assert.deepEqual(errors,[])
    }else{
      await checkNames('3D')
      await capture('alley')
      await checkCircle('alley','.runnit-gl-gps')
      const ring=page.locator('.runnit-gl-gps')
      const position=async()=>ring.evaluate(el=>{
        const r=el.getBoundingClientRect()
        return [r.left+r.width/2,r.top+r.height/2]
      })
      const before=await position()
      const rotate=async()=>{
        await page.mouse.move(186,384)
        await page.mouse.down({button:'right'})
        await page.mouse.move(355,384,{steps:10})
        await page.mouse.up({button:'right'})
        await page.waitForTimeout(1000)
      }
      await rotate()
      const after=await position()
      assert.ok(Math.hypot(after[0]-before[0],after[1]-before[1])<3,'GPS marker moved during rotation')
      await checkNames('rotated')
      await capture('rotated')
      await checkCircle('rotated','.runnit-gl-gps')
      await page.getByLabel('Zur flachen 2D-Karte wechseln').click()
      await page.getByLabel('Zur schrägen 3D-Karte wechseln').waitFor()
      await checkNames('2D')
      await capture('flat')
      await checkCircle('flat','.runnit-gl-gps')
      if(guidance){
        const streetPositions=()=>page.locator('.runnit-street-names span').evaluateAll(nodes=>
          Object.fromEntries(nodes.map(el=>[el.textContent,el.getBoundingClientRect().x])))
        const names=await streetPositions(),[start]=await position()
        await page.mouse.move(115,511)
        await page.mouse.down()
        await page.mouse.move(127,511,{steps:4})
        await page.waitForTimeout(300)
        await page.mouse.up()
        await page.waitForTimeout(700)
        const moved=await streetPositions(),delta=(await position())[0]-start
        const stable=Object.keys(names).filter(key=>Math.abs(moved[key]-names[key]-delta)<1)
        console.log('Pan',delta,'px, stable labels',stable)
        assert.ok(delta>=8 && delta<20 && stable.length>=2)
        await checkNames('pan')
        await capture('pan')
      }
      const draws=await page.evaluate(()=>window.qaDraws)
      await page.getByLabel('Zur schrägen 3D-Karte wechseln').click()
      await page.waitForFunction(n=>window.qaDraws>n,draws)
      await page.setViewportSize({width:320,height:568})
      await page.locator('.map-athlete[data-live]').waitFor()
      await checkNames('compact')
      await capture('compact')
      assert.deepEqual(errors,[])
      console.log('Offline app OK:',streetNames?'named streets':'4 m lane','with roof meshes, runner and shadow, rotation, 2D, 3D and compact layout')
    }
  }else try{
    await page.goto(origin+'/home?distance=60&mode=solo')
    await orb.locator('strong').waitFor()
    await orb.locator('bdi').waitFor()
    await orb.locator('.chat-orb-runner').waitFor()
    await capture('home')
    await drag(139,368)
    await capture('moved')
    await drag(338,59,[crew,'.sr-head .sr-area'])
    await capture('stored')
    await page.locator('.aero-dock a[aria-label="Profil"]').click()
    await page.locator('a[href="/runner"]').first().click()
    await page.getByRole('button',{name:'Gesicht',exact:true}).click()
    await page.locator('.kit-samples[data-section=face]').waitFor()
    const rail=page.locator('.kit-samples')
    const options=()=>rail.locator('button').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')))
    const activeOption=()=>rail.locator('[aria-pressed=true]').getAttribute('aria-label')
    const model=name=>page.locator('.kit-models').getByRole('button',{name,exact:true}).click()
    const section=name=>page.locator('.kit-options').getByRole('button',{name,exact:true}).click()
    assert.deepEqual(await options(),['Oval','Rund','Diamant','Herz'])
    assert.equal(await activeOption(),'Rund')
    await unobstructed(sets)
    await drag(118,121)
    await orb.locator('.chat-orb-runner').waitFor()
    // Let the real studio finish the visible rail on slower software GPUs.
    await page.waitForFunction(()=>{
      const strip=document.querySelector('.kit-samples[data-section=face]')
      if(!strip)return false
      const box=strip.getBoundingClientRect()
      const shown=[...strip.querySelectorAll('button')].filter(el=>{
        const r=el.getBoundingClientRect()
        return r.top>=box.top-1 && r.bottom<=box.bottom+1
      })
      return shown.length>1 && shown.every(el=>el.querySelector('img')?.naturalWidth)
    },null,{timeout:60000})
    await capture('creator')
    await section('Haare')
    assert.deepEqual(await options(),['Ponytail','High Braids','Top Knot','Space Buns','Wave Bob'])
    assert.equal(await activeOption(),'Space Buns')
    await model('Mann')
    await section('Haare')
    assert.deepEqual(await options(),['Undercut','Locken','Kurz','Buzz Cut','Mohawk'])
    await rail.getByRole('button',{name:'Mohawk',exact:true}).click()
    await section('Gesicht')
    assert.deepEqual(await options(),['Markant','Schmal','Kantig','Lang','Breit'])
    await rail.getByRole('button',{name:'Kantig',exact:true}).click()
    for(const [name,face,hair] of [['Frau','Rund','Space Buns'],['Mann','Kantig','Mohawk'],['Frau','Rund','Space Buns']]){
      await model(name)
      await section('Gesicht')
      assert.equal(await activeOption(),face)
      await section('Haare')
      assert.equal(await activeOption(),hair)
    }
    await drag(338,59,[sets])
    await page.locator('.aero-dock a[aria-label="Rangliste"]').click()
    await page.locator('.ranking-podium').waitFor()
    await orb.locator('.chat-orb-runner').waitFor()
    await near(352,38)
    assert.deepEqual(offsets.slice(-3),[0,100,200])
    await page.locator('.podium-champion').waitFor()
    await capture('podium')
    await page.setViewportSize({width:320,height:568})
    await capture('podium-compact')
    await unobstructed(more,hundred)
    await page.setViewportSize({width:390,height:844})
    await page.waitForTimeout(300)
    await near(352,38)
    own=280
    await page.reload()
    await page.locator('.soc-standing').filter({hasText:'#280'}).waitFor()
    await near(352,38)
    await page.locator('button.soc-standing').click()
    await capture('mine')
    await page.getByRole('button',{name:'Mit Run279 vergleichen'}).click()
    await page.locator('.soc-match').filter({hasText:'Run279'}).waitFor()
    await page.setViewportSize({width:320,height:568})
    await page.waitForTimeout(300)
    const p=await point()
    assert.ok(p.x>22 && p.x<298 && p.y>22 && p.y<490)
    await drag(153,260)
    await page.setViewportSize({width:844,height:390})
    await page.waitForTimeout(300)
    const landscape=await point()
    assert.ok(landscape.x>22 && landscape.x<822 && landscape.y>22 && landscape.y<330)
    assert.ok(Math.abs(landscape.x/844-153/320)<.05,'Rotation must not reset a dragged position to the edge')
    await page.setViewportSize({width:390,height:844})
    await page.goto(origin+'/settings')
    await drag(336,61)
    await page.goto(origin+'/profile?classic=1&privacy=ranking&distance=60')
    await page.getByRole('button',{name:'Gespeicherten Look freigeben'}).click()
    await page.getByText('Gespeicherter Look freigegeben',{exact:true}).waitFor()
    assert.deepEqual(published,encodePodiumLook(look))
    await page.getByRole('button',{name:'Look-Freigabe widerrufen'}).click()
    await page.getByText('Kein Look freigegeben',{exact:true}).waitFor()
    assert.equal(published,null)
    navigationOnly=true
    for (const menu of ['profile','stats','stats?view=week','dna','rivals','rivals?tab=contacts','rivals?tab=crew','races','routes','map','settings','coach']){
      await page.goto(origin+'/'+menu)
      if(menu==='coach'){
        await page.locator('dialog.run-coach[open]').waitFor()
        await orb.waitFor({state:'hidden'})
        await page.getByRole('button',{name:'Tutorial überspringen'}).click()
        await page.waitForURL(origin+'/home')
      }
      await orb.locator('strong').waitFor()
      if(menu==='coach')await unobstructed(crew,'.sr-head .sr-area')
      else if(menu==='map'){
        // The saved point is in the map header. The no-GPS and no-tiles
        // panel also needs to stay readable. Settings restores the exact point.
        await page.locator('.runnit-map-alerts .runnit-tile-alert').waitFor()
        await page.locator('.runnit-map-alerts p').waitFor()
        await capture('location-hint')
        const panel=await page.locator('.runnit-map-alerts').boundingBox()
        const ball=await orb.boundingBox()
        await near(336,panel.y+panel.height+10+ball.height/2)
        await unobstructed('.runnit-map-locate-slot button','.runnit-gl-tilt-button',
          '.runnit-map-alerts [role=alert]:not(.runnit-tile-alert) button','.runnit-tile-alert button')
      }
      else await near(336,61)
      assert.equal(await orb.count(),1)
      assert.ok(await orb.evaluate(el=>{
        const b=el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
      }),'Orb obstructed on '+menu)
      console.log('Bubble',menu,'ok')
    }
    assert.deepEqual(errors,[])
    console.log('Offline app OK: touch drag, position after navigation/reload/resize, podium, #280, #279, Creator, publish and withdraw with synthetic data.')
  }catch(e){
    console.log('View:',new URL(page.url()).pathname,'Errors:',errors.slice(0,8))
    await page.screenshot({path:resolve(out,'failure.jpg'),quality:90})
    throw e
  }
}finally{await browser.close()}
