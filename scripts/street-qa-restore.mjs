// Synthetic WebGL interruption while the runner is turned away from the default camera.
import assert from 'node:assert/strict'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
  const errors=[]
  page.setDefaultTimeout(30000)
  page.on('pageerror',err=>errors.push(err.message))
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  const tap=name=>page.getByRole('button',{name,exact:true}).tap()
  await page.addInitScript(()=>{
    // A same-size canvas assignment resets the drawing buffer too.
    window.resizes=[]
    for(const axis of ['width','height']){
      const prototype=HTMLCanvasElement.prototype
      const prop=Object.getOwnPropertyDescriptor(prototype,axis)
      Object.defineProperty(prototype,axis,{...prop,set(value){
        if(this.classList.contains('kit-canvas'))resizes.push([axis,this[axis],value])
        prop.set.call(this,value)
      }})
    }
    const names=new WeakMap()
    const proto=WebGL2RenderingContext.prototype
    const location=proto.getUniformLocation,set=proto.uniform3f
    proto.getUniformLocation=function(program,key){
      const uniform=location.apply(this,arguments)
      if(uniform)names.set(uniform,key)
      return uniform
    }
    proto.uniform3f=function(uniform,yaw){
      if(names.get(uniform)==='camera'&&this.canvas.classList?.contains('kit-canvas')&&!this.getParameter(this.FRAMEBUFFER_BINDING))window.angle=yaw
      return set.apply(this,arguments)
    }
    window.count=0
    const draw=WebGL2RenderingContext.prototype.drawElements
    WebGL2RenderingContext.prototype.drawElements=function(...args){
      if(this.canvas.classList?.contains('kit-canvas')&&!this.getParameter(this.FRAMEBUFFER_BINDING)){
        if(args[2]!==this.UNSIGNED_INT)throw Error('Expected full RCB2 index buffer')
        window.count++
      }
      return draw.apply(this,args)
    }
  })
  await page.goto('/runner')
  await page.locator('.kit-spin').waitFor()
  const capture=async name=>{
    await page.waitForTimeout(300)
    if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,name+'.jpg'),quality:95})
  }

  await tap('Frau')
  // Clothing edits and recovery must stay on the same RCB2 athlete.
  const zoe=page.locator('.kit-canvas[data-team=Zoe]')
  await zoe.waitFor()
  await tap('Oberteil')
  await tap('Track Jacket')
  await zoe.waitFor()
  const spin=page.locator('.kit-spin')
  await spin.tap()
  await spin.tap()
  await page.waitForFunction(()=>window.angle>.9)
  const angle=await page.evaluate(()=>window.angle)
  await capture('rotated')
  async function lose(){
    await zoe.evaluate(canvas=>{
      window.extension=canvas.getContext('webgl2').getExtension('WEBGL_lose_context')
      window.angle=null
      window.count=0
      window.extension.loseContext()
    })
    await page.locator('.kit-preview .kit-render-status[data-failed]').waitFor()
    assert.equal(await page.locator('.kit-preview svg,.kit-preview canvas:visible').count(),0)
  }
  async function recover(){
    await page.evaluate(()=>window.extension.restoreContext())
    await spin.waitFor()
    assert.equal(await page.locator('.kit-render-status').count(),0)
    await zoe.waitFor()
    await page.waitForFunction(()=>window.angle!=null&&window.count>0)
  }
  await lose()
  await capture('fallback')
  await recover()
  await capture('restored')
  const restored=await page.evaluate(()=>window.angle)
  console.log('Camera before and after context loss',angle,restored)
  assert.ok(Math.abs(angle-restored)<.01)
  await spin.tap()
  await page.waitForFunction(a=>window.angle>a+.7,angle)
  // A new choice while graphics are unavailable takes precedence.
  await lose()
  await tap('Schuhe')
  await tap('Air Glide')
  await recover()
  await page.waitForFunction(()=>Math.cos(window.angle+1.48)>.99995)
  assert.equal(await page.getByRole('button',{name:'Air Glide',exact:true}).getAttribute('aria-pressed'),'true')
  await capture('shoe')
  const writes=await page.evaluate(()=>resizes)
  console.log('Canvas size assignments before rotation',writes.length,'redundant',writes.filter(([,a,b])=>a===b).length)
  await page.setViewportSize({width:568,height:320})
  const fitted=()=>page.waitForFunction(()=>{
    const canvas=document.querySelector('.kit-canvas')
    return Math.abs(canvas.width/canvas.height-canvas.clientWidth/canvas.clientHeight)<.01
  })
  await fitted()
  await capture('landscape')
  await page.setViewportSize({width:390,height:844})
  await fitted()
  await capture('portrait')
  const all=await page.evaluate(()=>resizes)
  assert.ok(all.length>writes.length,'real rotation must still resize the canvas')
  assert.deepEqual(all.filter(([,a,b])=>a===b),[],'avoid resetting an unchanged drawing buffer')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
