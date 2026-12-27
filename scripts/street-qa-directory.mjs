// Cold local Street build. Synthetic route catalogue and session; no third-party requests.
import assert from 'node:assert/strict'
import {join} from 'node:path'
const target=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(target.hostname,'127.0.0.1')
assert.equal(target.protocol,'http:')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const baseline=process.env.STREET_QA_BASELINE==='1'
const output=process.env.STREET_QA_OUTPUT
const errors=[],requests=[]
const page=await browser.newPage({baseURL:target.origin,viewport:{width:390,height:844},reducedMotion:'reduce',isMobile:true,hasTouch:true})
page.setDefaultTimeout(10000)
page.on('pageerror',err=>errors.push(err.message))
const courses=['Bleichwiese Loop','Stadtmitte Sprint','Murrpark Runde'].map((name,i)=>({
  name,id:'path-'+i,meters:[2840,120,1520][i],public:1,mine:i===1,
  points:JSON.stringify([
    [[9.004,48.006],[9.013,48.007],[9.014,48.005],[9.012,48.002],[9.008,48.0005],[9.003,48.004],[9.004,48.006]],
    [[9.0004,48.0003],[9.0018,48.0009]],
    [[9.007,48.01],[9.012,48.013],[9.017,48.012],[9.019,48.014],[9.015,48.016],[9.016,48.018]]
  ][i])
}))
try{
  await page.addInitScript(()=>{
    window.pending=[]
    Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(ok,fail,options){pending.push({ok,fail,options})}}})
    for(const key of ['tour','tip:/routes'])localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa',key]),'done')
  })
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin!==target.origin)return r.abort()
    if(url.pathname!=='/api/street'){
      if(url.pathname.startsWith('/assets/'))requests.push(url.pathname)
      return r.continue()
    }
    const {action}=r.request().postDataJSON()
    return r.fulfill({json:action==='session'?{id:'qa',name:'Luca'}:action==='routes.list'?courses:null})
  })
  await page.goto('/routes')
  await page.locator('.rt-course').last().waitFor()
  await page.evaluate(async()=>{await document.fonts.ready;await document.querySelector('.rt-hero-art').decode()})
  for(const [width,height] of [[390,844],[320,504],[568,320],[844,390]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(140)
    if(output)await page.screenshot({path:join(output,'list'+width+'.jpg'),quality:90})
  }
  await page.setViewportSize({width:390,height:844})
  await page.getByRole('button',{name:'Meine Strecken'}).click()
  assert.equal(await page.locator('.rt-course').count(),1)
  await page.getByRole('button',{name:'Strecken entdecken'}).click()
  await page.getByRole('searchbox').fill('murr')
  assert.equal(await page.locator('.rt-course').count(),1)
  const files=await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>/\/assets\/.*\.(js|css)$/.test(r.name)).map(r=>[new URL(r.name).pathname,r.decodedBodySize]))
  const maps=/\/(?:RouteMap-|maplibre-gl-)/
  console.log('Directory JS+CSS decoded',files.length,files.reduce((n,f)=>n+f[1],0),files.filter(([file])=>maps.test(file)))
  if(!baseline){
    assert.ok(files.length>0)
    assert.deepEqual(requests.filter(file=>maps.test(file)),[])
    assert.ok(files.every(([,bytes])=>bytes<500000),'no monolithic map module under a different name')
  }
  await page.clock.install()
  const search=page.getByRole('searchbox')
  await search.clear()
  const nearby=page.locator('.rt-search button')
  const call=()=>nearby.click()
  const count=()=>page.evaluate(()=>pending.length)
  const fix=async(index,offset=0,accuracy=4)=>page.evaluate(({index,offset,accuracy})=>{
    pending.at(index).ok({timestamp:Date.now()+offset,coords:{longitude:9,latitude:48,accuracy}})
    return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
  },{index,offset,accuracy})
  const status=()=>nearby.getAttribute('aria-pressed')
  const visible=value=>page.evaluate(value=>{
    Object.defineProperty(document,'visibilityState',{get:()=>value?'visible':'hidden',configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
  },value)
  await call()
  await call()
  const afterDouble=await count()
  await fix(0)
  if(await status()==='true')await call()
  await fix(-1)
  console.log('After double tap, dismiss and late fix:',afterDouble,'requests; sorted:',await status())
  if(!baseline){
    assert.equal(afterDouble,1)
    assert.equal(await status(),'false')
    await call()
    await page.evaluate(()=>window.preReturn=Date.now()-1000)
    await visible(false);await visible(true)
    await fix(-1)
    assert.equal(await status(),'false')
    // A cached point from just before returning can still be within 30 s.
    await call()
    await page.evaluate(()=>pending.at(-1).ok({timestamp:window.preReturn,coords:{longitude:9,latitude:48,accuracy:4}}))
    await page.getByText(/Kein aktueller Standort/).waitFor()
    assert.equal(await status(),'false')
    for(const [age,accuracy] of [[-31000,5],[20000,4],[0,-1]]){
      await call()
      await fix(-1,age,accuracy)
      assert.equal(await status(),'false')
    }
    await call()
    await page.evaluate(()=>pending.at(-1).fail({code:1}))
    await page.getByText(/Standort im Browser erlauben/).waitFor()
    await call()
    await fix(-1)
  }
  assert.equal(await status(),'true')
  for(const [width,height] of [[390,844],[320,504],[568,320],[844,390]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(120)
    if(!baseline){
      const inView=await page.evaluate(()=>{
        const dock=document.querySelector('.aero-base').getBoundingClientRect().top
        const buttons=[...document.querySelectorAll('.rt-actions > *, .rt-search button, .rt-course:first-of-type')]
        return buttons.length===5&&buttons.every(el=>{
          const box=el.getBoundingClientRect()
          return box.height>=44&&box.bottom<=dock&&box.x>=0&&box.right<=innerWidth
        })
      })
      assert.ok(inView,'first course and actions visible at '+width)
    }
    if(output)await page.screenshot({path:join(output,'near'+width+'.jpg'),quality:92})
  }
  if(!baseline){
    assert.equal(await page.locator('.rt-course').first().getAttribute('href'),'/routes?id=path-1')
    assert.match(await page.locator('.rt-directory').innerText(),/±\s*4 m/)
    await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})))
    assert.equal(await status(),'false')
    await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})))
    await call()
    await fix(-1)
    assert.equal(await status(),'true')
    await page.evaluate(()=>dispatchEvent(new StorageEvent('storage',{key:'runnit:street:auth-change'})))
    assert.equal(await status(),'false')
    await call()
    await fix(-1)
    assert.equal(await status(),'true')
    await page.clock.fastForward(31000)
    await page.getByText(/Standort abgelaufen/).waitFor()
    assert.equal(await status(),'false')
  }
  await page.getByRole('link',{name:'Neue Strecke erstellen'}).click()
  await page.locator('.rt-editor .rt-map').waitFor()
  assert.ok(requests.some(file=>maps.test(file)))
  await page.getByRole('link',{name:'Street Routes',exact:true}).click()
  await page.locator('.rt-course').last().waitFor()
  assert.equal(await page.locator('.rt-course').count(),3)
  assert.deepEqual(errors,[])
  console.log('PASS directory, filters, editor map and return')
}finally{await browser.close()}
