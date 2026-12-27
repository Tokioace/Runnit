import assert from 'node:assert/strict'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'dock-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(11000)
const calls=[],errors=[]
page.on('pageerror',err=>errors.push(err.message))
page.on('request',req=>{if(req.url().includes('/api/')||req.url().includes('system-rock'))calls.push(req.url())})
await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
const el=selector=>page.locator(selector)
const demo=page.getByRole('button',{name:'Demo-Menü'})
async function checkTargets(selector,count){
  assert.equal(await el(selector).count(),count)
  const bad=await el(selector).evaluateAll(els=>els.filter(e=>{
    const r=e.getBoundingClientRect()
    return r.x<0||r.right>innerWidth||r.y<0||r.bottom>innerHeight||
      r.width<44||r.height<44||!e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
  }).map(e=>e.innerText))
  assert.deepEqual(bad,[],JSON.stringify(page.viewportSize()))
}
try{
  await page.goto('/city/')
  await demo.waitFor()
  await page.evaluate(()=>document.fonts.ready)
  const dialog=page.getByRole('dialog',{name:'City Demo'})
  for(const [width,height] of [[320,504],[375,667],[390,844],[430,932],[568,320],[667,375],[736,414],[844,390]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(100)
    await checkTargets('.aero-dock a,.city-toggle',7)
    const dock=await el('.aero-base').boundingBox()
    assert.equal(dock.y+dock.height,height)
    assert.equal(dock.height,height<=460?56:65)
    const multiline=await el('.aero-dock > * > span').evaluateAll(nodes=>nodes.filter(n=>n.offsetHeight>parseFloat(getComputedStyle(n).lineHeight)+1).map(n=>n.innerText))
    assert.deepEqual(multiline,[],String(width))
    await demo.tap()
    await dialog.waitFor()
    await checkTargets('.city-switch a,.city-switch button',4)
    if(width===320||width===390||width===568)await page.screenshot({path:join(output,'controls-'+width+'.jpg'),quality:90})
    await page.keyboard.press('Escape')
    await dialog.waitFor({state:'hidden'})
    assert.ok(await demo.evaluate(b=>b===document.activeElement))
    await demo.tap()
    await page.getByRole('button',{name:'Menü schließen'}).tap()
    await dialog.waitFor({state:'hidden'})
  }
  await page.setViewportSize({width:390,height:844})
  await demo.tap()
  await page.touchscreen.tap(118,100)
  await dialog.waitFor({state:'hidden'})
  await page.getByLabel('60 Meter').tap()
  await el('.aero-dock a[aria-label=Karte]').tap()
  await el('.ct-leader').waitFor()
  assert.equal(new URL(page.url()).searchParams.get('distance'),'60')
  assert.match(await el('.ct-leader').innerText(),/ElenaR/)
  for(const name of ['Rennen','Rangliste','Rivalen','Profil','Home']){
    const link=el('.aero-dock').getByRole('link',{name,exact:true})
    await link.tap()
    await el('.aero-dock a[aria-current=page][aria-label='+name+']').waitFor()
    assert.deepEqual(await el('.aero-base').boundingBox(),{x:0,y:779,width:390,height:65})
  }
  assert.deepEqual(calls,[])
  assert.deepEqual(errors,[])
  console.log('PASS City dock, 8 layouts, fixed navigation, Escape, tap away and focus return')
}finally{await browser.close()}
