// node scripts/qa-browser-session.mjs dist
// Real browser restarts on one disposable profile. No native storage overrides,
// storageState injection, live accounts, network fallback or real user data.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
assert.ok(process.argv[2], 'Expected offline preview dist')
const root = resolve(process.argv[2])
const output = process.argv[3]
if(output)await mkdir(output,{recursive:true})
const origin = 'https://runner.invalid'
const backend = 'https://runnit-preview.invalid'
const key = 'sb-runnit-preview-auth-token'
const user = {
  id:'10000000-0000-4000-8000-000000000001', email:'runner@example.invalid', aud:'authenticated',
  user_metadata:{display_name:'AeroPilot'}, app_metadata:{provider:'email'}
}
const claims = {sub:user.id, session_id:'20000000-0000-4000-8000-000000000001'}
const calls = []
const blocked = new Set()
const logoutReply = Promise.withResolvers()

async function intercept(route) {
  const request = route.request()
  const url = new URL(request.url())
  const path = url.pathname
  if (url.origin === origin && request.method() === 'GET') {
    const file = resolve(root, request.isNavigationRequest() ? 'index.html' : '.'+path)
    if (file.startsWith(root+sep) && (await stat(file).catch(()=>null))?.isFile()) return route.fulfill({path:file})
    return route.fulfill({status:404})
  }
  if (url.origin !== backend || request.headers().apikey !== 'preview-not-a-real-key') {
    blocked.add('Unexpected external request or client configuration')
    return route.abort()
  }
  if (path === '/auth/v1/token' && request.method() === 'POST') {
    const grant = url.searchParams.get('grant_type')
    const data = request.postDataJSON()
    if (grant === 'password' && data.email === user.email && data.password === 'synthetic-only') calls.push('password')
    else if (grant === 'refresh_token' && data.refresh_token === 'fixture-1') calls.push('refresh')
    else {
      blocked.add('Unexpected credentials or refresh token')
      return route.abort()
    }
    const token = Buffer.from(JSON.stringify({...claims,revision:calls.length})).toString('base64url')
    return route.fulfill({json:{
      user, access_token:'header.'+token+'.sig', refresh_token:'fixture-'+calls.length,
      expires_in:3600, token_type:'bearer', expires_at:Math.floor(Date.now()/1000)+3600
    }})
  }
  if (path === '/auth/v1/logout' && request.method() === 'POST') {
    if (url.searchParams.get('scope') !== 'global') blocked.add('Confirmation and logout scope differ')
    const expected = Buffer.from(JSON.stringify({...claims,revision:2})).toString('base64url')
    if (request.headers().authorization !== 'Bearer header.'+expected+'.sig') {
      blocked.add('An old confirmation reached the server for a replacement login')
      return route.fulfill({status:409,json:{message:'Unexpected logout'}})
    }
    calls.push('logout')
    await logoutReply.promise
    return route.fulfill({status:204})
  }
  if (path === '/auth/v1/user' && request.method() === 'GET') return route.fulfill({json:user})
  if (path === '/rest/v1/users' && request.method() === 'GET') return route.fulfill({json:[{id:user.id,leaderboard_opt_in:false}]})
  if (path.startsWith('/rest/v1/rpc/')) return route.fulfill({status:404,json:{code:'PGRST202'}})
  if (path.startsWith('/rest/v1/') && request.method() === 'GET') return route.fulfill({json:[]})
  blocked.add('Unexpected operation')
  return route.abort()
}

async function inspectConfirmation(page,logout) {
  const dialog = page.getByRole('dialog',{name:'Überall abmelden?'})
  const stay = dialog.getByRole('button',{name:'Angemeldet bleiben',exact:true})
  const confirm = dialog.getByRole('button',{name:'Abmelden',exact:true})
  for (const [width,height] of [[320,568],[440,956],[390,844]]) {
    await page.setViewportSize({width,height})
    await logout.scrollIntoViewIfNeeded()
    await page.evaluate(()=>document.fonts.ready.then(()=>true))
    if (output) await page.screenshot({path:join(output,'profile-'+width+'.png')})
    await logout.click()
    await dialog.waitFor()
    assert.ok(await stay.evaluate(el=>document.activeElement===el),'Default action must preserve the login')
    for (const action of [stay,confirm]) {
      assert.ok(await action.evaluate(el=>{
        const r = el.getBoundingClientRect()
        return r.height>=46 && r.top>=0 && r.bottom<=innerHeight && r.x>=0 && r.right<=innerWidth &&
          el.scrollWidth<=el.clientWidth+1 && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }),'Unreachable profile action at '+width)
    }
    if (output) await page.screenshot({path:join(output,'confirm-'+width+'.png')})
    if (width===440) await page.keyboard.press('Escape')
    else await stay.click()
    await dialog.waitFor({state:'hidden'})
    assert.ok(await logout.evaluate(el=>document.activeElement===el))
    assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).user.id,key),user.id)
    assert.deepEqual(calls,['password','refresh'])
  }
  await logout.click()
  try {
    await confirm.click()
    await dialog.waitFor({state:'hidden'})
    const pending = page.getByRole('button',{name:'Melde ab …',exact:true})
    await pending.waitFor()
    assert.ok(await pending.isDisabled())
    assert.ok(await page.getByRole('link',{name:'Konto & Datenschutz'}).isVisible())
  } finally { logoutReply.resolve() }
}

