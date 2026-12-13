// Use only isolated test accounts, a synthetic GPS fix and synthetic vector tiles.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {createDistrict} from './street-qa-district.mjs'

const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'host-'))
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const errors=[]

async function run(distance,scenario){
  const geolocation={latitude:10+Math.random()*45,longitude:10,accuracy:4}
  const district=createDistrict(origin,geolocation)
  const page=await browser.newPage({baseURL:origin,viewport:{width:320,height:504},isMobile:true,hasTouch:true,
    geolocation,permissions:['geolocation'],serviceWorkers:'block'})
  page.setDefaultTimeout(11000)
  page.on('pageerror',e=>errors.push(e.message))
  const account=await page.request.post('/api/street',{headers:{'X-Runner':'guest'},
    data:{action:'register',data:{name:'Host'+randomUUID().slice(0,7),password:randomUUID()}}})
  assert.equal(account.status(),200)
  const {id}=await account.json()
  await page.addInitScript(id=>localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done'),id)
  let checks=0,posts=0
  let releasePost,committed
  const holdPost=new Promise(resolve=>{releasePost=resolve})
  await page.route('**/*',async route=>{
    const req=route.request()
    const handled=district.handle(route)
    if(handled)return handled
    if(!req.url().endsWith('/api/street'))return route.continue()
    const {action,data}=req.postDataJSON()
    if(action==='sprint'&&data.path==='duels'){
      if(data.method==='GET'&&new URLSearchParams(data.search).get('status')==='in.(open,matched)'){
        checks++
        if(scenario==='expired'){
          // Expire at preflight. Clearing before tapping allowed a periodic
          // feed response to retire the dialog before the test could act.
          await page.context().clearCookies()
          const response=await page.request.post(req.url(),{
            headers:{'X-Runner':req.headers()['x-runner']},data:req.postDataJSON()
          })
          assert.equal(response.status(),401)
          return route.fulfill({response})
        }
        if(scenario==='temporary'&&checks===1)return route.fulfill({status:503,json:{error:'unavailable'}})
      }
      if(data.method==='POST'){
        posts++
        if(scenario==='lost'||scenario==='delayed-loss'){
          committed=route.fetch({maxRedirects:0})
          const response=await committed
          assert.equal(response.status(),200)
          if(scenario==='delayed-loss')await holdPost
          return route.abort('failed')
        }
      }
    }
    await route.continue()
  })
  const modal=page.locator('.runnit-host-setup-panel')
  const capture=name=>page.screenshot({path:join(output,name+'.jpg')})
  try{
    await page.goto('/map?distance='+distance)
    // Registration and software map startup can outlive the browser's
    // initial mock fix. Publish another sample once the map has mounted.
    await page.locator('.runnit-map').waitFor()
    await page.context().setGeolocation(geolocation)
    await page.getByText('GPS ± 4 m',{exact:true}).waitFor()
    await page.locator('.maplibregl-marker').first().waitFor()
    await page.waitForTimeout(1450)
    assert.ok(district.buildings>0,'the host map must receive building footprints')
    assert.equal(await page.locator('.runnit-tile-alert').count(),0)
    assert.equal(await page.locator('.aero-dock').count(),1)
    if(scenario==='normal'){
      const choose=page.getByRole('button',{name:'Startpunkt wählen'})
      await choose.tap()
      await page.locator('.maplibregl-canvas').focus()
      await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(600)
      const confirm=page.getByRole('button',{name:/Startpunkt übernehmen/})
      assert.match(await confirm.innerText(),/[1-9]\d+ m/)
      await confirm.tap()
      assert.equal(posts,0)
    }else{
      const box=await page.locator('.maplibregl-canvas').boundingBox()
      await page.mouse.move(box.width/2+50,box.height/2+1)
      await page.mouse.down()
      await page.waitForTimeout(850)
      await page.mouse.up()
      const next=page.locator('.runnit-gl-host-cta')
      await next.waitFor()
      if(scenario==='lost')await capture('target-lost')
      assert.ok(await next.evaluate(el=>el.clientHeight+2>=44))
      await next.tap()
    }
    await modal.waitFor()
    assert.equal(await modal.locator('[aria-pressed=true] strong').textContent(),String(distance))
    const fits=()=>modal.evaluate(el=>el.matches(':modal')&&el.clientHeight>=el.scrollHeight-1&&
      [...el.querySelectorAll('button')].every(b=>{
        const r=b.getBoundingClientRect()
        return r.top>=0&&r.bottom<=innerHeight&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }))
    assert.ok(await fits())
    await capture('form-'+scenario)
    const create=modal.locator('.runnit-host-setup-create')
    if(scenario==='delayed-loss'){
      // The local feed can confirm a committed insert before the POST
      // fails on the client. Wait for the app's own list, never a QA read.
      const [snapshot]=await Promise.all([
        page.waitForResponse(async response=>{
          if(response.url()!==origin+'/api/street'||!response.ok())return false
          const {action,data}=response.request().postDataJSON()
          if(action!=='sprint'||data.path!=='duels'||data.method!=='GET')return false
          const q=new URLSearchParams(data.search)
          return q.get('status')==='eq.open'&&q.get('host_user_id')==='eq.'+id&&
            (await response.json()).some(row=>row.host_user_id===id&&row.status==='open')
        }),
        create.tap()
      ])
      const [insert]=await (await committed).json()
      assert.equal((await snapshot.json())[0].id,insert.id)
      // Give React the owner snapshot while the submit guard is still held.
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
      releasePost()
    }else await create.tap()
    if(scenario==='expired'){
      await page.getByText(/Testsitzung unterbrochen/).waitFor()
      await modal.waitFor({state:'detached'})
      assert.equal(await page.locator('.runnit-map').count(),0)
      await capture('session')
      await page.getByRole('button',{name:/Konto prüfen/i}).tap()
      await page.waitForURL(/\/login\?/)
      assert.equal(new URL(page.url()).searchParams.get('next'),'/map?distance='+distance)
      assert.equal(posts,0)
    }else{
      await modal.waitFor({state:'detached'})
      const card=page.getByRole('article',{name:'1v1-Duell, '+distance+' Meter',exact:true})
      await card.getByText('Dein Duell ist offen',{exact:true}).waitFor()
      const cancel=card.getByRole('button',{name:'ABSAGEN',exact:true})
      assert.equal(await page.locator('.runnit-arcade-race-notice').count(),0)
      assert.equal(await page.getByRole('button',{name:'LISTE',exact:true}).getAttribute('aria-pressed'),'true')
      const timer=card.getByRole('timer')
      await timer.waitFor()
      await capture('saved-'+scenario)
      assert.ok(await cancel.evaluate(el=>{
        const r=el.getBoundingClientRect()
        return r.height>=44&&r.bottom<=document.querySelector('.aero-base').getBoundingClientRect().top&&
          [r.top+3,r.bottom-3].every(y=>el.contains(document.elementFromPoint(r.x+r.width/2,y)))
      }))
      if(scenario==='normal'){
        await cancel.tap()
        const confirmation=page.locator('.runnit-cancel-panel')
        await confirmation.waitFor()
        const safe=()=>confirmation.evaluate(d=>d.matches(':modal')&&d.querySelector('.runnit-cancel-keep')===document.activeElement&&
          [...d.querySelectorAll('button')].every(b=>{
            const r=b.getBoundingClientRect()
            return r.height>=44&&[r.top+3,r.bottom-3].every(y=>b.contains(document.elementFromPoint(r.x+r.width/2,y)))
          }))
        await capture('cancel-dialog')
        assert.ok(await safe())
        await page.setViewportSize({width:568,height:320})
        await capture('cancel-wide')
        assert.ok(await safe())
        await page.keyboard.press('Escape')
        await confirmation.waitFor({state:'detached'})
        await page.setViewportSize({width:320,height:504})
        await cancel.tap()
        await page.getByRole('button',{name:/NEIN, RENNEN BEHALTEN/i}).tap()
        await card.waitFor()
        await page.setViewportSize({width:390,height:844})
        await capture('saved-tall')
        await page.getByRole('button',{name:'KARTE',exact:true}).tap()
        await card.waitFor({state:'hidden'})
        await page.getByRole('button',{name:'LISTE',exact:true}).tap()
        await card.waitFor()
      }
      const fetchOpen=()=>page.request.post('/api/street',{headers:{'X-Runner':id},data:{action:'sprint',
        data:{path:'duels',method:'GET',search:'?host_user_id=eq.'+id+'&status=eq.open'}}})
      const rows=await (await fetchOpen()).json()
      assert.equal(rows.length,1)
      assert.equal(rows[0].target_distance_m,distance)
      assert.equal(await timer.getAttribute('datetime'),rows[0].expires_at)
      assert.equal(posts,1)
      if(scenario==='normal'){
        await cancel.tap()
        await page.locator('.runnit-cancel-confirm').tap()
        await card.waitFor({state:'detached'})
        await page.locator('.runnit-cancel-panel').waitFor({state:'detached'})
        assert.deepEqual(await (await fetchOpen()).json(),[])
        await capture('cancelled')
      }
    }
    assert.equal(checks,scenario==='temporary'?2:1)
    console.log('PASS',distance,scenario,checks,'preflight reads,',posts,'writes')
  }catch(e){
    await capture('failed-'+scenario)
    console.log((await page.locator('body').innerText()).slice(-470))
    throw e
  }finally{releasePost();await page.close()}
}
try{
  await run(50,'temporary')
  await run(60,'lost')
  await run(100,'expired')
  await run(100,'normal')
  await run(60,'delayed-loss')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
