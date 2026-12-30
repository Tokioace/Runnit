// Run against a local build with Chromium. No account or network is required.
import assert from 'node:assert/strict'
import { choices } from '../src/street/motion/settings.ts'
import { creatorOptions } from '../src/street/motion/creatorChoices.ts'
const source = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173')
assert.equal(source.hostname,'127.0.0.1')
assert.equal(source.protocol,'http:')
const {chromium} = await import(process.env.STREET_QA_PLAYWRIGHT ?? 'playwright')
const browser = await chromium.launch({
  executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']
})
try {
  const page = await browser.newPage({baseURL:source.origin,reducedMotion:'reduce',viewport:{width:390,height:844}})
  const errors = []
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>new URL(r.request().url()).origin===source.origin?r.continue():r.abort())
  await page.addInitScript(()=>{
    const contexts = new Set()
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function(type,...args) {
      const ctx = original.call(this,type,...args)
      if(type.startsWith('webgl')&&ctx)contexts.add(ctx)
      return ctx
    }
    const proto = WebGL2RenderingContext.prototype, read = proto.readPixels
    const frames = new Set()
    let frame = 0, requests = 0, blocking = 0
    function tick(){frame++;requestAnimationFrame(tick)}
    requestAnimationFrame(tick)
    proto.readPixels = function(...args) {
      requests++
      frames.add(frame)
      if(typeof args[6]!=='number')blocking++
      return read.apply(this,args)
    }
    window.metrics = ()=>({contexts:contexts.size,requests,frames:frames.size,blocking})
  })
  const click = name=>page.getByRole('button',{name,exact:true}).click()
  const capture = async (label,n)=>{
    await click(label)
    const rail = page.locator('.kit-samples')
    for(const toBottom of [false,true]){
      await rail.evaluate((el,end)=>{el.scrollTop=end?el.scrollHeight:0},toBottom)
      await page.waitForFunction(()=>{
        const el=document.querySelector('.kit-samples')
        return [...el.children].every(child=>child.offsetTop>=el.scrollTop+el.clientHeight||
          child.offsetTop+child.offsetHeight<=el.scrollTop||child.querySelector('img')?.src.startsWith('data:image/'))
      })
    }
    const photos=await rail.locator('img[src^="data:image/"]').evaluateAll(nodes=>nodes.map(el=>el.src))
    assert.equal(new Set(photos).size,n,label)
    return photos
  }
  await page.goto('/runner')
  await page.locator('.kit-spin').waitFor()
  await page.locator('canvas.kit-canvas[data-team="Zak"]:visible').waitFor()
  const articles=[['Oberteil',9],['Hose',8],['Schuhe',7]]
  const first=[]
  for(const [label,n] of articles)first.push(await capture(label,n))
  const before=await page.evaluate(()=>window.metrics())
  assert.equal(before.contexts,1)
  assert.equal(before.blocking,0)
  assert.equal(before.requests,24)
  assert.equal(before.frames,before.requests)
  await click('High-Top')
  // Every crop now shows the actual outfit. Only the shoe rail already
  // contains all seven variants of this exact combination.
  const highTop=[]
  for(const [label,n] of articles)highTop.push(await capture(label,n))
  assert.notDeepEqual(highTop[1],first[1],'The leg crop should show the new shoes')
  assert.deepEqual(highTop[2],first[2])
  const changed=await page.evaluate(()=>window.metrics())
  assert.equal(changed.contexts,1)
  assert.equal(changed.requests,before.requests+choices.top.length+choices.legs.length)
  assert.equal(changed.frames,changed.requests)
  assert.equal(changed.blocking,0)
  await click('Farben')
  await click('Orange')
  await click('Stofffarbe')
  await click('Smaragd')
  await page.evaluate(()=>{window.requestIdleCallback=undefined})
  for(const [i,[label,n]] of articles.entries()){
    const updated=await capture(label,n)
    assert.notDeepEqual(updated,highTop[i])
  }
  const after=await page.evaluate(()=>window.metrics())
  assert.equal(after.contexts,1)
  assert.equal(after.requests,changed.requests+24)
  assert.equal(after.frames,after.requests)
  assert.equal(after.blocking,0)
  // Accessory photos must follow the actual head, not a single stock model.
  await click('Frau')
  await page.locator('canvas.kit-canvas[data-team="Zoe"]:visible').waitFor()
  await click('Haare')
  await click('High Braids')
  await click('Haarfarbe')
  await click('Silber')
  const silver=await capture('Extras',choices.accessory.length)
  const snap=await page.evaluate(()=>window.metrics())
  await click('Headset')
  await click('Kreolen')
  assert.deepEqual(await capture('Extras',choices.accessory.length),silver)
  assert.deepEqual(await page.evaluate(()=>window.metrics()),snap)
  await click('Haare')
  await click('Haarfarbe')
  await click('Braun')
  const brown=await capture('Extras',choices.accessory.length)
  for(const [i,photo] of brown.entries())assert.notEqual(photo,silver[i])
  const accessories=await page.evaluate(()=>window.metrics())
  assert.equal(accessories.contexts,2)
  assert.equal(accessories.blocking,0)
  await page.evaluate(()=>{
    window.polls=0
    WebGL2RenderingContext.prototype.clientWaitSync=function(){
      window.polls++
      return this.TIMEOUT_EXPIRED
    }
  })
  await click('Gesicht')
  await page.waitForFunction(()=>window.polls>0)
  await page.waitForTimeout(1700)
  const stopped=await page.evaluate(()=>window.polls)
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(()=>window.polls),stopped)
  // A slow GPU must not show a different body while photos are pending.
  for(const [model,name] of [['Frau','Zoe'],['Mann','Zak']]){
    await click(model)
    await page.locator('canvas.kit-canvas[data-team="'+name+'"]:visible').waitFor()
    const options=field=>creatorOptions(choices.model.indexOf(model),field)
    for(const [tab,field,total] of [['Gesicht','face',options('face').length],['Körper','build',3],['Haare','hair',options('hair').length],
      ['Extras','accessory',choices.accessory.length],['Oberteil','top',9],['Hose','legs',8],['Schuhe','shoes',7]]){
      await page.getByRole('group',{name:'Kategorien'}).getByRole('button',{name:tab,exact:true}).click()
      const loaded=await page.locator('.kit-samples button').evaluateAll(async buttons=>{
        return Promise.all(buttons.map(async button=>{
          const image=button.querySelector('img')
          if(!image)return button.querySelector('.kit-index')?.textContent
          await image.decode()
          return image.getAttribute('src')
        }))
      })
      // A pending transfer shows a numbered choice. A cached photo of
      // this exact head may remain, but no packaged substitute may appear.
      assert.equal(loaded.length,total)
      assert.deepEqual(await page.locator('.kit-samples button').evaluateAll(nodes=>nodes.map(el=>el.getAttribute('aria-label'))),
        options(field).map(id=>choices[field][id]))
      for(const [index,item] of loaded.entries()){
        if(item?.startsWith('data:image/')&&field!=='build'&&field!=='face')continue
        assert.equal(item,String(index+1).padStart(2,'0'),model+' '+field)
      }
      if(process.env.STREET_QA_OUTPUT&&['face','build'].includes(field)){
        await page.screenshot({path:process.env.STREET_QA_OUTPUT+'/'+model+'-'+field+'.jpg',quality:94})
      }
    }
  }
  assert.deepEqual(errors,[])
  console.log('PASS 24 distinct items, all fitted accessories, palette, one GL context per model, deferred transfers, scrolling, cache and timer fallback')
} finally { await browser.close() }
