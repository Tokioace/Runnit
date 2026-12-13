// Mobile viewport heights including the space left by browser controls.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const url=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(url.hostname,'127.0.0.1')
assert.equal(url.protocol,'http:')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'tour-'))
await mkdir(output,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try{
  const page=await browser.newPage({baseURL:url.origin,isMobile:true,hasTouch:true,viewport:{width:390,height:844},reducedMotion:'reduce'})
  const errors=[]
  page.setDefaultTimeout(7500)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort())
  const dialog=page.getByRole('dialog',{name:'Tutorial'})
  const tap=name=>dialog.getByRole('button',{name,exact:true}).tap()
  const issues=[]
  await page.goto('/coach')
  for(const name of ['Zak','Zoe']){
    await tap(name)
    if(name==='Zoe')await tap('Stimme an')
    for(const [width,height] of [[390,615],[390,844],[375,667],[320,504],[430,932],[568,320],[640,360],[667,375],[844,390],[390,633]]){
      await page.setViewportSize({width,height})
      await page.evaluate(async()=>{
        await document.fonts.ready
        await Promise.all(Array.from(document.querySelectorAll('.run-coach img'),el=>el.decode()))
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
      })
      const issue=await dialog.evaluate(el=>{
        const r=el.getBoundingClientRect()
        const text=el.querySelector('section>div[tabindex]')
        const missing=[...el.querySelectorAll('button')].filter(btn=>{
          const b=btn.getBoundingClientRect()
          return b.width<43.9||b.height<43.9||!btn.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2))
        }).map(btn=>btn.ariaLabel||btn.textContent)
        return [r.left,r.top,innerWidth-r.right,innerHeight-r.bottom,text.scrollHeight-text.clientHeight,text.scrollWidth-text.clientWidth,missing.length]
      })
      if(issue.some(x=>Math.abs(x)>1)||issue.at(-1))issues.push({name,width,height,issue})
      await page.screenshot({path:join(output,name+'-'+height+'.jpg'),quality:92})
    }
  }
  assert.deepEqual(issues,[])
  assert.deepEqual(errors,[])
}finally{await browser.close()}
