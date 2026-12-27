/** Exercise only the isolated, fictional City roster. */
import assert from 'node:assert/strict'
import {localRead,me} from '../src/street/city/data.ts'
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
const axes=[
  ['speed',3.6,'km/h'],['acceleration',1,'m/s²'],['reaction',.001,'s'],
  ['endurance',.001,'km'],['consistency',.001,'s'],['competition',100,'%'],
]
const metric=(row,[key,factor,unit])=>row[key]===null?'Keine Messung':
  (row[key]*factor).toLocaleString('de-DE',{maximumFractionDigits:2})+' '+unit
const profile=(id,distance)=>localRead('social.profile',{id,distance})
const labels=el('.soc-dna-legend dt')
const values=el('.soc-dna-legend dd')
const toggle=el('.soc-vs-toggle')
const buttons=el('.soc-orbit button')
async function switchDistance(distance){
  const name=distance+' m'
  await el('.soc-lens').getByRole('button',{name,exact:true}).tap()
  await page.waitForURL(u=>u.searchParams.get('distance')===String(distance))
  // Router history updates before React commits the selected tab.
  await el('.soc-lens').getByRole('button',{name,exact:true,pressed:true}).waitFor()
  await el('.soc-radar[aria-busy=false] .soc-radar-current circle').first().waitFor()
}
async function verifyVersus(distance){
  const rival=profile('jonas',distance)
  const viewer=profile(me,distance)
  const them=rival.comparison.current,us=viewer.comparison.current
  await el('.soc-radar[aria-busy=false] .soc-radar-baseline circle').first().waitFor()
  assert.equal(await toggle.getAttribute('aria-pressed'),'true')
  assert.ok((await labels.first().textContent()).trim().endsWith(rival.name))
  assert.equal((await labels.last().textContent()).trim(),'Du')
  assert.equal(await values.count(),2)
  assert.equal(await buttons.count(),axes.length)
  for(const [index,axis] of axes.entries()){
    const button=buttons.nth(index)
    await button.tap()
    assert.equal(await button.getAttribute('aria-pressed'),'true')
    assert.equal(await button.locator('strong').innerText(),metric(them,axis))
    assert.deepEqual(await values.allInnerTexts(),[metric(them,axis),metric(us,axis)],distance+' m · '+axis[0])
  }
  // The viewer must replace the previous period in the plot as well as
  // the legend. Compare relative radii independent of viewport scaling.
  const radii=period=>el('.soc-radar-'+period+' circle').evaluateAll(nodes=>
    nodes.map(n=>Math.hypot(n.cx.baseVal.value,n.cy.baseVal.value)))
  const rivalPlot=await radii('current'),viewerPlot=await radii('baseline')
  for(const [index,[key]] of axes.entries()){
    const inverse=key==='reaction'||key==='consistency'
    const ratio=inverse?them[key]/us[key]:us[key]/them[key]
    assert.ok(Math.abs(viewerPlot[index]/rivalPlot[index]-ratio)<.001,'Wrong trace for '+key+' at '+distance+' m')
  }
}
async function checkLayout(){
  for(const [width,height] of [[320,504],[320,568],[375,667],[390,844],[440,956]]) {
    await page.setViewportSize({width,height})
    const rects=await page.evaluate(()=>{
      const orbit=document.querySelector('.soc-orbit')
      return {
        outside:document.documentElement.scrollWidth-innerWidth,
        controls:[...orbit.querySelectorAll('button')].map(b=>b.getBoundingClientRect().toJSON()),
        plot:orbit.querySelector('svg').getBoundingClientRect().toJSON(),
        dock:document.querySelector('.aero-base').getBoundingClientRect().top,
        values:document.querySelector('.soc-dna-legend').getBoundingClientRect().bottom,
        selector:document.querySelector('.soc-lens').getBoundingClientRect().bottom
      }
    })
    assert.equal(rects.outside,0)
    assert.ok(rects.values<=rects.dock,'Reading under dock on '+height)
    assert.ok(rects.selector<rects.dock&&rects.plot.bottom<=rects.dock,'Distance or radar under dock')
    for(const [i,b] of rects.controls.entries()) {
      assert.ok(b.bottom<=rects.dock,'Axis under dock')
      assert.ok(b.height>=44&&b.width>=44,'Touch target')
      for(const q of [...rects.controls.slice(i+1),rects.plot]){
        assert.ok(b.right<=q.left||q.right<=b.left||b.bottom<=q.top||q.bottom<=b.top,'Overlapping axes')
      }
    }
    assert.ok(await toggle.evaluate(b=>{
      const rect=b.getBoundingClientRect()
      return rect.width>=44&&rect.height>=44&&b.scrollWidth<=b.clientWidth+1
    }),'Comparison switch too small or clipped at '+width)
  }
}
try {
  await page.goto('/city/leaderboard?distance=100&all=1')
  await el('.soc-league a').first().tap()
  await el('.soc-radar-current circle').first().waitFor()
  await page.evaluate(()=>document.fonts.ready)
  assert.equal(await buttons.count(),6)
  assert.equal(await toggle.getAttribute('aria-pressed'),'false')
  await checkLayout()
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
  await switchDistance(50)
  assert.equal(await values.first().innerText(),'33,71 km/h')
  await toggle.tap()
  await page.evaluate(()=>window.scrollTo(0,0))
  await checkLayout()
  await verifyVersus(50)
  await page.setViewportSize({width:320,height:568})
  for(const distance of [60,100]){
    await switchDistance(distance)
    await verifyVersus(distance)
  }
  await toggle.press('Enter')
  await el('.soc-vs-toggle[aria-pressed=false]').waitFor()
  await buttons.first().tap()
  await el('.soc-radar[aria-busy=false] .soc-radar-current circle').first().waitFor()
  const {current,baseline}=profile('jonas',100).comparison
  assert.match(await labels.first().textContent(),/Letzte 28 Tage/)
  assert.match(await labels.last().textContent(),/28 Tage davor/)
  assert.deepEqual(await values.allInnerTexts(),[metric(current,axes[0]),metric(baseline,axes[0])])
  await page.goto('/city/community-profile/'+me+'?distance=100')
  await el('.soc-radar[aria-busy=false] .soc-radar-current circle').first().waitFor()
  assert.equal(await toggle.count(),0,'Comparing a profile against itself should not be offered')
  assert.deepEqual(errors,[])
  console.log('PASS City DNA. Keyboard, two periods, help, opt-in versus across three distances, plots and mobile layout.')
}finally{await browser.close()}
