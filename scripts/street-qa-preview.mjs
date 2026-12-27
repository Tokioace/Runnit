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
const page=await browser.newPage({baseURL:origin,viewport:{width:375,height:524},isMobile:true,hasTouch:true})
await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort())
const errors=[],requests=[]
let loads=0
page.on('pageerror',err=>errors.push(err.message))
page.on('request',req=>{
  if(req.isNavigationRequest())loads++
  if(req.url().endsWith('/api/street'))requests.push(req.postDataJSON().action)
})
await page.addInitScript(()=>{
  window.reads=0
  window.kitUploads=0
  const gl=WebGL2RenderingContext.prototype
  const upload=gl.bufferData
  gl.bufferData=function(...args){
    if(this.canvas.closest('.demo-pacer') && args[0]===this.ELEMENT_ARRAY_BUFFER && args[1] instanceof Uint32Array)window.kitUploads++
    return upload.apply(this,args)
  }
  for(const key of ['getCurrentPosition','watchPosition'])navigator.geolocation[key]=()=>{window.reads++}
})
const btn=name=>page.getByRole('button',{name,exact:true})
const shot=async label=>page.screenshot({path:join(output,label+'.jpg'),quality:92})
async function checkLandscape(phase){
  const initial=page.viewportSize()
  const frozen=await page.locator('.runnit-ghost-timer').allTextContents()
  for(const [width,height] of [[568,320],[667,375],[844,390]]){
    await page.setViewportSize({width,height})
    if(phase==='stadium'||phase==='photo')await page.waitForSelector('canvas[data-live][width="640"]')
    const problems=await page.locator('.sr-preview').evaluate(root=>{
      const blocked=[...root.querySelectorAll('button,input')].filter(el=>{
        const {x,y,right,bottom,width,height}=el.getBoundingClientRect()
        return width<44||height<44||x<0||y<0||right>innerWidth||bottom>innerHeight||
          !el.contains(document.elementFromPoint(x+width/2,y+height/2))
      }).map(el=>el.getAttribute('aria-label')||el.textContent)
      const canvas=root.querySelector('.demo-pacer canvas')
      if(canvas){
        const {width,height,right}=canvas.getBoundingClientRect()
        if(height<100||width<55||right>innerWidth*.5)blocked.push('camera')
      }
      if(root.scrollHeight>innerHeight+1||root.scrollWidth>innerWidth+1)blocked.push('overflow '+root.scrollWidth+'×'+root.scrollHeight)
      return blocked
    })
    if(width===568)await shot(phase+'-wide')
    assert.deepEqual(problems,[],phase+' '+width+' '+JSON.stringify(problems))
  }
  await page.setViewportSize(initial)
  if(phase==='stadium'||phase==='photo')await page.waitForSelector('canvas[data-live][width="480"]')
  assert.deepEqual(await page.locator('.runnit-ghost-timer').allTextContents(),frozen)
}
async function checkWordmark(mode){
  await page.evaluate(()=>document.fonts.ready)
  for(const [width,height] of [[320,504],[360,580],[361,580],[375,667],[440,956],[744,1133],[844,390],[390,844]]){
    await page.setViewportSize({width,height})
    const layout=await page.locator('.sr-preview').evaluate(preview=>{
      const range=document.createRange()
      range.selectNodeContents(preview.querySelector('.sr-wordmark span'))
      const text=range.getBoundingClientRect()
      const label=preview.querySelector('.demo-label').getBoundingClientRect()
      const sound=preview.querySelector('.demo-sound').getBoundingClientRect()
      return {oneLine:range.getClientRects().length===1,clear:text.bottom+3<=label.top,
        fits:text.left>=0 && text.right<sound.left}
    })
    assert.deepEqual(layout,{oneLine:true,clear:true,fits:true},mode+' logo at '+width+'×'+height)
  }
}
try {
  await page.goto('/races')
  await page.getByRole('link',{name:'Rennvorschau ohne GPS'}).waitFor()
  await page.evaluate(()=>document.fonts.ready)
  const dock=()=>page.locator('.aero-base').boundingBox()
  const anchor=await dock()
  assert.equal(anchor.y+anchor.height,524)
  await page.evaluate(()=>window.scrollTo(0,40))
  const y=await page.evaluate(()=>scrollY)
  assert.ok(y>0,'Need a scrollable viewport for this test')
  for(const name of ['50 m','100 m','Ghost','Solo','60 m']){
    await btn(name).tap()
    await page.waitForTimeout(140)
    assert.equal(await btn(name).getAttribute('aria-pressed'),'true')
    assert.deepEqual(await dock(),anchor)
    assert.equal(await page.evaluate(()=>scrollY),y,name+' caused a scroll jump')
  }
  assert.equal(loads,1)
  await page.setViewportSize({width:390,height:844})
  const apiCount=requests.length
  await page.getByRole('link',{name:'Rennvorschau ohne GPS'}).click()
  await page.locator('[data-sprint=countdown]').waitFor()
  await btn('Pause').click()
  await checkWordmark('sprint')
  const digit=page.locator('.demo-count .race-arcade-number')
  const frozen=await digit.innerText()
  for(const [width,height] of [[320,504],[375,615],[390,844]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(100)
    assert.equal(await digit.innerText(),frozen)
    assert.ok(await digit.evaluate(el=>{
      const r=el.getBoundingClientRect()
      const root=el.closest('.sr-preview')
      return getComputedStyle(el).opacity==='1' && r.top>root.querySelector('.demo-label').getBoundingClientRect().bottom &&
        r.bottom<root.querySelector('footer').getBoundingClientRect().top && document.documentElement.scrollWidth===innerWidth
    }), 'readable paused digit at '+width)
    await shot(width===390?'countdown':'countdown-'+width)
  }
  await page.emulateMedia({reducedMotion:'reduce'})
  assert.equal(await digit.evaluate(el=>el.getAnimations().length),0)
  assert.equal(await digit.innerText(),frozen)
  await page.emulateMedia({reducedMotion:'no-preference'})
  await checkLandscape('countdown')
  // Hold the preview clock across the first running frame. Software WebGL
  // can otherwise finish the entire 8 s race during Playwright's hit test.
  await page.clock.install()
  await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now()+1000)))
  await btn('Fortsetzen').click()
  await page.locator('[data-sprint=countdown][data-paused=false]').waitFor()
  await page.clock.fastForward(3200)
  await page.locator('[data-sprint=running]').waitFor()
  await btn('Pause').click()
  await page.locator('[data-sprint=running][data-paused=true]').waitFor()
  await page.clock.resume()
  const readout=page.locator('.runnit-ghost-timer')
  const paused=await readout.innerText()
  const ghost=page.locator('.demo-pacer>canvas')
  await page.waitForSelector('.demo-pacer>canvas[data-live]')
  assert.equal(await ghost.getAttribute('data-live'),'true')
  assert.match(await page.locator('.demo-splits').innerText(),/km\/h/)
  const split=await page.locator('.demo-splits').innerText()
  const uploads=()=>ghost.evaluate(node=>{
    const gl=node.getContext('webgl2')
    if(gl.getError()!==gl.NO_ERROR)throw new Error('WebGL error in stadium')
    return window.kitUploads
  })
  const atStart=await uploads()
  assert.ok(atStart>0)
  await shot('chase')
  await checkLandscape('stadium')
  await btn('3D-Kamera').click()
  await page.waitForSelector('.demo-pacer[data-stadium=false] canvas[data-live]')
  await shot('run')
  await checkLandscape('track')
  assert.equal(paused,await readout.innerText())
  await btn('3D-Kamera').click()
  await page.waitForSelector('.demo-pacer[data-stadium=true] canvas[data-live]')
  await page.waitForTimeout(200)
  assert.equal(paused,await readout.innerText())
  assert.equal(split,await page.locator('.demo-splits').innerText())
  assert.equal(await uploads(),atStart,'camera switches and rotation should reuse the kit')
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.waitForSelector('.demo-pacer canvas:not([data-live])')
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.waitForSelector('.demo-pacer canvas[data-live]')
  assert.equal(await uploads(),atStart+1)
  await ghost.evaluate(node=>{
    window.recovery=node.getContext('webgl2').getExtension('WEBGL_lose_context')
    window.recovery.loseContext()
  })
  await page.waitForSelector('.demo-pacer canvas:not([data-live])')
  assert.equal(paused,await readout.innerText())
  await page.evaluate(()=>window.recovery.restoreContext())
  await page.waitForSelector('.demo-pacer canvas[data-live]')
  assert.equal(await uploads(),atStart+2)
  assert.equal(paused,await readout.innerText())
  assert.equal(split,await page.locator('.demo-splits').innerText())
  await btn('Fortsetzen').click()
  const stop=await btn('Pause').boundingBox()
  await page.mouse.move(stop.x+stop.width/2,stop.y+stop.height/2)
  await page.mouse.down()
  await btn('Nochmal ansehen').waitFor()
  await page.mouse.up()
  await page.waitForTimeout(1000)
  assert.equal(await page.locator('.sr-preview').getAttribute('data-sprint'),'finished',
    'releasing a held pause after finishing must not start a replay')
  const original=page.viewportSize()
  for(const [width,height] of [[320,504],[320,568],[568,320],[390,844]]){
    await page.setViewportSize({width,height})
    const result=page.locator('.sr-preview[data-sprint=finished]')
    assert.equal(await result.locator('.demo-finish-portrait').count(),0)
    assert.ok(await result.evaluate(async el=>{
      const shot=new Image()
      shot.src='/street/finish.webp'
      await shot.decode()
      const cheer=el.querySelector('.sr-roar')
      const box=cheer.getBoundingClientRect()
      return getComputedStyle(el).backgroundImage.includes(shot.src)&&
        cheer.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
    }),'Original victory artwork and cheer action at '+width+'×'+height)
    await shot('victory-'+width+'-'+height)
  }
  await page.setViewportSize(original)
  await shot('finish')
  await checkLandscape('finish')
  assert.deepEqual(await page.locator('.demo-board strong').allInnerTexts(),['8,09 s','8,32 s'])
  // Keep the 1.5 s finish clip from expiring while WebGL reacquires its
  // canvas. Only the test controls time, the UI still receives a real tap.
  await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now()+1000)))
  await btn('Zielsprint in Zeitlupe').click()
  await page.locator('[data-photo=true]').waitFor()
  await btn('Pause').click()
  await page.locator('[data-photo=true][data-paused=true]').waitFor()
  await page.clock.resume()
  const jog=page.getByRole('slider',{name:'Zeitlupe spulen'})
  await jog.focus()
  await jog.press('End')
  assert.match(await readout.innerText(),/8,090/)
  assert.equal(await jog.getAttribute('aria-valuetext'),'8,090 Sekunden')
  const meters=page.locator('.demo-splits>div').first()
  const percentage=page.getByRole('progressbar',{name:'Vorschau'})
  assert.match(await meters.innerText(),/60 m/)
  assert.equal(await percentage.getAttribute('aria-valuenow'),'100')
  await jog.press('ArrowLeft')
  assert.match(await readout.innerText(),/8,089/)
  assert.match(await meters.innerText(),/59 m/)
  assert.equal(await percentage.getAttribute('aria-valuenow'),'99')
  await jog.press('End')
  await shot('photo')
  await checkLandscape('photo')
  await jog.press('Home')
  assert.match(await readout.innerText(),/6,59/)
  await page.setViewportSize({width:568,height:320})
  const rail=page.locator('.runnit-ghost-progress')
  await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now()+1000)))
  const box=await rail.boundingBox()
  await btn('Fortsetzen').click()
  assert.deepEqual(await rail.boundingBox(),box)
  await page.clock.fastForward(240)
  // Home is the minimum. Wait until the clock actually advances a frame
  // before requesting a one-millisecond rewind, even on a slow GPU.
  await page.waitForFunction(()=>{
    const rail=document.querySelector('.demo-jog input')
    return rail && rail.valueAsNumber>Number(rail.min)
  })
  await jog.press('ArrowLeft')
  await btn('Fortsetzen').waitFor()
  await btn('Fortsetzen').click()
  await page.clock.fastForward(6500)
  await page.clock.resume()
  await page.setViewportSize({width:390,height:844})
  await btn('Nochmal ansehen').click()
  await page.locator('[data-sprint=countdown]').waitFor()
  await btn('Vorschau schließen').click()
  await page.waitForURL(/\/races\?/)
  assert.equal(new URL(page.url()).searchParams.get('distance'),'60')
  assert.deepEqual(requests.slice(apiCount),[])
  assert.equal(await page.evaluate(()=>window.reads),0)

  // The dialog is nested in route preparation and inherits its typography.
  const practiceId='local-'+crypto.randomUUID()
  await page.evaluate(practiceId=>sessionStorage.setItem('runnit:practice:v1:guest',JSON.stringify([{
    id:practiceId,name:'QA Loop',points:[[9.4274,48.948],[9.4294,48.948],[9.4294,48.9497]],
    meters:339,history:[],public:0,owner:'guest',
  }])),practiceId)
  await page.goto('/routes?run='+practiceId)
  await btn('Rennvorschau ohne GPS').click()
  await btn('Pause').click()
  await checkWordmark('course')
  await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now()+1000)))
  await btn('Fortsetzen').click()
  await page.clock.fastForward(13500)
  await page.locator('.demo-dialog .demo-finish').waitFor()
  assert.equal(await page.locator('.demo-dialog [data-view]').count(),0)
  await shot('course-finish')
  await page.clock.resume()
  await btn('Vorschau schließen').click()
  assert.equal(await page.evaluate(()=>window.reads),0)
  assert.deepEqual(errors,[])
  console.log('PASS stable scroll and dock, no reload, preview, pause, replay, exit, no location reads or backend requests')
}finally{await browser.close()}
