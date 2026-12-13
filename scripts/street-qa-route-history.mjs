import assert from 'node:assert/strict'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(origin.protocol,'http:')
assert.equal(origin.hostname,'127.0.0.1')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const page=await browser.newPage({baseURL:origin.origin,viewport:{width:375,height:669},reducedMotion:'reduce'})
page.setDefaultTimeout(3800)
const errors=[],requests=[]
const account={id:'owner',name:'Runner'}
let signed=true,missing=false
const first=Promise.withResolvers()
page.on('pageerror',err=>errors.push(err.message))
await page.addInitScript(()=>localStorage.setItem('runnit:street:v1:'+JSON.stringify(['owner','tour']),'done'))
await page.route('**/*',async r=>{
  const u=new URL(r.request().url())
  if(u.origin!==origin.origin)return r.abort()
  if(u.pathname!=='/api/street')return r.continue()
  const {action,data}=r.request().postDataJSON()
  if(action==='session')return r.fulfill({body:JSON.stringify(signed?account:null),contentType:'application/json'})
  if(action==='login'){signed=true;return r.fulfill({json:account})}
  if(action!=='routes.detail')return r.fulfill({json:{}})
  requests.push(data.ghost)
  if(requests.length===2)await first.promise
  const row={id:'g1',user_id:'owner',name:'Runner',created:Date.now(),eligible:1,ms:15000}
  if(data.ghost&&!missing)row.points=[{m:0,ms:0},{m:50,ms:8000},{m:100,ms:15000}]
  return r.fulfill({json:{id:'stretch',name:'Uferweg',owner:'owner',public:1,meters:100,points:[[0,0],[.0009,0]],history:[row]}})
})
try{
  await page.goto('/routes?id=stretch')
  await page.locator('.rt-history .st-row').first().click()
  const solo=page.getByRole('link',{name:'Solo starten'})
  const start=page.getByRole('link',{name:'Gegen Ghost laufen'})
  const challenge=page.getByRole('link',{name:'Ghost herausfordern'})
  await page.getByRole('button',{name:'Ghost wird geladen …',disabled:true}).waitFor()
  assert.equal(await solo.count(),0)
  first.resolve()
  await challenge.click()
  await page.locator('.rt-run .rt-format').filter({hasText:'Ghost'}).waitFor()
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,[null,'g1','g1'])
  signed=false
  missing=true
  await page.goto('/routes?id=stretch')
  const row=page.locator('.rt-history .st-row').first()
  await row.click()
  await page.getByRole('alert').filter({hasText:'nicht mehr verfügbar'}).waitFor()
  assert.equal(await solo.count(),0)
  await page.getByRole('button',{name:'Ghost abwählen'}).click()
  await solo.waitFor()
  missing=false
  await row.click()
  await challenge.waitFor()
  const dest=await start.getAttribute('href')
  assert.equal(await challenge.getAttribute('href'),dest)
  assert.equal(new URL(dest,origin).searchParams.get('next'),'/routes?run=stretch&ghost=g1')
  await start.click()
  await page.locator('input[name=name]').fill('Runner')
  await page.locator('input[name=password]').fill('only-for-this-mocked-flow')
  await page.getByRole('button',{name:'Anmelden',exact:true}).click()
  await page.waitForURL('**/routes?run=stretch&ghost=g1')
  await page.locator('.rt-run .rt-format').filter({hasText:'Ghost'}).waitFor()
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,[null,'g1','g1',null,'g1','g1','g1'])
  console.log('PASS mocked history, pending and revoked ghost, login return and rechecked course')
}catch(error){
  console.error(errors,requests,(await page.locator('body').innerText()).slice(0,170))
  throw error
}finally{await browser.close()}
