// Rotate a real WebGL studio. A locator tap would scroll covered actions into
// view, so check the dock and hit-test before tapping viewport coordinates.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'studio-rotation-'))
await mkdir(output,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const errors=[]
try{
  for(const path of ['/runner','/city/runner'])for(const [width,height] of [[844,390],[667,375],[568,320]]){
    const label=(path==='/runner'?'guest':'city')+'-'+width+'x'+height
    const portrait={width:height,height:width}
    const page=await browser.newPage({baseURL:origin,viewport:portrait,isMobile:true,hasTouch:true,
      reducedMotion:'reduce',serviceWorkers:'block'})
    page.setDefaultTimeout(7500)
    page.on('pageerror',err=>errors.push(label+' '+err.message))
    await page.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(url.origin!==origin)return r.abort()
      if(!url.pathname.startsWith('/api/'))return r.continue()
      if(url.pathname==='/api/street'&&r.request().postDataJSON().action==='session')return r.fulfill({json:null})
      errors.push(label+' unexpected API call')
      return r.abort()
    })
    const button=name=>page.getByRole('button',{name,exact:true})
    const toggle='Brille in der Vorschau',next='Nächste Variante',save='Look speichern'
    const settle=async()=>{
      await page.evaluate(()=>document.fonts.ready)
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
      assert.ok(await page.locator('.kit-canvas').evaluate(canvas=>{
        const gl=canvas.getContext('webgl2')
        return !!gl&&!gl.isContextLost()&&getComputedStyle(canvas).visibility==='visible'
      }),'WebGL2 preview required')
    }
    const target=async name=>{
      const hit=await button(name).evaluate(el=>{
        const r=el.getBoundingClientRect(),dock=document.querySelector('.aero-base').getBoundingClientRect()
        const x=r.left+r.width/2,y=r.top+r.height/2
        return {x,y,top:r.top,bottom:r.bottom,dock:dock.top,
          clear:r.width>=43&&r.height>=43&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=dock.top&&
            [r.top+5,y,r.bottom-5].every(py=>el.contains(document.elementFromPoint(x,py)))}
      })
      assert.ok(hit.clear,name+' covered or too small '+JSON.stringify(hit))
      return hit
    }
    const tap=async name=>{
      const {x,y}=await target(name)
      await page.touchscreen.tap(x,y)
    }
    const selected=async name=>assert.equal(await button(name).getAttribute('aria-pressed'),'true',name)
    const uncovered=async()=>assert.equal(await page.locator('.kit-preview').getAttribute('data-uncovered'),'true')
    try{
      await page.goto(path)
      await page.locator('.kit-spin').waitFor()
      await tap('Körper')
      await settle()
      await page.setViewportSize({width,height})
      await settle()
      await page.screenshot({path:join(output,'full-'+label+'.jpg'),quality:90})
      await target('Oberteil')
      const count=await page.locator('.kit-tabs span').boundingBox()
      assert.ok(count.y>0&&count.y+count.height<=(await button(next).boundingBox()).y,'missing item count')
      await target(save)
      await page.setViewportSize(portrait)
      await settle()
      await tap('Gesicht')
      await tap(next)
      await selected('Schmal')
      await page.setViewportSize({width,height})
      await settle()
      await page.screenshot({path:join(output,'rotation-'+label+'.jpg'),quality:90})
      await selected('Schmal')
      await uncovered()
      await target(save)
      await target('Schmal')
      await target('Mann')
      await target('Frau')
      await target('Runner um 45 Grad drehen')
      await tap(next)
      await selected('Kantig')
      await tap(toggle)
      await selected(toggle)
      await tap(toggle)
      await uncovered()
      await tap(save)
      await page.getByText(path==='/runner'?'Auf diesem Gerät gespeichert.':'Für diese Demo übernommen.',{exact:true}).waitFor()
      assert.equal(await page.evaluate(()=>window.scrollY),0)
      await page.setViewportSize(portrait)
      await settle()
      await selected('Kantig')
      await uncovered()
      await target(save)
    }catch(err){errors.push(label+' '+err.message)}
    finally{await page.close()}
  }
  assert.deepEqual(errors,[])
  console.log('PASS Studio portrait → landscape → portrait, WebGL, face, preview and save on guest and city')
}finally{await browser.close()}
