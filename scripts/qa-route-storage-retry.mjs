// Exercise the regular editor after a failed private-storage metadata probe.
// Only the explicit save may send a draft to the synthetic account.
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {resolve,sep} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {lengthOf} from '../src/street/geometry.ts'
import {isInboxRPC,unavailableInbox} from './qa-inbox-unavailable.mjs'

export async function inspectRouteStorageRetry(browser,root,output,{session,origin,backend}){
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
  page.setDefaultTimeout(7500)
  const key='sb-runnit-preview-auth-token'
  const owner=session.user.id
  const otherId='10000000-0000-4000-8000-000000000002'
  const token=Buffer.from(JSON.stringify({sub:otherId,session_id:'20000000-0000-4000-8000-000000000002'})).toString('base64url')
  const other={...session,access_token:'header.'+token+'.sig',refresh_token:'fixture-2',
    user:{...session.user,id:otherId,user_metadata:{display_name:'NeonRush'}}}
  const name='Aero Park'
  const start=[0,10],end=[.002,10.002]
  const via=[0,10.001],corner=[0,10.002]
  const requested=[start,via,corner,end]
  // The first path revisits via after the corner. The alternative follows
  // a straight line through via, simplified only after checking the stops.
  const crossing=[start,[.00004,10.001],corner,via,end]
  const selected=[start,corner,end]
  const errors=[]
  let probes=0,searches=0,writes=0,reads=0,writeScenario,saved
  const release=Promise.withResolvers()
  const held=Promise.withResolvers()
  const button=name=>page.getByRole('button',{name,exact:true})
  const retry=button('Speicher erneut prüfen')
  const olderHeld=Promise.withResolvers(),olderRelease=Promise.withResolvers()
  const olderDone=Promise.withResolvers()
  const deleteReply=Promise.withResolvers()
  let deletes=0
  let directoryReads=0,replaced=false
  let olderReads=0,archive=false,versionReads=0,removed=false
  const timestamp='2026-02-28T10:00:00.123459+00:00'
  const archiveId=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0')
  const archiveRow=n=>({...saved,id:archiveId(n),created_at:timestamp,name:n===101?'Flussweg':'Park '+n})
  const published='40000000-0000-4000-8000-000000000022'
  const sharing=[]
  let withdrawn=false
  let logins=0,inboxSession
  const email='aeropilot@example.invalid', password='Test-Only-42'
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(){throw Error('Unexpected location read')},
      watchPosition(){throw Error('Unexpected location watch')}
    }})
  })
  page.on('pageerror',error=>errors.push(error.message))
  await page.routeWebSocket('**/*',socket=>socket.close())
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,q=url.searchParams
    const get=req.method()==='GET'
    if(get&&url.origin===origin&&!path.startsWith('/api/')){
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
    }
    if(url.origin===backend&&path==='/auth/v1/token'&&q.get('grant_type')==='password'&&req.method()==='POST'){
      const body=req.postDataJSON()
      if(++logins===1&&body.email===email&&body.password===password){
        inboxSession=session
        return route.fulfill({json:{...session,expires_in:3600,token_type:'bearer'}})
      }
    }
    // The test chooses the login. A late request from the old account
    // must not select its own mock by presenting its previous token.
    if(url.origin===backend && isInboxRPC(path) && !new URL(page.url()).searchParams.has('run'))
      return unavailableInbox(route,inboxSession,'summary',errors)
    if(get&&url.origin==='https://routing.openstreetmap.de'&&!req.headers().authorization&&
        path==='/routed-foot/route/v1/driving/0.000000,10.000000;0.000000,10.001000;0.000000,10.002000;0.002000,10.002000'){
      searches++
      // The same footway appears twice, once with additional collinear
      // samples and a slower estimate. Keep exactly two distinct choices.
      const dense=[start,[0,10.0005],via,corner,[.001,10.002],end]
      const routes=[dense,crossing,requested].map((coordinates,i)=>({duration:[525,365,445][i],
        distance:lengthOf(coordinates),geometry:{type:'LineString',coordinates}}))
      return route.fulfill({headers:{'access-control-allow-origin':origin},json:{code:'Ok',routes}})
    }
    if(get&&url.origin===backend&&req.headers().authorization==='Bearer '+other.access_token){
      if(path==='/auth/v1/user')return route.fulfill({json:other.user})
      if(path==='/rest/v1/private_courses'&&q.get('user_id')==='eq.'+otherId&&q.get('select')==='id,user_id'){
        return route.fulfill({json:[]})
      }
    }
    if(get&&url.origin===backend&&req.headers().authorization==='Bearer '+other.access_token&&
        path==='/rest/v1/private_courses'&&q.get('user_id')==='eq.'+otherId&&q.get('limit')==='100'&&
        q.get('select')==='id,user_id,name,points,meters,parent_id,created_at')return route.fulfill({json:[]})
    if(url.origin===backend&&req.headers().authorization==='Bearer '+session.access_token){
      if(get&&path==='/auth/v1/user')return route.fulfill({json:session.user})
      if(get&&path==='/rest/v1/private_courses'&&q.get('user_id')==='eq.'+owner){
        if(archive&&q.get('id')==='eq.'+archiveId(101)){
          versionReads++
          return route.fulfill({json:removed?[]:[archiveRow(101)]})
        }
        if(archive&&q.get('limit')==='100'&&q.get('order')==='created_at.desc,id.asc'&&
           req.headers().prefer?.includes('count=exact')){
          const counted=range=>({'content-range':range,'access-control-expose-headers':'Content-Range'})
          if(!q.has('or')){
            directoryReads++
            if(replaced)return route.fulfill({headers:counted('0-0/1'),json:[{...archiveRow(102),name:'Park 102 am Hafen'}]})
            return route.fulfill({status:206,headers:counted('0-99/101'),
              json:Array.from({length:100},(_,i)=>archiveRow(i+1))})
          }
          if(q.get('or')===`(created_at.lt."${timestamp}",and(created_at.eq."${timestamp}",id.gt.${archiveId(100)}))`){
            if(++olderReads===1)return route.fulfill({status:503,json:{message:'Offline'}})
            if(olderReads===3){
              olderHeld.resolve()
              await olderRelease.promise
              await route.fulfill({headers:counted('0-0/1'),json:[archiveRow(101)]}).catch(()=>{})
              olderDone.resolve()
              return
            }
            return route.fulfill({headers:counted('0-0/1'),json:[archiveRow(101)]})
          }
        }
        if(q.get('select')==='id,user_id'&&q.get('limit')==='1'&&!q.has('id')){
          probes++
          if(probes===1||probes===3)return route.fulfill({status:503,json:{message:'Offline'}})
          if(probes===4){held.resolve();await release.promise}
          return route.fulfill({json:[]}).catch(()=>{})
        }
        if(saved&&q.get('id')==='eq.'+saved.id){
          reads++
          if(deletes===2)return route.fulfill({json:[]})
          if(reads===1)return route.fulfill({status:503,json:{message:'Offline'}})
          if(reads===2)return route.fulfill({json:[{...saved,points:saved.points.toReversed()}]})
          return route.fulfill({json:[saved]})
        }
      }
      if(saved&&req.method()==='POST'&&path==='/rest/v1/rpc/delete_private_course'&&
         isDeepStrictEqual(req.postDataJSON(),{p_id:saved.id,p_user_id:owner})){
        if(++deletes===1){
          await deleteReply.promise
          return route.fulfill({json:false})
        }
        // A later explicit deletion committed, but its acknowledgement was lost.
        return route.fulfill({status:502,json:{message:'Bad Gateway'}})
      }
      if(replaced&&req.method()==='POST'&&path==='/rest/v1/rpc/shared_courses'){
        const data=req.postDataJSON()
        sharing.push(data.p_action)
        if(isDeepStrictEqual(data,{p_action:'get',p_id:published,p_course:null}))
          return route.fulfill({json:withdrawn?{ok:false,items:[]}:{ok:true,items:[
            {id:published,name:'Hafenrunde',points:selected,meters:lengthOf(selected)}
          ]}})
        if(isDeepStrictEqual(data,{p_action:'mine',p_id:null,p_course:null}))
          return route.fulfill({json:{ok:true,items:[]}})
      }
      if(saved&&req.method()==='POST'&&path==='/rest/v1/rpc/shared_courses'&&
         isDeepStrictEqual(req.postDataJSON(),{p_action:'mine',p_id:null,p_course:null}))
        return route.fulfill({status:404,json:{code:'PGRST202',message:'Missing sharing interface'}})
      if(req.method()==='POST'&&path==='/rest/v1/rpc/save_private_course'){
        const body=req.postDataJSON()
        writes++
        if(isDeepStrictEqual(body,{p_user_id:owner,p_name:name,
          p_id:body.p_id,p_parent_id:null,p_points:selected})){
          if(writes===1&&writeScenario==='lost'){
            saved={id:body.p_id,user_id:owner,name,points:selected,meters:lengthOf(selected),
              parent_id:null,created_at:'2026-03-01T10:00:00Z'}
            // The server kept the route, but the acknowledgement and first lookup were lost.
            return route.fulfill({status:503,json:{message:'Lost acknowledgement'}})
          }
          if(writes===2&&writeScenario==='missing')return route.fulfill({status:404,json:{code:'PGRST202',message:
            'Could not find the function public.save_private_course(p_id, p_name, p_parent_id, p_points, p_user_id) in the schema cache'}})
        }
      }
    }
    errors.push(req.method()+' '+req.resourceType())
    return route.abort()
  })
  async function capture(state){
    const cdp=await page.context().newCDPSession(page)
    try{
      await page.evaluate(async()=>{await document.fonts.ready})
      for(const [width,height] of [[320,568],[390,844]]){
        if(state==='exit'){
          await page.setViewportSize({width,height})
          assert.ok(await page.locator('.rt-exit').evaluate(el=>{
            const box=el.getBoundingClientRect()
            return box.x>=0&&box.y>=0&&box.right<=innerWidth&&box.bottom<=innerHeight&&
              el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight&&
              [...el.querySelectorAll('button')].every(b=>b.getBoundingClientRect().height>=44)
          }))
          continue
        }
        await page.setViewportSize({width,height})
        await button('Prüfen · zu den Streckenoptionen').click()
        const safe=await page.locator('.rt-summary').evaluate(async el=>{
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
          const save=el.querySelector('.rt-commit button')
          const rect=save.getBoundingClientRect()
          const dock=document.querySelector('.aero-base').getBoundingClientRect()
          return rect.top>=0&&rect.bottom<=dock.top&&rect.height>=44&&
            [rect.top+3,rect.bottom-3].every(y=>save.contains(document.elementFromPoint(rect.x+rect.width/2,y)))&&
            el.scrollWidth<=el.clientWidth
        })
        assert.ok(safe,'Route save covered after Prüfen at '+width+' ('+state+')')
      }
      const clip=await page.locator(state==='exit'?'.rt-exit':'.rt-summary').evaluate(el=>{
        const {x,y,width,height}=el.getBoundingClientRect()
        // Capture at the actual scroll position reached by the runner.
        return {x:x+scrollX,y:y+scrollY,width,height,scale:1}
      })
      assert.ok(clip.x>=0&&clip.x+clip.width<=390)
      for(const quality of [72,51,32,15]){
        const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality,clip,captureBeyondViewport:true})
        const image=Buffer.from(data,'base64')
        if(image.length<=18*1024)return await writeFile(resolve(output,'../route-storage-'+state+'.webp'),image)
      }
      assert.fail('Editor review image exceeds budget')
    }finally{await cdp.detach()}
  }
  async function edit(expected=retry){
    if(!logins){
      for(const extra of ['&id=private','&create=1','&distance=75','#x']){
        await page.goto(origin+'/routes?create=1'+extra)
        await page.waitForURL(origin+'/login?next=/routes')
      }
    }
    await page.goto(origin+'/routes?create=1')
    if(!logins){
      const next='?next=%2Froutes%3Fcreate%3D1'
      await page.waitForURL(origin+'/login'+next)
      await page.getByRole('link',{name:'Jetzt registrieren'}).click()
      await page.waitForURL(origin+'/register'+next)
      await page.getByRole('link',{name:'Jetzt anmelden'}).click()
      await page.waitForURL(origin+'/login'+next)
      assert.deepEqual([probes,searches,writes],[0,0,0])
      // Target only the remounted sign-in form. Separate validation,
      // password exchange and client routing without logging any field.
      const login=page.getByRole('region',{name:'Bei RUNNIT anmelden',exact:true})
      const submit=login.getByRole('button',{name:'Anmelden',exact:true})
      await submit.waitFor()
      await page.evaluate(()=>document.fonts.ready)
      const pass=login.locator('#account-password')
      await login.locator('#account-email').fill(email)
      await pass.fill(password)
      assert.ok(await submit.evaluate(el=>!el.disabled && el.form?.checkValidity()),'Sign-in form not ready')
      const [reply]=await Promise.all([
        page.waitForResponse(r=>{
          const url=new URL(r.url())
          return url.origin===backend&&url.pathname==='/auth/v1/token'&&
            url.searchParams.get('grant_type')==='password'&&r.request().method()==='POST'
        }),
        submit.click()
      ])
      assert.equal(reply.status(),200)
      assert.equal(logins,1)
      await page.waitForURL(origin+'/routes?create=1',{waitUntil:'commit'})
      assert.deepEqual(errors,[])
    }
    await page.getByText('Lokale Skizze',{exact:true}).waitFor()
    const manual=page.getByText('Wegpunkt per Koordinaten')
    await manual.click()
    const input=page.getByLabel('Breitengrad, Längengrad')
    if(!searches){
      const invalid='10,0000, 0,0000'
      await input.fill(invalid)
      await button('Wegpunkt hinzufügen').click()
      await page.getByRole('status').filter({hasText:'Bei Dezimalkommas mit Semikolon trennen.'}).waitFor()
      await page.getByRole('heading',{name:'Start A setzen'}).waitFor()
      assert.equal(await input.inputValue(),invalid)
      assert.equal(writes,0)
      assert.equal(await input.getAttribute('aria-invalid'),'true')
      const manualBox=page.locator('.rt-manual[open]')
      for(const width of [320,390]){
        await page.setViewportSize({width,height:width===320?568:844})
        await page.evaluate(()=>document.fonts.ready)
        if(width===390)await input.fill('')
        await manualBox.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center'}))
        assert.ok(await manualBox.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&
          [...el.querySelectorAll('input,button')].every(control=>{
            const r=control.getBoundingClientRect()
            return r.width>=44 && r.height>=44 && control.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
          })), 'Manual entry at '+width)
        // Capture only the synthetic coordinate form. Never the sign-in screen.
        const cdp=await page.context().newCDPSession(page)
        try{
          const clip=await manualBox.evaluate(el=>{
            const {x,y,width,height}=el.getBoundingClientRect()
            return {x:x+scrollX,y:y+scrollY,width,height,scale:1}
          })
          const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality:80,clip,captureBeyondViewport:true})
          await writeFile(resolve(output,'../route-coordinates-'+width+'.webp'),Buffer.from(data,'base64'))
        }finally{await cdp.detach()}
      }
    }
    const decimal=n=>n.toFixed(4).replace('.',',')
    for(const [lon,lat] of requested){
      await input.fill(searches ? lat+', '+lon : decimal(lat)+'; '+decimal(lon))
      await button('Wegpunkt hinzufügen').click()
    }
    await manual.click()
    await button('Schnellsten Fußweg suchen').click()
    const hint=page.getByText(/Wegpunkte um bis zu 5\s*m verschoben/)
    await hint.waitFor()
    const choices=page.locator('.rt-choices button')
    assert.equal(await choices.count(),2)
    assert.match(await choices.first().textContent(),/ca\. 6 min/)
    assert.match(await choices.nth(1).textContent(),/ca\. 7 min/)
    await choices.nth(1).click()
    assert.equal(await hint.count(),0)
    await page.getByLabel('Streckenname').fill(name)
    await expected.waitFor()
  }
  try{
    await edit()
    assert.equal(logins,1)
    assert.equal(probes,1)
    assert.equal(await button('Privat').count(),0)
    async function checkDestination(label,description){
      assert.doesNotMatch(await page.locator('.rt-editor').innerText(),/\bTabs?\b/i)
      const note=await button(label).evaluate(el=>document.getElementById(el.getAttribute('aria-describedby'))?.textContent)
      assert.match(note,description)
    }
    const temporary=/App-Neustart oder Abmelden/
    // Unlike a downloaded route preview, unsaved edits must survive a
    // round trip through the background without publishing the draft.
    await page.evaluate(()=>{
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
      window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
    })
    await page.locator('dialog.runnit-session-check').waitFor({state:'hidden'})
    assert.equal(await page.getByLabel('Streckenname').inputValue(),name)
    assert.equal(await page.locator('.rt-choices button').nth(1).getAttribute('aria-pressed'),'true')
    assert.deepEqual([probes,searches,writes],[1,1,0])
    console.log('Unsaved route name and selected alternative survived suspension without a write')
    await checkDestination('Nur vorübergehend behalten',temporary)
    await capture('failed')
    const dialog=page.getByRole('dialog',{name:'Planung verlassen?'})
    const back=page.locator('.rt-titlebar a')
    await back.click()
    await dialog.waitFor()
    assert.ok(await button('Weiterplanen').evaluate(el=>el===document.activeElement))
    await capture('exit')
    await button('Weiterplanen').click()
    assert.ok(await back.evaluate(el=>el===document.activeElement))
    await page.getByRole('link',{name:'Rennen',exact:true}).click()
    await dialog.waitFor()
    await page.keyboard.press('Escape')
    await dialog.waitFor({state:'hidden'})
    assert.deepEqual([probes,searches,writes],[1,1,0])
    await retry.click()
    await button('Privat').waitFor()
    assert.equal(await page.getByLabel('Streckenname').inputValue(),name)
    assert.equal(await page.locator('.rt-choices button').nth(1).getAttribute('aria-pressed'),'true')
    assert.equal(await button('Diese Sitzung').getAttribute('aria-pressed'),'true')
    assert.equal(await button('Privat').getAttribute('aria-pressed'),'false')
    await checkDestination('Nur vorübergehend behalten',temporary)
    await capture('restored')
    await button('Privat').click()
    assert.deepEqual([probes,searches,writes],[2,1,0])
    writeScenario='lost'
    await checkDestination('Privat speichern',/Name und genauer Verlauf.*RUNNIT-Konto/)
    const editorUrl=page.url()
    await button('Privat speichern').click()
    await page.locator('.rt-summary [role=alert]').filter({hasText:/Speicherung nicht bestätigt/}).waitFor()
    assert.equal(page.url(),editorUrl)
    assert.equal(await page.getByLabel('Streckenname').inputValue(),name)
    assert.equal(await page.locator('.rt-choices button').nth(1).getAttribute('aria-pressed'),'true')
    assert.equal(await button('Privat').getAttribute('aria-pressed'),'true')
    await capture('unconfirmed')
    assert.deepEqual([writes,reads],[1,1])
    const reconnect=()=>page.evaluate(()=>window.dispatchEvent(new Event('online')))
    const reversed=page.waitForResponse(response=>response.url().startsWith(backend+'/rest/v1/private_courses?')&&
      new URL(response.url()).searchParams.get('id')==='eq.'+saved.id)
    await reconnect()
    await (await reversed).finished()
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    assert.equal(await button('Strecke öffnen').count(),0)
    assert.equal(await page.locator('.rt-editor').getAttribute('data-exit'),'unsaved')
    assert.deepEqual([writes,reads],[1,2])
    await reconnect()
    await button('Strecke öffnen').waitFor()
    await checkDestination('Strecke öffnen',/Privat in deinem RUNNIT-Konto gespeichert/)
    assert.equal(page.url(),editorUrl)
    assert.equal(await page.getByLabel('Streckenname').inputValue(),name)
    assert.equal(await page.locator('.rt-editor').getAttribute('data-exit'),null)
    assert.deepEqual([writes,reads,searches],[1,3,1])
    await capture('confirmed')
    await button('Strecke öffnen').click()
    await page.getByRole('heading',{name,exact:true}).waitFor()
    assert.equal(page.url(),origin+'/routes?id='+saved.id)
    assert.equal(writes,1)
    assert.equal(reads,4)
    // A second probe retires with its editor. Delay its response until
    // another account has opened a fresh page without the draft.
    await edit()
    const pending=page.waitForRequest(req=>req.url().startsWith(backend+'/rest/v1/private_courses?'))
    await Promise.all([pending,retry.click()])
    await page.getByText('Privater Speicher wird geprüft …').waitFor()
    let timer
    try{
      await Promise.race([held.promise,new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(new Error('Retry never reached the private storage probe')),7500)
      })])
    }finally{clearTimeout(timer)}
    assert.equal(probes,4)
    await page.evaluate(([key,other])=>localStorage.setItem(key,JSON.stringify(other)),[key,other])
    inboxSession=other
    await Promise.all([page.waitForRequest(req=>req.url().startsWith(backend+'/rest/v1/private_courses?')&&
      new URL(req.url()).searchParams.get('user_id')==='eq.'+otherId),page.reload()])
    await page.getByText('Lokale Skizze',{exact:true}).waitFor()
    release.resolve()
    assert.equal(await page.locator('.rt-editor').getAttribute('data-step'),'0')
    assert.equal(await page.evaluate(()=>[localStorage,sessionStorage].some(s=>Object.values(s)
      .some(value=>String(value).includes('Aero Park')))),false)
    // A single waypoint is already work. Discarding it must reach the
    // requested destination without writing even a partial version.
    await page.getByText('Wegpunkt per Koordinaten').click()
    await page.getByLabel('Breitengrad, Längengrad').fill('10, 0')
    await button('Wegpunkt hinzufügen').click()
    await page.getByRole('heading',{name:'Ziel B setzen'}).waitFor()
    await back.click()
    await button('Änderungen verwerfen').click()
    await page.waitForURL(origin+'/routes')
    await page.getByRole('link',{name:'Neue Strecke erstellen'}).waitFor()
    assert.equal(await page.locator('.rt-course').count(),0)
    assert.deepEqual([probes,searches,writes],[4,2,1])
    // Return to the original account in a fresh document. Only the server
    // can supply the confirmed route after the editor has been retired.
    await page.evaluate(([key,session])=>localStorage.setItem(key,JSON.stringify(session)),[key,session])
    inboxSession=session
    await page.goto(origin+'/routes?id='+saved.id)
    await page.getByRole('heading',{name,exact:true}).waitFor()
    assert.deepEqual([writes,reads,searches],[1,5,2])
    archive=true
    await page.goto(origin+'/routes')
    const older=button('Ältere Strecken laden')
    await older.waitFor()
    const cards=page.locator('.rt-course')
    assert.equal(await cards.count(),100)
    const search=page.getByRole('searchbox',{name:'Strecken suchen'})
    await search.fill('Flussweg')
    await page.getByText('Kein Treffer in den geladenen Strecken.').waitFor()
    await older.click()
    await page.getByRole('alert').filter({hasText:'Ältere Strecken'}).waitFor()
    assert.equal(olderReads,1)
    await search.fill('Park 100')
    await cards.filter({hasText:'Park 100'}).waitFor()
    await search.fill('Flussweg')
    const again=button('Erneut versuchen')
    await again.scrollIntoViewIfNeeded()
    async function directoryImage(state){
      const cdp=await page.context().newCDPSession(page)
      try{
        const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality:68})
        await writeFile(resolve(output,'../route-storage-older-'+state+'.webp'),Buffer.from(data,'base64'))
      }finally{await cdp.detach()}
    }
    await directoryImage('retry')
    await again.click()
    await cards.filter({hasText:'Flussweg'}).waitFor()
    assert.equal(await search.inputValue(),'Flussweg')
    assert.equal(await older.count(),0)
    assert.equal(await cards.count(),1)
    await search.fill('')
    assert.equal(await cards.count(),101)
    await search.fill('Flussweg')
    await cards.filter({hasText:'Flussweg'}).scrollIntoViewIfNeeded()
    await directoryImage('found')
    await cards.filter({hasText:'Flussweg'}).click()
    await page.getByRole('heading',{name:'Flussweg',exact:true}).waitFor()
    assert.deepEqual([writes,olderReads],[1,2])
    console.log('Private version 101 recovered across a failed page and reopened with the same search')
    const backToList=page.locator('.rt-route-title a[aria-label="Street Routes"]')
    await backToList.click()
    const returned=cards.filter({hasText:'Flussweg'})
    await page.locator('.rt-course:focus').filter({hasText:'Flussweg'}).waitFor()
    assert.equal(await search.inputValue(),'Flussweg')
    assert.equal(await cards.count(),1)
    assert.equal(await older.count(),0)
    assert.deepEqual([olderReads,versionReads],[2,2])
    assert.equal(page.url(),origin+'/routes')
    assert.ok(await returned.evaluate(el=>{
      const box=el.getBoundingClientRect()
      return box.top>=0&&box.bottom<=document.querySelector('.aero-dock').getBoundingClientRect().top
    }))
    await directoryImage('return')
    await search.fill('')
    assert.equal(await cards.count(),101)
    await returned.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await returned.click()
    await page.getByRole('heading',{name:'Flussweg',exact:true}).waitFor()
    await backToList.click()
    await page.locator('.rt-course:focus').filter({hasText:'Flussweg'}).waitFor()
    assert.ok(await returned.evaluate(el=>{
      const box=el.getBoundingClientRect()
      return box.top>=0&&box.bottom<=document.querySelector('.aero-dock').getBoundingClientRect().top
    }))
    await directoryImage('position')
    await returned.click()
    await page.getByRole('heading',{name:'Flussweg',exact:true}).waitFor()
    // The version disappears between reading the list and the extra ID check.
    removed=true
    await backToList.click()
    await older.waitFor()
    assert.equal(await returned.count(),0)
    assert.equal(await cards.count(),100)
    assert.deepEqual([writes,olderReads,versionReads],[1,2,6])
    assert.equal(await page.evaluate(()=>[localStorage,sessionStorage].some(s=>Object.values(s)
      .some(value=>String(value).includes('Flussweg')))||JSON.stringify(history.state).includes('Flussweg')),false)
    console.log('Private route return restored search and focus, rechecked one version and omitted a removed course')
    // A second device replaces the directory while an older page is in
    // flight. The active search stays, but no card or cursor may cross visits.
    const before=directoryReads
    await search.fill('Park 10')
    assert.equal(await cards.count(),2)
    await older.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await older.click()
    let guard
    try{
      await Promise.race([olderHeld.promise,new Promise((_,reject)=>{
        guard=setTimeout(()=>reject(new Error('Older page not requested')),7500)
      })])
    }finally{clearTimeout(guard)}
    await page.evaluate(()=>{
      Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
      window.dispatchEvent(new Event('offline'))
    })
    await page.locator('.rt-directory [role=status]').filter({hasText:'Offline.'}).waitFor()
    assert.equal(await cards.count(),0)
    assert.equal(await older.count(),0)
    assert.equal(await search.inputValue(),'Park 10')
    await page.evaluate(()=>{
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
      delete navigator.onLine
      window.dispatchEvent(new Event('online'))
      window.dispatchEvent(new Event('focus'))
    })
    assert.equal(directoryReads,before)
    replaced=true
    await page.evaluate(()=>{
      window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('online'))
    })
    await cards.filter({hasText:'Park 102 am Hafen'}).waitFor()
    olderRelease.resolve()
    await olderDone.promise
    await page.locator('dialog.runnit-session-check').waitFor({state:'hidden'})
    assert.equal(await search.inputValue(),'Park 10')
    await search.fill('')
    assert.equal(await returned.count(),0)
    assert.equal(await cards.count(),1)
    assert.equal(await older.count(),0)
    assert.deepEqual([directoryReads-before,writes,olderReads,versionReads],[1,1,3,6])
    assert.equal(page.url(),origin+'/routes')
    await cards.first().scrollIntoViewIfNeeded()
    await directoryImage('reconnect')
    console.log('Route directory: delayed page retired offline, one fresh list after pageshow, no repeated write')

    // An open confirmation belongs to the exact version seen before
    // disconnection. Never send it on reconnect or expose it during lookup.
    const disconnect=()=>page.evaluate(()=>{
      Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
      window.dispatchEvent(new Event('offline'))
    })
    const resume=()=>page.evaluate(()=>{
      delete navigator.onLine
      window.dispatchEvent(new Event('online'))
      window.dispatchEvent(new Event('focus'))
    })
    const offline=page.locator('[data-route-view=offline]')
    const noDetail=async title=>{
      await offline.getByRole('status').waitFor()
      assert.equal(await page.locator('.rt-route-title,.rt-map,.rt-history,.rt-manage').count(),0)
      assert.ok(!(await offline.innerText()).includes(title))
      assert.equal(await page.locator('a[href*="?run="],a[href*="?edit="]').count(),0)
    }
    await page.goto(origin+'/routes?id='+saved.id)
    const remove=button('Version löschen')
    const confirmDelete=button('Endgültig löschen')
    await remove.click()
    await confirmDelete.waitFor()
    const privateReads=reads
    await disconnect()
    await noDetail(name)
    assert.equal(await confirmDelete.count(),0)
    for(const [width,height] of [[320,568],[390,844]]){
      await page.setViewportSize({width,height})
      const back=offline.getByRole('link',{name:'Meine Strecken',exact:true})
      await back.waitFor()
      assert.ok(await back.evaluate(el=>{
        const rect=el.getBoundingClientRect()
        return rect.height>=44&&rect.top>=0&&rect.bottom<=innerHeight&&
          el.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))
      }),'Offline return action obstructed at '+width)
      await directoryImage('offline-'+width)
    }
    await resume()
    await remove.waitFor()
    await page.getByRole('heading',{name,exact:true}).waitFor()
    assert.equal(await confirmDelete.count(),0)
    assert.deepEqual([reads-privateReads,writes],[1,1])

    const recheck=button('Strecke erneut prüfen')
    async function noStaleActions(){
      assert.equal(await page.locator('.rt-route-title,.rt-map,.rt-history,.rt-manage').count(),0)
      assert.equal(await page.locator('a[href*="?run="],a[href*="?edit="]').count(),0)
      assert.equal(await confirmDelete.count(),0)
      assert.equal(await remove.count(),0)
      assert.ok(!(await page.locator('body').innerText()).includes(name))
    }
    await remove.click()
    await confirmDelete.click()
    await page.getByText('Strecke wird gelöscht …',{exact:true}).waitFor()
    await noStaleActions()
    deleteReply.resolve()
    await recheck.waitFor()
    await noStaleActions()
    assert.deepEqual([deletes,reads-privateReads],[1,1])
    await directoryImage('delete-unknown')
    await recheck.click()
    await remove.waitFor()
    assert.equal(await confirmDelete.count(),0)
    assert.deepEqual([deletes,reads-privateReads],[1,2])
    await remove.click()
    await confirmDelete.click()
    await recheck.waitFor()
    await noStaleActions()
    assert.deepEqual([deletes,reads-privateReads],[2,2])
    await recheck.click()
    await page.getByRole('heading',{name:'Strecke nicht verfügbar',exact:true}).waitFor()
    await noStaleActions()
    assert.deepEqual([deletes,reads-privateReads],[2,3])
    console.log('Private deletion: pending, refused and lost replies retired the path, only explicit reads followed')

    await page.goto(origin+'/routes?id=shared-'+published)
    await button('Strecke melden').click()
    const report=button('Melden und ausblenden')
    await report.waitFor()
    await disconnect()
    await noDetail('Hafenrunde')
    assert.equal(await report.count(),0)
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})))
    withdrawn=true
    await resume()
    assert.deepEqual(sharing,['get','mine'])
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})))
    await page.getByRole('heading',{name:'Strecke nicht verfügbar',exact:true}).waitFor()
    assert.deepEqual(sharing,['get','mine','get'])
    assert.equal(await page.locator('.rt-route-title,.rt-map,.rt-history').count(),0)
    assert.equal(await report.count(),0)
    assert.equal(writes,1)
    console.log('Route detail: delete and report confirmations retired offline, withdrawn share refused on return')

    // A readable metadata table with no save RPC is distinct from the lost
    // acknowledgement above. The runner can still keep the selected route.
    await edit(button('Privat'))
    await button('Privat').click()
    const path=page.locator('svg[aria-label="Streckenskizze ohne Straßen"] polyline').last()
    const geometry=await path.getAttribute('points')
    assert.equal(geometry.trim().split(' ').length,selected.length)
    assert.deepEqual([probes,searches,writes],[5,3,1])
    writeScenario='missing'
    await button('Privat speichern').click()
    const missingSave=page.getByText('Privates Speichern ist hier noch nicht verfügbar.')
    await missingSave.waitFor()
    await reconnect()
    await capture('missing-save')
    await missingSave.waitFor()
    assert.equal(page.url(),editorUrl)
    assert.equal(await page.locator('.rt-editor').getAttribute('data-exit'),'unsaved')
    assert.equal(await page.getByLabel('Streckenname').inputValue(),name)
    assert.equal(await page.locator('.rt-choices button').nth(1).getAttribute('aria-pressed'),'true')
    assert.equal(await path.getAttribute('points'),geometry)
    assert.equal(await page.getByRole('button',{name:'Privat',exact:true,disabled:false}).count(),0)
    assert.equal(await button('Privat speichern').count(),0)
    assert.equal(await button('Strecke öffnen').count(),0)
    assert.equal(writes,2)
    await checkDestination('Nur vorübergehend behalten',temporary)
    await button('Nur vorübergehend behalten').click()
    await page.waitForURL(/^http:\/\/127\.0\.0\.1:4173\/routes\?id=local-[a-f0-9-]+$/)
    await page.getByRole('heading',{name,exact:true}).waitFor()
    assert.equal(await path.getAttribute('points'),geometry)
    assert.deepEqual([searches,writes],[3,2])
    console.log('Missing save RPC: name and selected path retained only by explicit session choice, no resend')
    assert.deepEqual(errors,[])
    console.log('route storage retry ok')
  }finally{deleteReply.resolve();olderRelease.resolve();release.resolve();await page.close()}
}
