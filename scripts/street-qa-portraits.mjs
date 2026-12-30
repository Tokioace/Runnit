// Verify all personalised Creator portraits on a disposable local device.
import assert from 'node:assert/strict'
import {choices} from '../src/street/motion/settings.ts'
import {creatorOptions} from '../src/street/motion/creatorChoices.ts'

const source = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173')
assert.equal(source.hostname, '127.0.0.1')
assert.equal(source.protocol, 'http:')
const { chromium } = await import(process.env.STREET_QA_PLAYWRIGHT ?? 'playwright')
const browser = await chromium.launch({
  executablePath: process.env.STREET_QA_BROWSER, args: ['--enable-unsafe-swiftshader']
})
try {
  const page = await browser.newPage({baseURL:source.origin,reducedMotion:'reduce',viewport:{width:390,height:844}})
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', r => new URL(r.request().url()).origin === source.origin ? r.continue() : r.abort())
  const button = name => page.getByRole('button',{name,exact:true})
  const choose = name => button(name).click()
  const samples = async () => {
    const images = page.locator('.kit-face img[src^="data:image/"]')
    const rail=page.locator('.kit-samples[data-section="face"]')
    const model=await page.locator('.kit-models [aria-pressed=true]').textContent()
    const names=creatorOptions(choices.model.indexOf(model),'face').map(id=>choices.face[id])
    assert.deepEqual(await rail.locator('button').evaluateAll(nodes=>nodes.map(el=>el.getAttribute('aria-label'))),names)
    // Idle transfers only run for visible buttons. Reveal each choice in
    // order, then restore the selected runner for the sizing checks.
    for(const name of names){
      const sample=rail.getByRole('button',{name,exact:true})
      await sample.scrollIntoViewIfNeeded()
      await sample.locator('img[src^="data:image/"]').waitFor()
    }
    await rail.locator('[aria-pressed=true]').scrollIntoViewIfNeeded()
    const sources = await images.evaluateAll(nodes => nodes.map(n => n.src))
    assert.equal(new Set(sources).size,names.length)
    return sources
  }
  await page.goto('/runner')
  await page.locator('.kit-spin').waitFor()
  await choose('Gesicht')
  const original = await samples()
  await choose('Frau')
  const changed = await samples()
  assert.notDeepEqual(original,changed)
  await choose('Rund')
  assert.deepEqual(changed, await samples())
  await choose('Hautton')
  await choose('Tiefbraun')
  await page.locator('.kit-tabs').getByRole('button',{name:'Gesicht',exact:true}).click()
  assert.notDeepEqual(changed, await samples())
  for(const [width,height] of [[320,568],[375,667],[375,812],[390,844],[393,852],[402,874],[414,896],[430,932],[440,956]]) {
    await page.setViewportSize({width,height})
    const accessible = await button('Rund').evaluate(el=>{
      const r=el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
    })
    assert.ok(accessible,'Face samples blocked at '+width+'×'+height)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
  }
  await choose('Extras')
  assert.equal(await button('Visier').getAttribute('aria-pressed'),'true')
  await choose('Look speichern')
  await page.getByText('Auf diesem Gerät gespeichert.',{exact:true}).waitFor()
  await page.reload()
  await choose('Gesicht')
  await samples()
  assert.equal(await button('Rund').getAttribute('aria-pressed'),'true')
  assert.deepEqual(errors,[])
  console.log('PASS distinct local faces, model, skin, equipment, nine viewports, save and reload')
} finally { await browser.close() }
