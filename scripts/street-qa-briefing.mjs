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
  assert.deepEqual(errors,[])
  console.log('Two modes × six sizes and a private loop, GPS opt-in and course preview passed')
}finally{await browser.close()}
