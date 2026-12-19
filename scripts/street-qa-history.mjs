// Filter the existing City demo and a mixed, local-only archive. No real records.
import assert from 'node:assert/strict'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'log-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const page=await browser.newPage({baseURL:origin,viewport:{width:320,height:504},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(7500)
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
const rows=[
  ['open',60,'duel',6540,true,false],
  ['missing',60,'solo',7200,false,false],
  ['road',60,'route',6250,true,false],
  ['archived',75,'ghost',9900,true,false],
  ['fast',60,'solo',8030,true,false],
  ['prior',60,'duel',8040,true,true],
].map(([id,distance,mode,ms,complete,eligible],i)=>({id,distance,mode,ms,complete,eligible,created:Date.UTC(2026,1,1)-i*60000}))
let summaries=0
const priorRecord={...rows.at(-2),id:'old-pb',ms:7920,created:1}
const reads=[]
await page.route('**/*',r=>{
  const url=new URL(r.request().url())
  if(url.origin!==origin)return r.abort()
  if(!url.pathname.startsWith('/api/'))return r.continue()
  const {action,data}=r.request().postDataJSON()
  if(action==='session')return r.fulfill({json:{id:'qa',name:'QA'}})
  if(action==='summary'){
    summaries++
    if(!data.historyOnly)errors.push('unnecessary leaderboard')
    if(summaries===1)return r.fulfill({status:503,json:{error:'Test outage'}})
    return r.fulfill({json:{runs:rows,recordRuns:summaries>=3?{60:priorRecord}:undefined}})
  }
  if(action==='run.read'){
    if(data.id==='prior')return r.fulfill({json:{...rows.at(-1),opponentMs:8041,review:{complete:true,pb:null}}})
    reads.push(data.id)
    return r.fulfill({json:{...[...rows,priorRecord].find(r=>r.id===data.id),review:{complete:true,pb:null}}})
  }
  errors.push(action)
  return r.abort()
})
const el=s=>page.locator(s)
async function filter(name){
  const group=el('.st-filters')
  await group.getByRole('button',{name,exact:true}).tap()
  await group.getByRole('button',{name,exact:true,pressed:true}).waitFor()
}
async function shot(name){
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:join(output,name+'.jpg'),quality:90})
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
}
try{
  await page.goto('/city/profile')
  const last=el('.st-last a')
  await last.first().waitFor()
  assert.match(await el('.st-form').innerText(),/0,18 s schneller/)
  for(const [width,height] of [[320,504],[375,667],[390,844],[430,932],[568,320],[844,390]]){
    await page.setViewportSize({width,height})
    await shot('profile-'+width)
    const dock=await el('.aero-base').boundingBox()
    for(const node of [last.first(),last.last(),el('.st-entry .aero-cta')]){
      const b=await node.boundingBox()
      assert.ok(b.height>=44&&b.y+b.height<=dock.y,'Profile action obscured at '+width)
    }
  }
  await last.nth(1).tap()
  await el('.st-verdict').waitFor()
  assert.match(await el('.st-verdict').innerText(),/7,21 s/)
  await el('.st-history-head button').tap()
  await el('.st-history-head a').tap()
  await last.first().waitFor()
  await last.first().tap()
  await el('.st-verdict').waitFor()
  assert.match(await el('.st-verdict').innerText(),/10,86 s/)
  await page.setViewportSize({width:320,height:504})
  await page.goto('/city/?distance=60')
  await el('.sr-records strong[data-record=true]').waitFor()
  await el('.sr-records').tap()
  await el('.st-trend').waitFor()
  assert.equal(await el('.st-ledger button').count(),2)
  assert.match(await el('.st-trend strong').innerText(),/0,09 s schneller/i)
  await el('.st-quickest').tap()
  await el('.st-verdict').waitFor()
  assert.match(await el('.st-verdict').innerText(),/7,21 s/i)
  await el('.st-history-head button').tap()
  assert.equal(await el('.st-history-head a').getAttribute('href'),'/city')
  await filter('50 m')
  assert.equal(await el('.st-ledger button').count(),1)
  await filter('Alle')
  assert.equal(await el('.st-ledger button').count(),6)
  assert.equal(await el('.st-trend').count(),0)
  assert.equal(summaries,0)
  await page.goto('/city/community-profile/street-luca?distance=50&tab=history')
  const own=el('.soc-recent a.soc-line')
  await own.nth(1).tap()
  await el('.st-verdict').waitFor()
  assert.match(await el('.st-verdict').innerText(),/7,21 s/i)
  assert.equal(new URL(page.url()).search,'?distance=60')
  await el('.st-history-head button').tap()
  await el('.st-history-head a').tap()
  await own.first().waitFor()
  assert.equal(new URL(page.url()).searchParams.get('distance'),'50')
  await el('.soc-best a').last().tap()
  await el('.st-quickest').waitFor()
  assert.match(await el('.st-quickest').innerText(),/10,86 s/)
  await page.goto('/city/community-profile/jonas?distance=50&tab=history')
  await el('.soc-score').waitFor()
  assert.equal(await el('.soc-best a,.soc-recent a').count(),0)
  assert.deepEqual(reads,[])
  await page.addInitScript(()=>localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa','tour']),'done'))
  await page.goto('/stats?distance=60')
  await page.getByRole('button',{name:'Erneut laden'}).tap()
  await el('.st-trend').waitFor()
  assert.equal(await el('.st-ledger button').count(),4)
  assert.match(await el('.st-ledger').innerText(),/Ohne Vergleich/)
  assert.match(await el('.st-quickest').innerText(),/8,03 s/i)
  assert.match(await el('.st-trend strong').innerText(),/0,01 s schneller/i)
  await shot('mixed')
  await filter('Alle')
  assert.equal(await el('.st-ledger button').count(),5)
  assert.equal(await page.getByRole('button',{name:'75 m',exact:true}).count(),0)
  assert.doesNotMatch(await el('.st-ledger').innerText(),/75\s*m|9,90 s/)
  await filter('Routen')
  assert.equal(await el('.st-ledger button').count(),1)
  assert.equal(await el('.st-quickest').count(),0)
  await el('.st-ledger button').tap()
  await el('.st-verdict').waitFor()
  assert.equal(await el('.st-duo a').getAttribute('href'),'/routes')
  await el('.st-history-head button').tap()
  await filter('100 m')
  assert.equal(await el('.st-ledger a').getAttribute('href'),'/races?distance=100')
  await shot('empty')
  assert.equal(summaries,2)
  await page.goto('/stats?distance=60')
  await page.getByRole('button',{name:/Persönliche Bestzeit öffnen/}).tap()
  await el('.st-verdict').waitFor()
  assert.match(await el('.st-verdict').innerText(),/7,92 s/i)
  assert.deepEqual(reads,['road','old-pb'])
  await el('.st-history-head button').tap()
  await el('.st-ledger button').last().tap()
  await el('.st-result header[data-place="1"]').waitFor()
  assert.match(await el('.st-verdict').innerText(),/8,040 s/i)
  assert.match(await el('.st-race-pair').innerText(),/8,041 s/i)
  assert.match(await el('.st-gap').innerText(),/1 ms Vorsprung/i)
  await shot('photo-finish')
  assert.deepEqual(errors,[])
  console.log('PASS City personal best, incomplete duels, missing traces, equal-length route, retired target excluded, empty state and retry')
}finally{await browser.close()}
