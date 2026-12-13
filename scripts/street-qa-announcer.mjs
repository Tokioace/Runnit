import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const origin = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'preview-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'})
page.setDefaultTimeout(15000)
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
await page.addInitScript(()=>{
  window.lines=[]
  const start=AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start=function(...args){
    if(args.length===3&&this.buffer.duration>12&&this.buffer.duration<13){
      const [at,offset,duration]=args
      const samples=this.buffer.getChannelData(0)
      const rate=this.buffer.sampleRate
      const active=samples.subarray(offset*rate,(offset+duration)*rate).some(v=>Math.abs(v)>.15)
      const item={offset,at,duration,active,state:this.context.state,stopped:false}
      window.lines.push(item)
      const stop=this.stop.bind(this)
      this.stop=(...args)=>{item.stopped=true;return stop(...args)}
    }
    return start.apply(this,args)
  }
})
async function lines(count){
  await page.waitForFunction(count=>window.lines.length>=count,count)
  const result=await page.evaluate(()=>window.lines)
  assert.ok(result.every(v=>v.active&&v.state==='running'))
  console.log(result.map(v=>[v.offset,v.at.toFixed(3),v.stopped]))
  return result
}
const btn=name=>page.getByRole('button',{name,exact:true})
const start=async()=>{
  await page.goto('/demo?distance=60&view=stadium&start=1')
  await btn('Rennen starten').waitFor()
  await page.waitForTimeout(380)
  await btn('Rennen starten').click()
}
try{
  await start()
  const plan=await lines(4)
  assert.deepEqual(plan.map(v=>v.offset),[1.4432,2.6426,3.4322,4.1135])
  for(const i of [2,3])assert.ok(Math.abs(plan[i].at-plan[i-1].at-1)<.001)
  await btn('Pause').click()
  await page.waitForFunction(()=>window.lines.every(v=>v.stopped))
  await btn('Stadionton').click()
  await btn('Fortsetzen').click()
  await page.waitForTimeout(3400)
  assert.equal((await lines(4)).length,4)
  await start()
  await btn('Jubel wiederholen').waitFor({timeout:24000})
  const win=await lines(5)
  assert.equal(win[4].offset,5.1477)
  await page.goto('/intro')
  await page.locator('.run-frame').waitFor()
  await page.mouse.click(180,390)
  assert.equal((await lines(1))[0].offset,.04)
  await page.goto('/settings')
  await page.getByText('Soundcheck').click()
  await btn('Maybe next time!').click()
  assert.equal((await lines(1))[0].offset,6.9856)
  await page.screenshot({path:join(output,'soundcheck.jpg'),quality:92,fullPage:true})
  const voice=page.getByRole('checkbox',{name:/Arcade-Stimme/})
  await voice.uncheck()
  await page.waitForFunction(()=>window.lines[0].stopped)
  await page.reload()
  await voice.waitFor()
  assert.equal(await voice.isChecked(),false)
  await voice.check()
  await page.getByRole('link',{name:'Rennen',exact:true}).click()
  assert.equal((await lines(1))[0].offset,1.4432)
  assert.deepEqual(errors,[])
  console.log('PASS synchronized countdown, pause, mute, win, title, settings, replay and menu')
} catch(error){
  console.log(await page.evaluate(()=>[location.pathname,window.lines,document.body.innerText.slice(0,200)]))
  throw error
}finally{await browser.close()}
