// RCB2 keeps the same athlete buffers when the player changes dyes or cuts.
// Isolate live uploads from the catalogue's offscreen framebuffer.
import assert from 'node:assert/strict'
import { choices } from '../src/street/motion/settings.ts'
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
    window.atlas=[]
    const proto=WebGL2RenderingContext.prototype
    for(const method of ['texImage2D','texSubImage2D']){
      const original=proto[method]
      proto[method]=function(...args){
        if(this.canvas.matches('.kit-canvas')&&args[0]===this.TEXTURE_2D&&!this.getParameter(this.FRAMEBUFFER_BINDING)){
          const source=args.at(-1),sub=method==='texSubImage2D'
          window.atlas.push([method,sub?args[2]:0,sub?args[3]:0,source?.width,source?.height])
        }
        return original.apply(this,args)
      }
    }
    for(const method of ['bufferData','bufferSubData']){
      const original=proto[method]
      proto[method]=function(target,...args){
        if(this.canvas.matches('.kit-canvas')&&(target===this.ARRAY_BUFFER||target===this.ELEMENT_ARRAY_BUFFER)&&!this.getParameter(this.FRAMEBUFFER_BINDING)){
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
    const art=await page.evaluate(()=>JSON.parse(localStorage.getItem('runnit:street:v1:'+JSON.stringify([null,'runnerArt']))))
    assert.equal(art?.rig,'rcb2')
    assert.equal(art.look.model,1)
    return art
  }
  const take=async name=>{
    await settle()
    await page.screenshot({path:join(output,name+'.jpg'),quality:94})
  }
  const canvas=page.locator('.kit-canvas[data-team=Zoe]')
  const uniform=name=>canvas.evaluate((el,name)=>{
    const gl=el.getContext('webgl2')
    const program=gl.getParameter(gl.CURRENT_PROGRAM)
    const location=gl.getUniformLocation(program,name)
    if(!location||gl.getVertexAttrib(0,gl.VERTEX_ATTRIB_ARRAY_STRIDE)!==14)throw Error('Missing RCB2 '+name)
    return Array.from(gl.getUniform(program,location))
  },name)
  const read=()=>page.evaluate(()=>window.uploads.splice(0))
  const atlas=()=>page.evaluate(()=>window.atlas.splice(0))
  await page.goto('/runner')
  await page.locator('.kit-spin').waitFor()
  await choose('Frau')
  await canvas.waitFor()
  await settle()
  assert.ok((await read()).length>=2)
  const data={}
  let last=await capture()
  for(const [section,sub,color,field,value] of [
    ['Farben',null,'Lime','accent',0],['Farben',null,'Pink','accent',3],
    ['Farben','Stofffarbe','Bordeaux','fabric',4],
    ['Farben','Stofffarbe','Eisweiß','fabric',1],
    ['Haare','Haarfarbe','Silber','tint',3],['Gesicht','Hautton','Tiefbraun','skin',5]
  ]){
    await choose(section)
    if(sub)await choose(sub)
    await settle()
    await read()
    await atlas()
    await choose(color)
    await take(color)
    data[color]=await read()
    assert.deepEqual(await atlas(),[],color+' must not repaint an atlas')
    const dye=await uniform((field==='tint'?'hair':field)+'Color')
    const rgb=dye.map(channel=>Math.round(channel*255))
    assert.deepEqual(rgb,choices[field][value].slice(1).match(/../g).map(v=>parseInt(v,16)),color+' shader colour')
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
  await canvas.waitFor()
  await page.locator('.kit-spin').waitFor()
  await settle()
  const restored=await capture()
  for(const frame of ['body','head','portrait']){
    assert.ok(last[frame].startsWith('data:image/'))
    assert.ok(last[frame]===afterShelf[frame],frame+' palette after sampling')
    assert.ok(last[frame]===restored[frame],frame+' palette after full reload')
  }
  await choose('Oberteil')
  await page.locator('.kit-samples img[src^="data:"]').first().waitFor()
  await read()
  await choose('Singlet')
  await settle()
  assert.deepEqual(await read(),[],'a clothing change must reuse the athlete buffers')
  assert.deepEqual(await uniform('outfit'),[1,last.look.legs,last.look.shoes,1])
  const changed=await capture()
  assert.equal(changed.look.top,1)
  assert.notEqual(changed.body,restored.body,'Singlet and Team Shirt must render differently')
  console.log('Live geometry bytes by colour',JSON.stringify(data))
  assert.deepEqual(errors,[])
  assert.equal(Object.values(data).flat().length,0,'colour changes must reuse live geometry')
  console.log('PASS 6 RCB2 palette uniforms, apparel change, catalogue isolation and restored portraits')
}finally{await browser.close()}
