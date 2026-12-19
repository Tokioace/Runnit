// Render the shipped /city build using intercepted files. No account or API.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {resolve,sep} from 'node:path'
const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const [dist,output]=process.argv.slice(2)
assert.ok(dist&&output)
const root=resolve(dist),origin='http://127.0.0.1:4173'
await mkdir(output,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,
    deviceScaleFactor:2,reducedMotion:'reduce',serviceWorkers:'block'})
  const errors=[]
  page.setDefaultTimeout(20000)
  page.on('pageerror',error=>errors.push(error.name))
  await page.routeWebSocket('**/*',socket=>socket.close())
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url())
    const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+url.pathname)
    if(url.origin===origin&&req.method()==='GET'&&file.startsWith(root+sep)&&!url.pathname.startsWith('/api/')){
      return route.fulfill({path:file}).catch(()=>{errors.push(url.pathname);return route.abort().catch(()=>{})})
    }
    errors.push(req.method()+' '+url.pathname)
    return route.abort()
  })
  const capture=name=>page.screenshot({path:resolve(output,name+'.png'),animations:'disabled'})
  await page.goto(origin+'/city/runner',{waitUntil:'domcontentloaded'})
  await page.locator('.kit-models').getByRole('button',{name:'Frau',exact:true}).click()
  await page.locator('.kit-preview canvas[data-team="Zoe"]').waitFor()
  await page.getByRole('button',{name:'Look speichern',exact:true}).click()
  await page.getByText('Für diese Demo übernommen.',{exact:true}).waitFor()
  await capture('creator')
  await page.getByRole('link',{name:'Demo-Profil',exact:true}).click()
  await page.locator('.st-shortcuts a[href$="/stats"]').click()
  for(const [id,mode,ms] of [['sprint-4','duel',7300],['sprint-1','ghost',7210]]){
    await page.locator('button[data-run="'+id+'"]').click()
    // run.read is asynchronous and both fixtures have the same verdict.
    // Wait for the selected run and scope every check to its own lane.
    await page.locator('button[data-run="'+id+'"][aria-pressed=true]').waitFor()
    const result=page.locator('.st-result').filter({has:page.locator('.st-lane[data-pair="'+mode+'"]')})
    // Both City fixtures are losses, even after saving a different runner.
    const hero=result.locator('header.st-chase')
    await hero.waitFor()
    assert.equal(await hero.locator('.st-verdict h2').textContent(),'Niederlage')
    const photoURL=await page.evaluate(async()=>{
      const photo=new Image()
      photo.src='/street/duel.webp'
      await photo.decode()
      return photo.src
    })
    assert.ok(await hero.evaluate((el,url)=>el.isConnected &&
      getComputedStyle(el,'::before').backgroundImage.includes(url),photoURL))
    assert.equal(await result.locator('.st-finish-portrait, :is(header,.st-race-pair) :is(.st-face,.sr-crest,[data-view],img,image,canvas:not(.sr-confetti))').count(),0)
    await result.locator('[data-side=rival] canvas[data-team=Zak][data-live=true]').waitFor()
    await result.locator('[data-side=own] :is(canvas[data-team=Zoe][data-live=true],.st-compact-runner img[data-ready=true])').waitFor()
    await capture(mode+'-result')
    await result.getByRole('button',{name:'Replay vergrößern'}).click()
    const player=page.locator('dialog.st-theater[open]')
    await player.locator('[data-side=own] canvas[data-live=true][data-team=Zoe]').waitFor()
    await player.locator('[data-side=rival] canvas[data-live=true][data-team=Zak]').waitFor()
    // The playhead follows the profile runner. The lime fastest lane can
    // change independently and must not move this indicator.
    const sections=player.locator('.st-pair-times button')
    for(const i of [1,2]){
      await player.locator('.st-cuts button').nth(i).click()
      assert.equal(await player.locator('.st-pair-times [aria-current="step"]').count(),1)
      assert.equal(await sections.nth(i).getAttribute('aria-current'),'step')
      assert.equal(await sections.nth(i).evaluate(el=>getComputedStyle(el,'::before').borderInlineStartWidth),'3px')
      assert.ok(await sections.nth(i).evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Active sector overflows')
    }
    assert.equal(await player.locator('input[aria-label="Zeit im Replay"]').getAttribute('max'),String(ms))
    assert.equal(await player.locator('canvas[data-live=true]').count(),2)
    assert.equal(await player.locator('[data-private=true]').count(),0)
    await capture(mode+'-pair')
    await player.getByRole('button',{name:'Replay schließen'}).click()
    await player.waitFor({state:'hidden'})
  }
  assert.deepEqual(errors,[])
  console.log('City Creator, 60 m duel and named Ghost verified with two distinct profile rigs')
}finally{await browser.close()}
