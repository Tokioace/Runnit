// Run locally with Chromium and a simulated tab suspension during WebGL readback.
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
  await page.waitForFunction(()=>document.querySelectorAll('.kit-samples img[src^="data:image/"]').length===3)
  await tap('Extras')
  await page.waitForFunction(()=>window.returned)
  const pending=page.locator('.kit-samples img[src^="data:image/"]')
  await page.waitForFunction(()=>document.querySelectorAll('.kit-samples img[src^="data:image/"]').length===6,null,{timeout:8500})
    .finally(async()=>{
      if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,'resume.jpg'),quality:95})
    })
  assert.equal(await pending.count(),6)
  assert.deepEqual(errors,[])
  console.log('PASS six accessory previews after simulated background timeout')
}finally{await browser.close()}
