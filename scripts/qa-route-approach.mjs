import {sceneOffset,setSceneTime} from './qa-scene-time.mjs'
// node scripts/qa-route-approach.mjs dist /tmp/route-approach [--compact]
// Regular offline app. All requests, location samples and map tiles stay local.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {resolve,sep} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {lengthOf} from '../src/street/geometry.ts'
import {preferenceKey,teamLook} from '../src/street/motion/settings.ts'
import {createDistrict} from './street-qa-district.mjs'

const [dist,out]=process.argv.slice(2)
assert.ok(dist&&out,'Expected offline build directory and screenshot directory')
const root=resolve(dist)
await mkdir(out,{recursive:true})
const viewport=process.argv.includes('--compact')?{width:320,height:568}:{width:390,height:844}
const origin='http://127.0.0.1:4173',backend='https://runnit-preview.invalid'
const owner='10000000-0000-4000-8000-000000000001'
const session_id='20000000-0000-4000-8000-000000000001'
const id='30000000-0000-4000-8000-000000000001'
const session={
  access_token:'header.'+Buffer.from(JSON.stringify({sub:owner,session_id})).toString('base64url')+'.sig',
  refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,
  user:{id:owner,user_metadata:{display_name:'AeroPilot'},app_metadata:{provider:'email'},aud:'authenticated'}
}
const look={...teamLook(1,true),face:3,hair:7,tint:1,skin:2,accent:1}
const center={longitude:10.237,latitude:48.761}
const district=createDistrict(origin,center,{labels:true})
// Start on the district's main road, then turn at the park.
const points=[[center.longitude,center.latitude],[center.longitude,center.latitude+64/111195],
  [center.longitude+102/(111195*Math.cos(center.latitude*Math.PI/180)),center.latitude+64/111195]]
