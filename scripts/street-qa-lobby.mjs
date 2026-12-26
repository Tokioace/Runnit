import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const url=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(url.hostname,'127.0.0.1')
assert.equal(url.protocol,'http:')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const folder=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'ready-lobby-'))
await mkdir(folder,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const errors=[]
async function runner(prefix){
  const page=await browser.newPage({baseURL:url.origin, viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort())
  const name=prefix+String(parseInt(randomUUID().slice(0,8),16)%1000000).padStart(6,'0')
  let id='guest'
  const call=async(action,data)=>{
    const res=await page.request.post('/api/street',{headers:{'X-Runner':id},data:{action,data}})
    const result=await res.json()
    assert.ok(res.ok(),JSON.stringify(result))
    return result
  }
  id=(await call('register',{name,password:randomUUID()})).id
  // Synthetic stationary location. A paired test lobby never starts a race.
  await page.addInitScript(id=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    const fix=()=>({timestamp:Date.now(),coords:{latitude:10,longitude:0,accuracy:2,altitude:null,heading:null,speed:null,altitudeAccuracy:null}})
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(callback){setTimeout(()=>callback(fix()),0)},
      watchPosition(receive){
        setTimeout(()=>receive(fix()),0)
        return setInterval(()=>receive(fix()),500)
      },
      clearWatch:token=>window.clearInterval(token)
    }})
  },id)
  return {page,call,name,id}
}
const baseline=process.env.STREET_QA_BASELINE==='1'
async function shot(page,label,width,height,save=true){
  await page.setViewportSize({width,height})
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(140)
  const metrics=await page.locator('.race-arcade-lobby').evaluate(lobby=>{
    const names=[...lobby.querySelectorAll('.race-arcade-player-name')]
    return {
      aligned:Math.abs([...lobby.querySelectorAll('.race-arcade-status')].map(e=>e.getBoundingClientRect().bottom)
        .reduce((a,b)=>a-b))<1,
      vertical:lobby.scrollHeight-lobby.clientHeight,
      horizontal:lobby.scrollWidth-lobby.clientWidth,
      clipped:names.some(el=>{
        const panel=el.closest('.race-arcade-player').getBoundingClientRect()
        const text=document.createRange()
        text.selectNodeContents(el)
        const box=text.getBoundingClientRect()
        return box.left<panel.left||box.right>panel.right||
          (getComputedStyle(el).overflow!=='visible'&&(el.scrollHeight>el.clientHeight||el.scrollWidth>el.clientWidth))
      }),
      smallestTarget:Math.min(...[...lobby.querySelectorAll('button')].map(el=>el.getBoundingClientRect().height).filter(Boolean))
    }
  })
  console.log(label,width,height,metrics)
  if(save)await page.screenshot({path:join(folder,label+'-'+width+'x'+height+'.jpg'),quality:80})
  if(!baseline){
    assert.ok(metrics.aligned)
    assert.equal(metrics.horizontal,0)
    assert.equal(metrics.clipped,false)
    assert.equal(metrics.vertical,0)
    assert(metrics.smallestTarget>=44,'Touch target too small')
  }
}
try{
  const a=await runner('StuttgartLightning'),b=await runner('RunnitWeltmeister')
  const sprint=(a,path,body)=>a.call('sprint',{method:'POST',path,body})
  const distance=Number(process.env.STREET_QA_DISTANCE??60)
  assert([50,60,100].includes(distance))
  const [event]=await sprint(a,'duels',{host_user_id:a.id,target_distance_m:distance,location:'SRID=4326;POINT(0 10)'})
  await sprint(b,'rpc/join_duel',{p_duel_id:event.id})
  await Promise.all([a,b].map(async({page})=>{
    await page.goto('/map?distance='+distance)
    await page.getByRole('button',{name:/ICH BIN READY/}).waitFor()
    await page.locator('.race-arcade-lobby .st-duel-gps[data-ready=true]').waitFor()
    await page.locator('.race-arcade-player-name').filter({hasText:page===a.page?b.name:a.name}).waitFor()
  }))
  for(const [w,h] of [[390,844],[375,667],[320,568],[320,504],[440,956],[375,812],[393,852],[402,874],[414,896],[430,932]]){
    await shot(a.page,'host',w,h,[390,320,440].includes(w)||h===667)
  }
  for(const [w,h] of [[568,320],[667,375],[844,390],[932,430]]){
    await shot(a.page,'landscape',w,h)
  }
  await shot(b.page,'guest',390,844)
  if(!baseline){
    const waiting=page=>page.locator('.race-arcade-help[role=status]')
    for(const {page} of [a,b]){
      assert.match(await waiting(page).innerText(),/0 \/ 2 bereit/)
      assert.deepEqual(await page.locator('.race-arcade-player-name').allTextContents(),[a.name,b.name])
      assert.equal(await page.locator('.race-arcade-avatar > svg').count(),1)
      const crest=page.locator('.race-arcade-avatar .sr-crest')
      assert.equal(await crest.locator('text').textContent(),page===a.page?'RW':'SL')
      assert.equal(await crest.getAttribute('aria-hidden'),'true')
    }
    await a.page.getByRole('button',{name:/ICH BIN READY/}).click()
    for(const {page} of [a,b]){
      await waiting(page).filter({hasText:'1 / 2 bereit'}).waitFor()
      assert.equal(await page.locator('.race-arcade-player.is-ready .race-arcade-player-name').innerText(),a.name)
      assert.equal(await page.locator('.race-arcade-status.waiting').count(),1)
    }
    assert.equal(await a.page.locator('.race-arcade-primary').isDisabled(),true)
    assert.equal(await b.page.locator('.race-arcade-primary').isEnabled(),true)
    await shot(a.page,'own-ready',320,504)
    await shot(b.page,'opponent-ready',390,844)
    await shot(b.page,'compact-guest',320,504,false)
    const abort=b.page.getByRole('button',{name:/DUELL FÜR BEIDE ABBRECHEN/})
    const initial=await abort.boundingBox()
    await abort.click()
    const confirm=b.page.getByRole('alertdialog')
    await confirm.waitFor()
    assert.equal(await b.page.locator('.race-arcade-primary').isDisabled(),true)
    await shot(b.page,'confirm',320,504)
    const final=await confirm.getByRole('button',{name:/JA, DUELL ABBRECHEN/}).boundingBox()
    assert(initial.x+initial.width<=final.x,'Repeated tap could confirm an abort')
    await confirm.getByRole('button',{name:/NEIN, WEITER/}).click()
    assert.equal(await b.page.locator('.race-arcade-primary').isEnabled(),true)
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
