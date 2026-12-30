import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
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
  window.crowds=0
  const start=AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start=function(...args){
    if(this.buffer?.numberOfChannels===2&&this.buffer.duration===2.9&&this.context.state==='running')window.crowds++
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
  // A local race toggle must not silence an unrelated preview in the same tab.
  const account=await page.request.post('/api/street',{headers:{'X-Runner':'guest'},
    data:{action:'register',data:{name:'Voice'+randomUUID().slice(0,7),password:randomUUID()}}})
  assert.equal(account.status(),200)
  await page.addInitScript(id=>localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done'),(await account.json()).id)
  await page.goto('/ghost-run?mode=solo&distance=50')
  await page.getByRole('button',{name:/Start- und Zielton: An/i}).click()
  await page.getByRole('button',{name:/Start- und Zielton: Aus/i}).waitFor()
  await page.evaluate(()=>{window.fromMutedSprint=true;window.lines=[];window.crowds=0})
  await page.getByRole('link',{name:'Rennvorschau ohne GPS'}).click()
  // The outgoing sprint releases its mute during layout cleanup. Inspect
  // the first interactive control, then verify every actual cue below.
  await page.getByRole('button',{name:'Stadionton',exact:true,disabled:false}).waitFor({timeout:2000})
  assert.equal(await btn('Stadionton').getAttribute('aria-pressed'),'true')
  assert.equal(await page.evaluate(()=>window.fromMutedSprint),true)
  await btn('Jubel wiederholen').waitFor({timeout:24000})
  await page.waitForFunction(()=>window.crowds>0&&window.lines.length>=4,null,{timeout:3500})
  const preview=await page.evaluate(()=>({calls:window.lines.filter(v=>v.active&&v.state==='running').map(v=>v.offset),crowds:window.crowds}))
  assert.deepEqual(preview.calls,[2.6426,3.4322,4.1135,5.1477])
  assert.ok(preview.crowds>0)
  await page.goBack()
  await page.getByRole('button',{name:/Start- und Zielton: Aus/i}).waitFor()
  await page.context().clearCookies()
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

  // Follow the actual preview buses. Volume changes must affect every
  // scheduled word and the crowd, including nodes with future start times.
  await page.addInitScript(()=>{
    window.previews=[]
    const connect=AudioBufferSourceNode.prototype.connect
    AudioBufferSourceNode.prototype.connect=function(destination,...args){
      const duration=Math.round((this.buffer?.duration||0)*1000)
      if(duration===2840 || (duration>12000 && duration<13000)){
        const row={gain:destination.gain,stopped:false}
        window.previews.push(row)
        const stop=this.stop.bind(this)
        this.stop=(...params)=>{row.stopped=true;return stop(...params)}
      }
      return connect.call(this,destination,...args)
    }
  })
  await page.goto('/settings')
  await page.getByText('Soundcheck').click()
  const volume=page.getByRole('slider',{name:'Rennsignale'})
  let count=0
  for(const [label,n,level] of [['Ready, Set, Go!',3,1],['Fankurve',1,.64]]){
    await volume.fill('100')
    await btn(label).click()
    count+=n
    await page.waitForFunction(count=>window.previews.length===count,count)
    await volume.fill('25')
    await page.waitForFunction(({n,level})=>window.previews.slice(-n).every(
      v=>!v.stopped&&Math.abs(v.gain.value-.25*level)<.002),{n,level},{timeout:1300})
    await volume.fill('0')
    assert.ok(await page.evaluate(()=>window.previews.every(v=>v.stopped)))
    await volume.fill('100')
    await page.waitForTimeout(100)
    assert.equal(await page.evaluate(()=>window.previews.length),count)
  }
  assert.deepEqual(errors,[])
  console.log('PASS synchronized countdown, pause, live preview gain, mute, win, title, settings, replay and menu')
} catch(error){
  console.log(await page.evaluate(()=>[location.pathname,window.lines,document.body.innerText.slice(0,200)]))
  throw error
}finally{await browser.close()}