const course={id,user_id:owner,name:'Aero Park',points,parent_id:null,meters:lengthOf(points),created_at:'2026-03-01T10:00:00Z'}
const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  const context=await browser.newContext({viewport,isMobile:true,hasTouch:true,deviceScaleFactor:2,
    serviceWorkers:'block',reducedMotion:'reduce'})
  const page=await context.newPage()
  if(sceneOffset)await page.addInitScript(setSceneTime,sceneOffset)
  page.setDefaultTimeout(20000)
  const errors=[],checks=[]
  const generation=8
  let attempt
  page.on('pageerror',error=>errors.push(error.message))
  await context.routeWebSocket('**/*',ws=>ws.close())
  await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url()),path=url.pathname,query=url.searchParams
    const send=json=>route.fulfill({json})
    if(request.method()==='GET'){
      if(url.href==='https://tiles.openfreemap.org/styles/liberty' ||
         (url.origin===origin && /^\/qa\/\d+\/\d+\/\d+\.pbf$/.test(path)))return district.handle(route)
      if(url.origin===origin && !path.startsWith('/api/')){
        const file=resolve(root,request.isNavigationRequest()?'index.html':'.'+path)
        if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
      }
      if(url.origin===backend && request.headers().authorization==='Bearer '+session.access_token){
        if(path==='/auth/v1/user'){checks.push('identity');return send(session.user)}
        if(path==='/rest/v1/private_courses' && query.get('user_id')==='eq.'+owner &&
            query.get('id')==='eq.'+id && checks.at(-1)==='identity'){
          checks.push('version')
          return send([course])
        }
        if(path==='/rest/v1/duels' && query.size===4 && query.get('select')==='id' && query.get('limit')==='1' &&
           query.get('or')==='(host_user_id.eq.'+owner+',challenger_user_id.eq.'+owner+')' &&
           query.get('status')==='in.(open,matched)' && request.headers().prefer?.includes('count=exact')){
          checks.push('duel')
          return route.fulfill({json:[],headers:{'content-range':'*/0','access-control-expose-headers':'Content-Range'}})
        }
      }
    }
    if(request.method()==='POST' && url.href===backend+'/rest/v1/rpc/route_training_slot' &&
       request.headers().authorization==='Bearer '+session.access_token){
      const body=request.postDataJSON(),action=body.p_action,probe=action==='probe'
      if(action==='claim' && !attempt)attempt=body.p_attempt_id
      if(['probe','claim','renew','release'].includes(action) &&
         (probe||/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(attempt)) &&
         isDeepStrictEqual(body,{p_action:action,p_user_id:owner,p_attempt_id:probe?null:attempt,p_generation:probe?null:generation})){
        checks.push(action)
        return send({ok:true,generation,ttl_ms:probe||action==='release'?0:60000})
      }
    }
    errors.push(request.method()+' '+path)
    return route.abort()
  })
  await page.addInitScript(({session,key,look,center})=>{
    localStorage.setItem('sb-runnit-preview-auth-token',JSON.stringify(session))
    localStorage.setItem(key,JSON.stringify(look))
    const gps=window.qaGps={watch:0,single:0,clear:[],step:0,last:0,walking:false,hold:false}
    let active,timer,latest
    const pending=[]
    function tick(){
      if(gps.hold||!active)return
      if(gps.walking)gps.step=Math.min(12,gps.step+1)
      const distance=39.95-37*gps.step/12
      const sample={timestamp:Date.now(),coords:{longitude:center.longitude,latitude:center.latitude-distance/111195,
        accuracy:4,altitude:null,altitudeAccuracy:null,heading:null,speed:null}}
      latest=sample
      gps.last=sample.timestamp
      active(sample)
      for(const done of pending.splice(0))done(sample)
    }
    // Simulate an observation already queued before the tap. It is newer
    // than the previous sample but still cannot start the timer.
    window.deliverQueued=()=>active({...latest,timestamp:gps.clicked-1})
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(done){gps.single++;pending.push(done)},
      watchPosition(done,fail,options){
        gps.watch++
        gps.maximumAge=options?.maximumAge
        active=done
        timer=setInterval(tick,1000)
        queueMicrotask(tick)
        return 0
      },
      clearWatch(id){gps.clear.push(id);clearInterval(timer);active=undefined}
    }})
    // Detect even a transient automatic start while waiting for the UI.
    new MutationObserver(records=>{
      if(records.some(r=>r.oldValue==='running'||r.target.dataset.phase==='running') &&
         (!gps.clicked||gps.last<gps.clicked||gps.last<=gps.previous))gps.early=true
    }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-phase'],attributeOldValue:true})
  },{session,key:preferenceKey(owner,'runner'),look,center})

  const panel=page.locator('.rt-run.account-training')
  const guide=panel.locator('.rt-start-guide')
  const button=name=>page.getByRole('button',{name,exact:true})
  const find=button('Start A finden'),pin=button('Startlobby öffnen')
  const safety=panel.getByRole('checkbox',{name:'Strecke und Auslauf vor Ort geprüft',exact:true})
  const athlete=guide.locator('.map-athlete[data-live] canvas')
  const gps=()=>page.evaluate(()=>window.qaGps)
  async function capture(stage,control){
    await page.evaluate(async()=>{await document.fonts.ready})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow at '+stage)
    assert.equal(await panel.locator('[role=timer]').count(),0,'Timer before explicit start')
    assert.equal(await panel.getAttribute('data-phase'),'waiting')
    assert.equal(await panel.getAttribute('data-stage'),stage==='lobby'?'lobby':'map')
    assert.ok(!(await gps()).early)
    const box=await control.boundingBox()
    assert.ok(box && box.x>=0 && box.y>=0 && box.x+box.width<=viewport.width && box.y+box.height<=viewport.height,
      'Control clipped in '+stage)
    await page.screenshot({path:resolve(out,'approach-'+stage+'-'+viewport.width+'.png'),animations:'disabled'})
    assert.deepEqual(errors,[])
  }
  await page.goto(origin+'/routes?run='+id)
  await find.waitFor()
  assert.ok(await find.isDisabled())
  await safety.check()
  assert.ok(await find.isEnabled())
  assert.deepEqual(checks,['identity','version'])
  assert.equal((await gps()).watch+(await gps()).single,0)
  assert.equal(district.tiles,0)
  await find.tap()
  await guide.waitFor()
  const load=button('Karte laden'),canvas=guide.locator('canvas.maplibregl-canvas')
  await load.or(canvas).first().waitFor()
  if(await load.isVisible()){
    assert.equal(district.tiles,0)
    await load.tap()
  }
  await canvas.waitFor()
  await athlete.waitFor()
  await pin.waitFor()
  assert.deepEqual(checks.slice(2,11),['identity','identity','version','duel','identity','probe','claim','identity','version'])
  assert.equal((await gps()).maximumAge,0)
  assert.equal((await gps()).watch,1)
  assert.equal(await guide.locator('.rt-start-dial').count(),0)
  assert.deepEqual(await athlete.evaluate(el=>{
    const gl=el.getContext('webgl2'),program=gl.getParameter(gl.CURRENT_PROGRAM)
    const uniform=name=>gl.getUniform(program,gl.getUniformLocation(program,name))
    return [uniform('model'),...uniform('features')]
  }),[look.model,look.hair,look.face,look.build,look.accessory])
  await page.waitForTimeout(1000)
  assert.ok(district.buildings>0)
  assert.ok(await pin.isDisabled())
  await capture('far',pin)
  await page.evaluate(()=>{window.qaGps.walking=true})
  await page.waitForFunction(()=>window.qaGps.step===12,undefined,{timeout:45000,polling:250})
  await page.waitForTimeout(1050)
  await athlete.waitFor()
  assert.ok(await pin.isEnabled())
  await capture('near',pin)
  assert.equal(await page.locator('.rt-start-distance,.rt-start-lobby,.rt-gps p').count(),0)
  assert.doesNotMatch(await page.locator('.account-training').innerText(),/Start bereit|Startlobby|Tippe auf A/i)
  await pin.tap()
  const lobby=panel.locator('.rt-start-lobby')
  const start=lobby.getByRole('button',{name:'Lauf starten',exact:true})
  await start.waitFor()
  await page.waitForTimeout(1050)
  await capture('lobby',start)
  // Keep the real clock ticking while withholding all GPS callbacks. Even
  // the latest 3 m fix must not count as a start before a newer sample.
  await start.evaluate(el=>{
    const gps=window.qaGps
    gps.hold=true
    gps.previous=gps.last
    el.addEventListener('click',()=>{gps.clicked=Date.now()},{once:true,capture:true})
  })
  await start.tap()
  const armed=await gps()
  assert.ok(armed.clicked>armed.previous+1)
  await page.evaluate(()=>window.deliverQueued())
  await page.waitForTimeout(150)
  assert.equal(await panel.getAttribute('data-stage'),'arming')
  assert.equal(await panel.getAttribute('data-phase'),'waiting')
  await page.evaluate(()=>{window.qaGps.hold=false})
  await page.locator('.rt-run[data-phase=running]').waitFor()
  const sample=await gps()
  assert.ok(!sample.early && sample.last>=sample.clicked && sample.last>sample.previous)
  await Promise.all([
    page.waitForResponse(r=>r.url()===backend+'/rest/v1/rpc/route_training_slot' && r.request().postDataJSON().p_action==='release'),
    button('Abbrechen').tap()
  ])
  await page.waitForFunction(()=>window.qaGps.clear.length===1)
  assert.deepEqual((await gps()).clear,[0])
  assert.deepEqual(errors,[])
  console.log('Approach',viewport.width,'40 m → 3 m, personal runner, explicit lobby and fresh fix OK')
} finally { await browser.close() }
