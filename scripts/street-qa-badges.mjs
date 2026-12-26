// Only use local City data and intercepted profiles. No server writes.
import assert from 'node:assert/strict'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'awards-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(9000)
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
const mine={id:'qa-runner',name:'RunnerWithLongNameN1234'}
const medals=[
  {id:'first-win',name:'FIRST WIN',description:'1 gespeicherter Duellsieg',earned:true,xp:50},
  {id:'first-ghost',name:'GHOST RUNNER',description:'1 abgeschlossenes Solo-Training',earned:false,xp:50}
]
await page.route('**/*',r=>{
  const url=new URL(r.request().url())
  if(url.origin!==origin)return r.abort()
  if(!url.pathname.startsWith('/api/'))return r.continue()
  const {action}=r.request().postDataJSON()
  if(action==='session')return r.fulfill({json:mine})
  if(action==='social.profile')return r.fulfill({json:{...mine,medals,level:1,xp:50,dna:{wins:1,duels:1},distance:100,records:{}}})
  errors.push(action)
  return r.abort()
})
const badge=page.locator('.st-award')
const pins=page.locator('.soc-pin')
const back=page.getByRole('link',{name:'Zurück',exact:true})
async function capture(name){
  await page.evaluate(()=>document.fonts.ready)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  await page.screenshot({path:join(output,name+'.jpg'),quality:92})
}
try{
  await page.goto('/city/profile')
  await badge.tap()
  await pins.first().waitFor()
  assert.equal(await pins.count(),3)
  assert.equal(await page.locator('.aero-dock [aria-current=page]').innerText(),'Profil')
  await pins.nth(1).tap()
  assert.equal(await pins.nth(1).getAttribute('aria-pressed'),'true')
  await capture('case')
  await page.getByRole('button',{name:'Runner DNA',exact:true}).tap()
  await page.locator('.soc-lens').getByRole('button',{name:'50 m',exact:true}).tap()
  await page.reload()
  await page.locator('.soc-lens').waitFor()
  assert.equal(await page.locator('.soc-lens [aria-pressed=true]').innerText(),'50 m')
  await page.getByRole('button',{name:'Belohnungen',exact:true}).tap()
  await pins.nth(1).tap()
  await back.tap()
  assert.match(await badge.innerText(),/Blitzstart/)
  await capture('pinned')
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.includes('medal'))),false)
  await page.reload()
  assert.match(await badge.innerText(),/Medaillen/)
  await page.addInitScript(id=>localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done'),mine.id)
  await page.goto('/profile')
  await badge.waitFor()
  await capture('profile')
  const logout=await page.getByRole('button',{name:'Abmelden'}).boundingBox()
  assert.ok(logout.y+logout.height<=(await page.locator('.aero-base').boundingBox()).y)
  await badge.tap()
  await pins.first().waitFor()
  assert.equal(await pins.count(),1)
  await pins.first().tap()
  await page.reload()
  assert.equal(await pins.first().getAttribute('aria-pressed'),'true')
  await pins.first().tap()
  assert.equal(await pins.first().getAttribute('aria-pressed'),'false')
  await pins.first().tap()
  await back.tap()
  assert.match(await badge.innerText(),/FIRST WIN/)
  medals[0].earned=false
  await page.reload()
  assert.match(await badge.innerText(),/0 von 2/)
  await page.setViewportSize({width:320,height:504})
  await badge.tap()
  const solo=page.getByRole('link',{name:/Solo-Sprint wählen/})
  await solo.waitFor()
  assert.equal(await pins.count(),0)
  assert.match(await solo.getAttribute('href'),/mode=solo&distance=100/)
  await capture('empty')
  const goal=await solo.boundingBox()
  assert.ok(goal.y+goal.height<=(await page.locator('.aero-base').boundingBox()).y)
  assert.deepEqual(errors,[])
  console.log('PASS City profile pin, local earned only, removal, reload, unavailable award, no network writes')
}finally{await browser.close()}
