// Face inspection must never remove the accessory from a saved outfit or portrait.
import assert from 'node:assert/strict'
import {choices} from '../src/street/motion/settings.ts'
import {creatorOptions} from '../src/street/motion/creatorChoices.ts'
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
  page.setDefaultTimeout(7500)
  const button=name=>page.getByRole('button',{name,exact:true})
  const click=name=>button(name).click()
  const toggle=button('Brille in der Vorschau')
  const preview=page.locator('.kit-preview')
  const save=async()=>{
    await click('Look speichern')
    await page.getByText('Auf diesem Gerät gespeichert.',{exact:true}).waitFor()
    const pair=await page.evaluate(()=>['runner','runnerArt'].map(field=>
      JSON.parse(localStorage.getItem('runnit:street:v1:'+JSON.stringify([null,field])))))
    assert.equal(pair[1]?.rig,'rcb2')
    return pair
  }
  const shot=async label=>{
    await page.evaluate(()=>document.fonts.ready)
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
    await page.screenshot({path:join(output,label+'.jpg'),quality:93})
  }
  for(const [width,height,model,extra,accessory] of [
    [320,504,'Mann','Visier',0],[390,844,'Frau','Visier',0],
    [375,667,'Frau','Pulse Shades',5],[430,932,'Mann','Pulse Shades',5],
    [393,852,'Mann','Sprint Shield',6],[440,956,'Frau','Alpine',7]
  ]){
    await page.setViewportSize({width,height})
    await page.goto('/runner')
    await page.locator('.kit-spin').waitFor()
    await click(model)
    const team=model==='Frau'?'Zoe':'Zak'
    const canvas=preview.locator('.kit-canvas[data-team="'+team+'"]')
    await canvas.waitFor()
    await click('Extras')
    await click(extra)
    await click('Gesicht')
    await click(model==='Frau'?(width===390?'Diamant':'Oval'):'Markant')
    await canvas.waitFor()
    assert.equal(await toggle.getAttribute('aria-pressed'),'false')
    assert.equal(await preview.getAttribute('data-uncovered'),'true')
    await shot('face-'+width)
    await click('Hautton')
    await click('Tiefbraun')
    const bounds=await toggle.boundingBox()
    const portrait=await page.locator('.kit-canvas').boundingBox()
    assert.ok(bounds.y>=portrait.y+.71*portrait.height,'the jaw needs space above the visor control')
    assert.ok(bounds.height>=43&&bounds.y+bounds.height<=(await page.locator('.kit-selector').boundingBox()).y)
    await shot('tone-'+width)
    const [look,art]=await save()
    assert.equal(look.accessory,accessory)
    assert.equal(look.skin,5)
    assert.deepEqual(look,art.look)
    await toggle.click()
    assert.equal(await toggle.getAttribute('aria-pressed'),'true')
    assert.equal(await preview.getAttribute('data-uncovered'),null)
    await shot('glasses-'+width)
    const [again,withGlasses]=await save()
    assert.deepEqual(again,look)
    for(const frame of ['head','body','portrait']){
      assert.ok(art[frame]?.startsWith('data:image/'))
      assert.ok(art[frame]===withGlasses[frame],frame+' must include the same eyewear')
    }
    await toggle.click()
    await click('Ganzkörperansicht')
    assert.equal(await toggle.count(),0)
    assert.equal(await preview.getAttribute('data-uncovered'),null)
    await click('Extras')
    await click('Ohne')
    await click('Gesicht')
    assert.equal(await toggle.count(),0)
    await page.evaluate(()=>localStorage.clear())
  }
  await page.reload()
  await page.locator('.kit-spin').waitFor()
  await click('Frau')
  await click('Gesicht')
  await preview.locator('.kit-canvas[data-team=Zoe]').waitFor()
  await page.locator('.kit-canvas').evaluate(el=>el.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
  const failed=preview.locator('.kit-render-status[data-failed]')
  await failed.waitFor()
  assert.equal(await preview.locator('svg,canvas:visible').count(),0)
  await shot('fallback')
  await toggle.click()
  assert.equal(await toggle.getAttribute('aria-pressed'),'true')
  assert.equal(await preview.getAttribute('data-uncovered'),null)
  assert.ok(await failed.isVisible())
  await click('3D erneut laden')
  await preview.locator('.kit-canvas[data-team=Zoe]').waitFor()
  assert.equal(await failed.count(),0)
  assert.equal(await toggle.getAttribute('aria-pressed'),'true')
  await shot('restored-with-glasses')
  assert.deepEqual(errors,[])
  console.log('PASS 6 sizes, two models and four eyewear choices, saved poses, focus and context loss')
  if(process.env.STREET_QA_JAW==='1'){
    await page.setViewportSize({width:390,height:844})
    // Keep the same light, haircut and camera for each comparison.
    // Wait for the rail before capture to avoid mixing neutral fallbacks.
    for(const model of ['Frau','Mann']){
      await page.goto('/runner')
      await page.locator('.kit-spin').waitFor()
      await click(model)
      await preview.locator('.kit-canvas[data-team="'+(model==='Frau'?'Zoe':'Zak')+'"]').waitFor()
      await click('Extras')
      await click('Visier')
      await click('Gesicht')
      await page.waitForFunction(()=>[...document.querySelectorAll('.kit-samples img')].filter(
        img=>img.complete&&img.src.startsWith('data:image/')).length>=3)
      const canvas=page.locator('.kit-canvas')
      for(const index of creatorOptions(choices.model.indexOf(model),'face')){
        const face=choices.face[index]
        await click(face)
        await shot(model+'-'+face)
        await toggle.click()
        await shot(model+'-'+face+'-visor')
        await canvas.press('ArrowRight')
        await shot(model+'-'+face+'-side')
        await canvas.press('ArrowLeft')
        await toggle.click()
      }
    }
    assert.deepEqual(errors,[])
    console.log('PASS face gallery, visor and profile for both models')
  }
}finally{await browser.close()}
