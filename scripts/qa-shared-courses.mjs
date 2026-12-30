// node scripts/qa-shared-courses.mjs dist /tmp/shared-courses
// Regular offline build, two isolated SDK sessions. All HTTP is intercepted.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'
import { lengthOf } from '../src/street/geometry.ts'
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'

const origin='http://127.0.0.1:4173'
const routes=origin+'/routes'
const discover=routes+'?discover=1'
const backend='https://runnit-preview.invalid'
const rpc='/rest/v1/rpc/shared_courses'
const fields='id,user_id,name,points,meters,parent_id,created_at'
function account(n,display_name){
  const id='10000000-0000-4000-8000-00000000000'+n
  const session_id='20000000-0000-4000-8000-00000000000'+n
  const token=Buffer.from(JSON.stringify({sub:id,session_id})).toString('base64url')
  return {access_token:'header.'+token+'.sig',refresh_token:'fixture-'+n,expires_at:Math.floor(Date.now()/1000)+3600,
    user:{id,user_metadata:{display_name},app_metadata:{provider:'email'},aud:'authenticated'}}
}
const owner=account(1,'AeroPilot'), guest=account(2,'NeonRush')
function course(id,name,points){
  return {id,name,points,meters:lengthOf(points),user_id:owner.user.id,parent_id:null,created_at:'2026-03-01T10:00:00Z'}
}
const primary=course('30000000-0000-4000-8000-000000000001','Aero Park',[[0,10],[0,10.002],[0.002,10.002]])
const second=course('30000000-0000-4000-8000-000000000002','Küstenrunde',[[0,11],[0.002,11],[0.002,11.002],[0,11]])
const secondId='40000000-0000-4000-8000-000000000002'
const privateURL=routes+'?id='+primary.id
const sharedURL=id=>routes+'?id=shared-'+id