async function checkMismatchedOwner(page) {
  // Retain the SDK's real stored fixture. Change only the user attached to it,
  // leaving the deadline and token intact so no refresh masks the mismatch.
  const original = await page.evaluate(k=>localStorage.getItem(k),key)
  const session = JSON.parse(original)
  session.user.id = '10000000-0000-4000-8000-000000000002'
  session.user.user_metadata.display_name = 'OtherPilot'
  const mismatch = JSON.stringify(session)
  await page.evaluate(([k,value])=>localStorage.setItem(k,value),[key,mismatch])
  await page.addInitScript(()=>{
    new MutationObserver(()=>{
      if (/OtherPilot|AeroPilot|Überall abmelden/i.test(document.body?.textContent || '')) window.exposed = true
    }).observe(document,{subtree:true,childList:true,characterData:true})
  })
  const reads=[]
  const observe = request=>{
    const url=new URL(request.url())
    if(url.origin===backend && url.pathname.startsWith('/rest/')) reads.push(request.method())
  }
  page.on('request',observe)
  const checkHidden = async()=>{
    assert.equal(await page.evaluate(()=>Boolean(window.exposed)),false)
    assert.equal(await page.evaluate(k=>localStorage.getItem(k)===null,key),false)
    assert.ok(await page.evaluate(([k,value])=>localStorage.getItem(k)===value,[key,mismatch]))
    assert.deepEqual(reads,[])
    assert.deepEqual(calls,['password'])
  }
  const restore=page.getByRole('button',{name:'Sitzung erneut prüfen',exact:true})
  const login = async()=>{
    await page.locator('#account-password').waitFor()
    await page.getByRole('status').filter({hasText:'Deine Sitzung'}).waitFor()
    await restore.waitFor()
    await checkHidden()
  }
  await page.goto(origin+'/login?next=/profile')
  await login()
  if(output)await page.screenshot({path:join(output,'mismatch-login.png'),animations:'disabled'})
  for(const field of ['#account-email','#account-password']){
    await page.locator(field).fill('example')
    await restore.waitFor({state:'hidden'})
    await page.locator(field).fill('')
    await restore.waitFor()
  }
  await page.getByText('Jetzt registrieren',{exact:true}).click()
  await page.waitForURL(origin+'/register?next=%2Fprofile')
  // The router can update history before React swaps the password form.
  // Check the actual signup screen, then exercise the reverse transition.
  const signup=page.getByRole('region',{name:'Konto registrieren',exact:true})
  await signup.locator('#account-nickname').waitFor()
  await signup.getByRole('button',{name:'Konto erstellen',exact:true}).waitFor()
  assert.equal(await signup.locator('#account-password').getAttribute('autocomplete'),'new-password')
  assert.equal(await restore.count(),0)
  await checkHidden()
  if(output)await page.screenshot({path:join(output,'mismatch-register.png'),animations:'disabled'})
  await signup.getByRole('link',{name:'Jetzt anmelden',exact:true}).click()
  await page.waitForURL(origin+'/login?next=%2Fprofile')
  await login()
  assert.equal(await page.locator('#account-nickname').count(),0)
  assert.equal(await page.locator('#account-password').getAttribute('autocomplete'),'current-password')
  console.log('Browser session: registration round trip preserved the profile destination')
  await page.goto(origin)
  const retry=page.getByRole('button',{name:'Erneut versuchen',exact:true})
  const signIn=page.getByRole('link',{name:'Zur Anmeldung',exact:true})
  await retry.waitFor()
  for (const [width,height] of [[320,568],[440,956],[390,844]]) {
    await page.setViewportSize({width,height})
    await page.evaluate(()=>document.fonts.ready.then(()=>true))
    for (const action of [retry,signIn]) {
      assert.ok(await action.evaluate(el=>{
        const r = el.getBoundingClientRect()
        return r.height>=44 && r.top>=0 && r.bottom<=innerHeight && r.x>=0 && r.right<=innerWidth &&
          el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }),'Unreachable login action at '+width)
    }
    await checkHidden()
    if(output)await page.screenshot({path:join(output,'mismatch-'+width+'.png'),animations:'disabled'})
  }
  await signIn.click()
  await page.waitForURL(origin+'/login')
  await login()
  await page.goto(origin+'/profile')
  await retry.waitFor()
  assert.equal(await page.locator('[data-profile]').count(),0)
  if(output)await page.screenshot({path:join(output,'mismatch-profile.png'),animations:'disabled'})
  await signIn.click()
  await page.waitForURL(origin+'/login?next=%2Fprofile')
  await login()
  const failedRetry=await restore.elementHandle()
  await restore.click()
  await page.waitForFunction(button=>!button.isConnected,failedRetry)
  await login()
  assert.equal(page.url(),origin+'/login?next=%2Fprofile')
  for(const [width,height] of [[320,568],[440,956],[390,844]]){
    await page.setViewportSize({width,height})
    await restore.scrollIntoViewIfNeeded()
    assert.ok(await restore.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.height>=44 && r.x>=0 && r.right<=innerWidth && el.scrollWidth<=el.clientWidth+1 &&
        el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }),'Session retry unreachable at '+width)
    if(output)await page.screenshot({path:join(output,'restore-login-'+width+'.png'),animations:'disabled'})
  }
  await checkHidden()
  page.off('request',observe)
  await page.evaluate(([k,value])=>{
    window.sameLoginPage=true
    localStorage.setItem(k,value)
  },[key,original])
  await restore.click()
  await page.waitForURL(origin+'/profile')
  const heading=page.locator('[data-profile="member"] h1')
  await heading.waitFor()
  assert.equal(await heading.textContent(),user.user_metadata.display_name)
  assert.equal(await page.getByText('OtherPilot',{exact:true}).count(),0)
  assert.ok(await page.evaluate(()=>window.sameLoginPage===true))
  assert.deepEqual(calls,['password'])
  // Repeat at the clean root to retain the separate cold-launch check.
  await page.evaluate(([k,value])=>localStorage.setItem(k,value),[key,mismatch])
  await page.goto('about:blank')
  page.on('request',observe)
  await page.goto(origin)
  await retry.waitFor()
  await checkHidden()
  page.off('request',observe)
  await page.evaluate(([k,value])=>localStorage.setItem(k,value),[key,original])
  await retry.click()
  await page.waitForURL(url=>['/intro','/home'].includes(url.pathname))
  await page.goto(origin+'/login?next=/profile',{waitUntil:'domcontentloaded'})
  await page.waitForURL(origin+'/profile')
  await page.getByRole('button',{name:'Abmelden',exact:true}).waitFor()
  assert.deepEqual(calls,['password'])
  console.log('Browser session: mismatched owner rejected, original login recovered')
}

