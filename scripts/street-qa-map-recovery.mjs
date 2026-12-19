// Local WebGL in a fictional district. All map and sensor data are synthetic.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {createDistrict} from './street-qa-district.mjs'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  const center={latitude:48.761,longitude:10.237,accuracy:3}
  const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},hasTouch:true,isMobile:true,
    permissions:['geolocation'],geolocation:center})
  const district=createDistrict(origin,center)
  const account={id:'015f5119-ae51-46d4-b3bc-b5e6ae8119b0',name:'QA Runner'}
  await page.addInitScript(id=>localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done'),account.id)
  page.setDefaultTimeout(9500)
  const errors=[]
  let scenario='missing',assets=0
  page.on('pageerror',err=>errors.push(err.message))
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(scenario==='edge' && url.pathname.startsWith('/qa/')){
      const [, ,z,x]=url.pathname.split('/')
      if(Number(x)===Math.floor(34631.03*2**(Number(z)-16)))return r.fulfill({status:404})
    }
    if(scenario==='missing' && url.pathname.startsWith('/qa/'))return r.fulfill({status:404})
    if(url.pathname.startsWith('/missing-symbols')){
      assets++
      return r.fulfill({status:503})
    }
    const handled=district.handle(r)
    if(handled)return handled
    if(url.pathname==='/api/street'){
      const {action,data}=r.request().postDataJSON()
      if(data?.path==='duels' && data.method==='POST')errors.push('unexpected duel')
      const json=action==='session'?account:data?.path==='rpc/street_duel_feed'?{rows:[],retired:[],offersKey:'qa'}:
        action==='sprint'?[]:null
      return r.fulfill({body:JSON.stringify(json),contentType:'application/json'})
    }
    return r.continue()
  })
  const pick=page.locator('.st-spot-pick')
  const gps=page.locator('.runnit-gl-gps')
  const retry=page.getByRole('button',{name:'Karte neu laden'})
  const popup=page.locator('.runnit-gl-host-popup')
  const capture=async name=>{
    if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,name+'.jpg'),quality:90})
    console.log(name,{picker:await pick.isVisible(),warning:await retry.isVisible(),popup:await popup.isVisible()})
  }
  const attempt=async()=>{
    await page.mouse.move(158,405)
    await page.mouse.down()
    await page.waitForTimeout(780)
    await page.mouse.up()
  }
  await page.goto('/map?distance=60')
  await gps.waitFor()
  await page.waitForTimeout(2000)
  await attempt()
  await capture('blank')
  const baseline=process.env.QA_BASELINE==='1'
  if(!baseline){
    assert.ok(await retry.isVisible())
    assert.ok(!await popup.isVisible() && !await pick.isVisible())
  }
  scenario='icons'
  district.style.sprite=origin+'/missing-symbols'
  if(baseline)await page.reload()
  else await retry.tap()
  await gps.waitFor()
  await page.waitForTimeout(2500)
  if(!baseline)await pick.waitFor()
  await capture('symbols')
  assert.ok(district.buildings>0 && assets>0)
  if(!baseline){
    await pick.waitFor()
    assert.ok(!await retry.isVisible())
    await attempt()
    await popup.waitFor()
    const canvas=page.locator('.maplibregl-canvas')
    await canvas.evaluate(el=>{
      const context=el.getContext('webgl2')
      window.lostGL=context.getExtension('WEBGL_lose_context')
      window.lostGL.loseContext()
    })
    await retry.waitFor()
    await popup.waitFor({state:'detached'})
    await capture('context-lost')
    await page.evaluate(()=>window.lostGL.restoreContext())
    await pick.waitFor()
    await gps.waitFor()
    await pick.tap()
    await page.locator('.st-aim').waitFor()
    await capture('restored')
    await page.locator('.runnit-gl-tilt-button').tap()
    await page.waitForTimeout(600)
    await canvas.evaluate(el=>el.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
    await retry.tap()
    await pick.waitFor()
    await gps.waitFor()
    await page.waitForTimeout(800)
    await attempt()
    await popup.waitFor()
    await capture('manual')
    assert.equal(await page.locator('.runnit-gl-tilt-button').getAttribute('aria-pressed'),'false')
    assert.ok(!await retry.isVisible())
    scenario='edge'
    await page.context().setGeolocation({...center,longitude:34631.03*360/65536-180})
    await page.reload()
    await gps.waitFor()
    await page.waitForTimeout(2300)
    await capture('edge')
    assert.ok(await retry.isVisible() && !await pick.isVisible())
    scenario='fixed'
    await retry.tap()
    await pick.waitFor()
    assert.ok(!await retry.isVisible())
    assert.deepEqual(errors,[])
    console.log('PASS missing vector data, optional sprite failure, long press, GPU loss and restore, no writes')
  }
}finally{await browser.close()}
