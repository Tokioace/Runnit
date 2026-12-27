// Loopback only. Deliberately late search replies. No real invitations.
import assert from 'node:assert/strict'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const page=await browser.newPage({baseURL:origin,viewport:{width:375,height:667},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(7500)
const errors=[],sends=[],leaks=[]
const output=process.env.STREET_QA_OUTPUT
const session={id:'qa',name:'Luca'}
const inbox={rooms:[],invites:[],notices:[],settings:{},events:[]}
const thread={id:'crew',title:'Murr Crew',posts:[],owner:'qa',people:[{...session,joined:1}]}
page.on('pageerror',e=>errors.push(e.message))
const button=name=>page.getByRole('button',{name,exact:true})
async function capture(file){
  await page.evaluate(()=>document.fonts.ready)
  if(output)await page.screenshot({path:join(output,file+'.jpg'),quality:92})
}
try{
  await page.addInitScript(()=>{
    for(const key of ['tour','tip:/rivals'])localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa',key]),'done')
    const send=window.fetch
    window.fetch=async (url,options)=>{
      const req=typeof options?.body==='string'&&String(url).endsWith('/api/street')?JSON.parse(options.body):null
      if(req?.action==='social.lookup'){
        // Simulate a reply that has already reached the client but has
        // not finished decoding when the user edits the name.
        if(req.data.name==='JonasM')await new Promise(ok=>window.releaseLookup=ok)
        return Response.json({name:req.data.name,id:req.data.name==='JonasM'?'old':'new'})
      }
      return send(url,options)
    }
  })
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin!==origin)return r.abort()
    if(url.pathname!=='/api/street')return r.continue()
    const {action,data}=r.request().postDataJSON()
    if(action==='social.create'||action==='social.invite')sends.push([action,data.peer??data.id])
    return r.fulfill({json:({session,'social.inbox':inbox,'social.thread':thread,'social.create':{id:'direct'}})[action]??{}})
  })
  for(const scope of ['direct','crew']){
    const crew=scope==='crew'
    await page.goto(crew?'/rivals?room=crew':'/rivals')
    await button(crew?'Freunde einladen':'Runner').tap()
    const field=page.getByLabel('Runner-Name')
    await field.fill('JonasM')
    await button('Suchen').tap()
    await page.waitForFunction(()=>window.releaseLookup)
    await field.fill('ElenaR')
    await page.evaluate(()=>window.releaseLookup())
    await page.waitForTimeout(300)
    await capture(scope+'-late')
    if(await button(crew?'JonasM einladen':'Chat anfragen oder öffnen').count())leaks.push(scope)
    await button('Suchen').tap()
    const send=button(crew?'ElenaR einladen':'Chat anfragen oder öffnen')
    await send.waitFor()
    if(!crew)await page.locator('a[href*=community-profile]').filter({hasText:'ElenaR'}).waitFor()
    await capture(scope+'-match')
    await send.tap()
    await page.waitForTimeout(200)
  }
  console.log({leaks,sends})
  assert.deepEqual(leaks,[])
  assert.deepEqual(sends,[['social.create','new'],['social.invite','new']])
  assert.deepEqual(errors,[])
}finally{await browser.close()}