// Reproduce a second tab finishing a new login while the confirmation is
// open, before its cross-tab notification arrives. Even the same account
// needs a fresh confirmation if the underlying session has been replaced.
async function checkChangedLogin(page,logout) {
  const initial=await page.evaluate(k=>localStorage.getItem(k),key)
  for(const [sameOwner,late] of [[false,false],[true,false],[false,true]]){
    await logout.click()
    const dialog=page.getByRole('dialog',{name:'Überall abmelden?'})
    await dialog.waitFor()
    const next=JSON.parse(initial)
    if(!sameOwner){
      next.user.id='10000000-0000-4000-8000-000000000009'
      next.user.user_metadata.display_name='OtherPilot'
    }
    const payload=Buffer.from(JSON.stringify({
      sub:next.user.id,session_id:'20000000-0000-4000-8000-000000000009',
    })).toString('base64url')
    next.access_token='header.'+payload+'.sig'
    next.refresh_token='fixture-new'
    const replacement=JSON.stringify(next)
    const replace=()=>page.evaluate(([k,v])=>localStorage.setItem(k,v),[key,replacement])
    let delayed=0
    if(late){
      // This time the old session was valid at dispatch. A replacement
      // login arrives before the simulated server's delayed response.
      await page.route(backend+'/auth/v1/logout?scope=global',async route=>{
        delayed++
        if(route.request().headers().authorization!=='Bearer '+JSON.parse(initial).access_token)
          blocked.add('Unexpected identity on delayed logout')
        await replace()
        await route.fulfill({status:204})
      },{times:1})
    }else await replace()
    await dialog.getByRole('button',{name:'Abmelden',exact:true}).click()
    await page.getByRole('heading',{name:'Anmeldung geändert'}).waitFor()
    assert.doesNotMatch(await page.locator('body').innerText(),/AeroPilot|OtherPilot/)
    const check=page.getByRole('button',{name:'Konto prüfen',exact:true})
    assert.equal(delayed,late?1:0)
    const [width,height]=late?[440,956]:sameOwner?[390,844]:[320,568]
    await page.setViewportSize({width,height})
    await page.evaluate(()=>document.fonts.ready.then(()=>true))
    assert.ok(await check.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.top>=0 && r.bottom<=innerHeight && r.height>=44 && document.documentElement.scrollWidth<=innerWidth+1 &&
        el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }))
    if(output)await page.screenshot({path:join(output,'logout-conflict-'+width+'.png'),animations:'disabled'})
    assert.ok(await page.evaluate(([k,v])=>localStorage.getItem(k)===v,[key,replacement]))
    assert.deepEqual([...blocked],[])
    assert.deepEqual(calls,['password'])
    await page.evaluate(([k,v])=>localStorage.setItem(k,v),[key,initial])
    await check.click()
    await logout.waitFor()
    assert.equal(new URL(page.url()).pathname,'/profile')
  }
  console.log('Browser session: replacement logins protected before and during logout')
}

