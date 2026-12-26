// Loopback only. Real Zoe audio and browser clock, synthetic inbox and Ghost.
import assert from 'node:assert/strict'

const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,
  args:['--autoplay-policy=no-user-gesture-required']})
const errors=[]
async function check(manual,sprintMode){
  const switchDistance=!!sprintMode
  const ghost=sprintMode==='ghost'
  const clip='/street/voice/Zoe-'+(switchDistance?'races':'rivals')+'.mp3'
  const page=await browser.newPage({baseURL:origin,isMobile:true,hasTouch:true,viewport:{width:390,height:844},
    serviceWorkers:'block',reducedMotion:'reduce'})
  page.setDefaultTimeout(11000)
  page.on('pageerror',err=>errors.push(err.message))
  let requests=0,ghostRequests=0
  const pendingGhost=Promise.withResolvers()
  const releaseGhost=Promise.withResolvers()
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin!==origin)return route.abort()
    if(ghost&&url.pathname==='/street/voice/Zoe-ghost.mp3'){
      ghostRequests++
      pendingGhost.resolve()
      await releaseGhost.promise
      return route.continue().catch(()=>{}) // cancellation is expected
    }
    if(url.pathname===clip){
      requests++
      if(!manual)await new Promise(resolve=>setTimeout(resolve,2000))
      return route.continue()
    }
    if(!url.pathname.startsWith('/api/'))return req.method()==='GET'?route.continue():route.abort()
    const {action}=req.postDataJSON()
    if(action==='session')return route.fulfill({json:{id:'qa',name:'Luca'}})
    if(action==='outfit.load')return route.fulfill({json:null})
    if(action==='social.inbox')return route.fulfill({json:{
      rooms:[],invites:[],settings:{},blocked:[],events:[],notices:[]
    }})
    errors.push('Unexpected request: '+action)
    return route.abort()
  })
  await page.addInitScript(ghost=>{
    if(ghost)sessionStorage.setItem('runnit.home.sprint','distance=60&mode=ghost')
    if(ghost)localStorage.setItem('runnit:street:sprint:v1:qa:100',JSON.stringify({
      timeMs:12000,points:Array.from({length:13},(_,i)=>({ms:i*1000,m:i*100/12}))
    }))
    for(const [key,value] of [['tour','done'],['audio','on'],['coach','Zoe']])
      localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa',key]),value)
    localStorage.setItem('runnit:music-enabled','0')
    localStorage.setItem('runnit:sfx-volume','1')
    window.lines=[]
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      if(this.buffer?.duration>1){
        const zero=Math.max(this.context.currentTime,args[0]??0)
        const elapsed=()=>this.context.currentTime-zero
        const line={duration:this.buffer.duration,ended:null,stopped:null,disconnected:null,hidden:null}
        window.lines.push(line)
        const stop=this.stop.bind(this),disconnect=this.disconnect.bind(this)
        this.stop=(...args)=>{line.stopped??=elapsed();return stop(...args)}
        this.disconnect=(...args)=>{line.disconnected??=elapsed();return disconnect(...args)}
        this.addEventListener('ended',()=>{line.ended=elapsed()},{once:true})
        const observer=new MutationObserver(()=>{
          if(!document.querySelector('.run-tip')){
            line.hidden=elapsed()
            observer.disconnect()
          }
        })
        observer.observe(document,{subtree:true,childList:true})
      }
      return start.apply(this,args)
    }
  },ghost)
  const hint=page.locator('.run-tip')
  try{
    // No mode in the URL on a return visit. Trust the menu's saved choice.
    await page.goto(ghost?'/races':switchDistance?'/races?distance=60&mode=solo':'/rivals')
    await hint.waitFor()
    if(ghost){
      await page.locator('.sr-race-hero[data-mode=ghost]').waitFor()
      assert.match(await hint.innerText(),/passende Aufzeichnung/)
      await Promise.race([pendingGhost.promise,hint.waitFor({state:'detached'})])
      assert.equal(ghostRequests,1)
      // Keep the first download pending until its 4.5 s timer is waiting
      // for narration to finish. Cancelling it must not dismiss the next cue.
      await page.waitForTimeout(4650)
      assert.ok(await hint.isVisible())
    }
    if(switchDistance)await page.locator('.sr-race-card').getByRole('button',{name:'100 m',exact:true}).tap()
    if(switchDistance)await hint.filter({hasText:'Wähle eine Distanz und prüfe die Strecke vor Ort.'}).waitFor()
  }finally{releaseGhost.resolve()}
  await page.waitForFunction(()=>window.lines.length>0)
  if(manual)await hint.getByRole('button',{name:'Hinweis schließen'}).tap()
  await hint.waitFor({state:'detached'})
  await page.waitForFunction(()=>window.lines[0].ended!==null)
  const lines=await page.evaluate(()=>window.lines)
  console.log(manual?'Manual dismissal':switchDistance?sprintMode+' 60 → 100 m':'2 s delayed Zoe hint',lines)
  assert.equal(requests,1)
  assert.equal(lines.length,1)
  if(switchDistance)assert.deepEqual(await page.evaluate(()=>['ghost','solo'].map(mode=>
    localStorage.getItem('runnit:street:v1:'+JSON.stringify(['qa','tip:/races?mode='+mode])))),ghost?['seen',null]:[null,'seen'])
  const line=lines[0]
  const expected=switchDistance?2.61:3.1
  assert.ok(Math.abs(line.duration-expected)<.14,'Expected the bundled Zoe clip')
  assert.notEqual(line.hidden,null)
  // An ended event is also dispatched after stop(). Check the earliest
  // actual interruption or removal against decoded audio time.
  if(manual){
    assert.ok(line.ended<line.duration-.3,'Manual dismissal left narration playing')
  }else{
    const played=Math.min(...[line.ended,line.stopped,line.disconnected,line.hidden].filter(t=>t!==null))
    assert.ok(played>=line.duration-.04,'Hint or narration ended before the full voice buffer played')
  }
  await page.close()
}
try{
  await check(false,'solo')
  await check(false,'ghost')
  await check(false)
  await check(true)
  assert.deepEqual(errors,[])
  console.log('PASS full delayed Rivals narration, automatic dismissal and manual cancellation')
}finally{await browser.close()}
