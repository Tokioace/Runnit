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
  const login = async()=>{
    await page.locator('#account-password').waitFor()
    await page.getByRole('status').filter({hasText:'Kontostatus'}).waitFor()
    await checkHidden()
  }
  await page.goto(origin+'/login?next=/profile')
  await login()
  if(output)await page.screenshot({path:join(output,'mismatch-login.png'),animations:'disabled'})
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
      // Expire only the SDK's saved deadline, after proving a clean restart.
      await page.evaluate(k=>{
        const session = JSON.parse(localStorage.getItem(k))
        session.expires_at = 1
        localStorage.setItem(k,JSON.stringify(session))
      },key)
    }
    if (step === 'refresh') {
      await inspectConfirmation(page,logout)
      await page.waitForFunction(k=>localStorage.getItem(k)===null,key)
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
