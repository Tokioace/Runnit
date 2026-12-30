// Run locally with Chromium and a simulated tab suspension during WebGL readback.
import assert from 'node:assert/strict'
import { choices } from '../src/street/motion/settings.ts'
import { creatorOptions } from '../src/street/motion/creatorChoices.ts'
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
  // Reproduce a pending GPU transfer when iOS suspends animation frames.
  // Simulate the tab lifecycle and an overdue fence, not native iOS timing.
  await page.evaluate(()=>{
    const sync=WebGL2RenderingContext.prototype.clientWaitSync
    const now=performance.now.bind(performance)
    const hide=hidden=>{
      Object.defineProperty(document,'hidden',{value:hidden,configurable:true})
      document.dispatchEvent(new Event('visibilitychange'))
    }
    WebGL2RenderingContext.prototype.clientWaitSync=function(...args){
      if(!document.querySelector('.kit-samples[data-section=accessory]'))return sync.apply(this,args)
      if(!window.suspended){
        window.suspended=true
        hide(true)
        setTimeout(()=>{
          performance.now=()=>now()+2000
          hide(false)
          window.returned=true
        },50)
      }
      return window.returned?sync.apply(this,args):this.TIMEOUT_EXPIRED
    }
  })
  await tap('Frau')
  await tap('Gesicht')
  const faces=creatorOptions(1,'face')
  assert.equal(await page.locator('.kit-samples[data-section=face] button').count(),faces.length)
  for(const id of faces){
    const tile=page.getByRole('button',{name:choices.face[id],exact:true})
    await tile.scrollIntoViewIfNeeded()
    await tile.locator('img[src^="data:image/"]').waitFor()
  }
  await tap('Extras')
  await page.waitForFunction(()=>window.returned)
  const items=page.locator('.kit-samples[data-section=accessory] button')
  assert.equal(await items.count(),choices.accessory.length)
  try{
    // First prove that the interrupted tile recovered without a scroll.
    await items.first().locator('img[src^="data:image/"]').waitFor({timeout:8500})
    for(const index of choices.accessory.keys()){
      const item=items.nth(index)
      await item.scrollIntoViewIfNeeded()
      await item.locator('img[src^="data:image/"]').waitFor()
    }
    assert.equal(await items.locator('img[src^="data:image/"]').count(),choices.accessory.length)
  }finally{
    if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,'resume.jpg'),quality:95})
  }
  assert.deepEqual(errors,[])
  console.log('PASS',choices.accessory.length,'accessory previews after simulated background timeout')
}finally{await browser.close()}
