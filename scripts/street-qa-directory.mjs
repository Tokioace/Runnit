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
  points:JSON.stringify([[9,48],[9.004,48.001],[9.005,48.007],[9.002,48.006],[9,48]])
}))
try{
  await page.addInitScript(()=>{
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
  for(const [width,height] of [[390,844],[320,504],[844,390]]){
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
  const maps=/\/(?:RouteMap-|maplibre-gl-|mapOwnGpsProximity-)/
  console.log('Directory JS+CSS decoded',files.length,files.reduce((n,f)=>n+f[1],0),files.filter(([file])=>maps.test(file)))
  if(!baseline)assert.deepEqual(requests.filter(file=>maps.test(file)),[])
  await page.getByRole('link',{name:'Neue Strecke erstellen'}).click()
  await page.locator('.rt-editor .rt-map').waitFor()
  assert.ok(requests.some(file=>maps.test(file)))
  await page.getByRole('link',{name:'Street Routes',exact:true}).click()
  await page.locator('.rt-course').last().waitFor()
  assert.equal(await page.locator('.rt-course').count(),3)
  assert.deepEqual(errors,[])
  console.log('PASS directory, filters, editor map and return')
}finally{await browser.close()}
