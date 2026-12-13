// Test only the isolated web build. No accounts, microphone or location data.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const target=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(target.hostname,'127.0.0.1')
assert.equal(target.protocol,'http:')
const ranges=JSON.parse(await readFile(new URL('../src/street/motion/voiceRanges.json',import.meta.url)))
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try {
  const page=await browser.newPage({baseURL:target.origin,viewport:{width:390,height:844},reducedMotion:'reduce'})
  await page.route('**/*',r=>new URL(r.request().url()).origin===target.origin?r.continue():r.abort())
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.addInitScript(()=>{
    window.clips=[]
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      // Exclude the short menu confirmation from the speech counter.
      if(this.buffer.duration>1)window.clips.push(this.buffer.duration)
      return start.apply(this,args)
    }
  })
  const dialog=page.getByRole('dialog',{name:'Tutorial'})
  const button=name=>dialog.getByRole('button',{name,exact:true})
  const next=async(label,file,count)=>{
    const source=page.waitForResponse(r=>r.url().endsWith('/voice/'+file+'.mp3'))
    await button(label).click()
    assert.equal((await source).status(),200)
    await page.waitForFunction(count=>window.clips.length>=count,count)
    assert.equal(await page.evaluate(()=>window.clips.length),count)
  }
  await page.goto('/coach')
  await next('Stimme an','Zoe-0',1)
  await next('Zak','Zak-0',2)
  await next('Los geht’s','Zak-1',3)
  await next('Nochmal','Zak-1',4)
  await button('Audio-Coach').click()
  await button('Zurück').click()
  assert.equal(await page.evaluate(()=>window.clips.length),4)
  for(const [width,height] of [[320,504],[320,568],[375,667],[390,844],[440,956]]) {
    await page.setViewportSize({width,height})
    for(const coach of ['Zak','Zoe']){
      await button(coach).click()
      for(const pose of ['welcome','sprint']){
        if(pose==='sprint')await button('Los geht’s').click()
        await dialog.getByRole('heading',{name:pose==='welcome'?'Willkommen':'Sprint'}).waitFor()
        const fits=await dialog.evaluate(el=>{
          const section=el.querySelector('section'),bounds=section.getBoundingClientRect()
          const content=section.querySelector('[tabindex]')
          const guide=el.querySelector('.run-guide').getBoundingClientRect()
          // The visor is inside the upper central half of the source artwork.
          // It must be visible beside (or above) the bubble on both gestures.
          const faceX=guide.left+guide.width*.54, faceY=guide.top+guide.height*.24
          const clear=faceX>0 && faceY>0 && (faceX<bounds.left || faceY<bounds.top)
          const taps=Array.from(section.querySelectorAll('button')).every(control=>{
            const b=control.getBoundingClientRect()
            return b.width>=44 && b.height>=44 && b.left>=bounds.left && b.right<=bounds.right
          })
          const art=el.getBoundingClientRect()
          const fills=el.dataset.welcome!=='true' || art.left===0 && art.top===0 && art.width===innerWidth && art.height===innerHeight
          return fills && clear && taps && bounds.left>innerWidth*.3 && bounds.right<=innerWidth &&
            bounds.top>=0 && bounds.bottom<=innerHeight && section.scrollWidth<=section.clientWidth+1 &&
            content.scrollHeight<=content.clientHeight+1
        })
        assert(fits,coach+pose+width)
        if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,coach+pose+width+'.png')})
      }
      await button('Zurück').click()
    }
  }
  for(const coach of ['Zak','Zoe']){
    const durations=await page.evaluate(async coach=>{
      const context=new OfflineAudioContext(1,1,24000)
      const seconds=[]
      for(const key of [0,1,2,3,4,5,6,7,8,9,'races','routes','solo','ghost','live','rivals','leaderboard','route']){
        const r=await fetch('/street/voice/'+coach+'-'+key+'.mp3')
        const audio=await context.decodeAudioData(await r.arrayBuffer())
        seconds.push(audio.duration)
      }
      return seconds
    },coach)
    assert(durations.every(t=>t>1))
    assert.equal(Object.keys(ranges[coach]).length,75)
    for(const [at,len] of Object.values(ranges[coach])) assert(at>=0 && len>0 && at+len<=durations.at(-1)+0.01)
  }
  assert.deepEqual(errors,[])
  console.log('PASS 36 German MP3s, both coaches, switch, replay, mute, 150 cue ranges and 5 display sizes')
}finally{await browser.close()}
