// node scripts/qa-account-studio.mjs dist /tmp/account-studio
// Match the V172 profile, creator and intro-title captures from qa-v172-reference.mjs.
// Settings and a second model are additional views. No external HTTP or WebSockets.
import { inboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { access, mkdir } from 'node:fs/promises'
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
const other = account(2, 'SecondRunner')
const field = 'runnit_outfit_v1'
const original = {display_name:'AeroPilot',runnit_profile_v1:{favorite:100},walking_calibration:{version:1}}
owner.user.user_metadata = structuredClone(original)
let current = owner, expectedPatch, writes = 0, readback = false
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
    timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
  const errors = []
  await context.routeWebSocket('**/*', socket=>socket.close())
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    if (path===inboxRPC) return unavailableInbox(route, current, 'summary', errors)
    if(url.origin===origin&&req.method()==='GET'&&!path.startsWith('/api/')){
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(async()=>{
        // Navigation can cancel background music or a catalogue tile.
        await access(file).catch(()=>errors.push('Missing offline asset '+path))
        return route.abort()
      })
    }
    if(url.origin==='https://runnit-preview.invalid'&&req.headers().authorization==='Bearer '+current.access_token){
      if(current===owner&&req.method()==='PUT'&&path==='/auth/v1/user'){
        const {code_challenge,code_challenge_method,...payload}=req.postDataJSON()
        // The SDK may supply null PKCE fields. Only allow the cosmetic patch.
        if(expectedPatch && code_challenge==null && code_challenge_method==null &&
           isDeepStrictEqual(payload,{data:expectedPatch})){
          const value=expectedPatch[field]
          expectedPatch=undefined
          writes++
          if(value!==null){
            current.user.user_metadata[field]=value
            // A lost save response must trigger identity-checked readback, never another PUT.
            return route.fulfill({status:502,json:{message:'Bad Gateway'}})
          }
          delete current.user.user_metadata[field]
          return route.fulfill({json:current.user})
        }
      }
      if(req.method()==='GET'){
        if(path==='/auth/v1/user'){
          if(current===owner&&writes===1)readback=true
          return route.fulfill({json:current.user})
        }
        if(path==='/rest/v1/users')return route.fulfill({json:[{id:current.user.id,leaderboard_opt_in:false}]})
        if(path==='/rest/v1/duels'&&url.searchParams.get('or')?.includes(current.user.id))return route.fulfill({json:[]})
        if(['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path)&&
          url.searchParams.get('user_id')==='eq.'+current.user.id)return route.fulfill({json:[]})
      }
      if(req.method()==='POST'&&path==='/rest/v1/rpc/list_beta_runnit_records'&&
        [50,60,100].includes(req.postDataJSON().p_distance_m))return route.fulfill({json:[]})
    }
    errors.push(req.method()+' '+url.origin+' '+req.resourceType())
    return route.abort()
  })
  const page=await context.newPage()
  page.on('pageerror',err=>errors.push(err.message))
  page.setDefaultTimeout(15000)
  async function capture(scene){
    for(const [width,height] of [[390,844],[320,568]]){
      await page.setViewportSize({width,height})
      await page.evaluate(async()=>{
        scrollTo(0,0)
        await document.fonts.ready
        // Idle WebGL catalogue captures replace static samples during a resize.
        // Retry only entries whose node or source changed, never broken assets.
        const frame=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
        const decoded=new WeakMap()
        const images=()=>[...document.images].filter(el=>el.isConnected&&(el.currentSrc||el.getAttribute('src')))
        const source=el=>[el.src,el.currentSrc].join('\n')
        await frame()
        for(let pass=0;pass<16;pass++){
          await Promise.all(images().map(async el=>{
            const before=source(el)
            const same=()=>el.isConnected&&source(el)===before
            if(decoded.get(el)===before||!same())return
            try { await el.decode() }
            catch (err) {
              await frame()
              if(!same())return
              const asset=new URL(el.currentSrc||el.src)
              const label=asset.origin===location.origin?asset.pathname:asset.protocol
              throw Error('Image decode failed for '+label+' ('+err.name+')')
            }
            if(same())decoded.set(el,before)
          }))
          await frame()
          if(images().every(el=>decoded.get(el)===source(el)))return
        }
        throw Error('Studio image sources did not settle')
      })
      if(scene.startsWith('creator'))await page.locator('canvas.kit-canvas:visible').waitFor()
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),scene+' overflow at '+width)
      await page.screenshot({path:resolve(output,scene+'-'+width+'.png'),animations:'disabled'})
      assert.deepEqual(errors,[])
    }
    await page.setViewportSize({width:390,height:844})
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    console.log(scene,'ok')
  }
  const button = name=>page.getByRole('button',{name,exact:true})
  const pressed = async name=>assert.equal(await button(name).getAttribute('aria-pressed'),'true',name)
  async function switchSession(account){
    current=account
    await page.evaluate(([key,session])=>localStorage.setItem(key,JSON.stringify(session)),[sessionKey,account])
    await page.goto(origin+'/profile')
    await page.locator('.st-entry h1').filter({hasText:account.user.user_metadata.display_name}).waitFor()
    await page.locator('.st-entry progress').waitFor()
    assert.equal(await page.locator('.st-entry progress').getAttribute('value'),'0')
    assert.equal(await page.locator('.st-club a[href="/city"]').count(),0)
  }
  async function openCreator(){
    await page.locator('.st-entry a[href="/runner"]').click()
    await button('Look speichern').waitFor()
    await page.locator('canvas.kit-canvas:visible').waitFor()
    assert.equal(await page.getByLabel(/Testkonto/).count(),0)
  }
  const backup=page.getByRole('dialog',{name:'Outfit sichern'})
  const openBackup=async()=>{
    await button('Privates Outfit im Konto').click()
    await backup.waitFor()
  }
  const deviceLook=()=>page.evaluate(id=>JSON.parse(localStorage.getItem('runnit:street:v1:'+JSON.stringify([id,'runner']))),owner.user.id)
  await page.goto(origin+'/?classic=1')
  await switchSession(owner)
  await capture('profile')
  await page.locator('.st-options a[href="/settings"]').click()
  await page.locator('.run-prefs').waitFor()
  await pressed('Zoe')
  await capture('settings')
  await page.locator('.run-replay a[href="/intro"]').click()
  await page.locator('.run-film.shot-8').waitFor()
  await capture('intro-title')
  await button('Start your run').click()
  await page.locator('.sr-welcome h1').filter({hasText:'AeroPilot'}).waitFor()
  await page.locator('.sr-board-body[aria-busy=false]').waitFor()
  const tutorial=page.getByRole('dialog',{name:'Tutorial'})
  await tutorial.waitFor()
  await capture('tutorial')
  await tutorial.getByRole('button',{name:'Tutorial überspringen'}).click()
  await tutorial.waitFor({state:'hidden'})
  await page.locator('.sr-portrait').click()
  await openCreator()
  await pressed('Mann')
  await capture('creator')
  await button('Frau').click()
  await pressed('Frau')
  await capture('creator-second')
  await button('Look speichern').click()
  await page.reload()
  await page.locator('canvas.kit-canvas:visible').waitFor()
  await pressed('Frau')
  assert.equal(writes,0,'Local save must not back up automatically')
  assert.deepEqual(errors,[])
  const look=await deviceLook()
  assert.equal(look.model,1)
  assert.ok(Object.values(look).every(Number.isInteger))
  await openBackup()
  expectedPatch={[field]:look}
  await button('Look sichern').click()
  await backup.getByText('Privat im Konto gesichert.',{exact:true}).waitFor()
  assert.equal(writes,1)
  assert.equal(readback,true)
  assert.deepEqual(owner.user.user_metadata,{...original,[field]:look})
  await capture('outfit-backup')
  await button('Sicherung schließen').click()
  await page.getByRole('link',{name:'Zurück zum Profil'}).click()
  await page.locator('.st-options a[href="/settings"]').click()
  await button('Zak').click()
  await pressed('Zak')
  await switchSession(other)
  await page.locator('.st-sound').filter({hasText:'Zoe'}).waitFor()
  await openCreator()
  await pressed('Mann')
  await openBackup()
  await button('Vorschau laden').click()
  await backup.getByText('Noch kein Look im Konto.',{exact:true}).waitFor()
  await button('Sicherung schließen').click()
  await pressed('Mann')
  assert.deepEqual(other.user.user_metadata,{display_name:'SecondRunner'})
  await switchSession(owner)
  await page.locator('.st-sound').filter({hasText:'Zak'}).waitFor()
  await openCreator()
  await pressed('Frau')
  await button('Mann').click()
  await button('Look speichern').click()
  assert.equal((await deviceLook()).model,0)
  await openBackup()
  await button('Vorschau laden').click()
  await backup.waitFor({state:'hidden'})
  await pressed('Frau')
  assert.equal((await deviceLook()).model,0,'Preview must not overwrite the saved device look')
  await button('Look speichern').click()
  assert.deepEqual(await deviceLook(),look)
  await openBackup()
  page.once('dialog',dialog=>dialog.dismiss())
  await button('Sicherung löschen').click()
  assert.equal(writes,1)
  assert.deepEqual(errors,[])
  expectedPatch={[field]:null}
  page.once('dialog',dialog=>dialog.accept())
  await button('Sicherung löschen').click()
  await backup.getByText('Sicherung entfernt.',{exact:true}).waitFor()
  assert.equal(writes,2)
  assert.deepEqual(owner.user.user_metadata,original)
  await button('Vorschau laden').click()
  await backup.getByText('Noch kein Look im Konto.',{exact:true}).waitFor()
  await button('Sicherung schließen').click()
  assert.deepEqual(await deviceLook(),look)
  await context.close()
  assert.deepEqual(errors,[])
  console.log('Coach, local look, private backup, preview, account isolation and metadata-preserving deletion ok')
} finally { await browser.close() }
