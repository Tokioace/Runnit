// Reproduce a final frame that was already dispatched when the camera unmounted.
import assert from 'node:assert/strict'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},hasTouch:true,
    isMobile:true,reducedMotion:'no-preference',serviceWorkers:'block'})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  await page.addInitScript(()=>{
    const request=window.requestAnimationFrame.bind(window)
    window.lastShot=new Set()
    window.requestAnimationFrame=callback=>{
      if(document.querySelector('.shot-2 .run-camera[data-fallback=false]'))window.lastShot.add(callback)
      return request(callback)
    }
  })
  await page.goto('/intro')
  await page.waitForFunction(()=>window.lastShot.size>0)
  await page.getByRole('button',{name:'Überspringen'}).tap()
  await page.locator('.sr-home').waitFor()
  const scheduled=await page.evaluate(()=>{
    let count=0
    const saved=window.requestAnimationFrame
    window.requestAnimationFrame=()=>++count
    try{
      for(const draw of window.lastShot)draw(performance.now()+2200)
    }finally{window.requestAnimationFrame=saved}
    return count
  })
  assert.equal(scheduled,0,'Retired camera must not schedule another paint')
  assert.deepEqual(errors,[])
  console.log('PASS late intro frame after skip')
}finally{await browser.close()}
