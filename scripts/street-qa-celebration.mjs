import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const origin = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'preview-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'})
page.setDefaultTimeout(15000)
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
await page.addInitScript(()=>{
  window.cheers=[]
  const create=AudioContext.prototype.createBufferSource
  AudioContext.prototype.createBufferSource=function(...args){
    const src=create.apply(this,args)
    const start=src.start.bind(src)
    src.start=(...args)=>{
      if(src.buffer?.numberOfChannels===2&&src.buffer.duration>1&&src.buffer.duration<4){
        window.cheers.push([src.buffer.duration,src.context.state])
      }
      return start(...args)
    }
    return src
  }
})
const open=async()=>{
  await page.goto('/demo?distance=60&view=stadium&finale=1')
  await page.getByText('Finale ansehen').waitFor()
}
const roar=page.getByRole('button',{name:'Jubel wiederholen'})
const sound=page.getByRole('button',{name:'Stadionton'})
const party=page.locator('canvas.sr-confetti[data-event=win]')
try{
  await open()
  await page.screenshot({path:join(output,'entry.jpg'),quality:92})
  await page.getByText('Finale ansehen').click()
  await party.waitFor()
  await page.waitForFunction(()=>window.cheers.length>0)
  assert.deepEqual(await page.evaluate(()=>window.cheers),[[2.9,'running']])
  await page.waitForTimeout(425)
  assert.ok(await party.evaluate(c=>c.width>=390&&c.height>=844&&c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v)))
  await page.screenshot({path:join(output,'win.jpg'),quality:92})
  assert.match(await page.locator('.demo-margin').innerText(),/0,23/)
  // The animation should relinquish the high-resolution buffer and still
  // be able to launch again on demand, without a second canvas.
  await page.waitForFunction(()=>{
    const c=document.querySelector('canvas.sr-confetti')
    return c?.width===1&&c.height===1
  })
  await roar.click()
  await page.waitForFunction(()=>window.cheers.length===2)
  assert.equal(await party.count(),1)
  assert.ok(await party.evaluate(c=>c.width>=390&&c.height>=844))
  await sound.click()
  assert.equal(await sound.getAttribute('aria-pressed'),'false')
  await roar.click()
  await page.waitForTimeout(600)
  assert.equal(await page.evaluate(()=>window.cheers.length),2)
  await sound.click()
  await page.getByText('Zielsprint in Zeitlupe').click()
  await page.locator('[data-photo=true]').waitFor()
  await roar.waitFor()
  await page.waitForTimeout(500)
  assert.equal(await party.count(),0)
  assert.equal(await page.evaluate(()=>window.cheers.length),2)
  await page.emulateMedia({reducedMotion:'reduce'})
  await open()
  await page.getByText('Finale ansehen').click()
  await roar.waitFor()
  await page.waitForFunction(()=>window.cheers.length===1)
  assert.equal(await party.count(),0)
  await page.getByRole('button',{name:'Vorschau schließen'}).click()
  await page.waitForURL(/\/races/)
  assert.deepEqual(errors,[])
  console.log('PASS finale, rendered confetti, stereo buffer, replay, mute, no repeated crowd in slow motion, reduced motion and exit')
}finally{await browser.close()}
