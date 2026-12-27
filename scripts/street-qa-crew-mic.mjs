// Loopback only. No account, device microphone or message delivery.
import assert from 'node:assert/strict'

const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const page=await browser.newPage({baseURL:origin,viewport:{width:375,height:667},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(7500)
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
await page.addInitScript(()=>{
  for(const key of ['tour','tip:/rivals'])localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa',key]),'done')
  const mic=window.mic={pending:[],tracks:[],starts:0,stops:0,callbacks:0}
  // The test explicitly grants each request, including requests retired
  // before permission was granted. Never call the browser's own method.
  Object.defineProperty(navigator,'mediaDevices',{value:{
    getUserMedia:()=>new Promise(resolve=>mic.pending.push(resolve))
  }})
  mic.grant=()=>{
    const track={readyState:'live',stop(){this.readyState='ended'}}
    mic.tracks.push(track)
    mic.pending.shift()({getTracks:()=>[track]})
  }
  mic.native=window.MediaRecorder
  window.MediaRecorder=class {
    static isTypeSupported(type){return type==='audio/webm;codecs=opus'}
    constructor(stream,options){
      this.stream=stream
      this.mimeType=options.mimeType
      this.state='inactive'
    }
    start(){
      mic.starts++
      this.state='recording'
    }
    stop(){
      mic.stops++
      this.state='inactive'
      if(mic.failStop)throw new Error("Cannot stop")
      // Real recorders deliver the last chunk and stop event asynchronously.
      // Only exercise the local preview lifecycle, not browser audio codecs.
      setTimeout(()=>{
        this.ondataavailable?.({data:new Blob(['synthetic'],{type:this.mimeType})})
        this.onstop?.()
        mic.callbacks++
      },0)
    }
  }
})
const me={id:'qa',name:'Luca',joined:1},friend={id:'friend',name:'Leo',joined:1}
const room='crew',title='Murr Crew'
const posts=[{id:1,at:Date.now(),author:friend.id,name:friend.name,kind:'text',body:{text:'Treffpunkt am Brunnen'}}]
await page.route('**/*',r=>{
  const req=r.request(),url=new URL(req.url())
  if(url.origin!==origin)return r.abort()
  if(!url.pathname.startsWith('/api/'))return req.method()==='GET'?r.continue():r.abort()
  const {action}=req.postDataJSON()
  const reply=json=>r.fulfill({json})
  if(action==='session')return reply(me)
  if(action==='social.profile')return reply({...me,level:2,xp:130,records:{},dna:{},recent:[],medals:[],city:'Backnang'})
  if(action==='social.board')return reply({scores:[]})
  if(action==='social.inbox')return reply({rooms:[{id:room,name:title,unread:0}],invites:[]})
  if(action==='social.seen')return reply({})
  if(action==='social.thread')return reply({id:room,title,people:[me,friend],owner:friend.id,posts})
  errors.push('Unexpected request: '+action)
  return r.abort()
})
const details=page.locator('.soc-conversation details')
const summary=details.locator('summary')
const record=details.getByRole('button',{name:/Stimme/})
const preview=details.locator('audio[controls]')
const send=details.getByRole('button',{name:'Clip senden'})
const request=async()=>{
  if(!await details.evaluate(el=>el.open))await summary.tap()
  await record.tap()
  await page.waitForFunction(()=>window.mic.pending.length===1)
}
const grant=()=>page.evaluate(()=>window.mic.grant())
const start=async()=>{
  await request()
  await grant()
  await page.waitForFunction(()=>window.mic.starts===window.mic.stops+1)
}
const released=async(expectedStarts,expectedTracks)=>{
  // Require cleanup well before the automatic ten-second stop.
  await page.waitForFunction(({expectedStarts,expectedTracks})=>{
    const m=window.mic
    return m.tracks.length===expectedTracks && m.tracks.every(t=>t.readyState==='ended') &&
      m.starts===expectedStarts && m.stops===expectedStarts && m.callbacks===expectedStarts
  },{expectedStarts,expectedTracks},{timeout:1600})
}
const empty=async()=>{
  if(!await details.evaluate(el=>el.open))await summary.tap()
  await record.waitFor()
  assert.equal(await preview.count(),0)
  assert.equal(await send.count(),0)
}
try{
  await page.goto('/rivals?room='+room)
  await summary.waitFor()
  await start()
  await summary.tap()
  await released(1,1)
  await empty()

  await request()
  await summary.tap()
  // Let the native details toggle and React cleanup run before permission.
  await page.waitForFunction(()=>!document.querySelector('.soc-conversation details').open)
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  await grant()
  await released(1,2)
  await empty()

  await start()
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})))
  await released(2,3)
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})))
  await empty()

  await start()
  await details.getByRole('button',{name:/Stopp/}).tap()
  await released(3,4)
  await details.getByText('Vorschau nicht abspielbar.',{exact:false}).waitFor()
  await empty()
  await start()
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
  })
  await released(4,5)
  await empty()
  await start()
  await page.evaluate(()=>{window.mic.failStop=true})
  await details.getByRole('button',{name:/Stopp/}).tap()
  await details.getByRole('alert').waitFor()
  assert.ok(await page.evaluate(()=>window.mic.tracks.every(t=>t.readyState==='ended')))
  await empty()

  // Exercise the real encoder and decoder with a synthetic tone. Neither a
  // physical input device nor a real account is involved.
  await summary.tap()
  const draft=page.locator('.soc-compact input,.soc-compact textarea').first()
  await draft.fill('Bleibt als Entwurf')
  await page.evaluate(()=>{
    window.MediaRecorder=window.mic.native
    const context=window.mic.context=new AudioContext()
    const out=context.createMediaStreamDestination()
    const tone=context.createOscillator()
    tone.connect(out)
    tone.start()
    window.mic.input=out.stream
    navigator.mediaDevices.getUserMedia=async()=>{
      await context.resume()
      return out.stream
    }
  })
  await summary.tap()
  await record.tap()
  await details.getByRole('timer').waitFor()
  await preview.waitFor({timeout:13500})
  assert.ok(await page.evaluate(()=>window.mic.input.getTracks().every(t=>t.readyState==='ended')))
  await preview.evaluate(async a=>{a.muted=true;await a.play()})
  await page.waitForFunction(()=>document.querySelector('.soc-voice audio')?.currentTime>0.15)
  assert.ok(await send.isEnabled())
  await summary.tap()
  await page.waitForFunction(()=>document.querySelector('.soc-voice audio')?.paused)
  assert.equal(await draft.inputValue(),'Bleibt als Entwurf')
  await summary.tap()
  await details.getByRole('button',{name:'Verwerfen'}).tap()
  await empty()
  await page.evaluate(()=>window.mic.context.close())
  assert.deepEqual(errors,[])
  console.log('PASS synthetic mic release, delayed grant, hide, stop error, preview, discard, draft and native 10s Web Audio loopback without sending')
}finally{await browser.close()}
