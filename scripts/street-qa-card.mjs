import assert from 'node:assert/strict'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const output=process.env.STREET_QA_OUTPUT
try{
  const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
  page.setDefaultTimeout(7500)
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  const rows=[
    ['photo',60,'duel',8040,8041],['ghost',100,'ghost',11890,11590],
    ['route',3521,'route',980250],['solo',50,'solo',6140],
    ['minute',382,'route',59999,60001]
  ].map(([id,distance,mode,ms,opponentMs])=>({id,distance,mode,ms,opponentMs,complete:true,eligible:true,created:Date.UTC(2026,1,1)}))
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.protocol==='blob:')return r.continue()
    if(url.origin!==origin){errors.push(url.origin);return r.abort()}
    if(!url.pathname.startsWith('/api/'))return r.continue()
    const {action,data}=r.request().postDataJSON()
    if(action==='session')return r.fulfill({json:{id:'qa',name:'QA'}})
    if(action==='summary')return r.fulfill({json:{runs:rows}})
    if(action==='run.read')return r.fulfill({json:{...rows.find(r=>r.id===data.id),review:{complete:true,pb:null}}})
    errors.push(action)
    return r.abort()
  })
  await page.addInitScript(()=>localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa','tour']),'done'))
  await page.addInitScript(()=>{
    window.attempts=[]
    window.outcome='blocked'
    window.urls=new Set()
    const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL)
    URL.createObjectURL=blob=>{
      const url=create(blob)
      if(blob.type==='image/png')window.urls.add(url)
      return url
    }
    URL.revokeObjectURL=url=>{window.urls.delete(url);return revoke(url)}
    Object.defineProperty(navigator,'canShare',{value:()=>window.outcome!=='blocked'})
    Object.defineProperty(navigator,'share',{value:async data=>{
      window.attempts.push([Object.keys(data),data.files.length,data.files[0].name,navigator.userActivation.isActive])
      if(window.outcome!=='ok')throw new DOMException('Simulated OS response',window.outcome)
    }})
  })
  await page.goto('/stats')
  const tap=name=>page.getByRole('button',{name,exact:true}).tap()
  for(const [index,row] of rows.entries()){
    await page.locator('.st-ledger button').nth(index).tap()
    await page.locator('.st-verdict').waitFor()
    if(row.id==='minute'){
      assert.deepEqual(await page.locator('.st-split b').allTextContents(),['0:59,999','1:00,001'])
      await tap('Zurück zum Verlauf')
      continue
    }
    const download=page.waitForEvent('download')
    await tap('Karte teilen')
    const image=page.locator('.st-card img')
    await image.evaluate(img=>img.decode())
    assert.equal(await image.evaluate(img=>img.naturalWidth===1080&&img.naturalHeight===1080),true)
    if(output)await page.screenshot({path:join(output,row.id+'.jpg'),quality:92})
    await page.getByRole('link',{name:'PNG speichern'}).tap()
    const card=await download
    assert.equal(card.suggestedFilename(),'RUNNIT.png')
    if(output)await card.saveAs(join(output,row.id+'.png'))
    await tap('Zeitkarte schließen')
    await tap('Zurück zum Verlauf')
  }
  const dialog=page.locator('.st-card')
  const outcome=value=>page.evaluate(v=>{window.outcome=v},value)
  await outcome('AbortError')
  await page.locator('.st-ledger button').first().tap()
  await tap('Karte teilen')
  await dialog.locator('img').waitFor()
  for(const [width,height] of [[320,504],[568,320],[844,390],[390,844]]){
    await page.setViewportSize({width,height})
    if(output)await page.screenshot({path:join(output,width+'.jpg'),quality:92})
    const accessible=await dialog.evaluate(root=>root.scrollHeight<=root.clientHeight+1&&
      root.scrollWidth<=root.clientWidth+1&&[...root.querySelectorAll('button,a')].every(el=>{
        const r=el.getBoundingClientRect()
        return r.height>=43&&r.width>=43&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }))
    assert.ok(accessible,width+' dialog clipped')
  }
  await tap('Teilen')
  assert.match(await dialog.innerText(),/Ohne Namen/i)
  await outcome('NotAllowedError')
  await tap('Teilen')
  await dialog.getByText(/Teilen blockiert/i).waitFor()
  assert.ok(await dialog.locator('a[download]').isVisible())
  await outcome('ok')
  await tap('Teilen')
  await dialog.waitFor({state:'hidden'})
  await page.waitForFunction(()=>window.urls.size===0)
  assert.deepEqual(await page.evaluate(()=>window.attempts),Array(3).fill([['files'],1,'RUNNIT.png',true]))
  assert.deepEqual(errors,[])
  console.log('PASS 4 local card exports, 4 sizes, simulated cancel, permission failure, retry and URL teardown')
}finally{await browser.close()}
