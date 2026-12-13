// Local demo and intercepted series. No remote profiles, writes or sensors.
import assert from 'node:assert/strict'
import { mkdir,mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'form-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(7500)
const errors=[]
const me={id:'qa-runner',name:'Sprint'}
let form=[],calls=0
page.on('pageerror',err=>errors.push(err.message))
await page.addInitScript(id=>localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done'),me.id)
await page.route('**/*',r=>{
  const url=new URL(r.request().url())
  if(url.origin!==origin)return r.abort()
  if(!url.pathname.startsWith('/api/'))return r.continue()
  const {action}=r.request().postDataJSON()
  if(action==='session')return r.fulfill({json:me})
  if(action==='social.profile'){
    calls++
    return r.fulfill({json:{...me,city:'',xp:0,level:1,records:{},form,distance:100,medals:[],
      dna:{speed:null,acceleration:null,endurance:null,spread:null,wins:0,duels:0}}})
  }
  errors.push(action)
  return r.abort()
})
const slider=page.getByRole('slider',{name:'Lauf im Diagramm'})
const btn=name=>page.getByRole('button',{name,exact:true})
const selected=page.locator('.soc-lap div')
async function shot(name){
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(100)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  await page.screenshot({path:join(output,name+'.jpg'),quality:90})
}
async function series(times){
  form=times
  await page.goto('/community-profile/'+me.id+'?tab=form&distance=100')
  await page.locator('.soc-power').waitFor()
}
try{
  await page.goto('/city/community-profile/street-luca?tab=form&distance=100')
  await slider.waitFor()
  await shot('last')
  assert.match(await selected.innerText(),/0,19 s schneller/)
  await btn('Vorheriger Lauf').tap()
  assert.match(await selected.innerText(),/0,07 s langsamer/)
  await shot('prior')
  await slider.press('Home')
  assert.equal(await slider.inputValue(),'1')
  assert.ok(await btn('Vorheriger Lauf').isDisabled())
  await slider.press('ArrowRight')
  assert.equal(await slider.inputValue(),'2')
  await slider.press('End')
  assert.ok(await btn('Nächster Lauf').isDisabled())
  for(const [width,height] of [[320,504],[375,667],[390,844],[430,932]]){
    await page.setViewportSize({width,height})
    await slider.scrollIntoViewIfNeeded()
    const {x,y,width:w,height:h}=await slider.boundingBox()
    const marker=page.locator('.soc-plot circle')
    for(let i=0;i<8;i++){
      const box=await marker.nth(i).boundingBox()
      const cx=box.x+box.width/2
      assert.ok(cx>=x&&cx<=x+w)
      await page.touchscreen.tap(cx,y+h/2)
      assert.equal(await slider.inputValue(),String(i+1),'width '+width+', point '+(i+1))
    }
    await shot('touch-'+width)
  }
  await btn('Vorheriger Lauf').tap()
  await page.locator('.soc-lens').getByRole('button',{name:'60 m'}).tap()
  await page.getByText('7,21 s',{exact:true}).first().waitFor()
  assert.equal(await slider.inputValue(),'8')
  await series([10861,10861,10860])
  await shot('tiny')
  const vertical=await page.locator('.soc-plot circle').evaluateAll(nodes=>nodes.map(el=>Number(el.getAttribute('cy'))))
  assert.ok(vertical[0]>vertical[2]&&vertical[0]-vertical[2]<1,'1 ms rendered out of scale')
  assert.match(await selected.innerText(),/1 ms schneller/)
  assert.match(await slider.getAttribute('aria-valuetext'),/10,860 s/)
  assert.match(await selected.innerText(),/10,860 s/)
  await btn('Vorheriger Lauf').tap()
  assert.match(await selected.innerText(),/Gleich schnell/)
  await page.locator('.soc-form summary').tap()
  assert.deepEqual(await page.locator('.soc-form li').allTextContents(),['10,861 s','10,861 s','10,860 s'])
  assert.equal(calls,1)
  await series([11880,11880])
  assert.equal(await page.locator('.soc-plot circle').first().getAttribute('cy'),'48')
  await series([11740])
  assert.equal(await slider.count(),0)
  await page.locator('.soc-form').getByText('11,74 s').first().waitFor()
  await series([])
  assert.equal(await slider.count(),0)
  await page.getByText(/keine Zeiten über diese Distanz/).waitFor()
  assert.equal(calls,4)
  assert.deepEqual(errors,[])
  console.log('PASS 32 touch selections, arrows and keyboard, distance change, 1 ms, tie, single sample and empty state')
}finally{await browser.close()}
