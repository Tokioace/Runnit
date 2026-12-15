// Browser rehearsal of two disposable offline simulator web builds. The
// transport, SDK, React entry and history remain real. The bridge and the URL
// scheme are local stand-ins. This does not certify Keychain or an iOS build.
import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {resolve,sep} from 'node:path'

const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const [before,after,out]=process.argv.slice(2)
assert.ok(before&&after&&out,'Expected 951 dist, simulator dist and output directory')
await mkdir(out,{recursive:true})
for(const build of [before,after]){
  const html=await readFile(resolve(build,'index.html'),'utf8')
  assert.ok(html.includes('Content-Security-Policy') && html.includes("connect-src 'self' capacitor://localhost"))
  assert.ok(html.indexOf('Content-Security-Policy')<html.indexOf('<script'))
}
const key='sb-runnit-preview-auth-token'
const proof='sb-runnit-upgrade951-auth-token'
const smoke='sb-runnit-preview-smoke-auth-token'
const vault=new Map()
const origin='http://localhost'
let original
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER||undefined})
try{
  const ctx=await browser.newContext({viewport:{width:402,height:874},serviceWorkers:'block',reducedMotion:'no-preference'})
  for(const [phase,expected] of [
    ['951',['legacy']],['upgrade',['intro','home','denied']],
    ['verify',['account-verify']],['restore',['account-home','account-sprint','account-routes','account-rankings','account-profile','account-creator','account-exit']]
  ]){
    const page=await ctx.newPage()
    if(phase==='restore'){
      const cdp=await ctx.newCDPSession(page)
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:62,bottom:34,left:0,right:0}})
    }
    const root=resolve(phase==='951'?before:after)
    const steps=[], impacts=[]
    let errors=0
    page.on('pageerror',()=>errors++)
    await page.routeWebSocket('**/*',s=>{errors++;s.close()})
    await page.route('**/*',async route=>{
      const request=route.request()
      const url=new URL(request.url())
      const file=resolve(root,request.isNavigationRequest()?'index.html':'.'+url.pathname)
      if(!file.startsWith(root+sep)||url.origin!==origin||request.method()!=='GET'){
        errors++
        return route.abort()
      }
      if(!file.endsWith('.js'))return route.fulfill({path:file})
      // Chromium cannot navigate to an iOS custom scheme. Only adapt
      // the exact local scheme comparisons in the intercepted JS response.
      const body=(await readFile(file,'utf8'))
        .replaceAll('`capacitor:`','`http:`')
        .replaceAll('`capacitor://localhost`','`http://localhost`')
        .replaceAll('`capacitor://localhost/`','`http://localhost/`')
        .replaceAll('`capacitor://localhost/native-sensors`','`http://localhost/native-sensors`')
      return route.fulfill({contentType:'text/javascript',body})
    })
    const done=Promise.withResolvers()
    await page.exposeFunction('qaBridge',async(plugin,method,options)=>{
      try{
        if(plugin==='RunnitHaptics'){
          impacts.push([method,options])
          return {}
        }
        if(plugin==='RunnitSensorProbe'){
          if(method==='previewPing'){
            if(phase==='951')return {ready:true}
            if(phase==='upgrade')return {ready:true,upgrade951:true}
            return {ready:false,account:phase}
          }
          assert.equal(method,'startProbe')
          assert.equal(phase,'upgrade')
          assert.equal(steps.at(-1),'home')
          return {status:'permission-denied'}
        }
        assert.equal(plugin,'RunnitSessionVault')
        if(method!=='previewSmokeComplete'){
          const k=options.key
          assert.ok([key,proof,smoke,key+'-code-verifier',key+'-user'].includes(k))
          if(method==='readSession')return {value:vault.get(k)??null}
          if(method==='writeSession'){
            assert.ok(phase==='951'||k===smoke,'Candidate must recover the session without replacing it')
            vault.set(k,options.value)
          }else{
            assert.equal(method,'removeSession')
            if(k===key)assert.equal(steps.at(-1),'account-creator')
            vault.delete(k)
          }
          return {}
        }
        const label=phase==='951'?'legacy':options.surface
        assert.equal(label,expected[steps.length])
        if(label==='legacy'){
          assert.ok(vault.has(proof)&&vault.has(key))
          original=vault.get(key)
          assert.equal(JSON.parse(original).user.id,'00000000-0000-4000-8000-000000000953')
        }
        assert.ok(label==='account-exit'?!vault.has(key):vault.get(key)===original)
        assert.ok(!await page.evaluate(k=>localStorage.getItem(k)!==null||sessionStorage.getItem(k)!==null,key))
        if(label==='home'||label==='account-home'){
          assert.match(await page.locator('.sr-home h1').innerText(),/AeroPilot/)
          assert.equal(await page.locator('.sr-distances [aria-pressed=true]').getAttribute('aria-label'),
            label==='home'?'100 Meter':'60 Meter')
        }
        if(label==='account-sprint'){
          assert.equal(await page.locator('.sr-races').evaluate(el=>getComputedStyle(el).paddingTop),'62px')
          const button=await page.getByRole('button',{name:'In der Nähe suchen'}).boundingBox()
          const dock=await page.locator('.aero-base').boundingBox()
          assert.ok(button && dock && button.height>=44 && button.y+button.height<=dock.y)
        }
        if(label==='account-routes'){
          assert.equal(new URL(page.url()).pathname,'/routes')
          assert.equal(await page.getByRole('navigation',{name:'Streckenverwaltung'}).count(),1)
          const course=page.getByRole('link',{name:/Aero Park.*491 m.*eigene Version/})
          assert.equal(await course.count(),1)
          const box=await course.boundingBox()
          const dock=await page.locator('.aero-base').boundingBox()
          assert.ok(box && dock && box.y+box.height<=dock.y)
        }
        if(label==='account-rankings'){
          assert.equal(new URL(page.url()).pathname,'/leaderboard')
          const board=page.locator('.account-rankings')
          assert.equal(await board.locator('.soc-tabs button[aria-pressed=true]').textContent(),'60 m')
          assert.equal(await board.locator('.soc-line[data-rank] bdi').textContent(),'NeonRush')
          assert.equal(await board.locator('.soc-line[data-rank] strong').textContent(),'8,42 s')
          assert.equal(await board.locator('.ranking-tools a,.soc-board-lock').count(),4)
          assert.doesNotMatch(await board.innerText(),/AeroPilot|Dein Rang|75 m/)
        }
        if(label==='account-profile')assert.match(await page.locator('.st-last').innerText(),/12,34 s/)
        if(label==='account-creator'){
          assert.equal(new URL(page.url()).pathname,'/runner')
          assert.equal(await page.locator('.kit-models [aria-pressed=true]').innerText().then(s=>s.toLowerCase()),'frau')
          assert.ok(await page.locator('canvas.kit-canvas:visible,svg.kit-model:visible').first().isVisible())
        }
        await page.screenshot({path:resolve(out,label+'.png')})
        steps.push(label)
        console.log(label,'ok')
        if(steps.length===expected.length)done.resolve()
        return label==='home'?{checkDeniedLocation:true}:{}
      }catch(error){
        done.reject(error)
        throw Error('Bridge assertion failed')
      }
    })
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'vibrate',{value:undefined})
      window.Capacitor={nativePromise:window.qaBridge,isNativePlatform:()=>true,getPlatform:()=>'ios',
        isPluginAvailable:name=>['RunnitSensorProbe','RunnitSessionVault','RunnitHaptics'].includes(name)}
    })
    let timer
    try{
      await page.goto(origin+'/')
      await Promise.race([done.promise,new Promise((_,fail)=>{
        timer=setTimeout(()=>fail(Error('Missing marker in '+phase)),55000)
      })])
      assert.deepEqual(impacts,[])
      if(phase==='upgrade'){
        const cdp=await ctx.newCDPSession(page)
        const probe=page.locator('main.native-probe')
        for(const [width,height] of [[320,568],[390,844],[440,956],[844,390],[402,874]]){
          if(width===402)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:62,bottom:34,left:0,right:0}})
          await page.setViewportSize({width,height})
          await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
          await page.screenshot({path:resolve(out,'sensor-'+width+'.png')})
          assert.match(await probe.getByRole('status').innerText(),/Standortzugriff verweigert/)
          assert.ok(await probe.evaluate(el=>document.documentElement.scrollWidth<=innerWidth &&
            [...el.querySelectorAll('button, a, [role=status]')].every(item=>{
              const box=item.getBoundingClientRect()
              const interactive=item.matches('a,button')
              return box.height>=(interactive?44:1) && box.top>=0 && box.bottom<=innerHeight &&
                (item.matches(':disabled') || item.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)))
            })), 'Sensor actions outside the viewport at '+width)
        }
      }
      if(phase==='verify'){
        // Separate browser-only check after the verify marker, before restart.
        await page.locator('.sr-portrait').click()
        await page.locator('.st-options a[href="/settings"]').click()
        const control=page.getByRole('checkbox',{name:'Haptik · Reaktion & Ziel'})
        await control.waitFor()
        assert.equal(await control.isChecked(),false)
        await control.check()
        await page.screenshot({path:resolve(out,'account-haptics.png')})
        await control.uncheck()
        assert.deepEqual(impacts,[['feedback',{kind:'preview',page:'/settings'}]])
      }
      assert.deepEqual(steps,expected)
      assert.equal(errors,0)
    }catch(error){
      await page.screenshot({path:resolve(out,phase+'-failure.png')}).catch(()=>{})
      throw error
    }finally{clearTimeout(timer)}
    await page.close()
  }
  assert.deepEqual([...vault.keys()],[proof])
  await ctx.close()
}finally{await browser.close()}
