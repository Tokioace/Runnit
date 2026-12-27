// Isolated browser. Sample crew, synthetic catalogue. Intercept every send.
import assert from 'node:assert/strict'
import {join} from 'node:path'
const target=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(target.hostname,'127.0.0.1')
assert.equal(target.protocol,'http:')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const baseline=process.env.STREET_QA_BASELINE==='1'
const output=process.env.STREET_QA_OUTPUT
const errors=[],sends=[],reads=[]
const page=await browser.newPage({baseURL:target.origin,viewport:{width:390,height:844},reducedMotion:'reduce',isMobile:true,hasTouch:true})
page.setDefaultTimeout(7500)
page.on('pageerror',err=>errors.push(err.message))
const session={id:'qa',name:'Luca'}
const route={id:'r1',name:'Bleichwiese Loop',meters:2840,public:1}
const thread={id:'crew',title:'Murr Crew',posts:[],people:[{...session,joined:1},{id:'rival',name:'JonasM',joined:1}]}
let release
const waiting=new Promise(ok=>{release=ok})
let hold=true,offline=false
try{
  await page.addInitScript(()=>{
    for(const key of ['tour','tip:/rivals'])localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa',key]),'done')
  })
  await page.route('**/*',async r=>{
    const url=new URL(r.request().url())
    if(url.origin!==target.origin)return r.abort()
    if(url.pathname!=='/api/street')return r.continue()
    const {action,data}=r.request().postDataJSON()
    if(action==='social.send')sends.push(data)
    if(action==='routes.list'){
      reads.push(data)
      if(hold)await waiting
      if(offline)return r.fulfill({status:503,json:{error:"offline"}})
      return r.fulfill({json:[route,{id:'x',name:'Privat',public:0}]})
    }
    const result={session,'social.inbox':{rooms:[]},'social.thread':thread}
    return r.fulfill({json:result[action]??{}})
  })
  const share=page.getByRole('button',{name:'Strecke teilen',exact:true})
  const select=page.locator('select').first()
  async function shot(key,width=390,height=844){
    await page.setViewportSize({width,height})
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(120)
    if(output)await page.screenshot({path:join(output,key+'.jpg'),quality:92})
  }
  await page.goto('/rivals?room=crew&route=missing')
  await share.waitFor()
  await shot('loading')
  const loadingEnabled=await share.isEnabled()
  hold=false
  release()
  await page.locator('option[value="r1"]').waitFor({state:'attached'})
  await shot('missing')
  console.log('share enabled pending, missing',loadingEnabled,await share.isEnabled())
  if(!baseline){
    assert.equal(loadingEnabled,false)
    assert.equal(await share.isEnabled(),false)
    assert.deepEqual(reads,[{forShare:true,selected:'missing'}])
    assert.equal(await page.locator('option[value=x]').count(),0)
    await page.locator('form').first().evaluate(f=>f.requestSubmit())
    assert.equal(sends.length,0)
    offline=true
    await page.getByRole('button',{name:'Rennen',exact:true}).click()
    const time=page.locator('input[type=datetime-local]')
    await time.fill('2030-01-02T18:20')
    const retry=page.getByRole('button',{name:'Erneut laden',exact:true})
    await retry.waitFor()
    offline=false
    await retry.click()
    await page.locator('option[value=r1]').waitFor({state:'attached'})
    assert.equal(await time.inputValue(),'2030-01-02T18:20')
    assert.equal(sends.length,0)
    await shot('proposal')
    assert.ok(await page.getByRole('button',{name:'Anfrage senden'}).isDisabled())
    await select.selectOption('')
    assert.ok(await page.getByRole('button',{name:'Anfrage senden'}).isEnabled())
    await page.getByRole('button',{name:'Route',exact:true}).click()
  }
  await page.goto('/rivals?room=crew&route=r1')
  await page.locator('option[value=r1]').waitFor({state:'attached'})
  await shot('course')
  await shot('compact',320,504)
  if(!baseline){
    assert.equal(await select.inputValue(),'r1')
    assert.ok(await share.isEnabled())
    // Keep the room mounted. A different link must retire the previous
    // valid selection, including keyboard submission of the stale form.
    const navigate=id=>page.evaluate(id=>{
      history.pushState({idx:(history.state?.idx??0)+1,key:'fixture-'+id},'','/rivals?room=crew&route='+id)
      dispatchEvent(new PopStateEvent('popstate',{state:history.state}))
    },id)
    await navigate('expired')
    await page.getByText(/Die verlinkte Strecke/).waitFor()
    assert.ok(await share.isDisabled())
    assert.equal(await page.locator('.soc-route-post').count(),0)
    await page.locator('.soc-proposal form').evaluate(f=>f.requestSubmit())
    await navigate('r1')
    await page.locator('.soc-route-post').waitFor()
    assert.equal(sends.length,0)
    await share.click({trial:true})
    assert.ok(await share.evaluate(b=>b.getBoundingClientRect().bottom<=document.querySelector('.aero-base').getBoundingClientRect().top))
    await share.click()
    await page.locator('.soc-conversation').waitFor()
    assert.equal(sends.length,1)
    assert.equal(sends[0].route,route.id)
    assert.equal(sends[0].kind,'route')
    assert.ok(reads.every(r=>r.forShare===true))
  }
  assert.deepEqual(errors,[])
  console.log('PASS isolated route sharing')
}finally{release();await browser.close()}
