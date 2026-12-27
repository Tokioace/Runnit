// Local, synthetic Home → older crew poll → latest chat. No account or API required.
import assert from 'node:assert/strict'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'crew-link-'))
await mkdir(output,{recursive:true})
const baseline=process.env.STREET_QA_BASELINE==='1'
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const page=await browser.newPage({baseURL:origin,viewport:{width:375,height:667},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(7500)
const errors=[],reads=[],seen=[]
page.on('pageerror',err=>errors.push(err.message))
await page.addInitScript(()=>{
  for(const key of ['tour','tip:/rivals'])localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa',key]),'done')
})
const me={id:'qa',name:'Luca',joined:1},friend={id:'friend',name:'Leo',joined:1}
const now=Date.now(),room='crew',title='Murr Crew',id=62,time=now+3600000
const next={id,room,title,time,distance:null,mode:'route',voted:true}
const posts=Array.from({length:123},(_,i)=>({id:i+1,at:now-(123-i)*60000,author:friend.id,name:friend.name,
  kind:'text',body:{text:i===122?'Treffpunkt am Brunnen':'Trainingsrunde '+(i+1)}}))
Object.assign(posts[id-1],{kind:'plan',votes:[{...me,choice:0}],body:{mode:'route',route:'loop',times:[time,time+1800000]},
  route:{id:'loop',name:'Bleichwiese Loop',meters:2840}})
let revoked=false,inboxReads=0
await page.route('**/*',r=>{
  const url=new URL(r.request().url())
  if(url.origin!==origin)return r.abort()
  if(!url.pathname.startsWith('/api/'))return r.continue()
  const {action,data}=r.request().postDataJSON()
  const reply=json=>r.fulfill({json})
  if(action==='session')return reply(me)
  if(action==='social.profile')return reply({...me,level:2,xp:130,records:{},dna:{},recent:[],medals:[],city:'Backnang'})
  if(action==='social.board')return reply({scores:[]})
  if(action==='social.inbox'){
    inboxReads++
    return reply({rooms:[{id:room,name:title,unread:2}],invites:[],next})
  }
  if(action==='social.seen'){seen.push(data);return reply({})}
  if(action==='social.thread'){
    reads.push(data)
    if(revoked)return r.fulfill({status:403,json:{error:'Kein Zugriff auf diesen Chat.'}})
    return reply({id:room,title,people:[me,friend],owner:friend.id,
      posts:posts.filter(p=>p.id<(data.before??Infinity)).slice(-50)})
  }
  errors.push(action)
  return r.abort()
})
const shot=async label=>{
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:join(output,'crew-'+label+'.jpg'),quality:83})
}
try{
  await page.goto('/')
  const tile=page.locator('.sr-rivals').filter({hasText:title})
  await tile.waitFor()
  await shot('home')
  await tile.tap()
  const log=page.locator('.soc-log')
  await log.waitFor()
  const link='/rivals?room='+room+'&post='+id
  if(baseline){
    await shot('landing')
    await page.goto(link)
  }else{
    assert.equal(page.url(),origin+link)
    assert.deepEqual(reads,[{room,before:id+1}])
  }
  const vote=log.locator('.soc-poll button[aria-pressed=true]')
  await vote.waitFor()
  await shot('event')
  if(!baseline){
    assert.ok(await vote.evaluate(el=>{
      const box=el.getBoundingClientRect(),list=el.closest('.soc-log').getBoundingClientRect()
      return box.top>=list.top&&box.bottom<=list.bottom&&el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
    }),'target vote must be visible inside the log without user scrolling')
    assert.deepEqual(seen,[])
    await Promise.all([
      page.waitForResponse(r=>r.url()===origin+'/api/street'&&r.request().postDataJSON().action==='social.seen'),
      page.getByRole('button',{name:'Zum aktuellen Chat'}).tap()
    ])
    await log.getByText('Treffpunkt am Brunnen').waitFor()
    await shot('latest')
    assert.deepEqual(seen,[{room,post:123}])
    // A real poll window drops the first row when the next one arrives.
    // The visible message should keep its position, even after this shift.
    const anchor=log.getByText('Trainingsrunde 101',{exact:true})
    await anchor.evaluate(b=>b.scrollIntoView({block:'center'}))
    await page.waitForTimeout(140)
    const previousY=(await anchor.boundingBox()).y
    posts.push({...posts.at(-1),id:124,at:now,body:{text:'Wer bringt die Musik?'}})
    await log.getByText('Wer bringt die Musik?').waitFor({state:'attached'})
    await page.waitForTimeout(240)
    await shot('reading')
    Object.assign(posts[85],{kind:'plan',votes:[{...me,choice:0}],body:{mode:'solo',distance:100,times:[time,time+1800000]}})
    await log.locator('.soc-poll').waitFor({state:'attached'})
    await page.waitForTimeout(140)
    const afterY=(await anchor.boundingBox()).y
    console.log('Reading position and seen receipts',previousY,afterY,seen.length)
    assert.ok(Math.abs(afterY-previousY)<2,'New message moved the reading position')
    assert.deepEqual(seen,[{room,post:123}])
    const jump=page.getByRole('button',{name:'Neue Nachrichten'})
    for(const [width,height] of [[320,504],[568,320],[844,390],[390,844],[375,667]]){
      await page.setViewportSize({width,height})
      await page.waitForTimeout(130)
      await shot('notice'+width)
      const missed=await page.locator('.soc-new,.soc-compact input,.soc-compact button,.soc-pair button').evaluateAll(nodes=>nodes.filter(el=>{
        const box=el.getBoundingClientRect()
        return box.height<44||box.bottom>document.querySelector('.aero-base').getBoundingClientRect().top+1||
          !el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
      }).map(el=>el.outerHTML.slice(0,100)))
      assert.deepEqual(missed,[],String(width))
      assert.equal(seen.length,1)
    }
    await Promise.all([
      page.waitForResponse(r=>r.url()===origin+'/api/street'&&r.request().postDataJSON().action==='social.seen'),
      jump.tap()
    ])
    await jump.waitFor({state:'hidden'})
    assert.deepEqual(seen,[{room,post:123},{room,post:124}])
    await shot('unread')
    posts.splice(id-1,1)
    await page.goto(link)
    await log.getByRole('status').filter({hasText:'nicht mehr verfügbar'}).waitFor()
    assert.equal(await vote.count(),0)
    revoked=true
    await page.goto(link)
    await page.locator('.soc-locked').waitFor()
    assert.equal(await log.count(),0)
    assert.equal(seen.length,2)
    // Let the display clock pass the slot without tapping or revisiting Home.
    await page.clock.install({time:new Date(now)})
    await page.goto('/')
    await tile.waitFor()
    const previous=inboxReads
    Object.assign(next,{id:97,title:'Nachtlauf',time:time+3600000})
    await page.clock.fastForward(3601000)
    await page.locator('.sr-rivals').filter({hasText:'Nachtlauf'}).waitFor()
    assert.equal(inboxReads,previous+1)
    assert.equal(await page.locator('.sr-rivals').getAttribute('href'),'/rivals?room=crew&post=97')
  }
  assert.deepEqual(errors,[])
  console.log(baseline?'Captured crew baseline':'PASS Home → earlier poll in view, latest chat read only on request, revoked link blocked')
}catch(error){
  console.error(page.url(),errors,reads,seen)
  throw error
}finally{await browser.close()}
