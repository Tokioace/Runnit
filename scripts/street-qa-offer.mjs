// Three independent accounts on a local test server. No real locations.
import assert from 'node:assert/strict'
import {randomInt,randomUUID} from 'node:crypto'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'offers-'))
await mkdir(output,{recursive:true})
const {chromium,request}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const clients=[]
const lon=randomInt(3000000,13000000)/100000
async function account(client){
  let id='guest'
  const call=async(action,data)=>{
    const res=await client.post('/api/street',{headers:{'X-Runner':id},data:{action,data}})
    const json=await res.json()
    assert.equal(res.status(),200,JSON.stringify(json))
    return json
  }
  const name='Crew'+randomUUID().slice(0,7)
  id=(await call('register',{name,password:randomUUID()})).id
  return {id,name,call,sprint:(path,body)=>call('sprint',{method:'POST',path,body})}
}
try{
  const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},isMobile:true,hasTouch:true,
    geolocation:{latitude:22,longitude:lon,accuracy:4},permissions:['geolocation'],serviceWorkers:'block'})
  page.setDefaultTimeout(11500)
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  const observer=await account(page.request)
  for(let i=0;i<2;i++)clients.push(await request.newContext({baseURL:origin}))
  const host=await account(clients[0]),challenger=await account(clients[1])
  await page.addInitScript(id=>localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done'),observer.id)
  const responses=[]
  let releaseNames,firstLookup
  const namesLoaded=new Promise(resolve=>{firstLookup=resolve})
  const allowNames=new Promise(resolve=>{releaseNames=resolve})
  let holdDiscovery=false,nearby=0
  await page.route('**/*',async r=>{
    const req=r.request()
    if(req.url()==='https://tiles.openfreemap.org/styles/liberty')
      return r.fulfill({json:{version:8,sources:{},layers:[{id:'bg',type:'background',paint:{'background-color':'#265fa4'}}]}})
    if(new URL(req.url()).origin!==origin)return r.abort()
    if(!req.url().endsWith('/api/street'))return r.continue()
    const {action,data}=req.postDataJSON()
    if(action==='sprint'&&data.path==='users'&&data.search?.includes(host.id)){
      firstLookup()
      await allowNames
    }
    if(action==='sprint'&&data.path==='rpc/street_duel_feed'){
      const res=await r.fetch()
      const feed=await res.json()
      assert.deepEqual(Object.keys(data.body).sort().filter(k=>k!=='watch'),['open'])
      assert.match(feed.offersKey,/^[a-f0-9]{64}$/)
      assert.ok(feed.rows.every(row=>[row.host_user_id,row.challenger_user_id].includes(observer.id)))
      responses.push(feed)
      return r.fulfill({response:res})
    }
    // A separate discovery refresh must not hide a missing retirement event.
    if(action==='sprint'&&data.path==='rpc/get_duels_nearby'){
      nearby++
      if(holdDiscovery)return r.abort()
    }
    await r.continue()
  })
  const offer=async()=> (await host.sprint('duels',{host_user_id:host.id,target_distance_m:60,location:'POINT('+lon+' 22.0001)'}))[0]
  const event=await offer()
  await page.goto('/map?distance=60')
  await page.getByText('GPS ± 4 m',{exact:true}).waitFor()
  await page.getByRole('button',{name:'LISTE',exact:true}).tap()
  const button=page.getByRole('button',{name:'BEITRETEN',exact:true})
  // A far-away change while names are loading must not abort the local read
  // or make a second request with GPS during that read.
  await Promise.race([namesLoaded,page.waitForTimeout(6000).then(()=>{throw Error('Missing host lookup')})])
  const afterInitial=nearby
  assert.equal(afterInitial,1)
  const far=(await challenger.sprint('duels',{host_user_id:challenger.id,target_distance_m:100,location:'POINT(1 -50)'}))[0]
  await page.waitForTimeout(2200)
  assert.ok(responses.length>=2)
  assert.notEqual(responses.at(-1).offersKey,responses[0].offersKey)
  assert.ok(!JSON.stringify(responses).includes(far.id))
  assert.equal(nearby,afterInitial)
  releaseNames()
  await button.waitFor()
  await challenger.call('sprint',{method:'PATCH',path:'duels',search:'?id=eq.'+far.id,body:{status:'cancelled'}})
  await page.waitForFunction(()=>document.fonts.status==='loaded')
  async function checkLayout(key,control){
    for(const [width,height] of [[390,844],[320,504],[375,667]]){
      await page.setViewportSize({width,height})
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
      await page.screenshot({path:join(output,key+(width===390?'':'-'+width)+'.jpg'),quality:86})
      const fits=await control.evaluate(b=>{
        const rect=b.getBoundingClientRect()
        const list=b.closest('.runnit-arcade-map-list')
        return rect.bottom<=list.getBoundingClientRect().bottom+1&&rect.height>=44&&
          list.scrollWidth<=list.clientWidth+1&&b.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))
      })
      assert.ok(fits,key+' action at '+width)
    }
  }
  await checkLayout('open',button)
  await page.getByText('@'+host.name,{exact:false}).first().waitFor()
  assert.ok(responses.length)
  await page.waitForTimeout(1100)
  const idle=nearby
  await page.waitForTimeout(1850)
  assert.equal(nearby,idle)
  assert.ok(!JSON.stringify(responses).includes(host.id))
  holdDiscovery=true
  await observer.call('social.block',{id:host.id})
  await button.waitFor({state:'detached'})
  assert.ok(responses.at(-1).retired.includes(event.id))
  holdDiscovery=false
  await observer.call('social.unblock',{id:host.id})
  await button.waitFor()
  await page.getByText('@'+host.name,{exact:false}).first().waitFor()
  holdDiscovery=true
  const restored=responses.length
  await challenger.sprint('rpc/join_duel',{p_duel_id:event.id})
  await button.waitFor({state:'detached'})
  const retirement=responses.slice(restored).find(feed=>feed.retired.includes(event.id))
  assert.ok(retirement)
  assert.ok(!JSON.stringify(retirement).includes(challenger.id))
  assert.ok(!retirement.rows.some(row=>row.id===event.id))
  await checkLayout('taken',page.locator('.runnit-arcade-map-empty button'))
  await challenger.sprint('rpc/abort_duel',{p_duel_id:event.id})
  holdDiscovery=false
  const next=await offer()
  await button.waitFor()
  await page.getByText('@'+host.name,{exact:false}).first().waitFor()
  assert.ok(!JSON.stringify(responses).includes(next.id))
  await observer.sprint('duels',{host_user_id:observer.id,target_distance_m:50,location:'POINT('+lon+' 22.0002)'})
  await page.getByText('Erst dein Duell absagen',{exact:true}).waitFor()
  await button.waitFor({state:'detached'})
  assert.equal(await page.locator('article').first().getAttribute('aria-label'),'1v1-Duell, 50 Meter')
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:join(output,'both.jpg')})
  await page.getByRole('button',{name:'ABSAGEN',exact:true}).tap()
  await page.locator('.runnit-cancel-confirm').tap()
  await button.waitFor()
  holdDiscovery=true
  await host.call('sprint',{method:'PATCH',path:'duels',search:'?id=eq.'+next.id,body:{status:'cancelled'}})
  await button.waitFor({state:'detached'})
  assert.deepEqual(errors,[])
  console.log('PASS open offer, block and restore, third-party join, removal by ID alone, new offer, join blocked until own cancellation, no foreign offers in poll, retirement without refresh')
}finally{
  await Promise.all(clients.map(c=>c.dispose()))
  await browser.close()
}
