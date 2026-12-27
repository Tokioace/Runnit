// Isolated web beta. Two tabs share the same cookie jar, never real GPS.
import {strict as assert} from 'node:assert'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
const url=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(url.hostname,'127.0.0.1')
assert.equal(url.protocol,'http:')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const errors=[]
async function account(){
  const context=await browser.newContext({baseURL:url.origin,viewport:{width:320,height:504},reducedMotion:'reduce'})
  const result=await context.request.post('/api/street',{headers:{'X-Runner':'guest'},data:{action:'register',
    data:{name:'Runner'+randomUUID().slice(0,7),password:randomUUID()}}})
  assert.equal(result.status(),200)
  const {id}=await result.json()
  await context.addInitScript(id=>{
    if(location.protocol!=='http:')return
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    window.watches=new Set()
    const position=()=>({timestamp:Date.now(),coords:{latitude:10,longitude:0,accuracy:2}})
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(cb){cb(position())},
      watchPosition(cb,fail){
        window.revokeGps=()=>fail({code:1})
        const timer=setInterval(()=>cb(position()),300)
        window.watches.add(timer)
        return timer
      },
      clearWatch(timer){clearInterval(timer);window.watches.delete(timer)}
    }})
  },id)
  await context.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort())
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)))
  context.setDefaultTimeout(7500)
  async function sprint(path,body){
    const res=await context.request.post('/api/street',{headers:{'X-Runner':id},data:{action:'sprint',data:{method:'POST',path,body}}})
    assert.equal(res.status(),200)
    return res.json()
  }
  return {context,id,sprint}
}
try{
  const a=await account(),b=await account()
  const [duel]=await a.sprint('duels',{host_user_id:a.id,target_distance_m:60,location:'SRID=4326;POINT(0 10)'})
  await b.sprint('rpc/join_duel',{p_duel_id:duel.id})
  await b.sprint('rpc/ready_for_duel',{p_duel_id:duel.id})
  const map=await a.context.newPage()
  const profile=await a.context.newPage()
  await profile.goto('/profile')
  await profile.getByRole('button',{name:'Abmelden'}).waitFor()
  await map.goto('/map?distance=60')
  await map.getByRole('button',{name:/ICH BIN READY/}).click()
  await map.locator('.race-arcade-countdown').waitFor()
  assert.ok(await map.evaluate(()=>window.watches.size))
  if(process.env.STREET_QA_OUTPUT)await map.screenshot({path:join(process.env.STREET_QA_OUTPUT,'countdown.jpg')})
  if(process.env.STREET_QA_REVOKE==='1'){
    await map.locator('.race-arcade-time-ring[role=status]').waitFor()
    await map.evaluate(()=>window.revokeGps())
    await map.locator('.race-arcade-caption[role=status][data-caution]').filter({hasText:'kein Vergleich'}).waitFor()
    await map.getByRole('button',{name:'COUNTDOWN ABBRECHEN'}).click({trial:true})
    await map.waitForFunction(()=>window.watches.size===0)
    if(process.env.STREET_QA_OUTPUT)await map.screenshot({path:join(process.env.STREET_QA_OUTPUT,'revoked.jpg')})
  }
  await profile.getByRole('button',{name:'Abmelden'}).click()
  await profile.waitForURL(url.origin+'/')
  await map.getByRole('heading',{name:'Testsitzung unterbrochen'}).waitFor({timeout:3800})
  assert.equal(await map.locator('.race-arcade-countdown,.race-arcade-live,.runnit-map').count(),0)
  await map.waitForFunction(()=>window.watches.size===0)
  for(const [width,height] of [[320,504],[390,844],[568,320],[667,375],[844,390]]){
    await map.setViewportSize({width,height})
    await map.evaluate(()=>document.fonts.ready)
    await map.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
    if(process.env.STREET_QA_OUTPUT)await map.screenshot({path:join(process.env.STREET_QA_OUTPUT,'retired-'+width+'.jpg')})
    const actions=await map.locator('main button').evaluateAll(all=>all.map(b=>{
      const r=b.getBoundingClientRect()
      return r.height>=44&&r.top>=0&&r.bottom<=innerHeight&&
        [r.top+3,r.bottom-3].every(y=>b.contains(document.elementFromPoint(r.x+r.width/2,y)))
    }))
    assert.deepEqual(actions,[true,true],'available session actions at '+width)
    assert.equal(await map.locator('main .st-box small').innerText().then(s=>s.toLowerCase()),'web-beta · 1v1 · 60 m')
  }
  await map.getByRole('button',{name:/Konto prüfen/i}).click()
  await map.waitForURL(/\/login\?/)
  assert.equal(new URL(map.url()).searchParams.get('next'),'/map?distance=60')
  assert.deepEqual(errors,[])
  console.log('PASS cross-tab sign-out retires countdown, releases GPS and keeps 60 m login target')
}finally{await browser.close()}
