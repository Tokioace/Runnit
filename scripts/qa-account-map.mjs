// node scripts/qa-account-map.mjs dist /tmp/account-map
// Offline production entry. Use the same fictional district and sensor sequence
// for both builds. No device position, external tiles or live account service.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'

const center={latitude:48.761,longitude:10.237}
const style='https://tiles.openfreemap.org/styles/liberty'
const backend='https://runnit-preview.invalid'

// The pinned reference harness can pass its archived district factory, which
// resolves the vector-tile libraries from the isolated lockfile installation.
export async function captureMapStates(page,origin,capture,factory) {
  const createDistrict=factory??(await import('./street-qa-district.mjs')).createDistrict
  const district=createDistrict(origin,center)
  const context=page.context()
  const fixture=route=>district.handle(route)
  await context.route(style,fixture)
  await context.route(origin+'/qa/**',fixture)
  await page.addInitScript(position=>{
    if(location.pathname!=='/map')return
    const watches=new Map()
    let last=0,accuracy='denied'
    const send=(ok,fail)=>{
      if(accuracy==='denied')return fail({code:1})
      if(accuracy===null)return
      ok({timestamp:Date.now(),coords:{...position,accuracy,altitude:null,altitudeAccuracy:null,heading:null,speed:null}})
    }
    Object.defineProperty(navigator,'geolocation',{value:{
      watchPosition(ok,fail){
        const id=++last
        const update=()=>{if(watches.has(id))send(ok,fail)}
        watches.set(id,setInterval(update,500))
        setTimeout(update,0)
        return id
      },
      clearWatch(id){clearInterval(watches.get(id));watches.delete(id)},
      getCurrentPosition(ok,fail){setTimeout(()=>send(ok,fail),0)}
    }})
    window.qaMapAccuracy=next=>{accuracy=next}
  },center)

  const button=name=>page.getByRole('button',{name,exact:true})
  const fix=accuracy=>page.evaluate(value=>window.qaMapAccuracy(value),accuracy)
  const status=text=>page.getByText(text,{exact:true}).first().waitFor()
  const marker=page.locator('.runnit-gl-gps')
  const choose=button('Startpunkt wählen')
  const mutations=[]
  const guard=req=>{
    const url=new URL(req.url())
    if(req.method()==='GET')return
    if(url.origin===origin && url.pathname==='/api/street'){
      const {action,data}=req.postDataJSON()
      if(action==='run.save'||(action==='sprint'&&data.method!=='GET'&&
         !['rpc/street_duel_feed','rpc/get_duels_nearby','rpc/get_top_ghost_runs'].includes(data.path)))mutations.push(action)
    }
    if(url.origin===backend && !['/rest/v1/rpc/get_duels_nearby','/rest/v1/rpc/get_top_ghost_runs',
      '/rest/v1/rpc/duel_server_clock'].includes(url.pathname))mutations.push(req.method())
  }
  page.on('request',guard)
  try {
    await page.goto(origin+'/map?distance=60',{waitUntil:'domcontentloaded'})
    await status('GPS nicht verfügbar')
    await button('Standort erneut prüfen').waitFor()
    await page.locator('.maplibregl-canvas').waitFor()
    await page.locator('.maplibregl-ctrl-attrib').filter({hasText:'Synthetische Vektorkarte'}).first().waitFor({state:'attached'})
    assert.equal(await marker.count(),0)
    assert.equal(await choose.count(),0)
    await capture('map-missing')

    await fix(38)
    await button('Standort erneut prüfen').click()
    await status('GPS ungenau')
    await page.locator('.runnit-gl-gps[data-warning="weak"]').waitFor()
    // Let the camera and tile requests settle before comparing 3D geometry.
    const deadline=Date.now()+10000
    while(!district.buildings && Date.now()<deadline)await page.waitForTimeout(100)
    await page.waitForTimeout(1000)
    assert.ok(district.tiles>0 && district.buildings>0,'Missing synthetic building footprints')
    await capture('map-poor')

    await fix(4)
    await status('GPS ± 4 m')
    await fix(null)
    await status('Letzter Standort')
    await page.locator('.runnit-gl-gps[data-warning="stale"]').waitFor()
    await capture('map-stale')
    if(!factory){
      // Planning is local. The server action must remain unavailable until
      // the same watch has supplied fresh, precise evidence.
      await choose.click()
      await page.getByRole('button',{name:/Startpunkt übernehmen/}).click()
      const create=page.locator('.runnit-host-setup-create')
      await create.waitFor()
      assert.equal(await create.isDisabled(),true)
      await fix(38)
      await page.locator('.runnit-host-setup-panel').getByRole('button',{name:/GPS ungenau/}).waitFor()
      assert.equal(await create.isDisabled(),true)
      await fix(4)
      await page.locator('.runnit-host-setup-create:enabled').waitFor()
      await button('Rennen-Dialog schließen').click()
    }

    await fix(4)
    await status('GPS ± 4 m')
    await page.locator('.runnit-gl-gps:not([data-warning])').waitFor()
    await choose.waitFor()
    assert.equal(await page.locator('.runnit-tile-alert').count(),0)
    await capture('map-ready')
    await button('LISTE').click()
    await page.locator('.runnit-arcade-map-empty').waitFor()
    assert.equal(await button('LISTE').getAttribute('aria-pressed'),'true')
    assert.equal(await choose.count(),0)
    await capture('map-list')
    await button('KARTE').click()
    await choose.click()
    await page.locator('.st-aim').waitFor()
    await page.getByRole('button',{name:/Startpunkt übernehmen/}).click()
    const host=page.locator('.runnit-host-setup-panel')
    await host.waitFor()
    const options=host.locator('.runnit-host-setup-distances')
    assert.deepEqual(await options.locator('strong').allTextContents(),['50','60','100'])
    assert.equal(await options.locator('[aria-pressed=true] strong').textContent(),'60')
    await capture('map-host')
    await options.locator('button').last().click()
    assert.equal(await options.locator('[aria-pressed=true] strong').textContent(),'100')
    await button('Rennen-Dialog schließen').click()
    await host.waitFor({state:'hidden'})
    await choose.waitFor()
    assert.deepEqual(mutations,[],'Map selection or dismissal must not write a duel')
  } finally {
    page.off('request',guard)
  }
}

