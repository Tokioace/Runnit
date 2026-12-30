// node scripts/qa-account-login.mjs dist /tmp/account-login
// Offline production entry only. Synthetic Auth responses and vault in process memory.
// Chromium cannot host capacitor://. In the simulated run only, supply that URL to
// the Auth, build receipt and preview smoke checks in memory. Keep the guards intact.
// No changes to dist. This cannot verify WKWebView, the Keychain or email delivery.
import { settleStudioImages } from './qa-studio-images.mjs'
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const [dist,output] = process.argv.slice(2)
assert.ok(dist && output,'Expected offline preview dist and output directory')
await mkdir(output,{recursive:true})
const root = resolve(dist)
const origin = 'http://127.0.0.1:4173'
const backend = 'https://runnit-preview.invalid'
const sessionKey = 'sb-runnit-preview-auth-token'
const smokeKey = 'sb-runnit-preview-smoke-auth-token'
const smokeValue = 'synthetic-simulator-smoke-v1'
const sprintKey = 'runnit:sprint-code-v1'
const pendingKey = 'runnit:pending-registration-v1'
const email = 'aeropilot@example.invalid'
const password = 'Test-Only-42'
const otp = '623541'
const user = {
  id:'10000000-0000-4000-8000-000000000001', email, aud:'authenticated', role:'authenticated',
  user_metadata:{display_name:'AeroPilot'}, app_metadata:{provider:'email'}
}
const claims = {sub:user.id,session_id:'20000000-0000-4000-8000-000000000001'}
const session = {
  user, access_token:'header.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.fixture',
  refresh_token:'synthetic-refresh', token_type:'bearer', expires_in:3600, expires_at:Math.floor(Date.now()/1000)+3600
}
const entry = (await readFile(resolve(root,'index.html'),'utf8')).match(/<script type="module"[^>]+src="(\/assets\/[\w.-]+\.js)"/)?.[1]
assert.ok(entry,'Offline application entry missing')
const bundle = await readFile(resolve(root,'.'+entry),'utf8')
const configured = [...bundle.matchAll(/VITE_SUPABASE_URL:(["'`])([^"'`]+)\1/g)]
assert.equal(configured.length,1,'Expected one offline preview endpoint')
assert.equal(configured[0][2],backend,'Expected the exact offline preview endpoint')

function simulateLocation(js) {
  const simulated = "('capacitor://localhost'+window.location.pathname+window.location.search+window.location.hash)"
  const locationGuard = /typeof window[^;{}]{1,24}&&[\w$]+\(window\.location\.href\)(?=\}function [\w$]+\([\w$]+,[\w$]+\)\{return [\w$]+\([\w$]+\)\?\{shouldCreateUser:)/
  const otpOptions = /\.signInWithOtp\(\{email:[\w$]+\.trim\(\),options:[\w$]+\(window\.location\.href,window\.location\.origin\)/
  const smokeGuard = /typeof window>`u`\|\|![\w$]+\([\w$]+,window\.location\.href\)(?=\)return;let [\w$]+=window\.Capacitor;)/
  const buildLocation=/[\w$]+\(window\.location\.href,[\w$]+\.signal\)\.then\(/
  for (const pattern of [locationGuard,otpOptions,smokeGuard,buildLocation]) {
    assert.equal(js.match(new RegExp(pattern,'g'))?.length,1,'Check Auth and smoke location arguments in the new bundle')
    js=js.replace(pattern,part=>part.replace('window.location.href',simulated))
  }
  return js
}
const iosEntry = simulateLocation(bundle)
const retryOnly=process.env.STREET_QA_LOGIN_RETRY==='1'
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try {
  for (const native of retryOnly?[true]:[false,true]) {
    const mode=native?'ios-sim':'web'
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
      timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
    const errors=[], calls=[], surfaces=[]
    const vault=new Map()
    const replacement=randomUUID(), mismatch=randomUUID()
    const passwords=[password,replacement,mismatch]
    let activeSession=session, allowUpdate=false, checkedIdentity=false, updates=0
    let vaultReads=0, vaultWrites=0, smoke, releaseIntro
    const introCaptured=new Promise(resolve=>{releaseIntro=resolve})
    if (native) {
      await context.exposeBinding('qaVault',async({frame},plugin,method,options)=>{
        const url=new URL(frame.url())
        const {key,value}=options
        if(plugin==='RunnitSensorProbe'||method==='previewSmokeComplete'||key===smokeKey){
          // The app deliberately suppresses bridge errors. Record unexpected
          // calls here even when there is no pending cold-start assertion.
          try {
            assert.ok(smoke,'Smoke outside an expected guest launch')
            // Ping and vault roundtrip can precede the lazy route redirect.
            assert.ok(url.href===origin+'/'||url.href===origin+'/'+smoke.surface)
            assert.deepEqual([plugin,method,options],smoke.steps.shift())
            if(method==='previewPing')return {ready:true}
            if(method==='writeSession')vault.set(key,value)
            if(method==='readSession')return {value:vault.get(key)??null}
            if(method==='removeSession')vault.delete(key)
            if(method==='previewSmokeComplete'){
              assert.equal(url.pathname,'/'+smoke.surface)
              assert.equal(vault.size,0)
              const selector=smoke.surface==='intro'?'.run-film.shot-8 .run-start':'.sr-action a.aero-cta'
              assert.ok(await frame.locator(selector).isVisible(),'Smoke before render')
              surfaces.push(options.surface)
              smoke.finish()
              if(options.surface==='intro')await introCaptured
            }
            return {}
          } catch(error) {
            errors.push(error.message)
            smoke?.finish()
            throw error
          }
        }
        if(url.origin!==origin||plugin!=='RunnitSessionVault'||key!==sessionKey)
          throw Error('Unexpected simulated vault request')
        if(method==='readSession'){vaultReads++;return {value:vault.get(key)??null}}
        if(method==='writeSession'){
          if(passwords.some(text=>value.includes(text)))errors.push('Password in simulated vault write')
          vaultWrites++
          vault.set(key,value)
          return {}
        }
        if(method==='removeSession'){vault.delete(key);return {}}
        throw Error('Unexpected simulated vault method')
      })
      await context.addInitScript(()=>{
        window.Capacitor={nativePromise:window.qaVault}
        const request=window.fetch.bind(window)
        window.fetch=(url,options)=>{
          if(url!=='capacitor://localhost/runnit-ios-build.json')return request(url,options)
          return Promise.resolve(Response.json({version:'1.1',build:'1234',commit:'ab'.repeat(20)}))
        }
      })
    }

    let offlineRanking=false,failedRefreshes=0,recovered=0
    await context.routeWebSocket('**/*',socket=>socket.close())
    await context.route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url()), path=url.pathname
      if (isInboxRPC(path)) return unavailableInbox(route, activeSession, 'summary', errors)
      if (url.origin===origin&&req.method()==='GET'&&!path.startsWith('/api/')) {
        if (native && path===entry) return route.fulfill({contentType:'application/javascript',body:iosEntry})
        const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
        if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
      }
      if (url.origin===backend && req.method()==='POST' && path.startsWith('/auth/v1/')) {
        const body=req.postDataJSON()
        const callback=url.searchParams.get('redirect_to')
        const expectedCallback=native?null:origin+'/auth/callback'
        if(retryOnly && path==='/auth/v1/token' && url.searchParams.get('grant_type')==='refresh_token' &&
           body.refresh_token===session.refresh_token){
          if(await req.frame().evaluate(()=>window.retryClicked===true)){
            recovered++
            return route.fulfill({json:session})
          }
          failedRefreshes++
          // Exceed the SDK backoff window for this response. Real browser
          // timers, request deadlines and the subscription are untouched.
          await req.frame().evaluate(()=>{window.retryClock+=31000})
          return route.fulfill({status:503,json:{message:'Offline'}})
        }
        if(body.email===email) {
          if(path==='/auth/v1/token' && url.searchParams.get('grant_type')==='password' &&
             (!calls.length ? body.password===password : calls.at(-1)==='update' && body.password===replacement)){
            calls.push('password')
            if(calls.length===1)return route.fulfill({status:400,json:{message:'Invalid login credentials'}})
            const fresh={...claims,session_id:randomUUID()}
            activeSession={...session,access_token:'header.'+Buffer.from(JSON.stringify(fresh)).toString('base64url')+'.fixture',
              refresh_token:'synthetic-refresh-'+randomUUID()}
            return route.fulfill({json:activeSession})
          }
          if(path==='/auth/v1/signup' && callback===expectedCallback && body.password===password &&
             body.data?.display_name==='AeroPilot'){
            calls.push('signup')
            return route.fulfill({json:user})
          }
          if(path==='/auth/v1/otp' && callback===expectedCallback && body.create_user===!native){
            calls.push('request')
            return route.fulfill({json:{}})
          }
          if(native && path==='/auth/v1/resend' && body.type==='signup' && callback===null &&
             !('password' in body) && !('data' in body) && calls.at(-1)==='verify'){
            calls.push('resend')
            return route.fulfill({json:{}})
          }
          if(native && path==='/auth/v1/verify' && body.type==='email' && body.token==='000000' && calls.at(-1)==='signup'){
            calls.push('denied')
            return route.fulfill({status:403,json:{code:'otp_expired',message:'Token has expired or is invalid'}})
          }
          if(path==='/auth/v1/verify' && body.type==='email' && body.token===otp){
            calls.push('verify')
            return route.fulfill({json:session})
          }
        }
      }
      if(url.origin===backend && req.headers().authorization==='Bearer preview-not-a-real-key' &&
        req.method()==='POST' && path==='/rest/v1/rpc/list_beta_runnit_records') {
        if(offlineRanking)return route.fulfill({status:503,json:{message:'Offline'}})
        const body=req.postDataJSON()
        if(Object.keys(body).length===3 && body.p_metric==='times' && (body.p_limit===3 || (body.p_limit===100 && new URL(req.frame().url()).pathname==='/leaderboard')) &&
          [50,60,100].includes(body.p_distance_m)) return route.fulfill({json:[]})
      }
      if(url.origin===backend && req.headers().authorization==='Bearer '+activeSession.access_token){
        if(req.method()==='PUT' && url.href===backend+'/auth/v1/user'){
          updates++
          const {password:submitted,code_challenge,code_challenge_method,...extra}=req.postDataJSON()
          // The SDK may attach null PKCE fields. Only allow the password
          // action after the successful OTP and a fresh authenticated read.
          if(allowUpdate && checkedIdentity && calls.at(-1)==='verify' && updates===1 &&
             submitted===replacement && code_challenge==null && code_challenge_method==null && !Object.keys(extra).length){
            calls.push('update')
            return route.fulfill({json:user})
          }
        }
        if(req.method()==='GET'){
          if(path==='/auth/v1/user'){
            if(allowUpdate)checkedIdentity=true
            return route.fulfill({json:user})
          }
          if(path==='/rest/v1/users')return route.fulfill({json:[{id:user.id,leaderboard_opt_in:false}]})
          if(path==='/rest/v1/duels' && url.searchParams.get('or')?.includes(user.id))return route.fulfill({json:[]})
          if(['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path) &&
            url.searchParams.get('user_id')==='eq.'+user.id)return route.fulfill({json:[]})
        }
        if(req.method()==='POST' && path==='/rest/v1/rpc/list_beta_runnit_records' &&
          [50,60,100].includes(req.postDataJSON().p_distance_m))return route.fulfill({json:[]})
      }
      // Do not include query strings, request bodies or arbitrary paths.
      const area=path==='/rest/v1/rpc/list_beta_runnit_records'?'ranking':
        path.startsWith('/auth/v1/')?'auth':'other'
      errors.push(req.method()+' '+url.origin+' '+req.resourceType()+' '+area)
      return route.abort()
    })
    const page=await context.newPage()
    page.setDefaultTimeout(12000)
    page.on('pageerror',error=>errors.push(error.name))
    const button=name=>page.getByRole('button',{name,exact:true})
    const pass=page.locator('#account-password')
    const emailBox=page.locator('#account-email')
    const storage=key=>page.evaluate(key=>localStorage.getItem(key),key)
    async function checkPasswordStorage(){
      const clean=await page.evaluate(values=>[localStorage,sessionStorage].every(store=>
        Object.entries(store).every(([key,value])=>values.every(text=>!key.includes(text)&&!value.includes(text)))),passwords)
      assert.ok(clean,'Password in browser storage')
      assert.ok([...vault.values()].every(value=>passwords.every(text=>!value.includes(text))),'Password in simulated vault')
    }
    // Keep generated values out of the Playwright call log on failure.
    async function fillPassword(field,value){
      try{await field.fill(value)}catch{throw Error('Could not fill synthetic password field')}
    }
    async function expectSmoke(surface,trigger){
      if(!native)return trigger()
      const bridge='RunnitSessionVault'
      const steps=trigger===releaseIntro?[]:[
        ['RunnitSensorProbe','previewPing',{}],
        [bridge,'writeSession',{key:smokeKey,value:smokeValue}],
        [bridge,'readSession',{key:smokeKey}],
        [bridge,'removeSession',{key:smokeKey}],
        [bridge,'readSession',{key:smokeKey}]
      ]
      steps.push([bridge,'previewSmokeComplete',{surface}])
      const complete=new Promise(finish=>{smoke={surface,steps,finish}})
      let timer
      try {
        await trigger()
        await Promise.race([complete,new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error('Missing previewSmokeComplete for '+surface)),42000)
        })])
        assert.deepEqual(errors,[])
        assert.deepEqual(steps,[])
        assert.equal(vault.size,0)
        assert.equal(await page.evaluate(([key,value])=>[localStorage,sessionStorage].some(store=>
          store.getItem(key)!==null||Object.values(store).some(entry=>entry.includes(value))),[smokeKey,smokeValue]),false)
      } finally {
        clearTimeout(timer)
        smoke=undefined
      }
    }
    const loggedOut=async(view=page)=>{
      assert.equal(await view.evaluate(key=>localStorage.getItem(key)===null,sessionKey),true)
      assert.equal(vault.size,0)
      assert.ok(await view.evaluate(([sprintKey,...secrets])=>[localStorage,sessionStorage].every(store=>
        Object.entries(store).every(([key,value])=>{
          // A millisecond timestamp can coincidentally contain the six test digits.
          if(store===localStorage && key===sprintKey){
            try{
              const [at,intent]=JSON.parse(value)
              return Number.isSafeInteger(at) && at>0 && at<=Date.now() && ['signin','signup'].includes(intent) &&
                value===JSON.stringify([at,intent,'solo',60])
            }catch{return false}
          }
          return secrets.every(secret=>!value.includes(secret))
        })),[sprintKey,email,password,otp,session.access_token,session.refresh_token]),'Unexpected persistent account data')
    }
    const signedIn=async()=>{
      await page.waitForURL(origin+'/home')
      await page.locator('.sr-welcome h1').filter({hasText:user.user_metadata.display_name}).waitFor()
      await page.locator('.sr-board-body[aria-busy=false]').waitFor()
      assert.equal(await page.locator('.sr-bar a[aria-label="Meldungen"]').getAttribute('href'),'/rivals?tab=contacts')
      const stored=await storage(sessionKey)
      if(native){
        assert.ok(vaultReads>0 && vaultWrites>0)
        assert.equal(stored===null,true,'Native Auth must not use localStorage')
      }
      const persisted=JSON.parse(native?vault.get(sessionKey):stored)
      assert.equal(persisted?.user?.id,user.id)
      assert.ok(persisted.access_token===activeSession.access_token,'Unexpected stored test session')
      assert.deepEqual(errors,[])
    }
    if(retryOnly){
      async function inspectBuild(view,where){
        const identity=view.locator('.ios-build-info')
        const summary=identity.locator('summary')
        await summary.waitFor({timeout:7500})
        assert.equal(await summary.textContent(),'RUNNIT iOS 1.1 · Build 1234')
        assert.ok((await summary.boundingBox()).height>=44)
        await summary.press('Enter')
        const code=identity.locator('code')
        await code.scrollIntoViewIfNeeded()
        assert.equal(await code.innerText(),'ab'.repeat(20))
        assert.ok(await code.evaluate(el=>el.clientWidth>=el.scrollWidth&&document.documentElement.scrollWidth<=innerWidth))
        if(where==='account'){
          const close=view.getByRole('button',{name:'Dialog schließen',exact:true})
          assert.ok(await close.evaluate(el=>{
            const b=el.getBoundingClientRect()
            return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
          }))
        }
        const cdp=await context.newCDPSession(view)
        try{
          const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality:80})
          await writeFile(resolve(output,'../ios-build-'+where+'-320.webp'),Buffer.from(data,'base64'))
        }finally{await cdp.detach()}
      }
      // Isolated read on a separate page so the following cold launch
      // still starts with an untouched vault and an empty document.
      const login=await context.newPage()
      try{
        await login.setViewportSize({width:320,height:568})
        await login.goto(origin+'/login')
        await inspectBuild(login,'login')
      }finally{await login.close()}
      // Cold native launch with an expired session in the simulated vault.
      // A failed refresh must not trigger guest smoke or mutate the session.
      const expired=JSON.stringify({...session,expires_at:1})
      vault.set(sessionKey,expired)
      await page.addInitScript(key=>{
        const now=Date.now
        window.retryClock=0
        Date.now=()=>now()+window.retryClock
        if(location.pathname==='/')localStorage.setItem(key,JSON.stringify([now(),'signin','ghost',50]))
      },sprintKey)
      await page.goto(origin)
      await page.getByRole('alert').waitFor()
      const retry=button('Erneut versuchen')
      await retry.waitFor()
      assert.equal(page.url(),origin+'/')
      assert.ok(failedRefreshes>0)
      assert.equal(vaultWrites,0)
      assert.equal(vault.get(sessionKey),expired)
      assert.ok(await storage(sprintKey)!==null)
      assert.equal(await storage(sessionKey),null)
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('runnit:guest-mode')),null)
      for(const [width,height] of [[320,568],[440,956],[844,390],[390,844]]){
        await page.setViewportSize({width,height})
        await page.evaluate(settleStudioImages)
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
        for(const action of [retry,page.getByRole('link',{name:'Zur Anmeldung'})]){
          const box=await action.boundingBox()
          assert.ok(box && box.height>=44 && box.x>=0 && box.x+box.width<=width, 'Retry action at '+width)
        }
        if(width===320||width===390){
          await page.screenshot({path:resolve(output,'ios-sim-retry-'+width+'.png'),animations:'disabled'})
        }
      }
      // Permit the real SDK to refresh only after the tap. A page reload
      // loses this flag and cannot accidentally satisfy the recovery check.
      await retry.evaluate(el=>el.addEventListener('click',()=>{window.retryClicked=true},{once:true,capture:true}))
      await retry.click()
      await signedIn()
      assert.ok(await storage(sprintKey)===null)
      await page.setViewportSize({width:320,height:568})
      await page.goto(origin+'/profile?classic=1')
      await button('Kontoeinstellungen öffnen').click()
      await inspectBuild(page,'account')
      assert.equal(recovered,1)
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('runnit:guest-mode')),null)
      assert.deepEqual(calls,[])
      assert.deepEqual(surfaces,[])
      assert.deepEqual(errors,[])
      await context.close()
      console.log(mode,'expired session preserved through 503 and restored after retry')
      continue
    }
    async function checkEmptyBoard(scene){
      for(const [width,height] of [[320,568],[390,844]]){
        await page.setViewportSize({width,height})
        for(const distance of [50,60,100]){
          await page.getByRole('button',{name:distance+' Meter',exact:true}).click()
          const note=page.locator('.sr-board-body p').filter({hasText:'Noch keine öffentliche 1v1-Zeit.'})
          await note.waitFor()
          assert.equal(await page.locator('a.sr-board-title').getAttribute('href'),
            '/leaderboard?tab=records&distance='+distance)
          assert.ok(await note.evaluate(el=>{
            const box=el.getBoundingClientRect()
            const lights=document.querySelector('.sr-lights').getBoundingClientRect()
            const board=document.querySelector('.sr-board-title').getBoundingClientRect()
            if(lights.height<43.9||board.height<43.9)return false
            return el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight&&
              (box.right<=lights.left||box.bottom<=lights.top||lights.bottom<=box.top)
          }),scene+' ranking text overlaps at '+width)
          if(distance===100){
            await page.evaluate(settleStudioImages)
            await page.screenshot({path:resolve(output,mode+'-'+scene+'-'+width+'.png'),animations:'disabled'})
          }
        }
      }
      await page.setViewportSize({width:390,height:844})
    }

    // Check the actual viewport after the tap. Never scroll to the input to
    // make a clipped primary button pass, and never record a filled form.
    async function checkCodeStep(scene=null,view=page){
      await view.locator('[data-code-entry] #welcome-otp').waitFor()
      await view.evaluate(async()=>{
        await document.fonts.ready
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      })
      const layout=await view.evaluate(()=>{
        const main=document.querySelector('[data-code-entry]')
        const flag=main.querySelector('.auth-sprint-flag')||main.querySelector('small')
        const address=main.querySelector('input[type=email]')
        const code=main.querySelector('#welcome-otp')
        const submit=main.querySelector('#welcome-code .aero-cta')
        const boxes=[flag,address,code,submit].map(element=>element.getBoundingClientRect())
        const hint=main.querySelector('.auth-link-return p,.auth-code-hint')?.getBoundingClientRect()
        const link=main.querySelector('.auth-link-return a,.auth-code-hint + .auth-code-password')?.getBoundingClientRect()
        return {width:innerWidth,root:parseFloat(getComputedStyle(document.documentElement).fontSize),
          top:boxes[0].top,gap:innerHeight-boxes[3].bottom,
          fits:document.documentElement.scrollWidth<=innerWidth&&boxes.every((b,i)=>
            b.width>0 && b.left>=0 && b.right<=innerWidth+1 && (!i||(b.height>=44 && boxes[i-1].bottom<=b.top))),
          fallbackGap:link ? innerHeight-link.bottom : null,
          fallbackFits:!!(link && hint && hint.top>=boxes[3].bottom && hint.bottom<=link.top+1 &&
            link.height>=44 && hint.left>=0 && link.left>=0 && Math.max(hint.right,link.right)<=innerWidth+1),
          primary:main.querySelectorAll('.aero-cta').length}
      })
      console.log('Code entry layout',JSON.stringify(layout))
      if(scene){
        await loggedOut(view)
        const clean=await view.evaluate(secrets=>{
          const inputs=[...document.querySelectorAll('input')]
          return inputs.length===2 && inputs[0].id==='resume-email' && inputs[1].id==='welcome-otp' &&
            inputs.every(field=>!field.value && !field.defaultValue) &&
            !secrets.some(secret=>document.body.innerText.includes(secret))
        },[email,otp,password,user.user_metadata.display_name,user.id])
        assert.ok(clean,'Only the empty public code form may be captured')
        assert.equal(await view.locator('.auth-sprint-flag').textContent(),'Solo · 60 m')
        assert.ok(layout.width!==320 || layout.root>=20)
        await view.screenshot({path:resolve(output,scene+'-'+layout.width+'.png'),animations:'disabled'})
        assert.ok(layout.fallbackFits && layout.fallbackGap>=0,
          'The link-only return and password action must fit below the code action')
        if(layout.width===320){
          assert.ok(await view.evaluate(()=>{
            const back=document.querySelector('.st-back').getBoundingClientRect()
            const logo=document.querySelector('.st-brand').getBoundingClientRect()
            return back.right+8<=logo.left && logo.right<=innerWidth && logo.width>=110 &&
              logo.top>=0 && Math.abs((back.top+back.bottom)-(logo.top+logo.bottom))<2
          }),'Exit and logo should share the header above the artwork')
        }
        if(scene==='blank-cold'){
          assert.ok(await view.getByRole('button',{name:'Als Gast zu Home',exact:true}).evaluate(el=>{
            const b=el.getBoundingClientRect()
            return b.height>=44 && b.top>=0 && b.bottom<=innerHeight && b.left>=0 && b.right<=innerWidth &&
              getComputedStyle(el).backgroundImage!=='none'
          }),'The glass guest exit must be visible without scrolling')
        }
      }
      assert.ok(layout.fits && layout.top>=0 && layout.gap>=0 && layout.primary===1,
        'The entire code form through its only primary action must fit on first view')
    }

    async function capture(scene,focus) {
      const screens=[[390,844],[320,568],[440,956],[844,390]]
      if(scene==='guest-look')screens.push([667,375])
      for (const [width,height] of screens) {
        await page.setViewportSize({width,height})
        await page.evaluate(()=>document.activeElement?.blur())
        await page.evaluate(settleStudioImages)
        if(focus)await focus.scrollIntoViewIfNeeded()
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),scene+' overflow at '+width)
        if(scene==='guest-look'){
          const button=page.locator('#rp-hub-panel .rp-account-creator')
          assert.ok(await button.evaluate(el=>{
            const box=el.getBoundingClientRect()
            const dock=document.querySelector('.aero-dock').getBoundingClientRect()
            return box.height>=44&&box.top>=0&&box.bottom<=dock.top&&
              el.contains(document.elementFromPoint(box.left+box.width/2,box.bottom-5))
          }),mode+' guest Creator must be reachable above the dock at '+width)
        }
        await page.screenshot({path:resolve(output,mode+'-'+scene+'-'+width+'.png'),animations:'disabled'})
        assert.deepEqual(errors,[])
      }
      await page.setViewportSize({width:390,height:844})
      console.log(mode,scene,'ok')
    }

    // Exercise a real guest tap. Record only the lifetime of the decoded
    // entrance sound, without collecting any audio or altering playback.
    if(!native)await page.addInitScript(()=>{
      window.crowd=[]
      const start=AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start=function(...args){
        if(this.buffer && Math.round(this.buffer.duration*1000)===2840){
          const row={started:performance.now(),stopped:null}
          window.crowd.push(row)
          const stop=this.stop.bind(this)
          this.stop=(...params)=>{row.stopped=performance.now();return stop(...params)}
        }
        return start.call(this,...args)
      }
    })
    await page.emulateMedia({reducedMotion:'no-preference'})
    await expectSmoke('intro',async()=>{
      await page.goto(origin)
      await page.waitForURL(origin+'/intro')
      await page.locator('.run-film').waitFor()
      await page.emulateMedia({reducedMotion:'reduce'})
    })
    await page.locator('.run-film.shot-8').waitFor()
    await capture('cold-intro')
    // Release the iOS marker only after the title shots. The simulator smoke
    // itself must activate the real Start button and reach guest Home.
    if(native)await expectSmoke('home',releaseIntro)
    else await page.locator('.run-start').click()
    await page.waitForURL(origin+'/home')
    await page.getByRole('heading',{name:'GAST',exact:true}).waitFor()
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('runnit:guest-mode')),null)
    await loggedOut()
    if(!native){
      await page.waitForFunction(()=>window.crowd.length===1)
      await page.waitForFunction(()=>window.crowd[0].stopped!==null)
      const [entry]=await page.evaluate(()=>window.crowd)
      assert.ok(entry.stopped-entry.started>2400,'Guest Home cut off the entrance crowd')
      await page.emulateMedia({reducedMotion:'no-preference'})
    }
    await expectSmoke('home',()=>page.goto(origin))
    await page.waitForURL(origin+'/home')
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.getByRole('heading',{name:'GAST',exact:true}).waitFor()
    await page.locator('.sr-board-body[aria-busy=false]').waitFor()
    await capture('cold-home')
    await checkEmptyBoard('guest-ranking')
    if(native){
      // Reproduce the offline simulator with a real CSS safe-area override.
      const cdp=await context.newCDPSession(page)
      offlineRanking=true
      await page.getByRole('button',{name:'60 Meter',exact:true}).click()
      const retry=page.getByRole('button',{name:'Rangliste neu laden'})
      await retry.waitFor()
      for(const [width,height,top,bottom] of [[402,874,62,34],[390,844,47,34],[393,852,59,34],[430,932,59,34]]){
        await page.setViewportSize({width,height})
        await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,bottom,left:0,right:0}})
        await page.evaluate(async()=>{scrollTo(0,0);await document.fonts.ready
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))})
        await page.screenshot({path:resolve(output,'insets-'+width+'.png'),animations:'disabled'})
        const layout=await page.evaluate(()=>{
          const dock=document.querySelector('.aero-base').getBoundingClientRect().top
          const stage=parseFloat(getComputedStyle(document.querySelector('.sr-stage')).paddingTop)
          const controls=[...document.querySelectorAll('.sr-board-body button,.sr-lights')].map(el=>{
            const r=el.getBoundingClientRect()
            return {bottom:r.bottom,hit:el.contains(document.elementFromPoint(r.left+r.width/2,r.bottom-3))}
          })
          return {dock,stage,controls}
        })
        console.log('insets',width,JSON.stringify(layout))
        assert.equal(layout.stage,top)
        assert.equal(layout.controls.length,2)
        for(const control of layout.controls)assert.ok(control.hit && control.bottom<=layout.dock,'Home action behind dock at '+width)
      }
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{}})
      await cdp.detach()
      await page.setViewportSize({width:390,height:844})
      offlineRanking=false
      await retry.click()
      await page.locator('.sr-board-body p').filter({hasText:'Noch keine öffentliche 1v1-Zeit.'}).waitFor()
      await page.getByRole('button',{name:'100 Meter',exact:true}).click()
    }
    await loggedOut()
    assert.deepEqual(calls,[])
    await page.locator('a.sr-portrait[href="/login"]').click()
    await button('Anmelden').waitFor()
    assert.equal(await pass.getAttribute('autocomplete'),'current-password')
    assert.equal(await pass.getAttribute('type'),'password')
    assert.equal(await page.getByRole('button',{name:/Weitere Anmeldearten/}).count(),native?0:1)
    await capture('login')
    await emailBox.fill(email)
    await pass.fill(password)
    await button('Passwort anzeigen').click()
    assert.equal(await pass.getAttribute('type'),'text')
    await capture('password',pass)
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
    await button('Passwort anzeigen').waitFor()
    assert.equal(await pass.getAttribute('type'),'password')
    await button('Passwort anzeigen').click()
    await button('Anmelden').click()
    await page.getByRole('alert').filter({hasText:/nicht korrekt/}).waitFor()
    assert.equal(await pass.getAttribute('type'),'password')
    assert.deepEqual(calls,['password'])
    await loggedOut()

    await page.getByRole('link',{name:'Jetzt registrieren'}).click()
    await button('Konto erstellen').waitFor()
    assert.equal(await pass.getAttribute('autocomplete'),'new-password')
    assert.equal(await pass.inputValue()==='',true)
    await capture('signup')
    const nickname=page.locator('#account-nickname')
    await nickname.fill('Bad!')
    await emailBox.fill(email)
    await pass.fill(password)
    await button('Konto erstellen').click()
    await page.getByRole('alert').filter({hasText:/Erlaubt/}).waitFor()
    assert.deepEqual(calls,['password'])
    await nickname.fill('AeroPilot')
    await button('Konto erstellen').click()
    await button('Erneut registrieren').waitFor()
    assert.equal(Boolean(await storage(pendingKey)),!native)
    assert.deepEqual(calls,['password','signup'])
    await loggedOut()
    if (native) {
      await page.getByRole('heading',{name:'E-Mail bestätigen'}).waitFor()
      assert.equal(await emailBox.count(),0)
      assert.equal(await pass.count(),0)
      assert.equal(await page.locator('#welcome-email').count(),0)
      assert.ok(await button('Bestätigen und anmelden').isDisabled())
      assert.ok(await page.getByRole('button',{name:/Erneut senden in/}).isDisabled())
      await capture('signup-code')
      await page.locator('#welcome-otp').fill('012345')
      await button('Erneut registrieren').click()
      await button('Konto erstellen').waitFor()
      assert.equal(await page.locator('#welcome-otp').count(),0)
      assert.ok(await emailBox.inputValue()==='' && await pass.inputValue()==='')
      await loggedOut()
    } else {
      assert.equal(await page.locator('#welcome-otp').count(),0)
      await page.goto(origin)
      await page.waitForURL(origin+'/register')
      await button('Erneut registrieren').waitFor()
    }
    await page.getByRole('link',{name:'Jetzt anmelden'}).click()
    await button('Als Gast fortfahren').click()
    await page.waitForURL(origin+'/home')
    await page.getByRole('heading',{name:'GAST',exact:true}).waitFor()
    assert.equal(await page.locator('.sr-bar a[aria-label="Meldungen"]').getAttribute('href'),'/rivals')
    assert.equal(await storage(pendingKey),null)
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('runnit:guest-mode')),'1')
    await capture('guest')
    // A local guest outfit must stay outside both the native vault and
    // the account namespace. Also run the creator without a GPU.
    const outfit=id=>'runnit:street:v1:'+JSON.stringify([id,'runner'])
    await page.locator('.aero-dock a[href="/profile"]').click()
    await page.locator('.st-guest').waitFor()
    assert.doesNotMatch(await page.locator('.st-club').innerText(),/Testkonto|AeroPilot/)
    assert.equal(await page.locator('.st-last,.st-shortcuts,.st-award,.st-entry progress').count(),0)
    await capture('guest-profile')
    if(native){
      await page.addInitScript(()=>{
        const get=HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext=function(name,...args){
          return /webgl/.test(name)?null:get.call(this,name,...args)
        }
      })
      await page.reload()
    }
    await page.locator('.st-entry a[href="/runner"]').click()
    await button('Look speichern').waitFor()
    assert.equal(await page.locator('.run-backup').count(),0)
    await capture('guest-creator')
    await button('Frau').click()
    await button('Look speichern').click()
    await page.reload()
    await button('Frau').waitFor()
    assert.equal(await button('Frau').getAttribute('aria-pressed'),'true')
    assert.equal(JSON.parse(await storage(outfit(null))).model,1)
    assert.equal(await storage(outfit(user.id)),null)
    await page.getByRole('link',{name:'Zurück zum Profil'}).click()
    // The same storage scope must supply the body and the portrait, including
    // on the simulated native path without WebGL. Never log image contents.
    async function inspectProfile(guest){
      const hub=page.locator('.rp-hub[data-account="'+(guest?'guest':'runner')+'"]')
      await hub.waitFor()
      assert.equal(await hub.locator('.aero-dock a[aria-current=page][href="/profile"]').count(),1)
      assert.equal(await page.locator('.runnit-game-dock').count(),0)
      assert.equal(await hub.locator('.rp-hub-identity a[href="/runner"]').count(),1)
      for(const [frame,selector] of [['body','.rp-account-runner'],['portrait','.rp-hub-avatar']]){
        const image=hub.locator(selector+'[data-view='+frame+'] image')
        await image.waitFor()
        assert.ok(await image.evaluate(async(node,{frame,guest,native})=>{
          const src=node.href.baseVal
          const decoded=new Image()
          decoded.src=src
          await decoded.decode()
          const preset='/street/athletes/'+(guest?'zoe':'zak')+'-'+frame+'.webp'
          if(!guest||native)return src===preset
          const pref=field=>JSON.parse(localStorage.getItem('runnit:street:v1:'+JSON.stringify([null,field])))
          const look=pref('runner'), art=pref('runnerArt')
          if(art?.rig!=='rcb2'||art.materials!==2||!Object.keys(look).every(k=>art.look[k]===look[k]))return src===preset
          return src===art[frame]
        },{frame,guest,native}),mode+' profile '+frame)
      }
    }
    const more=page.locator('.st-club a[href="/profile?classic=1"]')
    await more.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await more.click()
    await inspectProfile(true)
    assert.deepEqual(await page.locator('.rp-hub-callout strong').allTextContents(),
      ['High Braids','Team Shirt','Sprint','Visier','Athletisch','Race Split'])
    assert.equal(await page.locator('.rp-hub-beta').count(),0)
    assert.ok(await page.locator('.rp-hub-guest-login').evaluate(el=>el.getBoundingClientRect().height>=44&&scrollY===0))
    await page.locator('#rp-hub-tab-style').click()
    const style=page.locator('#rp-hub-panel')
    await style.locator('a[href="/runner"]').waitFor()
    assert.equal(await style.locator('button,a[href^="/login"]').count(),0)
    assert.doesNotMatch(await style.innerText(),/Original-Outfit|RUNNIT ORIGINAL/)
    assert.equal(await page.locator('.rp-hub-name').innerText(),'GAST')
    await capture('guest-look')
    await page.getByRole('link',{name:'Zurück zum Profil',exact:true}).click()
    await page.locator('.st-options a[href="/settings"]').click()
    await page.locator('.run-prefs').waitFor()
    await button('Zak').click()
    await page.getByRole('link',{name:'Zum Profil',exact:true}).click()
    await page.locator('.st-sound').filter({hasText:'Zak'}).waitFor()
    await page.locator('.st-options a[href="/coach"]').click()
    const lesson=page.getByRole('dialog',{name:'Tutorial'})
    const headings=['Willkommen','Sprint','Street Routes','Solo','Ghost','1v1 auf der Karte','Rivalen','Ranglisten','Profil','Runner Creator']
    for(const title of headings){
      await lesson.getByRole('heading',{name:title,exact:true}).waitFor()
      assert.ok(!['/routes','/rivals','/login'].includes(new URL(page.url()).pathname))
      if(title==='Ranglisten'){
        // The dialog may precede the lazy screen behind it. Leave only
        // after the public 60 m request has been validated on its route.
        await page.waitForURL(origin+'/leaderboard')
        await page.locator('.account-rankings .soc-open-cup p')
          .filter({hasText:'Noch keine öffentliche Zeit über 60 m.'}).waitFor()
      }
      await lesson.locator('footer .aero-cta').click()
    }
    await lesson.waitFor({state:'hidden'})
    await page.getByRole('link',{name:'Zurück zum Profil'}).click()
    await page.getByRole('link',{name:'Anmelden oder registrieren'}).click()
    await page.waitForURL(origin+'/login?next=%2Fprofile')
    await page.getByRole('link',{name:'Jetzt registrieren'}).click()
    await page.waitForURL(origin+'/register?next=%2Fprofile')
    await page.getByRole('link',{name:'Jetzt anmelden'}).click()
    await page.waitForURL(origin+'/login?next=%2Fprofile')
    assert.deepEqual(calls,['password','signup'])
    await loggedOut()

    await page.goto(origin+'/login?next=https%3A%2F%2Fexample.invalid')
    await button(native?'Passwort vergessen? E-Mail-Code verwenden':'Lieber ohne Passwort? Anmeldelink oder Code verwenden').click()
    await page.locator('#welcome-email').fill(email)
    await button(native?'E-Mail-Code senden':'Anmeldelink senden').click()
    const code=page.locator('#welcome-otp')
    await code.waitFor()
    assert.ok(await storage(sprintKey)===null)
    assert.equal(await code.getAttribute('autocomplete'),'one-time-code')
    if(native){
      await checkCodeStep()
      // The editable recipient belongs to verification here. Enter on it
      // must not dispatch a second email while the code is still missing.
      assert.equal(await page.locator('#welcome-email').evaluate(el=>el.form.id),'welcome-code')
      assert.equal(await page.getByRole('button',{name:/Erneut senden in/}).evaluate(el=>el.form.id),'welcome-request')
      await page.locator('#welcome-email').press('Enter')
      assert.deepEqual(calls,['password','signup','request'])
    }
    assert.ok(await page.getByRole('button',{name:/Erneut senden in/}).isDisabled())
    // Editing an address retires the digits but not the original request.
    // The existing code must still work when returning to its recipient.
    const recipient=page.locator('#welcome-email')
    await code.fill('12')
    await recipient.fill('different@example.invalid')
    await code.waitFor({state:'detached'})
    assert.equal(await button('Mit Code anmelden').count(),0)
    assert.ok(await page.getByRole('button',{name:/Erneut senden in/}).isDisabled())
    await recipient.fill(email)
    await code.waitFor()
    assert.equal(await code.inputValue(),'')
    assert.ok(await button('Mit Code anmelden').isDisabled())
    assert.deepEqual(calls,['password','signup','request'])
    await code.fill('123456')
    await button('Zur Anmeldung mit Passwort').click()
    await code.waitFor({state:'detached'})
    await button(native?'Passwort vergessen? E-Mail-Code verwenden':'Lieber ohne Passwort? Anmeldelink oder Code verwenden').click()
    await code.waitFor()
    assert.equal(await code.inputValue(),'')
    assert.ok(await button('Mit Code anmelden').isDisabled())
    assert.deepEqual(calls,['password','signup','request'])
    await capture('otp',code)
    await code.fill('12a')
    assert.equal(await code.inputValue(),'12')
    assert.ok(await button('Mit Code anmelden').isDisabled())
    assert.deepEqual(calls,['password','signup','request'])
    await loggedOut()
    const pasteCode=text=>code.evaluate((input,text)=>{
      const clipboardData=new DataTransfer()
      clipboardData.setData('text/plain',text)
      input.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}))
    },text)
    await code.clear()
    await pasteCode(otp+'9')
    const invalidPaste=page.getByRole('alert').filter({hasText:'Füge nur den sechsstelligen Code aus der E-Mail ein.'})
    await invalidPaste.waitFor()
    assert.ok((await code.inputValue())==='')
    assert.ok(await button('Mit Code anmelden').isDisabled())
    await pasteCode(otp.slice(0,3)+' '+otp.slice(3))
    await invalidPaste.waitFor({state:'hidden'})
    assert.ok(await code.inputValue()===otp,'Formatted code should paste in full')
    assert.deepEqual(calls,['password','signup','request'])
    if(native){
      // Simulate process loss in Mail. Restore no identity, digits or draft.
      await page.reload()
      await button('Ich habe schon einen E-Mail-Code').click()
      const address=page.locator('#resume-email')
      assert.equal(await address.inputValue(),'')
      assert.equal(await code.inputValue(),'')
      await address.fill(email)
      await code.fill(otp)
      await address.fill('different@example.invalid')
      assert.equal(await code.inputValue(),'')
      await address.fill(email)
      await code.fill(otp)
      await loggedOut()
      assert.deepEqual(calls,['password','signup','request'])
    }else{
      assert.equal(await button('Ich habe schon einen E-Mail-Code').count(),0)
    }
    await button('Mit Code anmelden').click()
    await signedIn()
    await page.reload()
    await signedIn()
    assert.equal(JSON.parse(await storage(outfit(null))).model,1)
    assert.equal(await storage(outfit(user.id)),null)
    assert.equal(await storage('runnit:street:v1:'+JSON.stringify([user.id,'coach'])),null)
    // A restored account can also land on Home from '/'. It is not a guest smoke.
    if(native){
      await page.evaluate(key=>localStorage.setItem(key,JSON.stringify([Date.now(),'signup','ghost',100])),sprintKey)
      const previousCalls=[...calls]
      await page.goto(origin)
      await signedIn()
      assert.ok(await storage(sprintKey)===null)
      assert.deepEqual(calls,previousCalls)
    }

    // The member's tutorial covers Home after the first OTP sign-in.
    // Follow the same profile and account links a returning runner sees.
    await button('Tutorial überspringen').click()
    await lesson.waitFor({state:'hidden'})
    await page.locator('.aero-dock a[href="/profile"]').click()
    const account=page.locator('.st-session a[href="/profile?classic=1"]')
    await account.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await account.click()
    await inspectProfile(false)
    assert.equal(await page.locator('.rp-hub-callout strong').count(),6)
    assert.equal(await page.locator('.rp-hub-beta').count(),1)
    assert.doesNotMatch(await page.locator('.rp-hub-hero').innerText(),/High Braids|Race Split/i)
    await button('Kontoeinstellungen öffnen').click()
    const modal=page.locator('dialog.rp-modal-backdrop[open]')
    const edit=modal.getByRole('button',{name:'Passwort ändern',exact:true})
    const save=modal.getByRole('button',{name:'Passwort speichern',exact:true})
    const newPassword=modal.locator('#new-account-password')
    const confirm=modal.locator('#confirm-account-password')
    await edit.click()
    for(const input of [newPassword,confirm]){
      assert.equal(await input.getAttribute('type'),'password')
      assert.equal(await input.getAttribute('autocomplete'),'new-password')
    }
    await fillPassword(newPassword,replacement)
    await fillPassword(confirm,mismatch)
    await save.click()
    await modal.getByRole('alert').filter({hasText:'Die Passwörter stimmen nicht überein.'}).waitFor()
    assert.equal(updates,0)
    assert.deepEqual(errors,[])
    await checkPasswordStorage()
    await fillPassword(confirm,replacement)
    allowUpdate=true
    try{
      await save.click()
      await modal.getByRole('status').filter({hasText:'Dein Passwort wurde erfolgreich geändert.'}).waitFor()
    }finally{allowUpdate=false}
    assert.equal(updates,1)
    assert.deepEqual(calls,['password','signup','request','verify','update'])
    await edit.click()
    assert.ok(await newPassword.inputValue()==='' && await confirm.inputValue()==='','Password editor retained a draft')
    await modal.getByRole('button',{name:'Dialog schließen',exact:true}).click()
    await modal.waitFor({state:'hidden'})
    await checkPasswordStorage()

    // Start a fresh synthetic session for successful password login.
    // These are isolated Chromium context fixtures, never a real Keychain.
    vault.clear()
    await page.evaluate(key=>localStorage.removeItem(key),sessionKey)
    await page.goto(origin+'/login?next=%2F%2Fexample.invalid')
    await page.getByRole('link',{name:'Jetzt registrieren'}).click()
    await page.waitForURL(origin+'/register')
    await page.goto(origin+'/profile')
    await page.getByRole('link',{name:'Anmelden oder registrieren'}).click()
    await button('Anmelden').waitFor()
    await loggedOut()
    assert.ok(await pass.inputValue()==='')
    await emailBox.fill(email)
    await fillPassword(pass,replacement)
    await button('Anmelden').click()
    await page.waitForURL(origin+'/profile')
    await page.locator('.st-entry h1').filter({hasText:'AeroPilot'}).waitFor()
    await page.locator('.st-entry a[href="/runner"]').click()
    await button('Mann').waitFor()
    assert.equal(await button('Mann').getAttribute('aria-pressed'),'true')
    assert.equal(JSON.parse(await storage(outfit(null))).model,1)
    assert.equal(await storage(outfit(user.id)),null)
    await page.goto(origin+'/home')
    await signedIn()
    assert.ok(activeSession!==session,'Expected a new login after the password change')
    await checkPasswordStorage()
    assert.equal(await storage('runnit:street:v1:'+JSON.stringify([user.id,'tour'])),'done')
    assert.equal(await lesson.count(),0)
    await checkEmptyBoard('member-ranking')
    assert.equal(updates,1)
    assert.deepEqual(calls,['password','signup','request','verify','update','password'])
    if(native){
      // A fresh synthetic signup confirms in the app with its first email.
      vault.clear()
      activeSession=session
      const sprintPath='/ghost-run?mode=solo&distance=60'
      const signupUrl=origin+'/register?next='+encodeURIComponent(sprintPath)
      await page.addInitScript(()=>{
        window.signupGpsRequests=0
        navigator.geolocation.getCurrentPosition=navigator.geolocation.watchPosition=()=>++window.signupGpsRequests
      })
      async function checkSignupSprint(){
        await page.getByText('Solo · 60 m',{exact:true}).waitFor()
        assert.ok(page.url()===signupUrl,'The public sprint must be the only registration destination')
        assert.equal(await page.evaluate(()=>window.signupGpsRequests),0)
      }
      await page.goto(signupUrl)
      await checkSignupSprint()
      await nickname.fill('AeroPilot')
      await emailBox.fill(email)
      await fillPassword(pass,password)
      await button('Konto erstellen').click()
      const confirmSignup=button('Bestätigen und anmelden')
      await confirmSignup.waitFor()
      await checkSignupSprint()
      assert.ok(await page.evaluate(key=>
        JSON.parse(localStorage.getItem(key)??'[]').slice(1).join(',')==='signup,solo,60',sprintKey))
      assert.equal(await code.inputValue(),'')
      await code.fill('000000')
      await confirmSignup.click()
      await page.getByRole('alert').filter({hasText:'ungültig oder abgelaufen'}).waitFor()
      await checkSignupSprint()
      await loggedOut()
      const denied=['password','signup','request','verify','update','password','signup','denied']
      assert.deepEqual(calls,denied)
      // Reload the same public URL. A cold launch at / is a different case.
      await page.reload()
      await checkSignupSprint()
      assert.ok(await storage(sprintKey)===null)
      const resume=page.locator('#resume-email')
      await page.setViewportSize({width:320,height:568})
      const enlarged=await page.addStyleTag({content:'html{font-size:125%!important}'})
      await button('Ich habe schon einen E-Mail-Code').tap()
      await checkCodeStep('blank-code')
      await enlarged.evaluate(el=>el.remove())
      for(const [width,height] of [[844,390],[390,844]]){
        await page.setViewportSize({width,height})
        await checkCodeStep('blank-code')
      }
      await resume.fill(email)
      await code.fill(otp)
      await checkSignupSprint()
      await loggedOut()
      assert.deepEqual(calls,denied)
      await confirmSignup.click()
      await page.waitForURL(origin+sprintPath)
      const idle=page.locator('[data-sprint=idle]')
      await idle.getByRole('group',{name:'Distanz',exact:true}).getByRole('button',{name:/^60 *m$/i,pressed:true}).waitFor()
      await idle.getByRole('group',{name:'Sprintmodus',exact:true}).getByRole('button',{name:'Solo',exact:true,pressed:true}).waitFor()
      assert.match(await idle.locator('.st-course').textContent(),/Mindestens 80 m freie Bahn/)
      assert.equal(await idle.locator('.st-reference').count(),0)
      assert.ok(await idle.getByRole('button',{name:/Sensoren freigeben/i}).isEnabled())
      assert.equal(await page.evaluate(()=>window.signupGpsRequests),0)
      const beforeResend=[...denied,'verify']
      assert.deepEqual(calls,beforeResend)
      console.log('Signup code: after denial and same-URL reload, 60 m Solo ready without resend or GPS')
      await page.goto(origin+'/home')
      await signedIn()
      await page.reload()
      await signedIn()
      await checkPasswordStorage()
      assert.deepEqual(calls,beforeResend)
      // Only a deliberate tap can send another confirmation. No password,
      // second signup or redirect should be present in that request.
      vault.clear()
      await page.goto(origin+'/register')
      await button('Ich habe schon einen E-Mail-Code').click()
      const resend=button('Bestätigung erneut senden')
      assert.ok(await resend.isDisabled())
      await resume.fill('invalid-address')
      await resend.click()
      assert.deepEqual(calls,beforeResend)
      await resume.fill(email)
      await code.fill('123456')
      await resend.click()
      await page.getByRole('status').filter({hasText:'Verwende den neuesten Code'}).waitFor()
      assert.equal(await code.inputValue(),'')
      assert.ok(await page.getByRole('button',{name:/Erneut senden in/}).isDisabled())
      await loggedOut()
      assert.deepEqual(calls,[...beforeResend,'resend'])
      // A confirmation email with only a link can lead back to password
      // sign-in. Opening that form must not request another code.
      const writesBeforeReturn=vaultWrites
      await page.goto(signupUrl)
      await button('Ich habe schon einen E-Mail-Code').tap()
      await checkSignupSprint()
      const toPassword=page.getByRole('link',{name:'Mit Passwort anmelden',exact:true})
      assert.ok(await toPassword.evaluate(link=>!!link.closest('.auth-link-return')))
      // A switch must discard even a filled draft, without submitting it.
      await resume.fill(email)
      await code.fill(otp)
      assert.ok(await confirmSignup.isEnabled())
      await toPassword.tap()
      await page.waitForURL(origin+'/login?next='+encodeURIComponent(sprintPath))
      const loginForm=page.getByRole('region',{name:'Bei RUNNIT anmelden',exact:true})
      await loginForm.getByText('Solo · 60 m',{exact:true}).waitFor()
      await loginForm.getByRole('button',{name:'Anmelden',exact:true}).waitFor()
      assert.ok(await emailBox.inputValue()==='' && await pass.inputValue()==='','Expected an empty password form')
      assert.equal(await code.count(),0)
      assert.equal(await page.evaluate(()=>window.signupGpsRequests),0)
      await loggedOut()
      assert.equal(vaultWrites,writesBeforeReturn)
      assert.deepEqual(calls,[...beforeResend,'resend'])
      console.log('Confirmation link: empty password form preserved 60 m Solo without mail, vault write or GPS')

      // Close the requesting document. A fresh launch at / must recover
      // only the public sprint choice, without relying on the old URL.
      await button('Passwort vergessen? E-Mail-Code verwenden').tap()
      await page.locator('#welcome-email').fill(email)
      assert.ok(await storage(sprintKey)===null)
      const since=await page.evaluate(()=>Date.now())
      await button('E-Mail-Code senden').tap()
      await code.fill(otp)
      const requested=[...beforeResend,'resend','request']
      assert.deepEqual(calls,requested)
      await loggedOut()
      assert.ok(await page.evaluate(([key,start])=>{
        const raw=localStorage.getItem(key)
        let at
        try{at=JSON.parse(raw)?.[0]}catch{return false}
        return Number.isSafeInteger(at)&&at>=start&&at<=Date.now()&&raw===JSON.stringify([at,'signin','solo',60])
      },[sprintKey,since]),'Expected only a recent public 60 m Solo choice')
      assert.equal(await page.evaluate(()=>window.signupGpsRequests),0)
      await page.close()
      const cold=await context.newPage()
      cold.setDefaultTimeout(12000)
      cold.on('pageerror',error=>errors.push(error.name))
      const observeLaunch=()=>{
        window.freshRoot=location.pathname==='/'&&!location.search&&!location.hash&&sessionStorage.length===0
        window.gpsRequests=0
        navigator.geolocation.getCurrentPosition=navigator.geolocation.watchPosition=()=>++window.gpsRequests
      }
      await cold.addInitScript(observeLaunch)
      await cold.goto(origin+'/')
      await cold.waitForURL(origin+'/login?next='+encodeURIComponent(sprintPath))
      await cold.getByRole('heading',{name:/^Weiter mit Code$/i}).waitFor()
      await cold.getByText('Solo · 60 m',{exact:true}).waitFor()
      const coldEmail=cold.locator('#resume-email'),coldCode=cold.locator('#welcome-otp')
      const verify=cold.getByRole('button',{name:'Mit Code anmelden',exact:true})
      assert.ok(await coldEmail.inputValue()==='' && await coldCode.inputValue()==='' && await verify.isDisabled())
      assert.ok(await cold.evaluate(key=>window.freshRoot&&window.gpsRequests===0&&localStorage.getItem(key)===null,sprintKey))
      assert.equal(vault.size,0)
      assert.equal(vaultWrites,writesBeforeReturn)
      assert.deepEqual(calls,requested)
      await checkCodeStep('blank-cold',cold)
      await cold.setViewportSize({width:320,height:568})
      const large=await cold.addStyleTag({content:'html{font-size:125%!important}'})
      await checkCodeStep('blank-cold',cold)
      assert.ok(await cold.locator('#account-page-title').evaluate(el=>
        document.activeElement===el && getComputedStyle(el).boxShadow==='none'))
      await cold.keyboard.press('Tab')
      assert.ok(await coldEmail.evaluate(el=>document.activeElement===el && el.matches(':focus-visible') &&
        parseFloat(getComputedStyle(el).outlineWidth)>=2),'Keyboard focus on the first input must remain visible')
      assert.ok(await coldEmail.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=20))
      await cold.keyboard.press('Tab')
      assert.ok(await coldCode.evaluate(el=>document.activeElement===el && parseFloat(getComputedStyle(el).fontSize)>=27))
      await coldCode.blur()
      await large.evaluate(el=>el.remove())
      await cold.setViewportSize({width:844,height:390})
      await checkCodeStep('blank-cold',cold)
      await cold.setViewportSize({width:390,height:844})
      await coldEmail.fill(email)
      await coldCode.fill(otp)
      assert.deepEqual(calls,requested)
      await verify.tap()
      await cold.waitForURL(origin+sprintPath)
      const ready=cold.locator('[data-sprint=idle]')
      await ready.getByRole('button',{name:/^60 *m$/i,pressed:true}).waitFor()
      await ready.getByRole('button',{name:'Solo',exact:true,pressed:true}).waitFor()
      assert.match(await ready.locator('.st-course').textContent(),/Mindestens 80 m freie Bahn/)
      assert.equal(await ready.locator('.st-reference').count(),0)
      assert.equal(await cold.evaluate(()=>window.gpsRequests),0)
      assert.deepEqual(calls,[...requested,'verify'])
      assert.ok(vaultWrites>writesBeforeReturn && vault.has(sessionKey))
      console.log('Cold root: one code request, empty 60 m Solo form, explicit verification and idle preparation without GPS')

      // A separate synthetic launch can still decline signup and keep Ghost.
      await cold.evaluate(key=>localStorage.setItem(key,JSON.stringify([Date.now(),'signup','ghost',100])),sprintKey)
      await cold.close()
      vault.clear()
      const leave=await context.newPage()
      leave.setDefaultTimeout(12000)
      leave.on('pageerror',error=>errors.push(error.name))
      await leave.addInitScript(observeLaunch)
      await leave.goto(origin)
      await leave.waitForURL(origin+'/register?next='+encodeURIComponent('/ghost-run?mode=ghost&distance=100'))
      await leave.getByText('Ghost · 100 m',{exact:true}).waitFor()
      await leave.locator('#resume-email').fill(email)
      assert.ok(await leave.getByRole('button',{name:/Erneut senden in/}).isDisabled())
      await leave.getByRole('button',{name:'Als Gast zu Home',exact:true}).tap()
      await leave.waitForURL(origin+'/home?distance=100&mode=ghost')
      const selection=leave.locator('.sr-home[aria-busy=false] .sr-sprint')
      await selection.getByRole('button',{name:'100 Meter',exact:true,pressed:true}).waitFor()
      assert.equal(await selection.locator('.sr-event select').inputValue(),'ghost')
      assert.ok(await leave.evaluate(key=>window.freshRoot && window.gpsRequests===0 &&
        sessionStorage.getItem('runnit:guest-mode')==='1' && localStorage.getItem(key)===null,sprintKey))
      await loggedOut(leave)
      assert.deepEqual(calls,[...requested,'verify'])
      console.log('Cold signup: resend wait preserved, guest exit to 100 m Ghost without another request')

      // No code in Mail. The fallback must not reuse the abandoned draft.
      await leave.evaluate(key=>localStorage.setItem(key,JSON.stringify([Date.now(),'signin','solo',50])),sprintKey)
      await leave.close()
      const fallback=await context.newPage()
      fallback.setDefaultTimeout(12000)
      fallback.on('pageerror',error=>errors.push(error.name))
      await fallback.addInitScript(observeLaunch)
      await fallback.goto(origin)
      const signIn50=origin+'/login?next='+encodeURIComponent('/ghost-run?mode=solo&distance=50')
      await fallback.waitForURL(signIn50)
      await fallback.locator('#resume-email').fill(email)
      await fallback.locator('#welcome-otp').fill(otp)
      await fallback.getByRole('button',{name:'Mit Passwort anmelden',exact:true}).tap()
      await fallback.locator('#account-password').waitFor()
      assert.equal(await fallback.locator('.auth-sprint-flag').textContent(),'Solo · 50 m')
      assert.equal(fallback.url(),signIn50)
      assert.ok(await fallback.locator('#account-email').inputValue()==='' &&
        await fallback.locator('#account-password').inputValue()==='' && await fallback.locator('#welcome-otp').count()===0)
      assert.ok(await fallback.evaluate(key=>window.freshRoot && window.gpsRequests===0 && localStorage.getItem(key)===null,sprintKey))
      await loggedOut(fallback)
      assert.deepEqual(calls,[...requested,'verify'])
      console.log('Cold password: 50 m Solo retained, draft cleared, no new request')
    }
    await context.close()
    assert.deepEqual(surfaces,native?['intro','home','home']:[])
    assert.deepEqual(errors,[])
    console.log(mode,'password, signup, guest, OTP, session restore, password change and safe return ok')
  }
  // The PR login job also exercises the gated account request in its
  // own disposable, fully intercepted build. Never modify the preview.
  if(retryOnly){
    const {checkAccountRequest}=await import('./qa-device-web.mjs')
    await checkAccountRequest(browser,output,session)
  }
} finally { await browser.close() }
