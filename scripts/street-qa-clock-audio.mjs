// Isolated Street only. Synthetic GPS and WebKit state transitions, real
// Chromium oscillators. This does not measure sound at the iPhone speaker.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'clock-audio-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const context=await browser.newContext({baseURL:origin,isMobile:true,hasTouch:true,
  reducedMotion:'reduce',serviceWorkers:'block'})
const errors=[]
await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())

async function countdown(id,muted,drift=false,rejoin=false){
  const page=await context.newPage()
  await page.setViewportSize(muted?{width:320,height:504}:{width:390,height:844})
  page.setDefaultTimeout(7500)
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(({id,muted,drift})=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    localStorage.setItem('runnit:music-enabled','0')
    localStorage.setItem('runnit:sfx-volume',muted?'0':'1')
    const fix=()=>({timestamp:Date.now(),coords:{latitude:10,longitude:0,accuracy:3,
      speed:null,heading:null,altitude:null,altitudeAccuracy:null}})
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(cb){setTimeout(()=>cb(fix()),0)},
      watchPosition(cb){return setInterval(()=>cb(fix()),500)},
      clearWatch(timer){clearInterval(timer)}
    }})
    // Keep resume() pending across the first render. Let the test signal
    // a late unlock, then require a fresh trusted gesture after interruption.
    const audio=window.clockAudio={state:'suspended',resumes:0,taps:0,tones:[]}
    audio.words=[]
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(at,offset){
      if(this.buffer?.duration>12&&this.buffer.duration<13&&offset!==undefined)
        audio.words.push({at,offset})
      return start.apply(this,arguments)
    }
    const pending=[]
    let gesture=false
    document.addEventListener('click',event=>{
      gesture=event.isTrusted && !!event.target.closest('.race-arcade-count-footer button')
    },true)
    document.addEventListener('click',()=>{gesture=false})
    audio.change=state=>{
      audio.state=state
      audio.ctx.dispatchEvent(new Event('statechange'))
      if(state==='running')pending.splice(0).forEach(resolve=>resolve())
    }
    window.AudioContext=class extends window.AudioContext{
      constructor(...args){super(...args);audio.ctx=this}
      get state(){return audio.state}
      get currentTime(){return drift?performance.now()/1000+1-(audio.lag||0):super.currentTime}
      resume(){
        audio.resumes++
        const resumed=super.resume()
        if(gesture){
          audio.taps++
          audio.change('running')
        }
        return audio.state==='running'?resumed:
          Promise.all([resumed,new Promise(resolve=>pending.push(resolve))]).then(()=>{})
      }
      createOscillator(){
        const osc=super.createOscillator()
        const start=osc.start.bind(osc),stop=osc.stop.bind(osc)
        const tone={cancelled:false}
        osc.start=at=>{
          tone.type=osc.type
          tone.at=at
          tone.deadline=performance.now()+1000*(at-this.currentTime)
          audio.tones.push(tone)
          return start(at)
        }
        osc.stop=at=>{
          if(at===undefined || at<=this.currentTime){
            tone.cancelled=true
            tone.audioOffset=Math.round((this.currentTime-tone.at)*1000)
            tone.wallOffset=Math.round(performance.now()-tone.deadline)
          }
          return stop(at)
        }
        return osc
      }
    }
  },{id,muted,drift})
  await page.goto('/ghost-run?mode=solo&distance=50')
  await page.getByRole('button',{name:/Sensoren freigeben/i}).tap()
  await page.getByRole('button',{name:/Solo starten/i}).tap()
  const footer=page.locator('.race-arcade-countdown .race-arcade-count-footer')
  await footer.waitFor()
  const activate=footer.getByRole('button',{name:/Startton aktivieren/i})
  const ready=footer.locator('.st-start-audio[role=status]').filter({hasText:/Startton bereit/i})
  const go=()=>page.evaluate(()=>window.clockAudio.tones.filter(t=>t.type==='sawtooth'))
  const capture=async(name,item)=>{
    await item.waitFor()
    for(const node of [item,footer.getByRole('button',{name:/Countdown abbrechen/i})]){
      assert.ok(await node.evaluate(el=>{
        const {x,y,width,height,right,bottom}=el.getBoundingClientRect()
        return x>=0 && y>=0 && right<=innerWidth && bottom<=innerHeight &&
          (!el.matches('button') || (width>=44 && height>=44 && el.contains(document.elementFromPoint(x+width/2,y+height/2))))
      }),await node.innerText())
    }
    await page.screenshot({path:join(output,name+'-'+page.viewportSize().width+'.jpg'),quality:92})
  }
  if(muted){
    await capture('mute',footer.getByText('Startton aus',{exact:true}))
    assert.equal(await activate.count(),0)
    assert.equal(await ready.count(),0)
    assert.equal(await page.evaluate(()=>window.clockAudio.tones.length),0)
    assert.equal(await page.evaluate(()=>window.clockAudio.resumes),0)
  }else{
    await capture('blocked',activate)
    assert.equal(await ready.count(),0)
    assert.deepEqual(await go(),[])
    assert.ok(await page.evaluate(()=>window.clockAudio.resumes>0))
    await page.evaluate(()=>window.clockAudio.change('running'))
    await capture('ready',ready)
    assert.equal(await activate.count(),0)
    const first=await go()
    assert.equal(first.length,1)
    assert.equal(first[0].cancelled,false)

    if(rejoin){
      await page.waitForFunction(()=>window.clockAudio.words.length===3)
      // Warm reel: replay the transition at exactly 20 ms after Ready
      // and then after Set. No dependence on host tap/paint latency.
      const sets=await page.evaluate(async deadline=>{
        const audio=window.clockAudio
        const schedules=[]
        const real=performance.now
        try{
          for(const remaining of [1980,980]){
            performance.now=()=>deadline-remaining
            audio.change('interrupted')
            const start=audio.words.length
            audio.change('running')
            await Promise.resolve()
            schedules.push(audio.words.slice(start).map(line=>line.offset))
          }
        }finally{performance.now=real}
        return schedules
      },first[0].deadline)
      console.log('Rejoined 20 ms after Ready and Set',sets)
      assert.deepEqual(sets,[[3.4322,4.1135],[4.1135]])
      await page.close()
      return
    }
    if(drift){
      await page.evaluate(()=>window.clockAudio.lag=.35)
      await page.waitForFunction(()=>window.clockAudio.tones.filter(t=>t.type==='sawtooth').length===2)
      assert.deepEqual((await go()).map(t=>t.cancelled),[true,false])
      await page.evaluate(()=>window.clockAudio.lag=.75)
      await capture('drift',footer.getByText('Nur Bildsignal',{exact:true}))
      assert.deepEqual((await go()).map(t=>t.cancelled),[true,true])
      await page.close()
      return
    }
    await page.evaluate(()=>window.clockAudio.change('interrupted'))
    await activate.waitFor()
    assert.equal(await ready.count(),0)
    assert.equal((await go())[0].cancelled,true)
    await activate.tap()
    await ready.waitFor()
    assert.equal(await page.evaluate(()=>window.clockAudio.taps),1)
    await page.evaluate(()=>window.clockAudio.change('running'))
    await page.locator('main[data-sprint=running]').waitFor({timeout:13000})
    await page.waitForTimeout(100)
    // The original GO must be retired and the replacement survive handoff.
    const plans=await go()
    console.log('GO schedule offsets',plans)
    assert.deepEqual(plans.map(t=>t.cancelled),[true,false])
    assert.ok(Math.abs(plans[0].at-plans[1].at)<.15,'Reactivation moved GO on the continuous audio clock')
  }
  await page.close()
}
try{
  const reg=await context.request.post('/api/street',{headers:{'X-Runner':'guest'},maxRedirects:0,
    data:{action:'register',data:{name:'Clock'+randomUUID().slice(0,7),password:randomUUID()}}})
  assert.equal(reg.status(),200)
  const {id}=await reg.json()
  await countdown(id,false,true,true)
  await countdown(id,false)
  await countdown(id,true)
  await countdown(id,false,true)
  assert.deepEqual(errors,[])
  console.log('PASS late countdown audio unlock, interruption, tap, one preserved GO and mute',output)
}finally{await browser.close()}
