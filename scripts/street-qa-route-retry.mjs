// Local server, throwaway account. Simulated GPS, style, road geometry and dropped replies.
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
const errors=[],attempts=[]
page.on('pageerror',e=>errors.push(e.message))
const button=name=>page.getByRole('button',{name,exact:true})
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
const style={version:8,sources:{openmaptiles:{type:'vector',tiles:['https://tiles.openfreemap.org/mock/{z}/{x}/{y}.pbf'],maxzoom:18}},
  layers:[{id:'roads',type:'line',source:'openmaptiles','source-layer':'transportation'}]}
const junction=Buffer.from('Gi54AgoOdHJhbnNwb3J0YXRpb24ogCASFxIAGAIiEQkAgCAKgEAACf8f/x8KAIBA','base64')
try{
  id=(await call('register',{name:'Track'+randomUUID().slice(0,7),password:randomUUID()})).id
  const parent=await call('routes.save',{name:'Local 100',points:[[0,0],[0,.001]],public:false})
  await page.addInitScript(id=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    navigator.geolocation.getCurrentPosition=ok=>ok({coords:{longitude:0,latitude:0,accuracy:3},timestamp:Date.now()})
  },id)
  await page.route('**/*',async r=>{
    const u=new URL(r.request().url())
    if(u.hostname==='overpass-api.de')return r.fulfill({json:{elements:[{type:'way',id:1,
      tags:{name:'Testoval',leisure:'track',sport:'running',surface:'tartan',access:'yes'},
      geometry:[{lat:0,lon:0},{lat:.0008,lon:.0008}]}]}})
    if(u.hostname==='tiles.openfreemap.org'){
      if(u.pathname==='/styles/liberty')return r.fulfill({json:style})
      if(u.pathname.startsWith('/mock/'))return r.fulfill({body:junction,contentType:'application/octet-stream'})
    }
    if(u.origin!==url.origin)return r.abort()
    if(u.pathname==='/api/street'&&r.request().postDataJSON().action==='routes.save'){
      const original=await r.fetch()
      const answer=await original.json()
      attempts.push({data:r.request().postDataJSON().data,answer,status:original.status()})
      if(attempts.length%2)return r.abort('failed')
      return r.fulfill({response:original})
    }
    return r.continue()
  })
  await page.goto('/routes?edit='+parent.id)
  await page.getByLabel('Streckenname').fill('Meine Teststrecke')
  await button('Strecke speichern').tap()
  await page.locator('.rt-summary [role=alert]').waitFor()
  await shot('editor')
  await button('Speichern & zum Start').tap()
  await page.waitForURL(/routes\?run=/)
  await page.locator('.rt-run').waitFor()
  assert.equal(new URL(page.url()).searchParams.get('run'),attempts[1].answer.id)
  await shot('start')
  await page.goto('/races?distance=100&mode=solo')
  await button('In der Nähe suchen').tap()
  await page.getByRole('checkbox').check()
  const save=button('Privat für Streckenrekorde speichern')
  await save.tap()
  await page.locator('.sr-loc-detail [role=status]').filter({hasText:/Bestätigung|unklar/}).waitFor()
  await shot('track')
  await save.tap()
  await page.waitForURL(/routes\?id=/)
  assert.equal(new URL(page.url()).searchParams.get('id'),attempts[3].answer.id)
  const mine=(await call('routes.list')).filter(r=>r.mine)
  console.log(attempts.length,'POSTs for two saves. Owned routes including original:',mine.length)
  assert.equal(mine.length,3)
  assert.equal(attempts.length,4)
  for(const i of [0,2]){
    assert.equal(attempts[i].data.ownerId,id)
    assert.ok(attempts[i].data.nonce)
    assert.equal(attempts[i].data.public,false)
    assert.equal(attempts[i].status,200)
    assert.deepEqual(attempts[i],attempts[i+1])
  }
  assert.notEqual(attempts[0].answer.id,attempts[2].answer.id)
  assert.deepEqual(errors,[])
  console.log('PASS dropped editor and sprint location replies, one saved private course per intent')
}finally{await browser.close()}
