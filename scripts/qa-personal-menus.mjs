// Offline integrated test, built with VITE_RUNNIT_PODIUM_ENABLED=true.
// No real account, data, location, ranking changes or notifications.
import { createRequire } from 'node:module'
import { mkdir } from 'node:fs/promises'
import { resolve,sep } from 'node:path'
import assert from 'node:assert/strict'
import { teamLook,preferenceKey } from '../src/street/motion/settings.ts'
import { encodePodiumLook } from '../src/db/sprintPages.ts'

const root=resolve(process.argv[2]||'dist')
const out=resolve(process.argv[3])
await mkdir(out,{recursive:true})
const origin='http://127.0.0.1:4173'
const service='https://runnit-preview.invalid'
const sub='10000000-0000-4000-8000-000000000001'
const session_id='20000000-0000-4000-8000-000000000001'
const session={access_token:'header.'+Buffer.from(JSON.stringify({sub,session_id})).toString('base64url')+'.sig',
  refresh_token:'local-fixture',expires_at:Math.floor(Date.now()/1000)+3600,
  user:{id:sub,user_metadata:{display_name:'AeroPilot'},app_metadata:{provider:'email'},aud:'authenticated'}}
const look={...teamLook(1,true),face:3,hair:7,tint:1,skin:2,accent:1}
const leaders=[teamLook(0,false),look,{...teamLook(1,false),skin:4,hair:9,face:5,top:4,accent:2,fabric:1}]
const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,
    reducedMotion:'reduce',serviceWorkers:'block',deviceScaleFactor:1})
  const page=await context.newPage()
  page.setDefaultTimeout(25000)
  let published=null,own=2,navigationOnly=false
  const errors=[],offsets=[]
  const names=['NeonRush','BlueSky','Skyline']
  page.on('pageerror',err=>errors.push(err.message))
  await context.routeWebSocket('**/*',ws=>ws.close())
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    const send=json=>route.fulfill({json})
    if(url.origin===origin && req.method()==='GET' && !path.startsWith('/api/')){
      if(path==='/init')return route.fulfill({body:'<!doctype html>',contentType:'text/html'})
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
    }
    if(url.origin===service && req.headers().authorization==='Bearer '+session.access_token){
      if(req.method()==='GET'){
        if(path==='/auth/v1/user')return send(session.user)
        if(path==='/rest/v1/users')return send([{id:sub,leaderboard_opt_in:true}])
        if(['/rest/v1/duels','/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path))return send([])
      }
      if(req.method()==='POST' && path.startsWith('/rest/v1/rpc/')){
        const args=req.postDataJSON()
        if(path.endsWith('/rival_inbox') && ['summary','preview'].includes(args.p_action) && args.p_user_id===sub)
          return send({ok:true,requests:0,plans:0,unread:1,threads:[],...(args.p_action==='preview'?{preview:'Bereit für 60 m?'}:{})})
        if(path.endsWith('/list_beta_runnit_records'))return send([])
        if(path.endsWith('/list_runnit_sprint_page')){
          offsets.push(args.p_offset)
          const total=291
          const rows=Array.from({length:Math.min(100,total-args.p_offset)},(_,i)=>{
            const n=args.p_offset+i+1
            return {rank_position:n,user_id:n===own?sub:'user-'+n,username:n===own?'AeroPilot':names[n-1]??'Run'+n,
              metric_value:8100+13*(n-1),races_count:1,wins_count:1,look:n<=3?encodePodiumLook(leaders[n-1]):null}
          })
          return send({total,rows,revision:'a'.repeat(32)})
        }
        if(path.endsWith('/runnit_podium_look') && args.p_user_id===sub){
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
  const near=async(x,y)=>{
    const p=await point()
    assert.ok(Math.abs(p.x-x)<4 && Math.abs(p.y-y)<4,'position '+JSON.stringify(p)+' expected '+[x,y])
  }
  const cdp=await context.newCDPSession(page)
  const drag=async(x,y)=>{
    const before=page.url(),start=await point()
    const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points})
    await touch('touchStart',[start])
    for(let i=1;i<=6;i++)await touch('touchMove',[{x:start.x+(x-start.x)*i/6,y:start.y+(y-start.y)*i/6}])
    await touch('touchEnd',[])
    await page.waitForTimeout(260)
    assert.equal(page.url(),before)
    await near(x,y)
  }
  try{
    await page.goto(origin+'/home?distance=60&mode=solo')
    await orb.locator('strong').waitFor()
    await orb.locator('bdi').waitFor()
    await orb.locator('.chat-orb-runner').waitFor()
    await capture('home')
    await drag(139,368)
    await capture('moved')
    await drag(338,59)
    await capture('stored')
    await page.locator('.aero-dock a[aria-label="Profil"]').click()
    await page.locator('a[href="/runner"]').first().click()
    await page.getByRole('button',{name:'Gesicht',exact:true}).click()
    await page.locator('.kit-samples[data-section=face]').waitFor()
    assert.equal(await page.locator('.kit-samples[data-section=face] button').count(),9)
    await near(338,59)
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
    await drag(338,59)
    await page.locator('.aero-dock a[aria-label="Rangliste"]').click()
    await page.locator('.ranking-podium').waitFor()
    await orb.locator('.chat-orb-runner').waitFor()
    await near(338,59)
    assert.deepEqual(offsets.slice(-3),[0,100,200])
    await page.locator('.podium-champion').waitFor()
    await capture('podium')
    own=280
    await page.reload()
    await page.locator('.soc-standing').filter({hasText:'#280'}).waitFor()
    await near(338,59)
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
      await near(336,61)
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
