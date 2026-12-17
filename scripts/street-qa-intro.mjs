// Local, isolated Street build only. Use Playwright's clock to inspect every
// cut even with a slow software GPU. This is not a device performance test.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const target = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173')
assert.equal(target.protocol,'http:')
assert.equal(target.hostname,'127.0.0.1')
assert.equal(target.href,target.origin+'/')
const { chromium } = await import(process.env.STREET_QA_PLAYWRIGHT ?? 'playwright')
const output=process.env.STREET_QA_OUTPUT ?? await mkdtemp(join(tmpdir(),'street-intro-'))
await mkdir(output,{recursive:true})
const browser=await chromium.launch({
  executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']
})
const errors=[]
async function open(width,height,mode){
  const page=await browser.newPage({
    viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,
    reducedMotion:mode==='reduce'?'reduce':'no-preference',serviceWorkers:'block'
  })
  page.on('pageerror',err=>errors.push(err.message))
  page.on('response',r=>{if(r.status()>=400&&r.url().includes('/street/'))errors.push(r.url())})
  await page.route('**/*',r=>new URL(r.request().url()).origin===target.origin?r.continue():r.abort())
  if(mode==='fallback')await page.addInitScript(()=>{
    const context=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(name,opts){
      return name==='webgl2'?null:context.call(this,name,opts)
    }
  })
  await page.clock.install({time:new Date('2026-01-01T10:00:00Z')})
  await page.clock.pauseAt(new Date('2026-01-01T10:00:01Z'))
  await page.goto(target.origin+'/intro')
  await page.locator('.run-film').waitFor()
  return page
}
async function capture(page,file,time){
  await page.evaluate(async ([file,time])=>{
    await document.fonts.ready
    await Promise.all([...document.images].map(img=>img.decode()))
    // Sample the browser animations at the same edit time, preserving stagger.
    const sample=time??({"shot-1":1130,"shot-2":1460,"launch":1700,"shot-4":420,"shot-5":1320,"shot-6":530,"salute-wide":704})[file]??1390
    for(const animation of document.getAnimations()){
      animation.pause()
      const end=animation.effect.getComputedTiming().endTime
      animation.currentTime=Math.min(end,sample)
    }
  },[file,time])
  await page.screenshot({path:join(output,file+'.png')})
}
async function advance(page,i,ms){
  await page.clock.fastForward(ms)
  await page.locator('.shot-'+i).waitFor()
}
try{
  const page=await open(390,844,'film')
  const music=page.getByRole('button',{name:'Hintergrundmusik'})
  const previous=await music.getAttribute('aria-pressed')
  await music.dispatchEvent('click')
  assert.notEqual(await music.getAttribute('aria-pressed'),previous)
  const durations=[2000,2000,2000,2000,1000,2000,1000,2000]
  for(let i=0;i<9;i++){
    if(i)await advance(page,i,durations[i-1])
    if(i===2){
      await capture(page,'shot-2')
      await advance(page,2,1700)
      durations[i]-=1700
      await capture(page,'launch')
      continue
    }
    if(i===3){
      assert.equal(await page.locator('.stride').count(),0)
      const canvas=page.locator('.run-camera canvas')
      assert(await canvas.evaluate(node=>!!node.getContext('webgl2')))
      await advance(page,3,830)
      durations[i]-=830
      await capture(page,'stride')
      await advance(page,3,480)
      durations[i]-=480
    }
    if(i===5||i===6){
      const offset=i===5?245:530
      await advance(page,i,offset)
      durations[i]-=offset
      assert.equal(await page.locator('.run-camera[data-fallback="false"] canvas').count(),1)
      if(i===5){
        await capture(page,'aerial',offset)
        // Inspect the perspective, dip, tearing tape and the arm release
        // separately before the illustrated victory takes over.
        let current=offset
        for(const [ms,label] of [[380,'crane'],[460,'turn'],[510,'descent'],[550,'drop'],[610,'approach'],[820,'dip'],[948,'ribbon'],[1010,'swing'],[1065,'release'],[1080,'handoff']]){
          await advance(page,i,ms-current)
          await capture(page,label,ms)
          assert.equal(await page.locator('.run-print').evaluate(el=>getComputedStyle(el).opacity),'0')
          current=ms
        }
        await advance(page,i,1320-current)
        durations[i]-=1320-offset
      }
    }
    await capture(page,'shot-'+i)
    if(i===6){
      const canvas=page.locator('.run-camera canvas')
      // A redundant Safari resize must not reset either drawing buffer
      // dimension. A rotation must resize together with a fresh draw.
      await canvas.evaluate(el=>{
        const pending=window.introProbe={writes:0,waiting:false}
        for(const field of ['width','height']){
          const prop=Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,field)
          Object.defineProperty(el,field,{get:()=>prop.get.call(el),set(n){
            pending.writes++
            pending.waiting=true
            prop.set.call(el,n)
          }})
        }
        const gl=el.getContext('webgl2')
        const draw=gl.drawElements.bind(gl)
        gl.drawElements=(...args)=>{draw(...args);pending.waiting=false}
        window.dispatchEvent(new Event('resize'))
      })
      await advance(page,6,56)
      assert.equal(await page.evaluate(()=>window.introProbe.writes),0)
      await page.setViewportSize({width:568,height:320})
      await page.evaluate(()=>window.dispatchEvent(new Event('resize')))
      await advance(page,6,118)
      assert.deepEqual(await canvas.evaluate(el=>[el.width,el.height,window.introProbe.waiting]),[568,320,false])
      await capture(page,'salute-wide')
      await page.setViewportSize({width:390,height:844})
      await page.evaluate(()=>window.dispatchEvent(new Event('resize')))
      await advance(page,6,82)
      durations[i]-=256
      assert.deepEqual(await canvas.evaluate(el=>[el.width,el.height,window.introProbe.waiting]),[390,844,false])
    }
    if(i===0)assert.equal(await page.locator('.run-sigil image').count(),2)
    if(i===7)assert.equal(await page.locator('canvas').count(),0)
  }
  await page.getByRole('button',{name:'Intro wiederholen'}).dispatchEvent('click')
  await page.locator('.shot-0').waitFor()
  await page.getByRole('button',{name:'Überspringen'}).dispatchEvent('click')
  await page.waitForURL(target.origin+'/')
  await page.close()
  const panorama=await open(844,390,'film')
  const edits=[0,2000,2000,2000,2000,1000,2000,1000,2000]
  for(const [i,duration] of edits.entries()){
    if(duration)await advance(panorama,i,duration)
    const aperture=await panorama.locator('.run-frame').boundingBox()
    assert.equal(aperture.width,844,'Side matte on shot '+i)
    assert.equal(aperture.height,390,'Top matte on shot '+i)
    if(i===1){
      await capture(panorama,'cast-wide')
      const tags=panorama.locator('.run-cast b')
      for(const tag of await tags.all()){
        const rect=await tag.boundingBox()
        assert.ok(rect.y>390*.60&&rect.y+rect.height<390)
      }
    }
    if(i===3||i===5){
      await advance(panorama,i,610)
      edits[i+1]-=610
      const size=await panorama.locator('.run-camera canvas').evaluate(el=>[el.width,el.height])
      assert.deepEqual(size,[844,390])
      await capture(panorama,i===3?'pursuit-wide':'line-wide',610)
      if(i===5){
        await advance(panorama,i,338)
        edits[i+1]-=338
        await capture(panorama,'ribbon-wide',948)
        await advance(panorama,i,210)
        edits[i+1]-=210
        await capture(panorama,'photo-wide',1158)
      }
    }
  }
  await panorama.close()
  const fallback=await open(375,667,'fallback')
  for(let i=1;i<=3;i++)await advance(fallback,i,2000)
  assert.equal(await fallback.locator('.stride').count(),0)
  assert.equal(await fallback.locator('.run-camera[data-fallback=true] canvas:visible').count(),0)
  await advance(fallback,3,600)
  await capture(fallback,'fallback')
  await advance(fallback,4,1400)
  await advance(fallback,5,1000)
  assert(await fallback.locator('.run-tape').isVisible())
  await advance(fallback,6,2000)
  assert.equal(await fallback.locator('.run-tape').isVisible(),false)
  await fallback.emulateMedia({reducedMotion:'reduce'})
  await fallback.locator('.shot-8').waitFor()
  assert.equal(await fallback.locator('canvas').count(),0)
  await fallback.close()
  for(const [w,h] of [[320,504],[320,568],[375,667],[440,956],[568,320],[640,560],[720,600],[844,390],[1024,1024],[1366,760]]){
    const small=await open(w,h,'reduce')
    await small.locator('.shot-8').waitFor()
    const cta=small.getByRole('button',{name:/Start your run/i})
    const {x,y,width,height}=await cta.boundingBox()
    assert(x>=0&&y>=0&&x+width<=w&&y+height<=h&&height>=44)
    assert.equal(await small.locator('canvas').count(),0)
    await capture(small,'static-'+w+'x'+h)
    const problems=await small.evaluate(()=>{
      const issues=[]
      const rect=el=>el.getBoundingClientRect()
      const brand=rect(document.querySelector('.run-logo'))
      const start=rect(document.querySelector('.run-start'))
      if(brand.x<0||brand.right>innerWidth||brand.y<0||brand.bottom>start.y)issues.push('logo')
      for(const el of document.querySelectorAll('.run-start,.run-shortcuts a,.run-music')){
        const box=rect(el)
        if(box.x<0||box.right>innerWidth||box.bottom>innerHeight||box.height<44||
            !el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)))issues.push(el.textContent+' hit area')
        if(el.matches('.run-music'))continue
        const caption=Array.from(el.childNodes).find(n=>n.nodeType===3&&n.textContent.trim())
        const range=document.createRange()
        range.selectNodeContents(caption)
        if(range.getClientRects().length!==1)issues.push(el.textContent+' wrapped')
        if(el.matches('a')&&box.y<start.bottom)issues.push('targets overlap')
      }
      return issues
    })
    assert.deepEqual(problems,[],w+'x'+h+' '+problems.join(', '))
    await cta.dispatchEvent('click')
    await small.waitForURL(target.origin+'/')
    await small.close()
  }
  assert.deepEqual(errors,[])
  console.log('PASS nine cuts, monogram, music, replay, skip, WebGL, finish tape, scenic fallback, reduced motion and CTA',output)
}finally{
  await browser.close()
}
