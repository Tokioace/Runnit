// Simulated GPS and synthetic district. No accounts or external services.
import assert from 'node:assert/strict'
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
const button=name=>page.getByRole('button',{name,exact:true})
async function shot(name){
  if(output)await page.screenshot({path:join(output,name+'.jpg'),quality:92})
}
import {createDistrict} from './street-qa-district.mjs'
const district=createDistrict(url.origin,{latitude:48.761,longitude:10.237})
try{
  let direction=0
  const center={latitude:48.761,longitude:10.237}
  await page.addInitScript(center=>{
    navigator.geolocation.getCurrentPosition=ok=>ok({coords:{...center,accuracy:3},timestamp:Date.now()})
  },center)
  await page.route('**/*',r=>{
    if(new URL(r.request().url()).hostname==='overpass-api.de')return r.fulfill({json:{elements:[
      {type:'way',id:1,tags:{name:'Testoval',leisure:'track',sport:'running',surface:'tartan',access:'yes'},
      geometry:[{lat:center.latitude,lon:center.longitude},{lat:center.latitude+.00113*Math.cos(direction),lon:center.longitude+.00171*Math.sin(direction)}]}]}})
    if(new URL(r.request().url()).pathname==='/api/street')return r.fulfill({body:'null',contentType:'application/json'})
    return district.handle(r)??r.continue()
  })
  await page.goto('/races?distance=100&mode=solo')
  await page.evaluate(()=>document.fonts.ready)
  const sel=page.locator('.sr-loc-detail .rt-map')
  for(const [width,height,angle] of [[390,844,45],[320,504,0],[390,844,90],[390,844,180],[390,844,270],[390,844,315],[568,320,45]]){
    direction=angle*Math.PI/180
    await page.setViewportSize({width,height})
    await button('In der Nähe suchen').click()
    await page.locator('.sr-loc-detail .rt-map[data-map=mapped]').waitFor()
    await sel.scrollIntoViewIfNeeded()
    await page.waitForTimeout(300)
    for(const mode of [3,2]){
      if(mode===2){
        await button('In 2D anzeigen').click()
        await button('In 3D anzeigen').waitFor()
        await page.waitForTimeout(500)
      }
      const result=await sel.evaluate(el=>{
        const host=el.getBoundingClientRect()
        const tools=el.querySelector('.rt-map-tools').getBoundingClientRect()
        const markers=[...el.querySelectorAll('.rt-pin,.rt-track-finish,.rt-runout')]
        const inside=markers.every(m=>{
          const b=m.getBoundingClientRect()
          return b.left>host.left&&b.top>host.top&&b.bottom<host.bottom&&b.right<tools.left
        })
        return {count:markers.length,inside}
      })
      await shot('track'+width+'-'+angle+(mode===2?'-2D':''))
      if(result.count!==3||!result.inside)errors.push([width,angle,mode,result])
    }
    await button('Suche schließen').click()
  }
  assert.deepEqual(errors,[])
  console.log('PASS 14 synthetic map views with distinct start, finish and end of runout')
}finally{await browser.close()}
