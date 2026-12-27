// Confirm a successful account change exactly once, even if an isolated
// preview loses its session on the first read. No cookie, GPS or real API.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'signin-check-'))
await mkdir(output,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  for(const [action,scenario,width,height] of [
    ['login','missing',390,844],['register','missing',320,504],
    ['login','offline',667,375],['login','changed',375,667],
    ['register','history',320,504],['login','private',390,844],['login','reserved',390,844]
  ]){
    const runner={id:crypto.randomUUID(),name:'QA Runner'}
    const other={id:crypto.randomUUID(),name:'Other runner'}
    const page=await browser.newPage({baseURL:origin,reducedMotion:'reduce',isMobile:true,hasTouch:true,viewport:{width,height}})
    page.setDefaultTimeout(7500)
    const errors=[]
    let recover=false,changes=0,reads=0,position=0
    page.on('pageerror',err=>errors.push(err.message))
    await page.exposeFunction('gpsRequested',()=>position++)
    await page.addInitScript(id=>{
      navigator.geolocation.getCurrentPosition=navigator.geolocation.watchPosition=()=>{window.gpsRequested();return 1}
      localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    },runner.id)
    await page.route('**/*',r=>{
      const u=new URL(r.request().url())
      if(u.origin!==origin)return r.abort()
      if(u.pathname!=='/api/street')return r.continue()
      const {action:op}=r.request().postDataJSON()
      if(op===action){changes++;return r.fulfill({json:runner})}
      if(op==='session'){
        if(!changes)return r.fulfill({json:null})
        reads++
        if(recover)return r.fulfill({json:runner})
        if(scenario==='offline')return r.abort()
        return r.fulfill({json:scenario==='changed'?other:null})
      }
      if(!recover)errors.push(op)
      return r.fulfill({json:[]})
    })
    const next=scenario==='reserved'?'/map?distance=60&private=1':scenario==='private'?'/ghost-run?mode=ghost&distance=100&room=alpha&post=41':'/map?distance=100'
    await page.goto('/login?register='+(action==='register'?1:0)+'&next='+encodeURIComponent(next))
    await page.getByLabel('Runner-Name').fill(runner.name)
    await page.locator('[name=password]').fill(crypto.randomUUID())
    if(scenario==='history')await page.evaluate(()=>{
      history.replaceState=()=>{throw new DOMException('Unavailable','SecurityError')}
    })
    await page.getByRole('button',{name:action==='register'?'Konto erstellen':'Anmelden',exact:true}).click()
    await page.getByRole('alert').waitFor()
    await page.evaluate(()=>document.fonts.ready)
    await page.screenshot({path:join(output,scenario+'-'+width+'.jpg'),quality:92})
    assert.equal(position,0)
    assert.equal(changes,1)
    assert.equal(reads,scenario==='history'?0:1)
    assert.equal(await page.locator('[name=password]').count(),0)
    assert.deepEqual(errors,[])
    if(scenario==='history'){
      await page.getByRole('heading',{name:'Testkonto erstellt'}).waitFor()
      assert.equal(await page.locator('form').count(),0)
    }else if(scenario==='private'||scenario==='reserved'){
      await page.getByRole('button',{name:'Anders anmelden'}).click()
      await page.locator('[name=password]').waitFor()
      assert.equal(new URL(page.url()).searchParams.get('next'),scenario==='reserved'?'/rivals':'/ghost-run?mode=ghost&distance=100')
      assert.equal(changes,1)
      assert.deepEqual(errors,[])
    }else if(scenario==='changed'){
      await page.getByText('Konto gewechselt',{exact:true}).waitFor()
      assert.equal(await page.locator('.runnit-map').count(),0)
    }else{
      const retry=page.getByRole('button',{name:'Sitzung erneut prüfen',exact:true})
      assert.ok(await retry.evaluate(b=>{
        const r=b.getBoundingClientRect()
        return r.height>=44&&r.top>=0&&r.bottom<=innerHeight&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+5))
      }))
      recover=true
      await retry.tap()
      await page.waitForURL(/\/map\?distance=100$/)
      assert.equal(changes,1)
      assert.equal(reads,2)
      assert.ok(!page.url().includes(runner.id))
      assert.equal(await page.evaluate(()=>history.state?.signInCheck),undefined)
    }
    await page.close()
  }
  console.log('PASS login and registration, lost session, offline, changed owner, private link, blocked history, one write, 100 m recovery')
}finally{await browser.close()}
