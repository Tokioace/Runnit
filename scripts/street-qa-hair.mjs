// Render each look from the live Studio, preserving real face, hair and visor controls.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {choices} from '../src/street/motion/settings.ts'
import {creatorOptions} from '../src/street/motion/creatorChoices.ts'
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
  const cuts=choices.model.flatMap((model,id)=>creatorOptions(id,'hair').map(index=>[model,choices.hair[index]]))
  for(const [model,cut] of cuts){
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
  // Inspect the actual shelf photos. A correctly recoloured live canvas
  // can still leave the neutral catalogue or a stale cached colour on the rail.
  await tap('Frau')
  await tap('Haare')
  await tap('High Braids')
  async function hairStrip(tint,label){
    await tap('Haarfarbe')
    await tap(tint)
    await tap('Frisur')
    const rail=page.locator('.kit-samples[data-section="hair"]')
    const photos=rail.locator('button[aria-label="High Braids"] img, button[aria-label="Top Knot"] img')
    // Wait for each visible photo before comparing the two colours.
    await rail.locator('button[aria-label="Top Knot"]').scrollIntoViewIfNeeded()
    await page.waitForFunction(()=>{
      const rail=document.querySelector('.kit-samples[data-section="hair"]')
      return Array.from(rail.children).every(child=>{
        const img=child.querySelector('img')
        const y=child.offsetTop-rail.scrollTop
        return y>=rail.clientHeight||y+child.offsetHeight<=0||
          (img?.complete&&img.naturalWidth&&img.src.startsWith('data:image/'))
      })
    },null,{timeout:12000})
    const results=await photos.evaluateAll(async images=>Promise.all(images.map(async img=>{
      await img.decode()
      const canvas=document.createElement('canvas')
      canvas.width=img.naturalWidth
      canvas.height=img.naturalHeight
      const ctx=canvas.getContext('2d')
      ctx.drawImage(img,0,0)
      const {data}=ctx.getImageData(0,0,canvas.width,Math.floor(canvas.height*.48))
      let light=0,count=0
      for(let p=0;p<data.length;p+=4)if(data[p+3]>200){
        light+=(data[p]+2*data[p+1]+data[p+2])/4
        count++
      }
      return {live:img.src.startsWith('data:image/'),light:light/count}
    })))
    if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,'hair-strip-'+label+'.jpg'),quality:95})
    await rail.evaluate(node=>{node.scrollTop=0})
    const names=creatorOptions(1,'hair').map(id=>choices.hair[id])
    assert.deepEqual(await rail.locator('button').evaluateAll(nodes=>nodes.map(el=>el.getAttribute('aria-label'))),names)
    for(const name of names){
      const sample=rail.getByRole('button',{name,exact:true})
      await sample.scrollIntoViewIfNeeded()
      await sample.locator('img[src^="data:image/"]').waitFor()
    }
    await rail.evaluate(node=>{node.scrollTop=0})
    assert.equal(new Set(await rail.locator('img').evaluateAll(nodes=>nodes.map(img=>img.src))).size,names.length)
    if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,'hair-top-'+label+'.jpg'),quality:95})
    return results
  }
  const brown=await hairStrip('Braun','brown')
  const silver=await hairStrip('Silber','silver')
  for(const [i,name] of ['High Braids','Top Knot'].entries()){
    assert.ok(brown[i]?.live&&silver[i]?.live,name+' must use live shelf renders')
    assert.ok(silver[i].light>brown[i].light+8,name+' must brighten when changing brown hair to silver')
  }
  assert.deepEqual(errors,[])
  console.log('PASS',cuts.length,'live hair previews, two full rotations and brown-to-silver hair shelf pixels')
}finally{await browser.close()}
