// node scripts/qa-account-street.mjs dist /tmp/account-street
// Production entry, synthetic sessions, intercepted HTTP only. No live map or routing service.
import { inboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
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
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
    timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
  const errors = []
  const socialReads = []
  await context.routeWebSocket('**/*', socket=>socket.close())
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    if (path===inboxRPC) return unavailableInbox(route, owner, 'summary', errors)
    if(url.origin===origin&&req.method()==='GET'&&!path.startsWith('/api/')){
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
    }
    if(url.origin==='https://runnit-preview.invalid'&&req.headers().authorization==='Bearer '+owner.access_token){
      if(req.method()==='GET'){
        if(path==='/auth/v1/user')return route.fulfill({json:owner.user})
        if(path==='/rest/v1/users')return route.fulfill({json:[{id:owner.user.id,leaderboard_opt_in:false}]})
        if(path==='/rest/v1/duels'&&url.searchParams.get('or')?.includes(owner.user.id))return route.fulfill({json:[]})
        if(['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path)&&
          url.searchParams.get('user_id')==='eq.'+owner.user.id)return route.fulfill({json:[]})
      }
      if(req.method()==='POST'&&path.startsWith('/rest/v1/rpc/rival_')){
        const name=path.split('/').at(-1)
        const common={p_user_id:owner.user.id}
        const list={...common,p_action:'list',p_peer_id:null,p_version:null}
        const reads={
          rival_contacts:[list,{ok:true,contacts:[]}],
          rival_calendar:[common,{ok:true,entries:[]}],
          rival_crews:[{...list,p_crew_id:null,p_revision:null,p_title:null},{ok:true,crews:[]}]
        }
        if(Object.hasOwn(reads,name)){
          const [contract,json]=reads[name]
          try{assert.deepEqual(req.postDataJSON(),contract)}catch{
            errors.push('Unexpected action '+name)
            return route.abort()
          }
          socialReads.push(name)
          return route.fulfill({json})
        }
      }
      if(req.method()==='POST'&&path==='/rest/v1/rpc/list_beta_runnit_records'&&
        [50,60,100].includes(req.postDataJSON().p_distance_m))return route.fulfill({json:[]})
    }
    errors.push(req.method()+' '+url.origin+' '+req.resourceType())
    return route.abort()
  })
  const page=await context.newPage()
  page.on('pageerror',err=>errors.push(err.message))
  page.setDefaultTimeout(7500)
  async function capture(scene){
    for(const [width,height] of [[390,844],[320,568]]){
      await page.setViewportSize({width,height})
      await page.evaluate(async()=>{
        scrollTo(0,0)
        await document.fonts.ready
        await Promise.all([...document.images].filter(el=>el.currentSrc).map(el=>el.decode()))
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
      })
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await page.screenshot({path:resolve(output,scene+'-'+width+'.png'),animations:'disabled'})
      assert.deepEqual(errors,[])
    }
    await page.setViewportSize({width:390,height:844})
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    console.log(scene,'ok')
  }
  await page.goto(origin+'/?classic=1')
  await page.evaluate(([key,session])=>localStorage.setItem(key,JSON.stringify(session)),[sessionKey,owner])
  await page.goto(origin+'/home?distance=60&mode=solo')
  await page.locator('.sr-welcome h1').filter({hasText:'AeroPilot'}).waitFor()
  await page.locator('.sr-welcome progress').waitFor()
  await page.locator('.sr-board-body[aria-busy=false]').waitFor()
  assert.equal(await page.locator('.sr-bar a[aria-label="Meldungen"]').getAttribute('href'),'/rivals?tab=contacts')
  assert.equal(await page.locator('.sr-welcome progress').getAttribute('value'),'0')
  assert.ok(await page.locator('.aero-dock a[aria-current=page] svg path:first-child').evaluate(el=>{
    const style=getComputedStyle(el)
    return style.fill===style.color && style.fill!=='none'
  }),'The active Home icon should have the original filled door')
  await capture('home')
  const crew=page.getByRole('link',{name:'Crew finden',exact:true})
  const planning=page.locator('a.sr-rivals')
  assert.equal(await crew.getAttribute('href'),'/rivals?tab=crew')
  assert.equal(await planning.getAttribute('href'),'/rivals?tab=calendar')
  assert.equal(await planning.locator('strong').textContent(),'Deine Crew')
  assert.equal(await planning.locator('p').textContent(),'Duell planen')
  assert.deepEqual(socialReads,[],'Home cannot prefetch private rosters or appointments')
  await crew.click()
  await page.getByRole('textbox',{name:'Crew-Name'}).waitFor()
  assert.deepEqual(socialReads,['rival_crews'])
  await page.goBack()
  await page.locator('.sr-board-body[aria-busy=false]').waitFor()
  await planning.click()
  await page.getByRole('heading',{name:'Noch keine Termine'}).waitFor()
  assert.deepEqual(socialReads,['rival_crews','rival_contacts','rival_calendar'])
  await page.goBack()
  await page.locator('.sr-board-body[aria-busy=false]').waitFor()
  assert.equal(await page.locator('.sr-action .aero-cta').getAttribute('href'),'/races?distance=60&mode=solo')
  await page.locator('.sr-action .aero-cta').click()
  const cdp=await context.newCDPSession(page)
  const obscured=[]
  for(const mode of ['solo','ghost','live']){
    if(mode!=='solo')await page.getByRole('group',{name:'Rennmodus'}).locator('button').nth(mode==='ghost'?1:2).click()
    await page.locator('.sr-race-hero[data-mode='+mode+']').waitFor().catch(async error=>{
      await page.screenshot({path:resolve(output,'failure.png')})
      console.log(new URL(page.url()).pathname,errors)
      throw error
    })
    assert.equal(await page.locator('.sr-race-setup a.aero-cta').getAttribute('href'),
      mode==='live'?'/map?distance=60':'/ghost-run?mode=solo&distance=60')
    await capture('races-'+mode)
    for(const [width,height,top,bottom] of [[402,874,62,34],[375,812,44,34],[390,844,47,34],[393,852,59,34],[440,956,62,34]]){
      await page.setViewportSize({width,height})
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,bottom,left:0,right:0}})
      const layout=await page.evaluate(async()=>{
        scrollTo(0,0)
        await document.fonts.ready
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
        const dock=document.querySelector('.aero-base').getBoundingClientRect().top
        const stage=parseFloat(getComputedStyle(document.querySelector('.sr-races')).paddingTop)
        const button=document.querySelector('.sr-loc>button')
        const r=button.getBoundingClientRect()
        const hit=[r.top+3,r.bottom-3].every(y=>button.contains(document.elementFromPoint(r.left+r.width/2,y)))
        return {stage,hit,height:r.height,clearance:dock-r.bottom}
      })
      console.log('sprint insets',mode,width,JSON.stringify(layout))
      assert.equal(layout.stage,top)
      assert.ok(layout.height>=44)
      if(!layout.hit || layout.clearance<0)obscured.push([mode,width,layout])
      await page.screenshot({path:resolve(output,'insets-'+mode+'-'+width+'.png'),animations:'disabled'})
    }
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{}})
    await page.setViewportSize({width:390,height:844})
  }
  await cdp.detach()
  assert.deepEqual(obscured,[],'Location search behind the dock')
  await page.getByRole('link',{name:/Ghost-Duell/}).click()
  await page.locator('.gt-pad').waitFor()
  await capture('trial')
  await page.getByLabel('Zurück zur Auswahl').click()
  await page.getByLabel('Rennvorschau ohne GPS').click()
  await page.locator('.sr-preview').waitFor()
  await capture('stadium')
  await page.goto(origin+'/start?distance=60')
  await page.locator('.rx-pad').click()
  await page.locator('.rx-pad').click()
  await page.getByText('Fehlstart',{exact:true}).waitFor()
  await capture('reaction')
  await page.goto(origin+'/rivals')
  await page.getByRole('heading',{name:/Rivals/i}).first().waitFor()
  await capture('rivals')
  await context.close()
} finally { await browser.close() }
