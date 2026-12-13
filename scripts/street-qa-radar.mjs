/** Exercise only the isolated, fictional City roster. */
import assert from 'node:assert/strict'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({baseURL:origin,isMobile:true,hasTouch:true,viewport:{width:320,height:568},serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(18000)
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
await page.route('**/*',route=>{
  const url=new URL(route.request().url())
  if(url.origin!==origin)return route.abort()
  if(url.pathname.startsWith('/api/')){ errors.push(url.pathname); return route.abort() }
  return route.continue()
})
const el=s=>page.locator(s)
try {
  await page.goto('/city/leaderboard?distance=100&all=1')
  await el('.soc-league a').first().tap()
  await el('.soc-radar-current circle').first().waitFor()
  await page.evaluate(()=>document.fonts.ready)
  const buttons=el('.soc-orbit button')
  assert.equal(await buttons.count(),6)
  for(const [width,height] of [[320,568],[375,667],[390,844],[440,956]]) {
    await page.setViewportSize({width,height})
    const rects=await page.evaluate(()=>{
      const orbit=document.querySelector('.soc-orbit')
      return {
        outside:document.documentElement.scrollWidth-innerWidth,
        controls:[...orbit.querySelectorAll('button')].map(b=>b.getBoundingClientRect().toJSON()),
        plot:orbit.querySelector('svg').getBoundingClientRect().toJSON(),
        dock:document.querySelector('.aero-base').getBoundingClientRect().top,
        selector:document.querySelector('.soc-lens').getBoundingClientRect().bottom
      }
    })
    assert.equal(rects.outside,0)
    assert.ok(rects.selector<rects.dock&&rects.plot.bottom<=rects.dock,'Distance or radar under dock')
    for(const [i,b] of rects.controls.entries()) {
      assert.ok(b.bottom<=rects.dock,'Axis under dock')
      assert.ok(b.height>=44&&b.width>=44,'Touch target')
      for(const q of [...rects.controls.slice(i+1),rects.plot]){
        assert.ok(b.right<=q.left||q.right<=b.left||b.bottom<=q.top||q.bottom<=b.top,'Overlapping axes')
      }
    }
  }
  const values=el('.soc-dna-legend dd')
  await buttons.first().focus()
  for(const [i,metric] of ['38,55 km/h','4,92 m/s²','0,22 s','3,42 km','0,1 s','75 %'].entries()){
    if(i)await page.keyboard.press('Tab')
    await page.keyboard.press(i%2?'Enter':'Space')
    assert.equal(await buttons.nth(i).getAttribute('aria-pressed'),'true')
    assert.equal(await values.first().innerText(),metric)
  }
  assert.equal(await values.last().innerText(),'54 %')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  assert.ok(await el('.soc-radar .soc-note').isVisible())
  await page.keyboard.press('Space')
  assert.ok(await el('.soc-radar .soc-note').isHidden())
  await buttons.first().tap()
  await el('.soc-lens').getByRole('button',{name:'50 m',exact:true}).tap()
  await page.waitForURL(u=>u.searchParams.get('distance')==='50')
  // Router history updates before React commits the selected tab.
  await el('.soc-lens').getByRole('button',{name:'50 m',exact:true,pressed:true}).waitFor()
  await el('.soc-radar[aria-busy=false] .soc-radar-current circle').first().waitFor()
  assert.equal(await values.first().innerText(),'33,71 km/h')
  assert.deepEqual(errors,[])
  console.log('PASS City DNA. Six keyboard controls, two periods, help, distance switch, layout.')
}finally{await browser.close()}
