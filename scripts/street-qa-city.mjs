import assert from 'node:assert/strict'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'city-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'})
page.setDefaultTimeout(11000)
const calls=[],errors=[]
page.on('pageerror',err=>errors.push(err.message))
page.on('request',req=>{if(req.url().includes('/api/')||req.url().includes('system-rock'))calls.push(req.url())})
await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
await page.addInitScript(()=>{
  window.reads=0
  for(const name of ['watchPosition','getCurrentPosition'])navigator.geolocation[name]=()=>window.reads++
  const start=AudioBufferSourceNode.prototype.start
  window.hits=[]
  AudioBufferSourceNode.prototype.start=function(...args){
    const len=this.buffer?.duration
    if([214,287].includes(Math.round(len*1000))&&this.buffer.numberOfChannels===2){
      const samples=this.buffer.getChannelData(0)
      window.hits.push([len,Math.max(...samples),this.context.state])
    }
    return start.apply(this,args)
  }
  window.players=[]
  const media=AudioContext.prototype.createMediaElementSource
  AudioContext.prototype.createMediaElementSource=function(el){
    window.players.push(el)
    return media.call(this,el)
  }
})
async function shot(name){
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(500)
  await page.screenshot({path:join(output,name+'.jpg'),quality:92})
  assert.equal(await page.evaluate(()=>document.body.scrollWidth-innerWidth),0)
}
const select=selector=>page.locator(selector)
const hits=()=>page.evaluate(()=>window.hits.length)
const text=t=>page.getByText(t,{exact:true})
try{
  await page.goto('/city')
  await text('Hey, Luca!').waitFor()
  await select('.sr-standings li').first().waitFor()
  await shot('home')
  await select('.city-switch a').first().tap()
  await select('.ct-pin').first().waitFor()
  await page.waitForFunction(()=>window.players[0]?.currentTime>.08)
  assert.equal(await hits(),1)
  assert.equal(await page.evaluate(()=>window.players.length===1&&window.players[0].loop&&window.players[0].src.endsWith('/street/murr-rush.mp3')),true)
  assert.equal(await select('.ct-pin').count(),5)
  await select('.ct-pin').nth(1).tap()
  await text('7,12 s').first().waitFor()
  await shot('map')
  await select('.ct-pin').nth(3).tap()
  await select('.ct-actions button').tap()
  await select('.ct-actions button[aria-pressed=true]').waitFor()
  await shot('event')
  await select('.ct-actions a').tap()
  await select('.ct-messages button[aria-pressed=true]').waitFor()
  await text('Crew').click()
  await select('.ct-poll button').nth(1).tap()
  await select('.ct-poll button[aria-pressed=true]').waitFor()
  await select('.ct-compose input').fill('Heute bin ich dabei!')
  await select('.ct-compose button').tap()
  await select('.ct-post').last().filter({hasText:'Heute bin ich dabei!'}).waitFor()
  await shot('crew')
  await select('.ct-photo').tap()
  await select('.ct-choices button').last().tap()
  await text('Altstadt Mile').waitFor()
  await shot('course')
  await select('.aero-dock a').nth(2).tap()
  await select('.soc-league img').first().waitFor()
  await shot('board')
  await select('.soc-league a').first().tap()
  await select('.soc-radar').waitFor()
  await shot('dna')
  await select('.city-switch a').nth(1).tap()
  await select('input[data-quiet]').uncheck()
  const quiet=await hits()
  await select('.run-soundcheck summary').click()
  assert.equal(await hits(),quiet)
  await select('input[data-quiet]').check()
  assert.equal(await hits(),quiet+1)
  await page.getByLabel('Hintergrundmusik',{exact:true}).uncheck()
  assert.equal(await page.evaluate(()=>window.players[0].paused),true)
  await page.getByLabel('Hintergrundmusik',{exact:true}).check()
  await page.waitForFunction(()=>!window.players[0].paused)
  await select('.city-switch a').first().click()
  await select('.ct-actions a').last().tap()
  await select('.gt').waitFor()
  assert.equal(await page.evaluate(()=>window.players[0].paused),true)
  await select('.gt header button').first().tap()
  await page.waitForFunction(()=>!window.players[0].paused)
  await select('.aero-dock a').last().click()
  await select('a[href="/city/stats"]').click()
  await select('.st-ledger button').first().click()
  await select('.st-result').waitFor()
  await shot('history')
  assert.equal(await select('.st-result button').filter({hasText:'Karte teilen'}).count(),0)
  await select('.aero-dock a').nth(3).click()
  await select('.ct-post').last().filter({hasText:'Heute bin ich dabei!'}).waitFor()
  assert.equal(await page.evaluate(()=>window.reads),0)
  assert.ok(await page.evaluate(()=>window.hits.every(([,peak])=>peak>.1)))
  assert.equal(await page.evaluate(()=>/Heute bin ich dabei|street-luca/.test(JSON.stringify([localStorage,sessionStorage]))),false)
  await page.reload()
  await select('.ct-poll').waitFor()
  assert.equal(await select('.ct-poll button[aria-pressed=true]').count(),0)
  assert.equal(await select('.ct-post').filter({hasText:'Heute bin ich dabei!'}).count(),0)
  assert.deepEqual(calls,[])
  await select('.city-switch a').last().click()
  await page.waitForURL(u=>!u.pathname.startsWith('/city'))
  await page.waitForTimeout(550)
  assert.ok(calls.some(url=>url.includes('/api/street')))
  assert.equal(await select('[data-city]').count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS isolated city, five markers, event response, voting, local chat, rankings, DNA, history, music, one hit, mute, race pause, reset and exit')
}finally{await browser.close()}