async function scenario(browser,root,output,review,width,height){
  const errors=[], calls=[],slots=[]
  const gate=Promise.withResolvers()
  const reportGate=Promise.withResolvers()
  const delayed=width===440
  let failList=false, attempt
  let published,withdrawn=false,reported=false,deniedPrivateReads=0
  const count=action=>calls.filter(c=>c===action).length
  function shared(session,args){
    const {p_action:action,p_id:id}=args
    assert.deepEqual(args,{p_action:action,p_id:['list','mine'].includes(action)?null:id,
      p_course:action==='publish'?primary.id:null})
    calls.push(action)
    const ok=items=>({ok:true,items})
    const links=()=>[
      ...(published&&!withdrawn?[{id:published,course_id:primary.id}]:[]),
      {id:secondId,course_id:second.id}
    ]
    switch(action){
      case 'mine':
        return ok(session===owner?links().map(row=>({...row,name:row.course_id===primary.id?primary.name:second.name})):[])
      case 'publish':
        assert.equal(session,owner)
        assert.equal(published,undefined)
        assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
        assert.ok(![primary.id,second.id,secondId].includes(id))
        published=id
        return ok([{id,course_id:primary.id}])
      case 'withdraw':
        assert.equal(session,owner)
        assert.equal(id,published)
        assert.equal(withdrawn,false)
        withdrawn=true
        gate.resolve()
        return ok([])
      case 'report':
        assert.equal(session,guest)
        assert.equal(id,secondId)
        assert.equal(reported,false)
        reported=true
        return ok([])
      case 'get':
      case 'list': {
        if(action==='get')assert.ok(id===published||id===secondId)
        const items=links().filter(link=>(action==='list'||id===link.id)&&
          !(session===guest&&reported&&link.id===secondId)).map(link=>{
            const {name,points,meters}=link.id===secondId?second:primary
            return {id:link.id,name,points,meters}
          })
        return action==='get'&&!items.length?{ok:false,items:[]}:ok(items)
      }
      default:throw Error('Unexpected shared_courses action')
    }
  }

  async function open(session){
    const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'})
    await context.exposeBinding('unexpectedGPS',()=>errors.push('GPS before consent'))
    await context.addInitScript(deny=>{
      window.copied=[]
      Object.defineProperty(navigator,'clipboard',{value:{
        async writeText(value){
          window.copied.push(value)
          if(deny)throw Error('Unavailable')
        }
      }})
    },width===320)
    await context.addInitScript(auth=>{
      localStorage.setItem('sb-runnit-preview-auth-token',JSON.stringify(auth))
      const unexpected=()=>{window.unexpectedGPS();throw Error('GPS before consent')}
      Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:unexpected,watchPosition:unexpected}})
    },session)
    await context.routeWebSocket('**/*',socket=>socket.close())
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname,q=url.searchParams
      const get=req.method()==='GET'
      if(get&&url.origin===origin&&!path.startsWith('/api/')){
        const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
        if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
      }
      if(url.origin===backend&&req.headers().authorization==='Bearer '+session.access_token){
        if(delayed && session===guest){
          if(get && path==='/rest/v1/duels' && q.get('select')==='id' && req.headers().prefer?.split(',').some(v=>v.trim()==='count=exact') &&
              q.get('status')==='in.(open,matched)' && q.get('limit')==='1' &&
              q.get('or')==='(host_user_id.eq.'+guest.user.id+',challenger_user_id.eq.'+guest.user.id+')')
            return route.fulfill({json:[],headers:{'content-range':'*/0','access-control-expose-headers':'Content-Range'}})
          if(req.method()==='POST' && path==='/rest/v1/rpc/route_training_slot'){
            const body=req.postDataJSON(),action=body.p_action
            if(action==='claim')attempt=body.p_attempt_id
            const expected=['probe','claim','release'][slots.length]
            try{
              assert.equal(action,expected)
              if(action!=='probe')assert.match(attempt,/^[0-9a-f-]{36}$/)
              assert.deepEqual(body,{p_action:action,p_user_id:guest.user.id,
                p_generation:action==='probe'?null:8,p_attempt_id:action==='probe'?null:attempt})
            }catch(error){errors.push(error.message);return route.abort()}
            slots.push(action)
            if(action==='claim')await gate.promise
            return route.fulfill({json:{ok:true,generation:8,ttl_ms:action==='claim'?60000:0}})
          }
        }
        if(isInboxRPC(path)&&!new URL(page.url()).searchParams.has('run'))
          return unavailableInbox(route,session,'summary',errors)
        if(req.method()==='POST'&&path===rpc&&!url.search){
          try{
            const args=req.postDataJSON()
            if(failList && args.p_action==='list')return route.fulfill({status:503,json:{message:'Offline'}})
            const json=shared(session,args)
            // A lost response must not replay a write. Require exact readback.
            if(width===320 && args.p_action==='report'){
              await reportGate.promise
              return route.fulfill({status:502,json:{message:'Gateway timeout'}})
            }
            if(width===320 && ['publish','withdraw'].includes(args.p_action))
              return route.fulfill({status:502,json:{message:'Gateway timeout'}})
            return route.fulfill({json})
          }
          catch(error){errors.push(error.message);return route.abort()}
        }
        if(get&&path==='/auth/v1/user')return route.fulfill({json:session.user})
        if(get&&path==='/rest/v1/private_courses'&&q.get('user_id')==='eq.'+session.user.id){
          const rows=session===owner?[primary,second]:[]
          if(q.get('select')==='id,user_id'&&q.get('limit')==='1'&&!q.has('id'))
            return route.fulfill({json:rows.slice(0,1).map(({id,user_id})=>({id,user_id}))})
          if(q.get('select')===fields){
            if(q.get('limit')==='100'&&!q.has('id')&&q.get('order')==='created_at.desc,id.asc')
              return route.fulfill({json:rows,headers:{'content-range':rows.length?'0-1/2':'*/0',
                'access-control-expose-headers':'Content-Range'}})
            if(q.get('id')==='eq.'+primary.id){
              if(session===guest)deniedPrivateReads++
              return route.fulfill({json:rows.slice(0,1)})
            }
          }
        }
      }
      errors.push(req.method()+' '+url.origin+path)
      return route.abort()
    })
    const page=await context.newPage()
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(7500)
    const button=name=>page.getByRole('button',{name,exact:true})
    const link=name=>page.getByRole('link',{name})
    const heading=name=>page.getByRole('heading',{level:1,name,exact:true})
    async function shot(name,target){
      await target.waitFor()
      if(['open-code','manual-code'].includes(name)){
        assert.ok(await target.evaluate(el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight),
          'Code must be readable without scrolling')
      }
      await page.evaluate(async()=>{await document.fonts.ready})
      await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow at '+width)
      assert.equal(await page.evaluate(()=>[sessionStorage,localStorage].some(storage=>
        Object.values(storage).some(value=>/Aero Park|Küstenrunde|10[.]002|11[.]002/.test(value)))),false,'Stored geometry or name')
      await page.screenshot({path:resolve(output,name+'-'+width+'.png'),animations:'disabled'})
      if(['report-unknown','withdrawn-training'].includes(name)){
        const cdp=await context.newCDPSession(page)
        try{
          const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality:75})
          await writeFile(resolve(review,'shared-'+name+'-'+width+'.webp'),Buffer.from(data,'base64'))
        }finally{await cdp.detach()}
      }
      assert.deepEqual(errors,[])
    }
    return {page,button,link,heading,shot,context}
  }

  const author=await open(owner), viewer=await open(guest)
  const {page,link,button,heading,shot}=viewer
  const first=link(/Aero Park/), other=link(/Küstenrunde/)
  const missing=heading('Strecke nicht verfügbar')
  const train=link('GPS-Training')
  const start=button('Start A finden')
  async function noStartAccess(){
    assert.equal(await page.locator('.rt-start-guide,.rt-start-lobby').count(),0)
    assert.equal(await button('Startlobby öffnen').count(),0)
    assert.equal(await button('Lauf starten').count(),0)
  }
  const publish=author.button('Strecke freigeben')
  const withdraw=author.button('Freigabe zurückziehen')
  async function readOnly(){
    assert.equal(await link(/Neue Version|bearbeiten/i).count(),0)
    assert.equal(await page.getByRole('button',{name:/löschen|Strecke freigeben|Freigabe zurückziehen/i}).count(),0)
  }
  async function unavailable(name){
    await missing.waitFor()
    assert.doesNotMatch(await page.locator('body').innerText(),/Aero Park|Küstenrunde/)
    assert.equal(await train.count(),0)
    assert.equal(await start.count(),0)
    await noStartAccess()
    await readOnly()
    await shot(name,missing)
  }
  async function openPrimary(){
    const before=count('get')
    await first.click()
    await page.waitForURL(sharedURL(published))
    await heading(primary.name).waitFor()
    await train.waitFor()
    assert.ok(count('get')>before,'Shared detail must read its own version')
    await readOnly()
    assert.equal(await page.locator('a[href*="'+primary.id+'"]').count(),0)
  }

  try{
    await author.page.goto(privateURL)
    await author.heading(primary.name).waitFor()
    const visibility=author.button('Freigabe verwalten')
    await visibility.waitFor()
    await author.page.evaluate(async()=>{await document.fonts.ready})
    if(height>=800){
      assert.ok(await visibility.evaluate(el=>{
        const rect=el.getBoundingClientRect()
        const x=rect.left+rect.width/2
        return rect.height>=44 && rect.top>=0 && rect.bottom<=innerHeight &&
          [rect.top+3,rect.bottom-3].every(y=>el.contains(document.elementFromPoint(x,y)))
      }),'Management must be fully reachable above the dock on first view')
    }
    await visibility.click()
    await publish.click()
    const confirm=author.button('Jetzt freigeben')
    await author.shot('confirm',confirm)
    assert.ok(count('mine')>0)
    assert.equal(count('publish'),0)
    await confirm.click()
    await author.page.getByText(/Für RUNNIT-Mitglieder sichtbar/).first().waitFor()
    await author.shot('published',withdraw)
    assert.equal(count('publish'),1)
    assert.deepEqual(await author.page.evaluate(()=>window.copied),[])
    await author.button('Streckencode kopieren').click()
    const copied=await author.page.evaluate(()=>window.copied)
    assert.deepEqual(copied,[published])
    if(width===320){
      const manual=author.page.getByLabel('Streckencode zum Kopieren')
      assert.equal(await manual.inputValue(),published)
      await author.shot('manual-code',manual)
    }else await author.page.getByText(/Code kopiert/).waitFor()

    await page.goto(privateURL)
    await unavailable('private-denied')
    assert.ok(deniedPrivateReads>0)
    await page.goto(routes)
    await link('Community-Strecken').click()
    await page.waitForURL(discover)
    await first.waitFor()
    await other.waitFor()
    const search=page.getByRole('searchbox')
    await shot('discover',first)
    const beforeCode=count('get')
    await page.getByText('Streckencode eingeben',{exact:true}).click()
    const input=page.getByLabel('Streckencode',{exact:true})
    await input.fill('https://example.invalid/routes?id='+primary.id)
    await button('Strecke öffnen').click()
    await page.getByText(/Prüfe den vollständigen Code/).waitFor()
    assert.equal(count('get'),beforeCode)
    await input.fill(' '+copied[0].toUpperCase()+' ')
    await shot('open-code',input)
    await button('Strecke öffnen').click()
    await page.waitForURL(sharedURL(published))
    await heading(primary.name).waitFor()
    await readOnly()
    assert.ok(count('get')>beforeCode)
    await page.goto(discover)
    await first.waitFor()
    const lists=count('list')
    assert.ok(lists>0)
    await search.fill('Kein Treffer')
    await first.waitFor({state:'hidden'})
    assert.equal(await other.count(),0)
    await search.fill('aErO')
    await first.waitFor()
    assert.equal(await other.count(),0)
    await shot('search',first)
    assert.equal(count('list'),lists,'Search must stay local')
    await openPrimary()
    await shot('detail',heading(primary.name))
    const detailReads=count('get')
    await train.click()
    await page.waitForURL(routes+'?run=shared-'+published)
    await start.waitFor()
    assert.ok(count('get')>detailReads,'Training must recheck the shared version')
    assert.ok(await start.isDisabled())
    await noStartAccess()
    await shot('training',start)

    // A separate shared version lets us distinguish a viewer report from owner withdrawal.
    await page.goto(discover)
    await other.click()
    await page.waitForURL(sharedURL(secondId))
    await heading(second.name).waitFor()
    await button('Strecke melden').click()
    const report=button('Melden und ausblenden')
    await shot('report',report)
    assert.equal(count('report'),0)
    if(width===320){
      await report.click()
      await page.getByText('Meldung wird gesendet …',{exact:true}).waitFor()
      assert.equal(await heading(second.name).count(),0)
      assert.equal(await train.count(),0)
      reportGate.resolve()
      const recheck=button('Zugriff erneut prüfen')
      await shot('report-unknown',recheck)
      assert.doesNotMatch(await page.locator('body').innerText(),/Küstenrunde/)
      assert.equal(await train.count(),0)
      assert.equal(await report.count(),0)
      const reads=count('get')
      await recheck.click()
      await unavailable('report-rechecked')
      assert.equal(count('get'),reads+1)
    }else{
      const response=page.waitForResponse(r=>r.url()===backend+rpc&&r.request().postDataJSON().p_action==='report')
      await report.click()
      assert.ok((await response).ok())
      await page.waitForURL(discover)
    }
    assert.equal(count('report'),1)
    await page.goto(sharedURL(secondId))
    await unavailable('reported')
    await page.goto(discover)
    await first.waitFor()
    assert.equal(await other.count(),0)
    await openPrimary()

    // Test both the open detail and a stale pre-start screen on withdrawal.
    if(width===320||delayed){
      await train.click()
      await start.waitFor()
      await page.getByRole('checkbox',{name:'Strecke und Auslauf vor Ort geprüft'}).check()
      assert.equal(await start.isEnabled(),true)
      await noStartAccess()
    }
    failList=delayed
    await author.page.goto(discover)
    if(delayed)await author.page.getByText('Community-Strecken nicht verfügbar',{exact:true}).waitFor()
    await author.button('Meine Freigaben').click()
    const manage=author.page.getByRole('link',{name:'Aero Park verwalten'})
    await author.shot('management',manage)
    await manage.click()
    await author.page.waitForURL(privateURL)
    await author.button('Freigabe verwalten').click()
    if(delayed){
      const claim=page.waitForRequest(req=>req.url()===backend+'/rest/v1/rpc/route_training_slot' &&
        req.postDataJSON().p_action==='claim')
      await start.click()
      await claim
      await noStartAccess()
    }
    const before=count('get')
    const released=delayed?page.waitForResponse(r=>r.url()===backend+'/rest/v1/rpc/route_training_slot' &&
      r.request().postDataJSON().p_action==='release'):null
    await withdraw.click()
    await author.shot('withdrawn',publish)
    assert.equal(count('withdraw'),1)
    if(width===320)await start.click()
    else if(!delayed)await train.click()
    await unavailable('withdrawn-training')
    if(released)assert.ok((await released).ok())
    assert.deepEqual(slots,delayed?['probe','claim','release']:[])
    assert.ok(count('get')>before,'Stale detail must not admit GPS training')
    await page.goto(sharedURL(published))
    await unavailable('withdrawn-detail')
    assert.equal(count('publish'),1)
    assert.deepEqual(errors,[])
    console.log(width,'ok: explicit share, isolated private version, discovery, training recheck, report and withdrawal')
  }catch(error){
    console.error({width,calls,errors})
    for(const [label,target] of [['viewer',viewer],['author',author]])
      await target.page.screenshot({path:resolve(output,'failure-'+label+'.png')}).catch(()=>{})
    throw error
  }finally{
    gate.resolve()
    reportGate.resolve()
    await viewer.context.close()
    await author.context.close()
  }
}

export async function inspectSharedCourses(browser,root,output,review=output){
  await mkdir(output,{recursive:true})
  for(const [width,height] of [[390,844],[320,568],[440,956]])await scenario(browser,root,output,review,width,height)
}

if(import.meta.main){
  const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
  const [dist,output]=process.argv.slice(2)
  assert.ok(dist&&output,'Expected offline preview dist and screenshot directory')
  const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
  try{await inspectSharedCourses(browser,resolve(dist),output)}
  finally{await browser.close()}
}
