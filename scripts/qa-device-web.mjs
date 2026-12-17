// Disposable regular app build. No Apple signing, Vercel identity, hosted
// credentials or real legal content. Never copy this output into an app.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtemp, readdir, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {resolve,sep} from 'node:path'
import {previewEnvironment,verifyPreviewBundle,verifyStreetAssets} from './build-native-preview-web.mjs'
import {inboxRPC,unavailableInbox} from './qa-inbox-unavailable.mjs'

const origin='http://127.0.0.1:4173'
const titles={privacy:'Datenschutz',terms:'Nutzungsbedingungen',imprint:'Impressum'}
const pages={version:'QA 1',...Object.fromEntries(Object.entries(titles).map(([key,title])=>[key,{
  title,sections:[{heading:'Synthetische Prüfung',body:'Nur zur Layoutprüfung. Kein gültiger Rechtstext.'},
    {heading:'Darstellung',body:'<strong>Text</strong>\n'+'Referenz'.repeat(11)}]
}]))}

export async function rehearseDeviceWeb(check){
  // Vite reads .env independently of the process environment.
  assert.ok(!(await readdir('.')).some(file=>/^\.env(?:\.production)?(?:\.local)?$/.test(file)),
    'Use a clean fixture checkout without local build configuration')
  const config={...previewEnvironment({}),VITE_SHARED_COURSES_TEST:'false',VITE_IOS_PREVIEW_SMOKE:'false',
    VITE_LEGAL_PAGES_ENABLED:'true',VITE_APPROVED_LEGAL_PAGES_JSON:JSON.stringify(pages),
    VITE_ACCOUNT_DELETION_REQUESTS_ENABLED:'true'}
  const root=await mkdtemp(resolve(tmpdir(),'runnit-web-fixture-'))
  try{
    execFileSync(process.execPath,['node_modules/vite/bin/vite.js','build','--outDir',root,'--logLevel','error'],{
      env:{PATH:process.env.PATH,NODE_ENV:'production',...config},stdio:'inherit',timeout:120000})
    verifyPreviewBundle(root,config)
    verifyStreetAssets(root)
    assert.ok(!(await readdir(root)).includes('runnit-build.json'))
    await check(root,config.VITE_SUPABASE_URL)
  }finally{await rm(root,{recursive:true,force:true})}
}

export async function checkAccountRequest(browser,output,session){
  await rehearseDeviceWeb(async(root,backend)=>{
    const context=await browser.newContext({viewport:{width:320,height:568},serviceWorkers:'block',
      isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
    const errors=[]
    const owner=session.user.id
    let requests=0,unconfirmed=false,confirmed=false,archiveRead=false
    await context.routeWebSocket('**/*',socket=>socket.close())
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname
      if(url.origin===origin&&req.method()==='GET'&&!path.startsWith('/api/')){
        const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
        if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(()=>route.abort())
      }
      if(url.origin===backend&&req.headers().authorization==='Bearer '+session.access_token){
        if(path===inboxRPC)return unavailableInbox(route,session,'summary',errors)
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
            return route.fulfill({json:[]})
          }
          if(path==='/auth/v1/user')return route.fulfill({json:session.user})
          if(path==='/rest/v1/users')return route.fulfill({json:[{id:owner,leaderboard_opt_in:false}]})
          if(['/rest/v1/ghost_run_sessions','/rest/v1/duel_results','/rest/v1/duels'].includes(path))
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
        if(!(name in titles)){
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
        if(path==='privacy')await page.goto(origin+'/'+path)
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
      await page.evaluate(account=>{
        localStorage.setItem('sb-runnit-preview-auth-token',JSON.stringify(account))
        localStorage.setItem('runnit:street:v1:'+JSON.stringify([account.user.id,'tour']),'done')
      },session)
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
      console.log('Offline legal pages and ambiguous account request verified. No hosted service used.')
    }finally{await context.close()}
  })
}
if(import.meta.main)await rehearseDeviceWeb(async()=>console.log('Synthetic device web assets verified. Temporary output discarded.'))
