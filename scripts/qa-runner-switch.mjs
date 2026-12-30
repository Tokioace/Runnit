// node scripts/qa-runner-switch.mjs dist screenshots [--finish | --inbox]
// Regular offline preview build. No live sign-in, backend or location access.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'
import { preferenceKey, teamLook } from '../src/street/motion/settings.ts'
import { collection } from '../src/street/motion/studio/collection.ts'
import { teamColors } from '../src/street/motion/studio/teamLook.ts'
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
import { syntheticGPS } from './qa-sprint-gps.mjs'
import { chatSwitch } from './qa-chat-switch.mjs'
import { decodeGhost, ghostKey } from '../src/lib/sprintGhost.ts'

const [dist,output]=process.argv.slice(2)
const finish=process.argv.includes('--finish')
const inbox=process.argv.includes('--inbox')
assert.ok(!(finish && inbox),'Run one switch scenario at a time')
assert.ok(dist&&output,'Expected offline preview dist and screenshot directory')
await mkdir(output,{recursive:true})
const root=resolve(dist)
const origin='http://127.0.0.1:4173'
const backend='https://runnit-preview.invalid'
const key='sb-runnit-preview-auth-token'
function account(n,login=n){
  const sub='10000000-0000-4000-8000-00000000000'+n
  const session_id='20000000-0000-4000-8000-00000000000'+login
  return {
    access_token:'header.'+Buffer.from(JSON.stringify({sub,session_id})).toString('base64url')+'.sig',
    refresh_token:'fixture-'+login,expires_at:Math.floor(Date.now()/1000)+3600,
    user:{id:sub,user_metadata:{display_name:'Pilot'+n},app_metadata:{provider:'email'},aud:'authenticated'}
  }
}
const first=account(1),renewed=account(1,3),second=account(2)
const transitions=[[renewed,'new-login'],[second,'other-owner'],[null,'logout']]
const looks=[{...teamLook(1,true),face:6,hair:9},{...teamLook(0,true),face:8,hair:1}]
// Identical traces force both players to retire on login, even when a
// replacement could otherwise reuse the same splits and finish time.
const trace={timeMs:8000,points:[0,1,2,3,4].map(i=>({ms:i*2000,m:i*15}))}
const entries=[first,second].map(({user},i)=>[preferenceKey(user.id,'runner'),looks[i]])
// In the finish test only A has a prior 60 m track. B must keep its own
// new result even if the other profile's time on this phone is faster.
for(const owner of finish?[first]:[first,second])entries.push([ghostKey(owner.user.id,60,'account'),trace])
const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,
    reducedMotion:'reduce',serviceWorkers:'block'})
  const page=await context.newPage()
  page.setDefaultTimeout(60000)
  const errors=[]
  const chats=inbox && chatSwitch({page,first,renewed,second,errors})
  const summaries=[]
  let pendingRun
  if(finish)await page.addInitScript(syntheticGPS)
  page.on('pageerror',e=>errors.push(e.message))
  // The Creator reuses one device for its preview and catalogue tiles.
  // Sample only the visible framebuffer, scoped to the specific canvas.
  await page.addInitScript(()=>{
    const proto=WebGL2RenderingContext.prototype
    const draw=proto.drawElements
    proto.drawElements=function(...args){
      const result=draw.apply(this,args)
      if(this.canvas.matches?.('.kit-canvas,.st-replay-runner')&&!this.getParameter(this.FRAMEBUFFER_BINDING)){
        const program=this.getParameter(this.CURRENT_PROGRAM)
        const read=name=>this.getUniform(program,this.getUniformLocation(program,name))
        const colors=['skin','hair','accent','fabric'].flatMap(name=>
          [...read(name+'Color')].map(value=>Math.round(value*255)))
        this.canvas.runnerDraw=[read('model'),...read('features'),...read('outfit').slice(0,3),...colors]
      }
      return result
    }
  })
  await context.routeWebSocket('**/*',ws=>ws.close())
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    if(url.origin===origin&&req.method()==='GET'&&!path.startsWith('/api/')){
      if(path==='/init')return route.fulfill({body:'<!doctype html>',contentType:'text/html'})
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
    }
    if(url.origin===backend){
      // Guest Home loads the public records on sign-out.
      if(req.method()==='POST'&&path==='/rest/v1/rpc/list_beta_runnit_records'&&
        [50,60,100].includes(req.postDataJSON().p_distance_m))return route.fulfill({json:[]})
      const owner=[first,renewed,second].find(a=>req.headers().authorization==='Bearer '+a.access_token)
      if(chats && owner && req.method()==='POST' && path.startsWith('/rest/v1/rpc/rival_'))
        return chats.respond(route,owner,path.slice('/rest/v1/rpc/rival_'.length))
      if(owner&&isInboxRPC(path))return unavailableInbox(route,owner,'summary',errors)
      if(owner && pendingRun?.account===owner && req.method()==='POST' && path==='/rest/v1/ghost_run_sessions'){
        const run=req.postDataJSON()
        if(run.user_id===owner.user.id && run.target_distance_m===pendingRun.distance &&
          run.run_state==='finished' && !run.interrupted && run.elapsed_ms>0 && run.id &&
          !summaries.some(previous=>previous.id===run.id)){
          summaries.push(run)
          pendingRun=undefined
          return route.fulfill({status:201,body:''})
        }
      }
      if(owner&&req.method()==='GET'){
        if(path==='/auth/v1/user')return route.fulfill({json:owner.user})
        if(path==='/rest/v1/users')return route.fulfill({json:[{id:owner.user.id}]})
        if(path==='/rest/v1/duels'&&url.searchParams.get('or')?.includes(owner.user.id))return route.fulfill({json:[]})
        if(['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path)&&
          url.searchParams.get('user_id')==='eq.'+owner.user.id)return route.fulfill({json:[]})
      }
    }
    errors.push(req.method()+' '+path)
    return route.abort()
  })
  await page.goto(origin+'/init')
  await page.evaluate(items=>{
    for(const [k,v] of items)localStorage.setItem(k,JSON.stringify(v))
  },entries)
  const button=name=>page.getByRole('button',{name,exact:true})
  const capture=async name=>{
    await page.evaluate(async()=>{
      await document.fonts.ready
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
    })
    await page.screenshot({path:resolve(output,name+'.jpg'),quality:92,animations:'disabled'})
  }
  async function start(path){
    await page.evaluate(([k,s])=>localStorage.setItem(k,JSON.stringify(s)),[key,first])
    await page.goto(origin+path)
  }
  async function change(next,old){
    // Supabase auth event in the same document. Navigating here would
    // discard every draft unconditionally and hide a stale player bug.
    await page.evaluate(([k,s])=>{
      if(s)localStorage.setItem(k,JSON.stringify(s))
      else localStorage.removeItem(k)
      const channel=new BroadcastChannel(k)
      channel.postMessage({event:s?'SIGNED_IN':'SIGNED_OUT',session:s})
      channel.close()
    },[key,next])
    await page.waitForFunction(node=>!node.isConnected,old)
    if(!next){
      await page.waitForURL(origin+'/home')
      await page.getByText('Jetzt anmelden',{exact:true}).first().waitFor()
    }
    const stored=await page.evaluate(keys=>keys.map(k=>JSON.parse(localStorage.getItem(k))),entries.map(([k])=>k))
    assert.deepEqual(stored,entries.map(([,v])=>v),'A switch changed saved looks or traces')
  }
  const studio=page.locator('.kit-canvas')
  const undo=button('Änderung rückgängig machen')
  async function checkDraw(node,look){
    const palette=teamColors(look)
    const colors=['skin','hair','accent','fabric'].flatMap(name=>
      (palette[name]??'#000000').slice(1).match(/../g).map(channel=>parseInt(channel,16)))
    const expected=[look.model,look.hair,look.face,look.build,look.accessory,look.top,look.legs,look.shoes,...colors]
    await page.waitForFunction(([el,values])=>values.every((v,i)=>el.runnerDraw?.[i]===v),
      [await node.elementHandle(),expected])
  }
  async function checkStudio(look){
    await page.locator('.kit-canvas[data-team='+(look.model?'Zoe':'Zak')+']:visible').waitFor()
    await page.locator('.kit-render-panel').waitFor({state:'hidden'})
    assert.ok(await undo.isDisabled())
    await checkDraw(studio,look)
  }
  async function checkFinish(){
    const panel=page.locator('[data-sprint=finished] section.account-replay')
    const theater=page.getByRole('dialog',{name:'Sprint-Replay',exact:true})
    const runner=page.locator('.st-replay-runner[data-live=true]')
    const release=page.getByRole('button',{name:/Sensoren freigeben/i})
    const gps=()=>page.evaluate(()=>[window.gpsRequests,window.watches.size])
    let active=first
    for(const [index,[next,name]] of transitions.entries()){
      const distance=[50,100,60][index]
      const own=active===second?1:0
      const profile=preferenceKey(active.user.id,'runner')
      const url='/ghost-run?mode=solo&distance='+distance
      if(active===first)await start(url)
      else await page.goto(origin+url)
      pendingRun={account:active,distance}
      const previous=summaries.length
      await release.tap()
      const startRun=page.getByRole('button',{name:/Solo starten/i})
      const consent=page.getByRole('button',{name:/GPS aktivieren/i})
      await startRun.or(consent).waitFor({timeout:15000})
      if(await consent.isVisible())await consent.tap()
      await startRun.tap()
      await page.locator('[data-sprint=running]').waitFor({timeout:15000})
      await panel.waitFor({timeout:23000})
      await panel.scrollIntoViewIfNeeded()
      assert.equal(summaries.length,previous+1)
      const {elapsed_ms:ms}=summaries.at(-1)
      const traceKey=ghostKey(active.user.id,distance,'account')
      const saved=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),traceKey)
      assert.equal(decodeGhost(distance,saved)?.timeMs,ms)
      entries.push([traceKey,saved])
      const [requests,watches]=await gps()
      assert.ok(requests>0 && watches===0)
      const time=panel.getByRole('slider',{name:'Zeit im Replay',exact:true})
      const stamp=String(Math.round(ms/2))
      await time.fill(stamp)
      await checkDraw(runner,looks[own])
      await capture('inline-'+name)
      const resume=async (view,kit,pause)=>{
        const screen=await runner.elementHandle()
        await page.evaluate(([k,look,pause])=>{
          if(pause)document.dispatchEvent(new Event('pause'))
          // A suspended WebView can miss the storage event and stay visible.
          localStorage.setItem(k,JSON.stringify(look))
          document.dispatchEvent(new Event('resume'))
        },[profile,kit,pause])
        await checkDraw(runner,kit)
        assert.ok(await view.getByRole('button',{name:'Replay starten',exact:true}).isVisible())
        assert.ok(await screen.evaluate(el=>el.isConnected))
        assert.equal(await view.getByRole('slider',{name:'Zeit im Replay',exact:true}).inputValue(),stamp)
      }
      if(active===first){
        const alternate={...teamLook(0,true),face:5,hair:8,tint:5}
        await resume(panel,alternate,false)
        await capture('inline-resumed')
        await button('Replay vergrößern').tap()
        await theater.waitFor()
        await checkDraw(runner,alternate)
        await capture('theater-before')
        await resume(theater,looks[own],true)
        await capture('theater-resumed')
        await button('Replay schließen').tap()
        await checkDraw(runner,looks[own])
        assert.equal(await time.inputValue(),stamp)
      }else if(active===renewed){
        await button('Replay vergrößern').tap()
        await theater.waitFor()
        await checkDraw(runner,looks[own])
      }
      await change(next,await panel.elementHandle())
      if(next)await release.waitFor()
      assert.equal(await page.locator('[data-sprint=finished],.st-repeat-solo,section.account-replay,.st-replay-runner').count(),0)
      assert.equal(await theater.count(),0)
      assert.deepEqual(await gps(),[requests,0])
      assert.equal(summaries.length,previous+1)
      assert.deepEqual(errors,[])
      await capture('finish-retired-'+name)
      console.log(distance+' m, '+name+': result, replay and comparison retired without further GPS or writes')
      active=next
    }
  }
  async function checkStored(){
    await start('/runner')
    await checkStudio(looks[0])
    for(const [next,name] of transitions){
      await button('Outfits anprobieren').tap()
      await button('Sunset Club').tap()
      await button('Set übernehmen').tap()
      assert.ok(await undo.isEnabled())
      await checkDraw(studio,{...looks[next?0:1],...collection.find(set=>set.name==='Sunset Club').outfit})
      if(next===renewed)await capture('creator-draft')
      await change(next,await studio.elementHandle())
      if(next)await checkStudio(looks[next===second?1:0])
      else assert.equal(await studio.count(),0)
      await capture('creator-'+name)
      console.log('Creator retired unsaved draft',name)
    }
    await start('/races?mode=ghost&distance=60')
    const dialog=page.getByRole('dialog',{name:'Ghost-Replay',exact:true})
    for(const [next,name] of transitions){
      await button('Ghost-Replay ansehen').tap()
      const runner=dialog.locator('.st-replay-runner[data-live=true]')
      await runner.waitFor()
      await checkDraw(runner,looks[next?0:1])
      if(next!==second)await capture('replay-'+(next?'first-owner':'other-owner'))
      await change(next,await dialog.elementHandle())
      assert.equal(await dialog.count(),0)
      assert.equal(await page.locator('.st-replay-runner').count(),0)
      if(next)await button('Ghost-Replay ansehen').waitFor()
      else await capture('replay-logout')
      console.log('Ghost replay retired',name)
    }
  }
  if(chats)await chats.run(start,change,capture)
  else if(finish)await checkFinish()
  else await checkStored()
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
}
