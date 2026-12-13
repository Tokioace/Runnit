// Local fixtures only. A network failure and losing access must not look alike.
import assert from 'node:assert/strict'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'privacy-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const page=await browser.newPage({baseURL:origin,viewport:{width:375,height:667},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(7500)
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
await page.addInitScript(()=>{
  for(const key of ['tour','tip:/rivals'])localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa',key]),'done')
})
const session={id:'qa',name:'QA'}
const post={id:1,author:'friend',name:'Leo',at:1700000000000,kind:'text',body:{text:'Training am Fluss'}}
const thread={title:'Test Crew',people:[session],posts:[post],id:'crew'}
const profile={id:'friend',name:'Leo',level:1,xp:20,records:{60:7250},recent:[],h2h:{n:0},dna:{}}
let status=200
await page.route('**/*',r=>{
  const url=new URL(r.request().url())
  if(url.origin!==origin)return r.abort()
  if(!url.pathname.startsWith('/api/'))return r.continue()
  const {action}=r.request().postDataJSON()
  if(action==='session')return r.fulfill({json:session})
  if(action==='social.inbox')return r.fulfill({json:{rooms:[]}})
  if(action==='social.seen')return r.fulfill({json:{}})
  if(action==='social.profile'||action==='social.thread'){
    if(status===503)return r.fulfill({status,json:{error:'Kurzer Ausfall'}})
    if(status>=400)return r.fulfill({status,json:{error:action==='social.thread'?'Kein Zugriff auf diesen Chat.':'Profil nicht verfügbar.'}})
    return r.fulfill({json:action==='social.thread'?thread:profile})
  }
  errors.push(action)
  return r.abort()
})
const el=s=>page.locator(s)
async function refresh(code,match){
  status=code
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await page.getByRole('alert').filter({hasText:match}).waitFor()
}
try {
  await page.goto('/rivals?room=crew')
  await el('.soc-log article').waitFor()
  await page.getByLabel('Nachricht',{exact:true}).fill('Mein Entwurf')
  await refresh(503,'Kurzer Ausfall')
  assert.match(await el('.soc-log').innerText(),/Training am Fluss/)
  await refresh(400,'Kein Zugriff')
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:join(output,'removed.jpg'),quality:90})
  assert.equal(await el('.soc-chat article,.soc-chat input,.soc-chat .soc-tabs').count(),0)
  assert.doesNotMatch(await el('main').innerText(),/Test Crew|Training am Fluss/)
  status=200
  await page.getByRole('button',{name:'Erneut laden'}).tap()
  await el('.soc-log article').waitFor()
  assert.equal(await page.getByLabel('Nachricht',{exact:true}).inputValue(),'')
  await page.goto('/community-profile/friend?tab=history&distance=60')
  await el('.soc-best').waitFor()
  await refresh(403,'Profil nicht verfügbar')
  assert.equal(await el('.soc-bio,.soc-contact,.soc-best').count(),0)
  assert.doesNotMatch(await el('main').innerText(),/Leo|7,25/)
  assert.deepEqual(errors,[])
  console.log('PASS Temporary outage, chat access revoked, draft reset on readmission, blocked profile')
} finally {await browser.close()}
