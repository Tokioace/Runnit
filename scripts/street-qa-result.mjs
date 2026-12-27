import assert from 'node:assert/strict'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'result-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(11000)
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
const result=page.locator('.st-result')
const ledger=page.locator('.st-ledger button')
async function shot(name,width,height,save=true){
  await page.setViewportSize({width,height})
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(120)
  const metrics=await page.evaluate(()=>{
    const box=sel=>document.querySelector(sel)?.getBoundingClientRect()
    return [document.body.scrollWidth,box('.st-result')?.top,box('.st-result .st-duo')?.bottom,box('.aero-base')?.top]
  })
  console.log(name,width,height,metrics)
  assert.equal(metrics[0],width)
  assert(metrics[2]<=metrics[3], 'Primary actions covered by navigation')
  if(save)await page.screenshot({path:join(output,name+'-'+width+'.jpg'),quality:80})
}
async function landscape(name){
  for(const [w,h] of [[844,390],[568,320],[667,375],[932,430]]){
    await shot(name,w,h)
    const blocked=await page.locator('.st-result .st-duo > *').evaluateAll(nodes=>nodes.filter(node=>{
      const r=node.getBoundingClientRect()
      return r.height<43||r.top<0||!node.contains(document.elementFromPoint(r.x+r.width/2,r.bottom-3))
    }).map(n=>n.textContent))
    assert.deepEqual(blocked,[])
  }
}
async function select(index,heading){
  await ledger.nth(index).click()
  await result.getByText(heading,{exact:true}).waitFor()
}
try{
  await page.goto('/city/stats')
  await select(0,'Sieg!')
  for(const [w,h] of [[320,504],[320,568],[375,667],[375,812],[390,844],[393,852],[402,874],[414,896],[430,932],[440,956]]){
    await shot('duel',w,h,[320,390,440].includes(w)||h===667)
  }
  assert.match(await result.locator('.st-metrics').getAttribute('href'),/distance=100$/)
  assert.match(await result.locator('.st-standing').innerText(),/#5 → #2/)
  assert.match(await result.locator('.st-record').innerText(),/0,18 s schneller/i)
  await landscape('duel')
  await select(1,'Niederlage')
  assert.match(await result.locator('.st-metrics').getAttribute('href'),/distance=60$/)
  assert.equal(await result.getByText('Demo-Rang').count(),0)
  assert.match(await result.locator('.st-record').innerText(),/0,09 s schneller/i)
  assert.match(await result.locator('.st-standing').innerText(),/7,30 s/i)
  await shot('loss',390,844)
  await shot('loss',320,504)
  await landscape('loss')
  await select(3,'Im Ziel')
  assert.match(await result.locator('.st-standing').innerText(),/11,14 s/i)
  await landscape('solo')
  assert.equal(await result.getByText('Demo-Rang').count(),0)
  await shot('solo',390,844)
  await page.getByRole('button',{name:'Replay starten'}).click()
  await page.waitForFunction(()=>Number(document.querySelector('[aria-label="Zeit im Replay"]').value)>0)
  await page.getByRole('button',{name:'Pause',exact:true}).click()
  await page.getByRole('button',{name:'Zielsprint in Zeitlupe'}).click()
  await page.waitForFunction(()=>document.querySelector('[aria-label="Wiedergabetempo"]').textContent==='0,25×')
  await page.getByRole('button',{name:'Pause',exact:true}).click()
  await page.setViewportSize({width:320,height:504})
  await page.addStyleTag({content:'html {font-size:125% !important}'})
  assert.equal(await page.evaluate(()=>document.body.scrollWidth),320)
  await result.locator('.st-duo .aero-cta').scrollIntoViewIfNeeded()
  await page.getByRole('button',{name:'Zurück zum Verlauf'}).click()
  assert.equal(await result.count(),0)
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
}
