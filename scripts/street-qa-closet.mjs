// Local WebGL test. Capture a real wardrobe and count GPU submissions
// while an opaque modal is open. No account or external network needed.
import assert from 'node:assert/strict'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
  const errors=[]
  page.setDefaultTimeout(30000)
  page.on('pageerror',err=>errors.push(err.message))
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  const tap=name=>page.getByRole('button',{name,exact:true}).tap()
  await page.addInitScript(()=>{
    window.count=0
    const draw=WebGL2RenderingContext.prototype.drawElements
    WebGL2RenderingContext.prototype.drawElements=function(...args){
      if(this.canvas.classList?.contains('kit-canvas'))window.count++
      return draw.apply(this,args)
    }
  })
  await page.goto('/runner')
  await page.locator('.kit-spin').waitFor()
  const capture=async name=>{
    await page.waitForTimeout(300)
    if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,name+'.jpg'),quality:95})
  }
  const count=()=>page.evaluate(()=>window.count)
  await page.waitForFunction(()=>window.count>0)
  await tap('Meine Looks')
  await tap('Look 1 ablegen')
  await tap('Looks schließen')
  await tap('Frau')
  await tap('Court Jersey')
  await tap('Meine Looks')
  await tap('Look 2 ablegen')
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.waitForTimeout(600)
  const before=await count()
  await page.waitForTimeout(1000)
  const delta=(await count())-before
  console.log('Draws in 1s behind locker',delta)
  await page.emulateMedia({reducedMotion:'reduce'})
  for(const [width,height] of [[390,844],[320,504],[568,320],[844,390]]){
    await page.setViewportSize({width,height})
    await capture(width)
    const fit=await page.locator('.kit-looks').evaluate(el=>{
      const controls=[...el.querySelectorAll('button')]
      return el.scrollHeight===el.clientHeight&&el.scrollWidth===el.clientWidth&&controls.every(node=>{
        const r=node.getBoundingClientRect()
        return r.width>=43&&r.height>=43&&node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      })
    })
    assert.ok(fit,'Wardrobe should fit '+width+'×'+height)
  }
  await tap('Look 1 entfernen')
  await capture('confirm')
  await tap('Nein')
  assert.equal(await page.locator('.kit-stage img').count(),2)
  await tap('Look 2 entfernen')
  await tap('Ja')
  assert.equal(await page.locator('.kit-stage img').count(),1)
  await page.keyboard.press('Escape')
  const last=await count()
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.waitForFunction(n=>window.count>n+3,last)
  await page.emulateMedia({reducedMotion:'reduce'})
  await tap('Meine Looks')
  await tap('Look 1 anprobieren')
  assert.equal(await page.getByRole('button',{name:'Mann',exact:true}).getAttribute('aria-pressed'),'true')
  // The randomizer removes the dialog from the tree before the native
  // close event. The set view must still respond to camera changes.
  await tap('Meine Looks')
  await tap('Zufalls-Runner mit neuer Identität')
  await page.waitForTimeout(300)
  const prior=await count()
  await tap('Ansicht Schuh')
  await page.waitForTimeout(600)
  assert.ok(await count()>prior,'Frozen camera after wardrobe randomizer')
  assert.deepEqual(errors,[])
  assert.equal(delta,0)
}finally{await browser.close()}
