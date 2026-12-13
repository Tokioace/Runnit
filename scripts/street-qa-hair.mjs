// Render each look from the live Studio, preserving real face, hair and visor controls.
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
  for(const [model,cut] of [['Mann','Buzz Cut'],['Mann','Kurz'],['Mann','Locken'],['Mann','Undercut'],['Frau','Ponytail'],['Frau','High Braids'],['Frau','Top Knot']]){
    await tap(model)
    await tap('Haare')
    await tap(cut)
    await tap('Gesicht')
    await tap(model==='Frau'?'Oval':'Markant')
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
    if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,cut.replace(' ','-')+'.jpg'),quality:95})
    assert.equal(await page.locator('.kit-preview').getAttribute('data-uncovered'),'true')
    if(cut==='High Braids'||cut==='Undercut'){
      const model=page.locator('.kit-canvas')
      const still=await model.screenshot()
      const angles=[]
      for(let i=1;i<=8;i++){
        await model.press('ArrowRight')
        if(![2,4,6].includes(i))continue
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
        const frame=await model.screenshot(process.env.STREET_QA_OUTPUT?
          {path:join(process.env.STREET_QA_OUTPUT,cut.replace(' ','-')+'-'+i+'.png')}:undefined)
        assert.notDeepEqual(still,frame)
        assert.ok(!angles.some(prev=>frame.equals(prev)))
        angles.push(frame)
      }
    }
  }
  assert.deepEqual(errors,[])
  console.log('PASS seven live hair previews, two full rotations with three distinct views')
}finally{await browser.close()}
