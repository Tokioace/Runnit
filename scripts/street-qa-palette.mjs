// Monitor only the live WebGL layer. The thumbnail catalogue owns an offscreen
// framebuffer and must still be free to create its own product meshes.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'studio-palette-'))
await mkdir(output,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({baseURL:origin,reducedMotion:'reduce',viewport:{width:390,height:844},serviceWorkers:'block'})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  await page.addInitScript(()=>{
    window.uploads=[]
    const proto=WebGL2RenderingContext.prototype
    for(const method of ['bufferData','bufferSubData']){
      const original=proto[method]
      proto[method]=function(target,...args){
        if((target===this.ARRAY_BUFFER||target===this.ELEMENT_ARRAY_BUFFER)&&!this.getParameter(this.FRAMEBUFFER_BINDING)){
          const data=args[method==='bufferData'?0:1]
          window.uploads.push(data.byteLength??data)
        }
        return original.call(this,target,...args)
      }
    }
  })
  const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  const choose=name=>page.getByRole('button',{name,exact:true}).click()
  const capture=async()=>{
    await choose('Look speichern')
    await page.getByText('Auf diesem Gerät gespeichert.',{exact:true}).waitFor()
    return page.evaluate(()=>JSON.parse(localStorage.getItem('runnit:street:v1:'+JSON.stringify([null,'runnerArt']))))
  }
  const take=async name=>{
    await settle()
    await page.screenshot({path:join(output,name+'.jpg'),quality:94})
  }
  const read=()=>page.evaluate(()=>window.uploads.splice(0))
  await page.goto('/runner')
  await page.locator('.kit-spin').waitFor()
  await choose('Frau')
  await settle()
  assert.ok((await read()).length>=2)
  const data={}
  let last=await capture()
  for(const [section,sub,color,field,value] of [
    ['Farben',null,'Lime','accent',0],['Farben',null,'Pink','accent',3],
    ['Farben','Stofffarbe','Eisweiß','fabric',1],['Haare','Haarfarbe','Silber','tint',3],
    ['Gesicht','Hautton','Tiefbraun','skin',5]
  ]){
    await choose(section)
    if(sub)await choose(sub)
    await settle()
    await read()
    await choose(color)
    await take(color)
    data[color]=await read()
    const art=await capture()
    assert.equal(art.look[field],value)
    assert.notEqual(art.body,last.body,color+' must change the rendered figure')
    last=art
  }
  await choose('Oberteil')
  await page.locator('.kit-samples img[src^="data:"]').first().waitFor()
  await take('catalogue')
  const afterShelf=await capture()
  await page.reload()
  await page.locator('.kit-spin').waitFor()
  await settle()
  const restored=await capture()
  for(const frame of ['body','head','portrait']){
    assert.ok(last[frame].startsWith('data:image/'))
    assert.ok(last[frame]===afterShelf[frame],frame+' palette after sampling')
    assert.ok(last[frame]===restored[frame],frame+' palette after full reload')
  }
  await read()
  await choose('Singlet')
  await settle()
  assert.ok((await read()).length>=2,'a structural change must upload new buffers')
  console.log('Live geometry bytes by colour',JSON.stringify(data))
  assert.deepEqual(errors,[])
  assert.equal(Object.values(data).flat().length,0,'colour changes must reuse live geometry')
  console.log('PASS 5 palette changes, apparel change, catalogue isolation and restored portraits')
}finally{await browser.close()}
