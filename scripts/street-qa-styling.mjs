// Browser run on loopback. Compare sets on one live runner without committing a new identity.
import assert from 'node:assert/strict'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},reducedMotion:'reduce',isMobile:true,hasTouch:true})
  const errors=[]
  page.setDefaultTimeout(7500)
  page.on('pageerror',err=>errors.push(err.message))
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  const tap=name=>page.getByRole('button',{name,exact:true}).tap()
  await page.goto('/runner')
  await page.locator('.kit-spin').waitFor()
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('runnit:street:v1:[null,"runner"]')||'null'))
  const button=name=>page.getByRole('button',{name,exact:true})
  const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  async function capture(name){
    await settle()
    assert.ok(await page.evaluate(()=>window.canvas===document.querySelector('.kit-preview canvas')))
    if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,name+'.jpg'),quality:95})
  }
  await page.evaluate(()=>{window.canvas=document.querySelector('.kit-preview canvas')})
  const open='Outfits anprobieren', random='Kleidung mischen'
  await tap(open)
  for(const [width,height] of [[390,844],[320,504],[568,320],[844,390],[375,667],[430,932]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(300)
    const blocked=await page.locator('.run-atelier button:visible').evaluateAll(nodes=>nodes.filter(node=>{
      const r=node.getBoundingClientRect()
      return r.bottom>innerHeight||r.top<0||r.width<43||r.height<43||!node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }).map(n=>n.getAttribute('aria-label')||n.textContent))
    assert.deepEqual(blocked,[],width+'x'+height+' '+blocked.join(','))
    await capture(width)
    for(const [name,frame] of [['Top','top'],['Hose','legs'],['Schuh','shoes'],['Ganz','body']]){
      await tap('Ansicht '+name)
      assert.equal(await page.locator('.kit-preview').getAttribute('data-frame'),frame)
      if(width===390||width===320||width===844)await capture(width+'-'+frame)
      if(frame!=='shoes')continue
      const title=page.locator('.kit-outfit small')
      const boot=await title.innerText()
      await tap('Nächstes Outfit')
      assert.notEqual(await title.innerText(),boot)
      await tap('Mein Look')
      assert.equal(await page.locator('.kit-preview').getAttribute('data-frame'),'shoes')
      await tap('Mein Look')
      await tap('Voriges Outfit')
      assert.equal(await title.innerText(),boot)
    }
    await tap('Coastline')
    await tap('Nächstes Outfit')
    assert.equal(await button('Polar Drift').getAttribute('aria-pressed'),'true')
  }
  await page.setViewportSize({width:390,height:844})
  // Inspect the outside panel and the return seam, then cancel
  // without changing the saved runner or adding an undo step.
  for(const name of ['Polar Drift','Sunset Club']){
    await tap(name)
    const canvas=page.locator('.kit-preview canvas')
    await canvas.press('Home')
    for(let i=1;i<=4;i++){
      await canvas.press('ArrowRight')
      if(i%2===0)await capture(name.replace(' ','-')+'-'+i)
    }
  }
  await tap('Runner um 45 Grad drehen')
  await tap(random)
  await tap('Ansicht Hose')
  await page.keyboard.press('Escape')
  assert.ok(await button('Änderung rückgängig machen').isDisabled())
  assert.ok(await button(open).evaluate(el=>el===document.activeElement))
  await tap('Meine Looks')
  await tap('Zufalls-Runner mit neuer Identität')
  await button('Runner übernehmen').waitFor()
  assert.equal(await page.locator('.kit-preview').getAttribute('data-frame'),'body')
  await tap('Anprobe abbrechen')
  await tap('Frau')
  await tap('Haare')
  await tap('Top Knot')
  await tap('Haarfarbe')
  await tap('Silber')
  await tap('Look speichern')
  const original=await read()
  assert.equal(original.tint,3)
  await tap('Petrol')
  await tap(open)
  await tap('Nächstes Outfit')
  await tap('Anprobe abbrechen')
  assert.equal(await button('Petrol').getAttribute('aria-pressed'),'true')
  assert.equal(await page.locator('.kit-preview').getAttribute('data-frame'),'portrait')
  await tap(open)
  for(const name of ['Polar Drift','Sunset Club','Neon Relay','Midnight Jam','Coastline']){
    await tap(name)
    await capture(name.replace(' ','-'))
  }
  await tap('Mein Look')
  assert.ok(await button('Set übernehmen').isDisabled())
  await capture('compare')
  await tap('Mein Look')
  const {x,y,width,height}=await button('Set übernehmen').boundingBox()
  await tap('Set übernehmen')
  await page.touchscreen.tap(x+width/2,y+height/2)
  assert.deepEqual(await read(),original)
  await tap('Änderung rückgängig machen')
  await tap('Look speichern')
  const previous={...original,tint:4}
  assert.deepEqual(await read(),previous)
  await tap(open)
  await tap(random)
  await tap('Neon Relay')
  await tap('Set übernehmen')
  assert.deepEqual(await read(),previous)
  await tap('Look speichern')
  const saved={...previous,top:6,legs:5,shoes:0,accessory:0,accent:0,fabric:2}
  assert.deepEqual(await read(),saved)
  await page.reload()
  await page.locator('.kit-spin').waitFor()
  assert.equal(await button('Speed Suit').getAttribute('aria-pressed'),'true')
  assert.deepEqual(errors,[])
  console.log('PASS 5 outfits, 6 sizes, same canvas, compare, identity, draft, escape, undo, save, reload')
}finally{await browser.close()}