async function main(){
  const { chromium }=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
  const [dist,output]=process.argv.slice(2)
  assert.ok(dist&&output,'Expected offline preview dist and output directory')
  const root=resolve(dist)
  await mkdir(output,{recursive:true})
  const origin='http://127.0.0.1:4173'
  const id='10000000-0000-4000-8000-000000000001'
  const claims=Buffer.from(JSON.stringify({sub:id,session_id:'20000000-0000-4000-8000-000000000001'})).toString('base64url')
  const session={
    access_token:'header.'+claims+'.fixture', refresh_token:'synthetic-refresh',expires_at:Math.floor(Date.now()/1000)+3600,
    user:{id,user_metadata:{display_name:'AeroPilot'},app_metadata:{provider:'email'},aud:'authenticated'}
  }
  const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
  try {
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
      timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
    const errors=[]
    let nearby=0,lookups=0
    await context.routeWebSocket('**/*',socket=>socket.close())
    await context.addInitScript(account=>{
      localStorage.setItem('sb-runnit-preview-auth-token',JSON.stringify(account))
      localStorage.setItem('runnit:street:v1:'+JSON.stringify([account.user.id,'tour']),'done')
    },session)
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname
      if(req.method()==='GET'&&url.origin===origin&&!path.startsWith('/api/')){
        const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
        if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
      }
      if(url.origin===backend && req.headers().authorization==='Bearer '+session.access_token){
        if(req.method()==='GET'){
          if(path==='/auth/v1/user')return route.fulfill({json:session.user})
          if(path==='/rest/v1/users')return route.fulfill({json:[{id,username:'AeroPilot'}]})
          if(path==='/rest/v1/duels')return route.fulfill({json:[]})
        }
        if(req.method()==='POST'){
          if(path==='/rest/v1/rpc/get_duels_nearby'){
            nearby++
            return route.fulfill({json:[]})
          }
          if(path==='/rest/v1/rpc/get_top_ghost_runs')return route.fulfill({json:[]})
          if(path==='/rest/v1/rpc/duel_server_clock')return route.fulfill({json:Date.now()})
        }
      }
      if(req.method()==='GET'&&!req.headers().authorization&&
        (url.href==='https://ipapi.co/json/'||(url.origin==='https://nominatim.openstreetmap.org'&&path==='/reverse'))){
        lookups++
        return route.fulfill({json:{}})
      }
      errors.push(req.method()+' '+url.origin+' '+req.resourceType())
      return route.abort()
    })
    const page=await context.newPage()
    page.setDefaultTimeout(15000)
    page.on('pageerror',err=>errors.push(err.name))
    const capture=async scene=>{
      for(const [width,height] of [[390,844],[320,568]]){
        await page.setViewportSize({width,height})
        await page.evaluate(async()=>{
          await document.fonts.ready
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
        })
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),scene+' overflow at '+width)
        await page.screenshot({path:resolve(output,scene+'-'+width+'.png'),animations:'disabled'})
        assert.deepEqual(errors,[])
      }
      await page.setViewportSize({width:390,height:844})
      console.log(scene,'ok')
    }
    try {
      await captureMapStates(page,origin,capture)
      assert.equal(lookups,0,'Street map must not forward GPS or request IP geolocation')
      assert.ok(nearby>0,'Missing intercepted duel discovery')
    } catch (error) {
      await page.screenshot({path:resolve(output,'map-failure.png')}).catch(()=>{})
      console.error(errors)
      throw error
    }
    await context.close()
    assert.deepEqual(errors,[])
    console.log('Map and host setup without writes. Intercepted optional location lookups:',lookups)
  } finally { await browser.close() }
}

if(import.meta.main)await main()
