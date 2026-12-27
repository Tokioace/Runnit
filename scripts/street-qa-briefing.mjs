// Real private loopback account with three synthetic courses. No GPS, maps or racing.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
const url=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.match(url.origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({baseURL:url.origin, viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(14000)
const output=process.env.STREET_QA_OUTPUT
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
async function shot(name){
  if(output)await page.screenshot({path:join(output,name+'.jpg'),quality:92})
}
let id='guest'
async function call(action,data={}){
  const res=await page.request.post('/api/street',{headers:{'X-Runner':id},data:{action,data}})
  const result=await res.json()
  assert.ok(res.ok(),JSON.stringify(result))
  return result
}
try{
  id=(await call('register',{name:'Track'+randomUUID().slice(0,7),password:randomUUID()})).id
  const parent=await call('routes.save',{name:'Murrtal Route',points:[[10.237,48.76077],[10.237,48.76157],[10.2375,48.76157],[10.2384,48.76157],[10.2384,48.76238]],public:true})
  await page.addInitScript(id=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    window.gpsRequests=0
    navigator.geolocation.getCurrentPosition=navigator.geolocation.watchPosition=()=>++window.gpsRequests
  },id)
  await page.route('**/*',async r=>{
    const req=r.request()
    if(new URL(req.url()).origin!==url.origin){
      errors.push('Off-origin request during briefing')
      return r.abort()
    }
    if(req.method()==='POST'&&req.url().includes('/api/street')){
      const action=req.postDataJSON().action
      if(/^(routes\.save|routes\.submit|routes\.create)/.test(action))errors.push(action)
    }
    return r.continue()
  })
  for(const mode of ['solo','duel']){
    await page.goto('/routes?run='+parent.id+(mode==='duel'?'&duel=1':''))
    await page.locator('.rt-pregame').waitFor()
    await page.evaluate(()=>document.fonts.ready)
    for(const [width,height] of [[390,844],[320,504],[375,667],[568,320],[844,390],[430,932]]){
      await page.setViewportSize({width,height})
      await page.evaluate(()=>window.scrollTo(0,0))
      await page.waitForTimeout(130)
      await shot(mode+width)
      const result=await page.evaluate(()=>{
        const top=document.querySelector('.aero-base').getBoundingClientRect().top
        const hits=['.rt-back','.rt-pregame>.sr-demo-link','.rt-verify','.rt-post-time','.rt-run>.st-box>.aero-cta']
        return hits.flatMap(sel=>{
          const el=document.querySelector(sel)
          if(!el)return sel.endsWith('cta')?[]:[sel+' missing']
          const {x,y,width,height,bottom}=el.getBoundingClientRect()
          return y>=0&&bottom<=top&&height>=44&&el.contains(document.elementFromPoint(x+width/2,y+height/2))
            ?[]:[{sel,y,height,bottom,top}]
        })
      })
      assert.deepEqual(result,[],mode+' '+width+' '+JSON.stringify(result))
      assert.equal(await page.locator('.rt-briefing text').allTextContents().then(xs=>xs.join(' ')),'A B')
      assert.equal(await page.locator('.rt-post-time input').isChecked(),false)
      if(mode==='solo'){
        const cta=page.locator('.rt-run>.st-box>.aero-cta')
        assert.equal(await cta.isDisabled(),true)
        await page.locator('.rt-verify').tap()
        assert.equal(await cta.isEnabled(),true)
        assert.equal(await page.locator('.rt-post-time input').isChecked(),false)
        await page.locator('.rt-verify').tap()
      }
      assert.equal(await page.evaluate(()=>window.gpsRequests),0)
    }
  }
  const loop=await call('routes.save',{name:'Runde',points:[[10.237,48.76077],[10.237,48.76157],[10.2384,48.76157],[10.2384,48.76077],[10.237,48.76077]],public:false})
  await page.goto('/routes?run='+loop.id)
  assert.equal(await page.locator('.rt-briefing text').textContent(),'A/B')
  assert.equal(await page.locator('.rt-post-time').count(),0)
  assert.equal(await page.evaluate(()=>window.gpsRequests),0)
  await shot('loop')
  const near=await call('routes.save',{name:'Fast eine Runde',points:[[10.237,48.76077],[10.237,48.76157],[10.2384,48.76157],[10.2384,48.76077],[10.2372,48.76077]],public:false})
  await page.goto('/routes?run='+near.id)
  await page.locator('.rt-briefing').waitFor()
  assert.deepEqual(await page.locator('.rt-briefing text').allTextContents(),['A','B'])
  assert.equal(await page.locator('.rt-briefing line').count(),2)
  await shot('near')
  assert.equal(await page.getByRole('button',{name:'Streckennamen anzeigen'}).count(),0)
  const longName='Neckarhöhe – Große Panoramarunde am alten Bahndamm mit Zieleinlauf'.slice(0,64)
  const long=await call('routes.save',{name:longName,points:[[10.241,48.762],[10.241,48.7645]],public:true})
  await page.goto('/routes?run='+long.id)
  await page.locator('.rt-verify').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  const clipped=[]
  for(const [width,height] of [[320,504],[390,844],[375,667],[568,320],[844,390]]){
    await page.setViewportSize({width,height})
    await page.evaluate(()=>window.scrollTo(0,0))
    await page.waitForTimeout(140)
    await shot('name-'+width)
    const gap=await page.evaluate(()=>document.querySelector('.rt-run .st-box>.aero-cta').getBoundingClientRect().bottom-
      document.querySelector('.aero-base').getBoundingClientRect().top)
    if(gap>1)clipped.push([width,Math.ceil(gap)])
  }
  console.log({clipped})
  assert.deepEqual(clipped,[])
  const title=page.getByRole('button',{name:'Streckennamen anzeigen'})
  await title.tap()
  const name=page.locator('.rt-run h1 span')
  assert.equal(await name.textContent(),longName)
  assert.ok(await name.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().height>35))
  await page.getByRole('button',{name:'Streckennamen einklappen'}).tap()
  assert.equal(await page.evaluate(()=>window.gpsRequests),0)
  await page.locator('.rt-verify').tap()
  await page.getByRole('button',{name:/GPS aktivieren/}).tap()
  await page.locator('.rt-run[data-phase=waiting]').waitFor()
  await page.getByText('Privater Verlauf · Automatischer Start bei A').waitFor()
  const stopGaps=[]
  for(const [width,height] of [[390,844],[320,504],[568,320],[844,390],[375,667]]){
    await page.setViewportSize({width,height})
    await page.evaluate(()=>window.scrollTo(0,0))
    await page.waitForTimeout(140)
    await shot('waiting-'+width)
    const gap=await page.locator('.rt-stop').evaluate(el=>{
      const dock=document.querySelector('.aero-base').getBoundingClientRect()
      const box=el.getBoundingClientRect()
      return box.bottom-(dock.height?dock.top:innerHeight)
    })
    if(gap>1)stopGaps.push([width,Math.ceil(gap)])
  }
  await page.getByText('Kein GPS-Signal.',{exact:false}).waitFor()
  for(const [width,height] of [[320,504],[568,320]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(140)
    await shot('silent-'+width)
    const stop=await page.locator('.rt-stop').boundingBox()
    if(stop.y+stop.height>height+1)stopGaps.push([width,Math.ceil(stop.y+stop.height-height)])
  }
  console.log({stopGaps})
  assert.deepEqual(stopGaps,[])
  await page.getByRole('button',{name:'Abbrechen'}).tap()
  await page.locator('.rt-run[data-phase=error]').waitFor()
  // The interruption notice must fit alongside the public sharing
  // choice, without obscuring a fresh start or touching the dock.
  await page.goto('/routes?run='+parent.id)
  await page.locator('.rt-verify').tap()
  await page.getByRole('button',{name:/GPS aktivieren/}).tap()
  await page.locator('.rt-run[data-phase=waiting]').waitFor()
  await page.evaluate(()=>{
    dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
    dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
  })
  await page.locator('.rt-run[data-phase=error]').waitFor()
  const obstructed=[]
  for(const cause of ['retry','blocked']){
    if(cause==='blocked'){
      await page.evaluate(()=>{
        navigator.geolocation.getCurrentPosition=(_,reject)=>setTimeout(()=>reject({code:1}),0)
        navigator.geolocation.watchPosition=(_,reject)=>setTimeout(()=>reject({code:1}),0)
      })
      await page.locator('.rt-verify').tap()
      await page.getByRole('button',{name:/GPS aktivieren/}).tap()
      await page.getByText('Standort blockiert.',{exact:false}).waitFor()
    }
    for(const [width,height] of [[390,844],[320,504],[375,667],[375,580],[375,601],[375,700],[375,701],[375,740],[375,741],[390,750],[320,568],[568,320],[667,375],[844,390],[430,932]]){
      await page.setViewportSize({width,height})
      await page.evaluate(()=>window.scrollTo(0,0))
      await page.waitForTimeout(140)
      await shot(cause+width+'-'+height)
      const problems=await page.locator('.rt-run').evaluate(root=>{
        const top=document.querySelector('.aero-base').getBoundingClientRect().top
        return ['.rt-back','.sr-demo-link','.rt-verify','.rt-post-time','.st-box>.aero-cta','.rt-gps','.rt-briefing'].flatMap(sel=>{
          const el=root.querySelector(sel)
          if(!el)return [sel+' missing']
          const r=el.getBoundingClientRect()
          return r.y>=0&&r.bottom<=top+1&&r.right<=innerWidth+1&&(r.height>=44||sel==='.rt-gps')&&
            el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))?[]:[[sel,Math.ceil(r.bottom-top)]]
        })
      })
      if(problems.length)obstructed.push([cause,width,height,problems])
    }
  }
  console.log(JSON.stringify(obstructed))
  assert.deepEqual(obstructed,[])
  assert.deepEqual(errors,[])
  console.log('Two modes × six sizes and a private loop, GPS opt-in and course preview passed')
}finally{await browser.close()}