async function visit(profile,step) {
  const context = await chromium.launchPersistentContext(profile,{
    executablePath:process.env.STREET_QA_BROWSER, viewport:{width:390,height:844}, serviceWorkers:'block',
    args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']
  })
  try {
    await context.route('**/*',intercept)
    await context.routeWebSocket('**/*',ws=>ws.close())
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    await page.goto(origin+'/login?next=/profile')
    if (step === 'signed-out') {
      await page.locator('#account-email').waitFor()
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null)
      await page.goto(origin+'/profile')
      await page.locator('[data-profile="guest"]').waitFor()
      assert.equal(await page.locator('#session-retry-title').count(),0)
      return
    }
    if (step === 'login') {
      await page.locator('#account-email').fill(user.email)
      await page.locator('#account-password').fill('synthetic-only')
      await page.locator('form button[type=submit]').click()
    }
    await page.waitForURL(origin+'/profile')
    const logout = page.getByRole('button',{name:'Abmelden',exact:true})
    await logout.waitFor()
    const saved = await page.evaluate(k=>{
      const session = JSON.parse(localStorage.getItem(k))
      return [session.user.id,session.refresh_token]
    },key)
    assert.deepEqual(saved,[user.id,step === 'refresh' ? 'fixture-2' : 'fixture-1'])
    if (step === 'restore') {
      await checkMismatchedOwner(page)
      await checkChangedLogin(page,logout)
      // Expire only the SDK's saved deadline, after proving a clean restart.
      await page.evaluate(k=>{
        const session = JSON.parse(localStorage.getItem(k))
        session.expires_at = 1
        localStorage.setItem(k,JSON.stringify(session))
      },key)
    }
    if (step === 'refresh') {
      await inspectConfirmation(page,logout)
      await page.waitForFunction(k=>localStorage.getItem(k)===null ||
        document.querySelector('.st-session [role=alert], #session-retry-title'),key)
      assert.deepEqual([...blocked],[])
      assert.deepEqual(calls,['password','refresh','logout'])
      assert.ok(await page.evaluate(k=>localStorage.getItem(k)===null,key),
        'Successful global logout must clear the refreshed fixture')
    }
  } finally { await context.close() }
}

const profile = await mkdtemp(join(tmpdir(),'runnit-browser-'))
try {
  for (const step of ['login','restore','refresh','signed-out']) {
    await visit(profile,step)
    assert.deepEqual([...blocked],[])
    console.log('Browser session:',step)
  }
  assert.deepEqual(calls,['password','refresh','logout'])
} finally { await rm(profile,{recursive:true,force:true}) }
