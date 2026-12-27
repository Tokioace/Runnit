// Run against a local Street preview. All choices stay in a disposable guest profile.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const url = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173')
assert.equal(url.hostname, '127.0.0.1')
assert.equal(url.protocol, 'http:')
const { chromium } = await import(process.env.STREET_QA_PLAYWRIGHT ?? 'playwright')
const output = process.env.STREET_QA_OUTPUT ?? await mkdtemp(join(tmpdir(), 'street-creator-'))
await mkdir(output,{recursive:true})
const browser = await chromium.launch({executablePath: process.env.STREET_QA_BROWSER})
const errors = []
try {
  const page = await browser.newPage({baseURL:url.origin, reducedMotion:'reduce'})
  page.setDefaultTimeout(30000)
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', r => new URL(r.request().url()).origin === url.origin ? r.continue() : r.abort())
  const button = name => page.getByRole('button',{name,exact:true})
  const choose = name => button(name).click()
  const selected = async name => assert.equal(await button(name).getAttribute('aria-pressed'),'true',name)
  for(const [width,height] of [[320,504],[320,559],[320,568],[375,667],[390,844],[440,956]]){
    await page.setViewportSize({width,height})
    await page.goto('/runner')
    await button('Singlet').waitFor()
    await page.evaluate(()=>document.fonts.ready)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
    assert.ok(await button('Look speichern').evaluate(button=>{
      const r=button.getBoundingClientRect()
      return button.contains(document.elementFromPoint(r.left+r.width/2,r.bottom-3))
    }),'save must be clear of the dock on '+width)
    await page.screenshot({path:join(output,'creator-'+width+'x'+height+'.png')})
    await choose('Haare')
    await choose('Locken')
    await choose('Haarfarbe')
    await choose('Blond')
    await page.screenshot({path:join(output,'hair-'+width+'x'+height+'.png')})
    await choose('Oberteil')
    await choose('Singlet')
    await choose('Änderung rückgängig machen')
    await selected('Track Jacket')
  }
  await choose('Frau')
  await selected('Frau')
  await choose('Court Jersey')
  await choose('Mann')
  await selected('Court Jersey')
  await choose('Frau')
  await choose('Haare')
  await choose('High Braids')
  await choose('Hose')
  await choose('Race Split')
  await choose('Schuhe')
  await choose('Skyline')
  await choose('Extras')
  await choose('Kreolen')
  await choose('Ganzkörperansicht')
  await page.screenshot({path:join(output,'female.png')})
  await choose('Haare')
  await choose('Locken')
  for(const [tab,variant] of [
    ['Gesicht','Schmal'], ['Hautton','Kupfer'], ['Körper','Schlank'], ['Oberteil','Team Shirt'],
    ['Hose','Jogger'], ['Schuhe','High-Top'], ['Extras','Headset'], ['Farben','Orange'], ['Stofffarbe','Eisweiß']
  ]){
    await choose(tab)
    await choose(variant)
    await selected(variant)
  }
  await choose('Look speichern')
  await page.getByText('Auf diesem Gerät gespeichert.',{exact:true}).waitFor()
  await page.reload()
  await selected('Team Shirt')
  await selected('Frau')
  await page.screenshot({path:join(output,'custom.png')})
  await choose('Haare')
  await selected('Locken')
  await choose('Haarfarbe')
  await selected('Blond')
  await choose('Schuhe')
  await selected('High-Top')
  await page.setViewportSize({width:320,height:568})
  await page.evaluate(()=>document.documentElement.style.fontSize='23px')
  await choose('Farben')
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320)
  assert.deepEqual(errors,[])
  console.log('PASS Creator at six portrait sizes, 12 options, undo, reload and enlarged text.',output)
} finally { await browser.close() }
