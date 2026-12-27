import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'city-chat-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader'],executablePath:process.env.STREET_QA_BROWSER})
const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(16000)
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
await page.route('**/*',r=>{
  const url=new URL(r.request().url())
  if(url.pathname.startsWith('/api/'))errors.push(url.pathname)
  return url.origin===origin?r.continue():r.abort()
})
await page.addInitScript(()=>{
  window.reads=0
  for(const key of ['watchPosition','getCurrentPosition'])navigator.geolocation[key]=()=>window.reads++
})
const el=s=>page.locator(s)
const btn=name=>page.getByRole('button',{name,exact:true})
async function visible(selector){
  const misses=await el(selector).evaluateAll(nodes=>nodes.filter(node=>{
    const box=node.getBoundingClientRect()
    const center=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)
    return box.bottom>document.querySelector('.aero-base').getBoundingClientRect().top+1||
      box.top<0||box.height<43.9||!node.contains(center)
  }).map(n=>n.outerHTML.slice(0,90)))
  assert.deepEqual(misses,[],selector+' '+JSON.stringify(page.viewportSize()))
}
try{
  await page.goto('/city/rivals')
  await el('.ct-poll').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  const buttons=el('.ct-poll button')
  const filled=el('.ct-tally i[data-filled=true]')
  for(const [width,height] of [[390,844],[320,504],[568,320],[844,390],[375,667],[430,932]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(125)
    await visible('.ct-compose input,.ct-compose button,.ct-jump,.ct-members a,.ct-tabs a')
    await page.getByRole('button',{name:/Murr Crew · Zur Abstimmung · 3 von 4/}).tap()
    await page.waitForTimeout(180)
    assert.equal(await buttons.count(),3)
    await visible('.ct-poll button')
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight+1))
    assert.equal(await filled.count(),3)
    await buttons.nth(1).tap()
    assert.equal(await filled.count(),4)
    assert.match(await el('.ct-poll small').innerText(),/Gleichstand/)
    await page.screenshot({path:join(output,'votes-'+width+'.jpg'),quality:90})
    await buttons.nth(0).tap()
    assert.equal(await filled.count(),4)
    assert.match(await el('.ct-poll small').innerText(),/3 Stimmen/)
    await buttons.nth(0).tap()
    assert.equal(await filled.count(),3)
  }
  await page.setViewportSize({width:390,height:844})
  for(const [id,name,time] of [['tim','TimK','7,26'],['elena','ElenaR','7,12'],['jonas','JonasM','7,17']]){
    await page.getByRole('link',{name:'Chat mit '+name}).tap()
    await el('.ct-versus').waitFor()
    assert.ok((await el('.ct-tabs [aria-current=true]').getAttribute('href')).endsWith('?to='+id))
    assert.equal(await el('.ct-versus strong').innerText(),time+' s')
    const profiles=el('.ct-social a[aria-label="'+name+' ansehen"]')
    assert.equal(await profiles.count(),2)
    for(const a of await profiles.all())assert.ok((await a.getAttribute('href')).endsWith('/'+id+'?distance=60'))
    await el('.ct-versus').tap()
    await el('.gt-target').waitFor()
    const target=await el('.gt-target strong').allTextContents()
    assert.equal(target[0],name)
    assert.ok(target[1].includes(time),target[1])
    await btn('Zurück zur Auswahl').tap()
    await el('.ct-versus').waitFor()
    assert.ok(page.url().endsWith('?to='+id))
    await el('.ct-tabs a').first().tap()
  }
  for(const [pin,name,time] of [['jet','TimK','6,09'],['bank','ElenaR','7,12'],['dash','JonasM','10,74']]){
    await page.goto('/city/map?pin='+pin)
    await el('.ct-actions .aero-cta').tap()
    await el('.gt-target').waitFor()
    const target=await el('.gt-target strong').allTextContents()
    assert.equal(target[0],name)
    assert.ok(target[1].includes(time),target[1])
    assert.equal(await page.evaluate(()=>window.reads),0)
    await btn('Zurück zur Auswahl').tap()
    await el('.ct-actions .aero-cta').waitFor()
    assert.equal(new URL(page.url()).searchParams.get('pin'),pin)
  }
  assert.deepEqual(errors,[])
  console.log('PASS City crew, poll, three chat and three map rivals')
}finally{await browser.close()}
