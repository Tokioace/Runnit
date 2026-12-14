// node scripts/qa-account-login.mjs dist /tmp/account-login
// Offline production entry only. Synthetic Auth responses and vault in process memory.
// Chromium cannot host capacitor://. In the simulated run only, supply that URL to
// the two Auth location checks in memory. Keep the SDK and the actual guards intact.
// No changes to dist. This cannot verify WKWebView, the Keychain or email delivery.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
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
  for (const pattern of [locationGuard,otpOptions]) {
    assert.equal(js.match(new RegExp(pattern,'g'))?.length,1,'Check Auth location arguments in the new bundle')
    js=js.replace(pattern,part=>part.replace('window.location.href',simulated))
  }
  return js
}
const iosEntry = simulateLocation(bundle)
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try {
  for (const native of [false,true]) {
    const mode=native?'ios-sim':'web'
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
      timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
    const errors=[], calls=[]
    const vault=new Map()
    let vaultReads=0, vaultWrites=0
    if (native) {
      await context.exposeBinding('qaVault',({frame},plugin,method,{key,value})=>{
        if(new URL(frame.url()).origin!==origin||plugin!=='RunnitSessionVault'||key!==sessionKey)
          throw Error('Unexpected simulated vault request')
        if(method==='readSession'){vaultReads++;return {value:vault.get(key)??null}}
        if(method==='writeSession'){vaultWrites++;vault.set(key,value);return {}}
        if(method==='removeSession'){vault.delete(key);return {}}
        throw Error('Unexpected simulated vault method')
      })
      await context.addInitScript(()=>{window.Capacitor={nativePromise:window.qaVault}})
    }

    await context.routeWebSocket('**/*',socket=>socket.close())
    await context.route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url()), path=url.pathname
      if (url.origin===origin&&req.method()==='GET'&&!path.startsWith('/api/')) {
        if (native && path===entry) return route.fulfill({contentType:'application/javascript',body:iosEntry})
        const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
        if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
      }
      if (url.origin===backend && req.method()==='POST' && path.startsWith('/auth/v1/')) {
        const body=req.postDataJSON()
        const callback=url.searchParams.get('redirect_to')
        const expectedCallback=native?null:origin+'/auth/callback'
        if(body.email===email) {
          if(path==='/auth/v1/token' && url.searchParams.get('grant_type')==='password' && body.password===password){
            calls.push('password')
            if(calls.length===1)return route.fulfill({status:400,json:{message:'Invalid login credentials'}})
            return route.fulfill({json:session})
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
          if(path==='/auth/v1/verify' && body.type==='email' && body.token===otp){
            calls.push('verify')
            return route.fulfill({json:session})
          }
        }
      }
      if(url.origin===backend && req.headers().authorization==='Bearer preview-not-a-real-key' &&
        req.method()==='POST' && path==='/rest/v1/rpc/list_beta_runnit_records') {
        const body=req.postDataJSON()
        if(Object.keys(body).length===3 && body.p_metric==='times' && body.p_limit===3 &&
          [50,60,100].includes(body.p_distance_m)) return route.fulfill({json:[]})
      }
      if(url.origin===backend && req.headers().authorization==='Bearer '+session.access_token){
        if(req.method()==='GET'){
          if(path==='/auth/v1/user')return route.fulfill({json:user})
          if(path==='/rest/v1/users')return route.fulfill({json:[{id:user.id,leaderboard_opt_in:false}]})
          if(path==='/rest/v1/duels' && url.searchParams.get('or')?.includes(user.id))return route.fulfill({json:[]})
          if(['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path) &&
            url.searchParams.get('user_id')==='eq.'+user.id)return route.fulfill({json:[]})
        }
        if(req.method()==='POST' && path==='/rest/v1/rpc/list_beta_runnit_records' &&
          [50,60,100].includes(req.postDataJSON().p_distance_m))return route.fulfill({json:[]})
      }
      errors.push(req.method()+' '+url.origin+' '+req.resourceType())
      return route.abort()
    })
    const page=await context.newPage()
    page.setDefaultTimeout(12000)
    page.on('pageerror',error=>errors.push(error.name))
    const button=name=>page.getByRole('button',{name,exact:true})
    const pass=page.locator('#account-password')
    const emailBox=page.locator('#account-email')
    const storage=key=>page.evaluate(key=>localStorage.getItem(key),key)
    const loggedOut=async()=>{
      assert.equal(await storage(sessionKey)===null,true)
      assert.equal(vault.size,0)
      assert.equal(await page.evaluate(secrets=>[localStorage,sessionStorage].every(store=>
        Object.values(store).every(value=>secrets.every(secret=>!value.includes(secret)))) ,
        [email,password,otp,session.access_token,session.refresh_token]),true,'Unexpected persistent account data')
    }
    const signedIn=async()=>{
      await page.waitForURL(origin+'/home')
      await page.locator('.sr-welcome h1').filter({hasText:user.user_metadata.display_name}).waitFor()
      await page.locator('.sr-board-body[aria-busy=false]').waitFor()
      const stored=await storage(sessionKey)
      if(native){
        assert.ok(vaultReads>0 && vaultWrites>0)
        assert.equal(stored===null,true,'Native Auth must not use localStorage')
      }
      assert.equal(JSON.parse(native?vault.get(sessionKey):stored)?.user?.id,user.id)
      assert.deepEqual(errors,[])
    }
    async function capture(scene,focus) {
      for (const [width,height] of [[390,844],[320,568],[440,956],[844,390]]) {
        await page.setViewportSize({width,height})
        await page.evaluate(async()=>{
          document.activeElement?.blur()
          scrollTo(0,0)
          await document.fonts.ready
          await Promise.all([...document.images].filter(el=>el.currentSrc).map(el=>el.decode()))
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
        })
        if(focus)await focus.scrollIntoViewIfNeeded()
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),scene+' overflow at '+width)
        await page.screenshot({path:resolve(output,mode+'-'+scene+'-'+width+'.png'),animations:'disabled'})
        assert.deepEqual(errors,[])
      }
      await page.setViewportSize({width:390,height:844})
      console.log(mode,scene,'ok')
    }

    // Exercise a cold guest launch with motion enabled. The reduced-motion
    // switch must still cut immediately to the same V172 title and shortcuts.
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.goto(origin)
    await page.waitForURL(origin+'/intro')
    await page.locator('.run-film').waitFor()
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.locator('.run-film.shot-8').waitFor()
    await capture('cold-intro')
    await page.locator('.run-start').click()
    await page.waitForURL(origin+'/home')
    await page.getByRole('heading',{name:'GAST',exact:true}).waitFor()
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('runnit:guest-mode')),null)
    await loggedOut()
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.goto(origin)
    await page.waitForURL(origin+'/home')
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.getByRole('heading',{name:'GAST',exact:true}).waitFor()
    await page.locator('.sr-board-body[aria-busy=false]').waitFor()
    await capture('cold-home')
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
    if (!native) {
      await page.goto(origin)
      await page.waitForURL(origin+'/register')
      await button('Erneut registrieren').waitFor()
    }
    await page.getByRole('link',{name:'Jetzt anmelden'}).click()
    await button('Als Gast fortfahren').click()
    await page.waitForURL(origin+'/home')
    await page.getByRole('heading',{name:'GAST',exact:true}).waitFor()
    assert.equal(await storage(pendingKey),null)
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('runnit:guest-mode')),'1')
    await capture('guest')
    await page.goto(origin+'/runner')
    await page.waitForURL(origin+'/home')
    await loggedOut()

    await page.goto(origin+'/login?next=https%3A%2F%2Fexample.invalid')
    await button(native?'Passwort vergessen? E-Mail-Code verwenden':'Lieber ohne Passwort? Anmeldelink oder Code verwenden').click()
    await page.locator('#welcome-email').fill(email)
    await button(native?'E-Mail-Code senden':'Anmeldelink senden').click()
    const code=page.locator('#welcome-otp')
    await code.waitFor()
    assert.equal(await code.getAttribute('autocomplete'),'one-time-code')
    assert.ok(await page.getByRole('button',{name:/Erneut senden in/}).isDisabled())
    await capture('otp',code)
    await code.fill('12a')
    assert.equal(await code.inputValue(),'12')
    assert.ok(await button('Mit Code anmelden').isDisabled())
    assert.deepEqual(calls,['password','signup','request'])
    await loggedOut()
    await code.fill(otp)
    await button('Mit Code anmelden').click()
    await signedIn()
    await page.reload()
    await signedIn()

    // Start a fresh synthetic session for successful password login.
    // These are isolated Chromium context fixtures, never a real Keychain.
    vault.clear()
    await page.evaluate(key=>localStorage.removeItem(key),sessionKey)
    await page.goto(origin+'/login?next=%2F%2Fexample.invalid')
    await button('Anmelden').waitFor()
    await emailBox.fill(email)
    await pass.fill(password)
    await button('Anmelden').click()
    await signedIn()
    assert.deepEqual(calls,['password','signup','request','verify','password'])
    await context.close()
    assert.deepEqual(errors,[])
    console.log(mode,'password, signup, guest, OTP, session restore and safe return ok')
  }
} finally { await browser.close() }
