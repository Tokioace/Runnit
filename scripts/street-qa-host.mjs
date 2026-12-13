// Use only isolated test accounts, a synthetic GPS fix and a blank map style.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'host-'))
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const errors=[]

async function run(distance,scenario){
  const page=await browser.newPage({baseURL:origin,viewport:{width:320,height:504},isMobile:true,hasTouch:true,
    geolocation:{latitude:10+Math.random()*45,longitude:10,accuracy:4},permissions:['geolocation']})
  page.setDefaultTimeout(11000)
  page.on('pageerror',e=>errors.push(e.message))
  const account=await page.request.post('/api/street',{headers:{'X-Runner':'guest'},
    data:{action:'register',data:{name:'Host'+randomUUID().slice(0,7),password:randomUUID()}}})
  assert.equal(account.status(),200)
  const {id}=await account.json()
  await page.addInitScript(id=>localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done'),id)
  let checks=0,posts=0
  await page.route('**/*',async route=>{
    const req=route.request()
    if(scenario==='lost' && new URL(req.url()).origin!==origin)return route.abort()
    if(req.url()==='https://tiles.openfreemap.org/styles/liberty')
      return route.fulfill({json:{version:8,sources:{},layers:[{id:'bg',type:'background',paint:{'background-color':'#265fa4'}}]}})
    if(new URL(req.url()).origin!==origin)return route.abort()
    if(!req.url().endsWith('/api/street'))return route.continue()
    const {action,data}=req.postDataJSON()
    if(action==='sprint'&&data.path==='duels'){
      if(data.method==='GET'&&new URLSearchParams(data.search).get('status')==='in.(open,matched)'){
        checks++
        if(scenario==='temporary'&&checks===1)return route.fulfill({status:503,json:{error:'unavailable'}})
      }
      if(data.method==='POST'){
        posts++
        if(scenario==='lost'){
          const response=await route.fetch()
          assert.equal(response.status(),200)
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
    await page.getByText('GPS ± 4 m',{exact:true}).waitFor()
    await page.locator('.maplibregl-marker').first().waitFor()
    await page.waitForTimeout(1450)
    assert.equal(await page.locator('.aero-dock').count(),1)
    const box=await page.locator('.maplibregl-canvas').boundingBox()
    await page.mouse.move(box.width/2+50,box.height/2+1)
    await page.mouse.down()
    await page.waitForTimeout(850)
    await page.mouse.up()
    const next=page.locator('.runnit-gl-host-cta')
    await next.waitFor()
    if(scenario==='lost')await capture('target-offline')
    assert.ok(await next.evaluate(el=>el.clientHeight+2>=44))
    await next.tap()
    await modal.waitFor()
    assert.equal(await modal.locator('[aria-pressed=true] strong').textContent(),String(distance))
    const fits=()=>modal.evaluate(el=>el.matches(':modal')&&el.clientHeight>=el.scrollHeight-1&&
      [...el.querySelectorAll('button')].every(b=>{
        const r=b.getBoundingClientRect()
        return r.top>=0&&r.bottom<=innerHeight&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }))
    assert.ok(await fits())
    await capture('form-'+scenario)
    if(scenario==='expired')await page.context().clearCookies()
    await modal.locator('.runnit-host-setup-create').tap()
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
      if(scenario==='lost')await page.getByRole('button',{name:'ABSAGEN',exact:true}).first().waitFor()
      else await page.getByText(new RegExp(distance+'-m-Event ist')).waitFor()
      await capture('saved-'+scenario)
      const res=await page.request.post('/api/street',{headers:{'X-Runner':id},data:{action:'sprint',
        data:{path:'duels',method:'GET',search:'?host_user_id=eq.'+id+'&status=eq.open'}}})
      const rows=await res.json()
      assert.equal(rows.length,1)
      assert.equal(rows[0].target_distance_m,distance)
      assert.equal(posts,1)
    }
    assert.equal(checks,scenario==='temporary'?2:1)
    console.log('PASS',distance,scenario,checks,'preflight reads,',posts,'writes')
  }catch(e){
    await capture('failed-'+scenario)
    console.log((await page.locator('body').innerText()).slice(-470))
    throw e
  }finally{await page.close()}
}
try{
  await run(50,'temporary')
  await run(60,'lost')
  await run(100,'expired')
  await run(100,'normal')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
