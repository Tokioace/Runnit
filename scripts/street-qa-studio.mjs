// Locally exercise both renderer paths, reprojection, storage and context loss.
import assert from 'node:assert/strict'
import { mkdtemp, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const url = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173')
assert.equal(url.hostname, '127.0.0.1')
assert.equal(url.protocol, 'http:')
const { chromium } = await import(process.env.STREET_QA_PLAYWRIGHT ?? 'playwright')
const output = process.env.STREET_QA_OUTPUT ?? await mkdtemp(join(tmpdir(), 'street-studio-'))
await mkdir(output,{recursive:true})
const browser = await chromium.launch({executablePath: process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({baseURL:url.origin,reducedMotion:'reduce',viewport:{width:390,height:844}})
  const errors=[]
  page.on('pageerror', err=>errors.push(err.message))
  await page.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort())
  const canvas=page.locator('.kit-canvas')
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  const capture=async name=>{
    await page.evaluate(()=>document.fonts.ready)
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
    return page.screenshot({path:join(output,name+'.png')})
  }
  await page.goto('/runner')
  await canvas.waitFor()
  await page.locator('.kit-piece img').first().waitFor()
  const a=await capture('front')
  await click('Frau')
  assert.notDeepEqual(a,await capture('female'))
  await click('Haare')
  await capture('braids')
  await click('Mann')
  await click('Oberteil')
  await canvas.focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  assert.notDeepEqual(a,await capture('side'))
  await click('Runner um 45 Grad drehen')
  await click('Runner um 45 Grad drehen')
  await canvas.focus()
  await page.keyboard.press('Home')
  for(let i=0;i<4;i++)await page.keyboard.press('ArrowRight')
  await capture('back')
  await click('Haare')
  await capture('portrait')
  await click('Schuhe')
  await click('High-Top')
  await capture('trainers')
  await click('Oberteil')
  await click('Team Shirt')
  await click('Look speichern')
  await page.getByText('Auf diesem Gerät gespeichert.',{exact:true}).waitFor()
  await page.goto('/profile')
  await page.locator('svg[data-view="body"] image[href^="data:image"]').first().waitFor()
  await capture('profile')
  await page.goto('/runner')
  await canvas.waitFor()
  await canvas.evaluate(el=>el.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
  await page.getByText('2D',{exact:true}).waitFor()
  await click('Singlet')
  await capture('context-loss')
  await page.addInitScript(()=>{
    const before=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type==='webgl2'?null:before.call(this,type,...args)
    }
  })
  await page.reload()
  await page.getByText('2D',{exact:true}).waitFor()
  await click('Singlet')
  await click('Look speichern')
  await page.getByText('Auf diesem Gerät gespeichert.',{exact:true}).waitFor()
  await page.goto('/profile')
  assert.equal(await page.locator('svg[data-view="body"] image[href^="data:image"]').count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS 3D viewport, controls, outfit selection, profile cache, context loss and no-WebGL fallback',output)
}finally{await browser.close()}
