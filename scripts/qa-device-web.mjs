// Disposable regular app build. No Apple signing, Vercel identity, hosted
// credentials or real legal content. Never copy this output into an app.
import assert from 'node:assert/strict'
import {mkdtemp, readdir, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {resolve,sep} from 'node:path'
import {buildOfflineDeviceReview} from './build-native-preview-web.mjs'
import {isInboxRPC,unavailableInbox} from './qa-inbox-unavailable.mjs'

const origin='http://127.0.0.1:4173'
const titles={privacy:'Datenschutz',terms:'Nutzungsbedingungen',imprint:'Impressum'}
const pages={version:'QA 1',...Object.fromEntries(Object.entries(titles).map(([key,title])=>[key,{
  title,sections:[{heading:'Synthetische Prüfung',body:'Nur zur Layoutprüfung. Kein gültiger Rechtstext.'},
    {heading:'Darstellung',body:'<strong>Text</strong>\n'+'Referenz'.repeat(11)}]
}]))}

export async function rehearseDeviceWeb(check,{account=true}={}){
  const root=await mkdtemp(resolve(tmpdir(),'runnit-web-fixture-'))
  try{
    const backend=buildOfflineDeviceReview(root,account ? pages : null)
    assert.ok(!(await readdir(root)).includes('runnit-build.json'))
    await check(root,backend)
  }finally{await rm(root,{recursive:true,force:true})}
}

export async function checkAccountRequest(browser,output,session){
  await rehearseDeviceWeb(async(root,backend)=>{
    const context=await browser.newContext({viewport:{width:320,height:568},serviceWorkers:'block',
      isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
    const errors=[]
    const owner=session.user.id
    const anon='preview-not-a-real-key',probe='/rest/v1/rpc/runnit_sprint_capability'
    const archive={id:'75000000-0000-4000-8000-000000000001',user_id:owner,
      occurred_at:'2025-12-01T10:00:00Z',target_distance_m:75,time_ms:12340,steps_count:42,distance_m:75}
    const personal={id:'10000000-0000-4000-8000-000000000002',user_id:owner,
      occurred_at:'2025-11-30T10:00:00Z',target_distance_m:100,time_ms:13240,steps_count:53,distance_m:100}
    const probes=[]
    let signedIn=false,requests=0,unconfirmed=false,confirmed=false,archiveRead=false
    await context.routeWebSocket('**/*',socket=>socket.close())
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname
      if(url.origin===origin&&req.method()==='GET'&&!path.startsWith('/api/')){
        const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
        if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
      }
      const headers=req.headers()
      const authorized=url.origin===backend&&headers.apikey===anon&&
        headers.authorization==='Bearer '+(signedIn?session.access_token:anon)
      // 951 before the server upgrade. Each boot must probe with its own session.
      if(authorized&&path===probe&&!url.search&&req.method()==='POST'&&req.postData()==='{}'&&
          headers['x-client-info']==='runnit/sprint-60-v1'){
        probes.push(signedIn?'owner':'guest')
        return route.fulfill({status:404,json:{code:'PGRST202',message:'Function not found'}})
      }
      if(authorized&&signedIn){
        if(isInboxRPC(path))return unavailableInbox(route,session,'summary',errors)
        if(path==='/rest/v1/account_deletion_requests'){
          if(req.method()==='GET'&&url.searchParams.get('user_id')==='eq.'+owner&&
             url.searchParams.get('select')==='user_id,requested_at'){
            if(requests&&!confirmed){
              unconfirmed=true
              return route.fulfill({status:403,json:{message:'Offline fixture'}})
            }
            return route.fulfill({json:confirmed?[{user_id:owner,requested_at:'2026-01-02T12:00:00Z'}]:[]})
          }
          if(req.method()==='POST'&&++requests===1&&JSON.stringify(req.postDataJSON())===JSON.stringify({user_id:owner}))
            return route.fulfill({status:502,json:{message:'Response lost'}})
        }
        if(req.method()==='GET'){
          // Enabling deletion also loads the surviving runner's private archive.
          if(path==='/rest/v1/archived_personal_duel_times'&&url.searchParams.get('user_id')==='eq.'+owner&&
             url.searchParams.get('select')==='id,user_id,occurred_at,target_distance_m,time_ms,steps_count,distance_m'){
            archiveRead=true
            return route.fulfill({json:[archive,personal]})
          }
          if(path==='/auth/v1/user')return route.fulfill({json:session.user})
          if(path==='/rest/v1/users'&&url.searchParams.get('id')==='eq.'+owner)
            return route.fulfill({json:[{id:owner,leaderboard_opt_in:false}]})
          if(['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path)&&
             url.searchParams.get('user_id')==='eq.'+owner)
            return route.fulfill({json:[]})
        }
      }
      errors.push(req.method()+' '+path)
      return route.abort()
    })
    try{
      const page=await context.newPage()
      page.setDefaultTimeout(7500)
      page.on('pageerror',err=>errors.push(err.name))
      const capture=async name=>{
        await page.evaluate(async()=>{await document.fonts.ready})
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
        if(!Object.hasOwn(titles,name)&&name!=='archive'){
          const close=page.getByRole('button',{name:'Dialog schließen',exact:true})
          assert.ok(await close.evaluate(el=>{
            const box=el.getBoundingClientRect()
            return box.height>=44 && box.width>=44 && box.top>=0 &&
              el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
          }),'Close control unreachable in '+name)
        }
        const cdp=await context.newCDPSession(page)
        try{
          const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality:80})
          await writeFile(resolve(output,'../device-'+name+'.webp'),Buffer.from(data,'base64'))
        }finally{await cdp.detach()}
      }
      for(const [path,title] of Object.entries(titles)){
        if(path==='privacy')await Promise.all([page.waitForResponse(backend+probe),page.goto(origin+'/'+path)])
        else await page.locator('nav[aria-label="Rechtliche Informationen"] a[href="/'+path+'"]').click()
        const heading=page.getByRole('heading',{name:title,exact:true,level:1})
        await heading.waitFor()
        assert.ok(await heading.evaluate(el=>document.activeElement===el),'Legal page focus did not follow navigation')
        assert.equal(await page.locator('.account-legal nav a').count(),3)
        await page.waitForFunction(()=>window.scrollY===0)
        await page.getByText('<strong>Text</strong>',{exact:false}).waitFor()
        await capture(path)
      }
      assert.equal(requests,0)
      assert.deepEqual(probes,['guest'])
      assert.equal(archiveRead,false)
      await page.evaluate(account=>{
        localStorage.setItem('sb-runnit-preview-auth-token',JSON.stringify(account))
        localStorage.setItem('runnit:street:v1:'+JSON.stringify([account.user.id,'tour']),'done')
      },session)
      signedIn=true
      await page.goto(origin+'/stats')
      const history=page.locator('.st-history')
      const row=history.locator('.st-ledger .st-row')
      await row.first().waitFor()
      assert.equal(await row.count(),1)
      assert.deepEqual(probes,['guest','owner'])
      assert.equal(archiveRead,true)
      assert.match(await row.textContent(),/100 m · Eigenzeit/)
      assert.doesNotMatch(await history.innerText(),/75 m|12,34 s/)
      assert.equal(await history.getByRole('button',{name:'75 m',exact:true}).count(),0)
      assert.match(await row.textContent(),/Archiv/)
      assert.equal(await history.locator('a[href*="distance=75"]').count(),0)
      await history.getByRole('button',{name:'100 m',exact:true}).click()
      await page.waitForURL(origin+'/stats?distance=100')
      assert.equal(await history.locator('.st-quickest,.st-trend').count(),0)
      await row.click()
      const result=history.locator('.st-result')
      await result.waitFor()
      assert.equal(await result.locator('.st-verdict h2').textContent(),'Deine Zeit')
      assert.equal(await result.locator('.st-verdict b').textContent(),'13,24 s')
      assert.equal(await history.locator('.st-race-pair,.st-gap,.st-card,a[href*="distance=75"]').count(),0)
      assert.equal(await result.getByRole('button').count(),0)
      assert.equal(await result.getByRole('link',{name:'Nochmal'}).getAttribute('href'),'/races?mode=solo&distance=100')
      assert.equal(await result.locator('.st-metrics').getAttribute('href'),'/dna?distance=100')
      await capture('archive')
      assert.equal(requests,0)
      archiveRead=false
      await page.goto(origin+'/profile?classic=1')
      const button=name=>page.getByRole('button',{name,exact:true})
      await button('Kontoeinstellungen öffnen').click()
      await button('Konto dauerhaft löschen').click()
      const input=page.locator('#confirm-account-deletion')
      const submit=button('Löschung beantragen')
      await input.fill('Test')
      assert.equal(await submit.isDisabled(),true)
      await input.fill('LÖSCHEN')
      await submit.scrollIntoViewIfNeeded()
      await capture('request')
      await submit.click()
      const status=button('Status prüfen')
      await status.waitFor()
      assert.equal(unconfirmed,true)
      assert.equal(await input.count(),0)
      assert.equal(await submit.count(),0)
      await status.scrollIntoViewIfNeeded()
      await capture('unclear')
      confirmed=true
      await status.click()
      const receipt=page.getByText(/Dein Konto ist noch nicht gelöscht/)
      await receipt.waitFor()
      await receipt.scrollIntoViewIfNeeded()
      await capture('receipt')
      assert.equal(requests,1)
      assert.deepEqual(errors,[])
      assert.equal(archiveRead,true)
      assert.deepEqual(probes,['guest','owner','owner'])
      console.log('Offline 951 probes, legal pages, private 100 m result and retired distance exclusion and ambiguous account request verified. No hosted service used.')
    }finally{await context.close()}
  })
}
if(import.meta.main)await rehearseDeviceWeb(async()=>console.log('Synthetic device web assets verified. Temporary output discarded.'))
