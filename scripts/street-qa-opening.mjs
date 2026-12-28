// Exercise real media time, independently from the virtual storyboard tests.
import assert from 'node:assert/strict'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'opening-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'})
page.setDefaultTimeout(15000)
await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
await page.addInitScript(()=>{
  window.sounds=[]
  const start=AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start=function(at,...args){
    const len=Math.round(this.buffer.duration*1000)
    const type=len===16000?'music':len===2840?'crowd':[214,287].includes(len)?'hit':len>12000?'call':null
    if(type){
      const samples=this.buffer.getChannelData(0)
      const row={type,at:at??this.context.currentTime,offset:args[0]??0,stopped:false,
        sample:samples.slice(0,4400).reduce((sum,n,i)=>sum+n*(i%13),0)}
      window.sounds.push(row)
      const stop=this.stop.bind(this)
      this.stop=(...args)=>{row.stopped=true;return stop(...args)}
    }
    return start.call(this,at,...args)
  }
})
const read=()=>page.evaluate(()=>window.sounds)
try{
  // First visits redirect through the home route. The lobby track belongs
  // after the start button and must not compete with the opening score.
  const lobby=[]
  page.on('request',r=>{if(r.url().endsWith('/murr-rush.mp3'))lobby.push(r.url())})
  await page.goto('/')
  await page.locator('.run-frame').waitFor()
  assert.equal(lobby.length,0)
  const menuMusic=page.waitForRequest('**/murr-rush.mp3')
  await page.getByRole('button',{name:'Überspringen'}).tap()
  await page.locator('.sr-home').waitFor()
  await menuMusic
  assert.ok(lobby.length>0)
  await page.goto('/city/intro')
  await page.locator('.run-frame').waitFor()
  await page.touchscreen.tap(155,350)
  await page.locator('.run-start').waitFor({timeout:26000})
  const first=await read()
  const songs=first.filter(s=>s.type==='music')
  assert.equal(songs.length,1)
  const call=first.find(s=>s.type==='call')
  assert.equal(call.offset,.04)
  assert.ok(Math.abs((call.at-songs[0].at+songs[0].offset)-12.52)<.5)
  await page.locator('.run-start').tap()
  await page.waitForFunction(()=>window.sounds.some(s=>s.type==='crowd'))
  const entered=await read()
  assert.deepEqual(entered.slice(first.length).map(s=>s.type),['hit','crowd'])
  assert.ok(entered.find(s=>s.type==='music').stopped)
  await page.locator('.city-toggle').tap()
  await page.locator('.city-switch a').nth(1).tap()
  await page.locator('.run-timbres').waitFor()
  const before=(await read()).length
  for(const name of ['Orbit','Prism','Aero']){
    await page.getByRole('button',{name,exact:true}).tap()
    await page.waitForTimeout(300)
  }
  const styles=(await read()).slice(before)
  assert.deepEqual(styles.map(s=>s.type),['hit','hit','hit'])
  assert.equal(new Set(styles.map(s=>s.sample)).size,3)
  await page.screenshot({path:join(output,'styles.jpg')})
  await page.locator('.run-soundcheck summary').tap()
  const check=(await read()).length
  await page.getByRole('button',{name:'Fankurve',exact:true}).tap()
  await page.waitForFunction(()=>window.sounds.filter(s=>s.type==='crowd').length===2)
  await page.getByRole('button',{name:'RUNNIT!',exact:true}).tap()
  await page.waitForFunction(()=>window.sounds.filter(s=>s.type==='call').length===2)
  const preview=(await read()).slice(check)
  assert.deepEqual(preview.map(s=>s.type),['crowd','call'])
  assert.ok(preview[0].stopped)
  assert.equal(preview[1].offset,.04)
  await page.screenshot({path:join(output,'soundcheck.jpg')})
  await page.locator('.run-soundcheck summary').tap()
  await page.waitForFunction(()=>window.sounds.filter(s=>s.type==='call').at(-1).stopped)
  await page.reload()
  await page.locator('.run-timbres button[aria-pressed=true]').waitFor()
  assert.equal(await page.locator('.run-timbres button[aria-pressed=true]').textContent(),'Aero')
  await page.goto('/city/intro')
  await page.locator('.run-frame').waitFor()
  await page.touchscreen.tap(145,369)
  await page.waitForFunction(()=>window.sounds.some(s=>s.type==='music'))
  await page.locator('.run-music').click()
  assert.ok((await read()).find(s=>s.type==='music').stopped)
  await page.locator('.run-music').click()
  await page.waitForFunction(()=>window.sounds.filter(s=>s.type==='music').length===2)
  await page.locator('.run-skip').tap()
  await page.locator('.sr-home').waitFor()
  assert.ok((await read()).filter(s=>s.type==='music').every(s=>s.stopped))
  assert.ok(!(await read()).some(s=>s.type==='crowd'))
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.addInitScript(()=>localStorage.setItem('runnit:music-enabled','0'))
  await page.goto('/city/intro')
  await page.locator('.run-start').tap()
  await page.waitForFunction(()=>window.sounds.some(s=>s.type==='crowd'))
  assert.deepEqual((await read()).map(s=>s.type),['hit','crowd'])
  // A deliberately muted button still leaves the independently controlled crowd.
  await page.addInitScript(()=>localStorage.setItem('runnit:street:v1:[null,"buttons"]','off'))
  await page.goto('/city/intro')
  await page.locator('.run-start').tap()
  await page.waitForFunction(()=>window.sounds.some(s=>s.type==='crowd'))
  assert.deepEqual((await read()).map(s=>s.type),['crowd'])
  await page.addInitScript(()=>localStorage.setItem('runnit:sfx-volume','0'))
  await page.goto('/city/intro')
  await page.locator('.run-start').tap()
  await page.locator('.sr-home').waitFor()
  await page.waitForTimeout(650)
  assert.deepEqual(await read(),[])
  assert.deepEqual(errors,[])
  console.log('PASS continuous score, voiced logo, start confirmation and crowd, three menu timbres, mute, resume and skip')
}finally{await browser.close()}
