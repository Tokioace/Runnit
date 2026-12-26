// Tutorial only. Do not exercise real chats or submit any scores.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {board,me,stamp} from '../src/street/city/data.ts'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try{
  const page=await browser.newPage({baseURL:origin,isMobile:true,hasTouch:true,viewport:{width:390,height:844},reducedMotion:'reduce'})
  const errors=[],issues=[]
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin!==origin)return r.abort()
    if(url.pathname==='/api/street' && r.request().postDataJSON().action!=='session'){
      errors.push(r.request().postDataJSON().action)
      return r.abort()
    }
    return r.continue()
  })
  page.on('pageerror',error=>errors.push(error.message))
  page.setDefaultTimeout(7500)
  const tour=page.getByRole('dialog',{name:'Tutorial'})
  const tap=name=>tour.getByRole('button',{name,exact:true}).tap()
  const capture=async (name)=>{
    for(const [width,height] of [[320,504],[375,667],[390,844],[430,932],[568,320],[844,390]]){
      await page.setViewportSize({width,height})
      await page.evaluate(()=>document.fonts.ready)
      await page.waitForTimeout(140)
      if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,name+'-'+height+'.jpg'),quality:90})
      const bad=await tour.evaluate(el=>{
        const buttons=[...el.querySelectorAll('button')]
        const over=buttons.filter(b=>{
          const r=b.getBoundingClientRect()
          return r.top<0||r.bottom>innerHeight+1||r.width<44||r.height<44||!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        }).map(b=>b.innerText||b.getAttribute('aria-label'))
        const pane=el.querySelector('section>div[tabindex]')
        if(pane.scrollHeight>pane.clientHeight+1)over.push('audio clipped')
        if(el.scrollWidth>el.clientWidth+1)over.push('x-scroll')
        if(el.querySelector('.tour-social').getBoundingClientRect().top<0)over.push('cut')
        return over
      })
      if(bad.length)issues.push([name,width,height,bad])
    }
    await page.setViewportSize({width:390,height:844})
  }
  await page.goto('/coach')
  await tap('Zoe')
  await tap('Los geht’s')
  await tap('1v1-Duell erklären')
  await tap('Weiter')
  await tap('18:30')
  await tap('19:00')
  await tour.getByText('19:00 Uhr gewählt · Nichts gesendet').waitFor()
  await capture('crew')
  await tap('Weiter')
  await capture('rank')
  for(const distance of [50,60,100]){
    await tap(distance+' m')
    const rows=tour.locator('.lesson-podium li')
    const scores=board(distance,'city').scores.slice(0,3)
    assert.deepEqual(await rows.locator('span').allTextContents(),scores.map(r=>r.name))
    assert.deepEqual(await rows.locator('strong').allTextContents(),scores.map(r=>stamp(r.ms)))
    for(const [index,runner] of scores.entries()){
      const row=rows.nth(index)
      if(runner.id===me){
        assert.equal(await row.locator('svg[data-view="head"] image').getAttribute('href'),'/street/athletes/zak-portrait.webp')
      }else assert.equal(await row.locator('img').getAttribute('src'),'/street/kit/city-'+runner.name+'.webp')
    }
  }
  await tap('Zurück')
  assert.equal(await tour.locator('.lesson-choices button[aria-pressed=true]').count(),0)
  await tap('Tutorial überspringen')
  await tour.waitFor({state:'detached'})
  assert.equal(await page.locator('.tour-social').count(),0)
  assert.deepEqual(errors,[])
  assert.deepEqual(issues,[])
  // Missing optional media must not trap a guest in the introductory flow.
  await page.route('**/assets/TourSocial-*.js',r=>r.abort())
  await page.goto('/coach')
  await tap('Los geht’s')
  await tap('1v1-Duell erklären')
  await tap('Weiter')
  await tour.getByText(/Beispiel nicht geladen/).waitFor()
  await tap('Weiter')
  await tap('Weiter')
  await tour.getByRole('heading',{name:'Profil',exact:true}).waitFor()
  await tap('Tutorial überspringen')
  await tour.waitFor({state:'detached'})
  assert.deepEqual(errors,[])
  await page.goto('/coach')
  await tap('Tutorial überspringen')
  await page.waitForURL(u=>u.pathname==='/')
  await page.locator('.sr-home').waitFor()
  assert.equal(await tour.count(),0)
  assert.ok(errors.every(action=>action==='summary'),'only the home board can request public scores')
  console.log('PASS guest tour vote, reset, all podium times, 12 layouts, no social API, unavailable lesson and skip')
}finally{await browser.close()}
