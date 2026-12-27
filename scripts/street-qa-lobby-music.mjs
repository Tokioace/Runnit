// Local Chromium. This deliberately simulates a denied play() before a tap.
// The download, recovery attempt and playback clock are real browser events.
import assert from 'node:assert/strict'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try{
  const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},hasTouch:true,
    isMobile:true,reducedMotion:'reduce',serviceWorkers:'block'})
  const music=[]
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin!==origin)return route.abort()
    if(url.pathname==='/street/murr-rush.mp3')music.push(url.pathname)
    return route.continue()
  })
  await page.addInitScript(()=>{
    window.attempts=[]
    const original=HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play=function(...args){
      if(this.src.endsWith('/street/murr-rush.mp3')){
        window.attempts.push(this)
        if(!navigator.userActivation.hasBeenActive)return Promise.reject(new DOMException('Gesture required','NotAllowedError'))
      }
      return original.apply(this,args)
    }
  })
  await page.goto('/city/')
  await page.waitForFunction(()=>window.attempts.length>0)
  await page.waitForLoadState('networkidle')
  const early=music.length
  await page.getByRole('button',{name:'60 Meter',exact:true}).tap()
  await page.waitForFunction(()=>window.attempts[0].currentTime>.08)
  assert.ok(await page.evaluate(()=>new Set(window.attempts).size===1&&window.attempts[0].loop))
  console.log('Lobby requests before touch:',early,'after touch:',music.length-early)
  assert.equal(early,0)
  assert.ok(music.length>0)
}finally{await browser.close()}
