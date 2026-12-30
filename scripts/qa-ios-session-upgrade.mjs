// Browser rehearsal of two disposable offline simulator web builds. The
// transport, SDK, React entry and history remain real. The bridge and the URL
// scheme are local stand-ins. This does not certify Keychain or an iOS build.
import assert from 'node:assert/strict'
import {checkRelogin,checkTimes} from './qa-ios-relogin.mjs'
import {mkdir,readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {resolve,sep} from 'node:path'

const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const [before,after,out,regular]=process.argv.slice(2)
assert.ok(before&&after&&out&&regular,'Expected 951 dist, simulator dist, output directory and regular dist')
await mkdir(out,{recursive:true})
for(const build of [before,after]){
  const html=await readFile(resolve(build,'index.html'),'utf8')
  assert.ok(html.includes('Content-Security-Policy') && html.includes("connect-src 'self' capacitor://localhost"))
  assert.ok(html.indexOf('Content-Security-Policy')<html.indexOf('<script'))
}
const key='sb-runnit-preview-auth-token'
const proof='sb-runnit-upgrade951-auth-token'
const ghostKey='runnit:account:sprint:v1:00000000-0000-4000-8000-000000000953:60'
let savedGhost
const smoke='sb-runnit-preview-smoke-auth-token'
const vault=new Map()
const origin='http://localhost'
let original,pausedVault
async function serve(root,route,onFailure){
  const request=route.request()
  const url=new URL(request.url())
  const file=resolve(root,request.isNavigationRequest()?'index.html':'.'+url.pathname)
  if(!file.startsWith(root+sep)||url.origin!==origin||request.method()!=='GET'){
    onFailure()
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
}
// A distinct account from the 951 archive and simulator login. Model an
// older 60 m candidate's v1 receipt alongside 951's actual 75 m receipt.
// Neither the upgraded key nor its contents are supplied by this test.
const runner='00000000-0000-4000-8000-000000000954'
const race='20000000-0000-4000-8000-000000000954'
const previousKey='runnit:pending-finish:v1:'+runner
const currentKey='runnit:pending-finish:v2:'+runner
const activeKey='runnit:active-duel:v1:'+runner
const archiveKey='runnit:pending-finish:v1:00000000-0000-4000-8000-000000000951'
const control='runnit:pending-finish:v1:00000000-0000-4000-8000-000000000955'
const pending=JSON.stringify({userId:runner,duelId:race,startedAt:Date.now()-30000,timeMs:9001,targetDistanceM:60})
let archive
const stored=(page,...keys)=>page.evaluate(keys=>keys.map(k=>localStorage.getItem(k)),keys)
async function assertReceipts(page){
  assert.deepEqual(await stored(page,archiveKey,activeKey,previousKey,currentKey,control),
    [archive,race,null,pending,null])
}
async function rollback951(ctx){
  // Run the original bootstrap and its local storage sweep without
  // rerunning the simulator's first-install login/seed bridge.
  const page=await ctx.newPage()
  let errors=0,restored=false
  page.on('pageerror',()=>errors++)
  await page.exposeFunction('qaRollbackVault',(plugin,method,options)=>{
    if(plugin==='RunnitSessionVault'&&method==='readSession'&&
       [key,key+'-code-verifier',key+'-user'].includes(options.key)){
      if(options.key===key)restored=true
      return {value:vault.get(options.key)??null}
    }
    errors++
    throw Error('Rollback must use only the existing session')
  })
  await page.addInitScript(()=>{
    window.Capacitor={nativePromise:window.qaRollbackVault,isNativePlatform:()=>true,getPlatform:()=>'ios',
      isPluginAvailable:name=>name==='RunnitSessionVault'}
  })
  await page.routeWebSocket('**/*',s=>{errors++;s.close()})
  await page.route('**/*',route=>serve(resolve(before),route,()=>{errors++}))
  try{
    await page.goto(origin+'/')
    await page.locator('nav [aria-label="Angemeldet"]').first().waitFor({timeout:8000})
    // The disposable 60 m control must disappear without a v2 copy.
    // A candidate boot instead of the 951 sweep would migrate it.
    await assertReceipts(page)
    assert.deepEqual(await stored(page,control.replace(':v1:',':v2:'),key),[null,null])
    assert.equal(errors,0)
    assert.ok(restored&&vault.get(key)===original)
  }finally{await page.close()}
}

// Save the heading's initial layout before the browser presents it. A
// screenshot after the bridge handshake alone can miss an entrance fade.
function observeRouteHeading(){
  const observer=new MutationObserver(()=>{
    const sign=document.querySelector('.rt-hero .rt-sign')
    if(!sign)return
    observer.disconnect()
    const style=getComputedStyle(sign)
    const {left,top}=sign.getBoundingClientRect()
    window.qaRouteHeading={opacity:style.opacity,transform:style.transform,left,top}
  })
  observer.observe(document.documentElement,{childList:true,subtree:true})
}

async function checkRouteHeading(page,compact=false){
  const layout=await page.locator('.rt-hero .rt-sign').evaluate(sign=>{
    const {left,top}=sign.getBoundingClientRect()
    const lines=Array.from(sign.querySelectorAll('h1 span'),line=>line.getBoundingClientRect())
    const tip=document.querySelector('.run-tip[data-view="/routes"]')?.getBoundingClientRect()
    const modes=document.querySelector('.rt-modes').getBoundingClientRect()
    return {first:window.qaRouteHeading,left,top,opacity:getComputedStyle(sign).opacity,
      clear:lines.length===2 && lines.every(line=>line.width>0 && line.left>=0 && line.right<=innerWidth &&
        line.top>=(tip?.bottom??0) && line.bottom<=modes.top)}
  })
  if(!compact){
    assert.equal(layout.first.opacity,'1')
    assert.equal(layout.first.transform,'none')
    assert.ok(Math.abs(layout.first.left-layout.left)<1 && Math.abs(layout.first.top-layout.top)<1,
      'Route heading moved during entry')
  }
  assert.equal(layout.opacity,'1')
  assert.ok(layout.clear,'Street Routes heading clipped or covered at '+page.viewportSize().width)
}

const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER||undefined})
try{
  const ctx=await browser.newContext({viewport:{width:402,height:874},serviceWorkers:'block',reducedMotion:'no-preference'})
  for(const [phase,expected] of [
    ['951',['legacy']],['upgrade',['intro','home','denied']],
    ['verify',['account-verify']],['restore',['account-home','account-sprint','account-routes','account-rankings','account-profile','account-creator','account-exit']]
  ]){
    const page=await ctx.newPage()
    const restoreCDP=phase==='restore'?await ctx.newCDPSession(page):null
    const insets={top:62,bottom:34,left:0,right:0}
    if(phase==='restore'){
      await restoreCDP.send('Emulation.setSafeAreaInsetsOverride',{insets})
      // Only the regular account restart gets stale WebView entries. The
      // preceding verify launch saved the owner's haptic preference as off.
      await page.addInitScript(({origin,key})=>{
        if(window!==window.top||location.origin!==origin)return
        const pulse='runnit:street:v1:'+JSON.stringify(['00000000-0000-4000-8000-000000000953','pulse'])
        const display='runnit:qa:display'
        sessionStorage.setItem(display,'compact')
        const legacy=[key,key+'-code-verifier',key+'-user']
        const stores=[localStorage,sessionStorage]
        const names=store=>Array.from({length:store.length},(_,i)=>store.key(i))
        for(const store of stores)for(const name of legacy)store.setItem(name,'synthetic-stale-entry')
        const seeded=stores.every(store=>legacy.every(name=>names(store).includes(name)))
        // Check key names only. Allow the simulator's absence checks after
        // removal, but fail even if the SDK catches an earlier read attempt.
        let attempted=false
        const get=Storage.prototype.getItem
        Storage.prototype.getItem=function(name){
          if(legacy.includes(name)&&names(this).includes(name)){
            attempted=true
            throw Error('Unexpected legacy auth read')
          }
          return get.call(this,name)
        }
        window.qaLegacyState=()=>({
          seeded,attempted,
          cleared:stores.every(store=>names(store).every(name=>!legacy.includes(name))),
          settings:localStorage.getItem(pulse)==='off'&&sessionStorage.getItem(display)==='compact'
        })
      },{origin,key})
    }
    const root=resolve(phase==='951'?before:after)
    const steps=[], impacts=[]
    let errors=0
    page.on('pageerror',()=>errors++)
    await page.routeWebSocket('**/*',s=>{errors++;s.close()})
    await page.route('**/*',route=>serve(root,route,()=>{errors++}))
    const done=Promise.withResolvers()
    let pendingStart=Promise.withResolvers()
    let holdSensors=false, completeNextRead=false
    const readStarted=Promise.withResolvers(), armStarted=Promise.withResolvers()
    const releaseSensors=Promise.withResolvers()
    let pendingStop=Promise.withResolvers()
    const probeCalls=[]
    let localRun
    let delayStart=false, delayStop=false, rejectStop=false, runCount=0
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
          assert.equal(phase,'upgrade')
          if(steps.at(-1)==='home'){
            assert.equal(method,'startProbe')
            return {status:'permission-denied'}
          }
          assert.equal(steps.at(-1),'denied')
          if(method==='startProbe'){
            assert.ok(!localRun)
            probeCalls.push(method)
            if(delayStart)await pendingStart.promise
            localRun={runId:'00000000-0000-4000-8000-00000000000'+(++runCount),
              status:'running',elapsedMs:1000,gpsFixes:1,rejectedFixes:0,accuracyM:3,
              motionSamples:50,motionGaps:0,motionAvailable:true}
            return localRun
          }
          assert.equal(options.runId,localRun.runId)
          if(holdSensors && (method==='readProbe'||method==='armSprint')){
            const oldRun=localRun
            if(method==='readProbe')readStarted.resolve()
            else armStarted.resolve()
            await releaseSensors.promise
            if(method==='readProbe')return {...oldRun,status:'interrupted'}
            return {...oldRun,sprint:{targetM:Number(options.targetM),accepted:0,rejected:0,
              distanceM:0,finishMs:null,invalid:false}}
          }
          if(method==='readProbe'){
            if(!completeNextRead)return localRun
            completeNextRead=false
            const result={...localRun,status:'completed',elapsedMs:30000}
            localRun=undefined
            return result
          }
          assert.equal(method,'stopProbe')
          probeCalls.push(method)
          if(delayStop){
            delayStop=false
            const stopping=localRun
            await pendingStop.promise
            return stopping // Invalid acknowledgement, still running.
          }
          if(rejectStop){rejectStop=false;return localRun}
          const result={...localRun,status:'stopped'}
          localRun=undefined
          return result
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
          // Fork the actual SDK-written session before the simulator checks
          // recover it unchanged and eventually sign out.
          pausedVault=new Map(vault)
          assert.equal(JSON.parse(original).user.id,'00000000-0000-4000-8000-000000000953')
        }
        assert.ok(label==='account-exit'?!vault.has(key):vault.get(key)===original)
        if(phase==='restore'){
          assert.deepEqual(await page.evaluate(()=>window.qaLegacyState()),
            {seeded:true,attempted:false,cleared:true,settings:true})
        }else assert.ok(!await page.evaluate(k=>localStorage.getItem(k)!==null||sessionStorage.getItem(k)!==null,key))
        if(label==='home'||label==='account-home'){
          assert.match(await page.locator('.sr-home h1').innerText(),/AeroPilot/)
          assert.equal(await page.locator('.sr-distances [aria-pressed=true]').getAttribute('aria-label'),
            label==='home'?'100 Meter':'60 Meter')
        }
        // No replay in the legacy installation. Only the first candidate
        // launch after the upgrade creates this synthetic training ghost.
        if(label==='legacy'||label==='home'){
          assert.equal(await page.evaluate(k=>localStorage.getItem(k),ghostKey),null)
        }
        if(label==='account-verify'){
          savedGhost=await page.evaluate(k=>localStorage.getItem(k),ghostKey)
          const trace=JSON.parse(savedGhost)
          assert.deepEqual(Object.keys(trace).sort(),['points','timeMs'])
          assert.equal(trace.timeMs,8000)
          assert.deepEqual(trace.points.map(p=>[p.m,p.ms]),[[0,0],[15,2300],[30,4200],[45,6100],[60,8000]])
          assert.ok(trace.points.every(p=>Object.keys(p).sort().join(',')==='m,ms'))
        }
        if(label==='account-sprint'||label==='account-routes'){
          assert.ok(savedGhost)
          assert.equal(await page.evaluate(k=>localStorage.getItem(k),ghostKey),savedGhost)
        }
        if(label==='account-sprint'){
          assert.ok(await page.getByRole('button',{name:'Ghost-Replay ansehen',exact:true}).isVisible())
          assert.equal(await page.locator('.sr-races').evaluate(el=>getComputedStyle(el).paddingTop),'62px')
          const button=await page.getByRole('button',{name:'Laufbahn suchen'}).boundingBox()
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
          assert.ok(await board.locator('.ranking-more:not([open]) > summary').isVisible())
          assert.equal(await board.locator('.ranking-tools a').count(),4)
          assert.ok(await board.locator('.ranking-tools').isHidden())
          assert.ok(await board.locator('.soc-board-lock').isVisible())
          assert.doesNotMatch(await board.innerText(),/AeroPilot|Dein Rang|75 m/)
        }
        if(label==='account-profile')await checkTimes(page)
        if(label==='account-creator'){
          assert.equal(new URL(page.url()).pathname,'/runner')
          assert.equal(await page.locator('.kit-models [aria-pressed=true]').innerText().then(s=>s.toLowerCase()),'frau')
          const artKey='runnit:street:v1:'+JSON.stringify(['00000000-0000-4000-8000-000000000953','runnerArt'])
          assert.deepEqual(await page.evaluate(key=>{
            const saved=JSON.parse(localStorage.getItem(key))
            return [saved?.rig,saved?.look?.model]
          },artKey),['rcb2',1])
          const preview=page.locator('.kit-preview')
          await preview.locator('canvas.kit-canvas:visible,.kit-render-status[data-failed]').waitFor({state:'visible'})
          assert.equal(await preview.locator('svg').count(),0)
          assert.equal(await preview.locator('canvas.kit-canvas').count(),1)
          assert.equal(await preview.locator('canvas.kit-canvas').getAttribute('data-team'),'Zoe')
          if(await preview.locator('.kit-render-status[data-failed]').count()){
            assert.equal(await preview.locator('canvas:visible').count(),0)
            assert.ok(await preview.getByRole('button',{name:'3D erneut laden'}).isVisible())
          }
        }
        await page.screenshot({path:resolve(out,label+'.png')})
        if(label==='account-sprint')await page.evaluate(observeRouteHeading)
        if(label==='account-routes'){
          await checkRouteHeading(page)
          const viewport=page.viewportSize()
          try{
            await restoreCDP.send('Emulation.setSafeAreaInsetsOverride',{insets:{}})
            await page.setViewportSize({width:320,height:568})
            await checkRouteHeading(page,true)
            await page.screenshot({path:resolve(out,'account-routes-320.png')})
          }finally{
            await page.setViewportSize(viewport)
            await restoreCDP.send('Emulation.setSafeAreaInsetsOverride',{insets})
          }
        }
        steps.push(label)
        console.log(label,'ok')
        if(steps.length===expected.length)done.resolve()
        return label==='home'?{checkDeniedLocation:true}:{}
      }catch(error){
        errors++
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
        // Return through the real native link, with a stub for browser GPS.
        // No API call is allowed before explicit preparation. Retain the old
        // callbacks so a late fix can be delivered after watch retirement.
        await page.evaluate(()=>{
          const field={watches:[],cleared:[]}
          window.qaField=field
          Object.defineProperty(navigator,'geolocation',{value:{
            watchPosition(ok,fail){return field.watches.push({ok,fail})-1},
            clearWatch(id){field.cleared.push(id)}
          }})
        })
        await probe.getByRole('link',{name:/GPS-Feldtest/}).click()
        const field=page.locator('main')
        const distance=field.locator('#gps-distance')
        await distance.waitFor()
        const watch=()=>page.evaluate(()=>[window.qaField.watches.length,...window.qaField.cleared])
        const prepare=field.getByRole('button',{name:'GPS vorbereiten',exact:true})
        const captureField=async name=>{
          for(const [width,height] of [[402,874],[320,568],[440,956],[844,390],[390,844]]){
            if(width===320)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{}})
            await page.setViewportSize({width,height})
            await page.evaluate(async()=>{
              await document.fonts.ready
              await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
            })
            assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
            assert.ok(await field.evaluate(el=>{
              const controls=el.querySelectorAll('.field-start .aero-cta, #gps-distance, [role=status], a[href="/native-sensors"]')
              return controls.length===4 && [...controls].every(item=>{
                const r=item.getBoundingClientRect()
                return r.height>=(item.matches('[role=status]')?1:44) && r.top>=0 && r.bottom<=innerHeight &&
                  item.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
              })
            }), 'Field test controls clipped at '+width)
            await page.screenshot({path:resolve(out,'field-'+name+'-'+width+'.png')})
          }
          await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:62,bottom:34,left:0,right:0}})
        }
        assert.deepEqual(await distance.locator('option').evaluateAll(options=>options.map(o=>o.value)),['50','60','100'])
        await distance.selectOption('60')
        await captureField('idle')
        assert.deepEqual(await watch(),[0])
        await prepare.click()
        await page.evaluate(()=>window.qaField.watches[0].fail({code:1}))
        await field.getByRole('status').filter({hasText:'Standortzugriff verweigert'}).waitFor()
        assert.deepEqual(await watch(),[1,0])
        assert.equal(await distance.inputValue(),'60')
        await captureField('denied')
        await page.emulateMedia({reducedMotion:'reduce'})
        await page.evaluate(()=>document.documentElement.style.fontSize='125%')
        await page.setViewportSize({width:320,height:568})
        await distance.selectOption('100')
        await page.screenshot({path:resolve(out,'field-large.png'),fullPage:true})
        assert.equal(await distance.inputValue(),'100')
        assert.ok(await distance.evaluate(select=>{
          const option=select.selectedOptions[0]
          const style=getComputedStyle(select)
          const measure=document.createElement('canvas').getContext('2d')
          measure.font=style.font
          // Allow space for the platform selection arrow as well as padding.
          const space=select.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-24
          return option.text==='100 m' && measure.measureText(option.text).width<=space &&
            document.documentElement.scrollWidth<=innerWidth
        }), 'Large type clips the 100 m option')
        await distance.selectOption('60')
        await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'))
        await page.setViewportSize({width:402,height:874})
        await prepare.click()
        const fix=i=>page.evaluate(index=>window.qaField.watches[index].ok({
          timestamp:Date.now(),coords:{latitude:48,longitude:10,accuracy:4,speed:null}
        }),i)
        await fix(0)
        const start=field.getByRole('button',{name:'Jetzt Testlauf starten'})
        assert.equal(await start.count(),0)
        await fix(1)
        const accuracy=field.getByText(/Geschätzte Genauigkeit am Start/)
        await accuracy.waitFor()
        await start.waitFor({state:'detached',timeout:6500})
        assert.equal(await accuracy.count(),0)
        assert.deepEqual(await watch(),[2,0])
        await fix(1)
        await start.click()
        await field.getByRole('button',{name:'Test abbrechen'}).waitFor()
        assert.equal(await field.locator('a[href="/native-sensors"]').count(),0)
        await field.getByRole('button',{name:'Test abbrechen'}).click()
        assert.deepEqual(await watch(),[2,0,1])
        await field.getByText(/Beim Wechsel gehen die Messwerte/).waitFor()
        assert.equal(await field.locator('a[href="/native-sensors"]').count(),1)
        const download=page.waitForEvent('download')
        await field.getByRole('button',{name:/Testbericht speichern/}).click()
        const exported=JSON.parse(await readFile(await (await download).path(),'utf8'))
        assert.equal(exported.stopReason,'manual')
        assert.equal(exported.durationSeconds,null)
        assert.doesNotMatch(JSON.stringify(exported),/latitude|longitude|coords|trackPoints/i)
        await field.getByRole('button',{name:/Zurücksetzen/}).click()
        await prepare.click()
        await field.locator('a[href="/native-sensors"]').click()
        await probe.waitFor()
        await fix(2)
        assert.deepEqual(await watch(),[3,0,1,2])
        assert.match(await probe.getByRole('status').innerText(),/Bereit für/)
        console.log('field test navigation, expiry, retry, cancellation, export and watch cleanup ok')
        const activate=probe.getByRole('button',{name:'Sensortest starten'})
        const back=probe.getByRole('link',{name:/GPS-Feldtest/})
        const status=probe.getByRole('status')
        await activate.click()
        await probe.locator('#native-target').waitFor()
        await page.screenshot({path:resolve(out,'probe-active.png')})
        delayStop=true
        await back.click()
        await status.filter({hasText:'wird beendet'}).waitFor()
        assert.ok(await activate.isDisabled())
        assert.ok(await probe.getByRole('button',{name:'Beenden'}).isDisabled())
        await back.dispatchEvent('click')
        pendingStop.resolve()
        await status.filter({hasText:'Stopp nicht bestätigt'}).waitFor()
        assert.equal(await probe.locator('dl').count(),0)
        assert.ok(await activate.isDisabled())
        await page.screenshot({path:resolve(out,'probe-stop-retry.png')})
        await probe.getByRole('button',{name:'Stopp erneut versuchen'}).click()
        await status.filter({hasText:'Sensortest beendet.'}).waitFor()
        rejectStop=true
        await activate.click()
        await probe.locator('#native-target').waitFor()
        await back.click()
        await status.filter({hasText:'Stopp nicht bestätigt'}).waitFor()
        await back.click()
        await distance.waitFor()
        assert.deepEqual(probeCalls,['startProbe','stopProbe','stopProbe','startProbe','stopProbe','stopProbe'])
        assert.equal(localRun,undefined)
        await field.locator('a[href="/native-sensors"]').click()
        delayStart=true
        await activate.click()
        await back.click()
        await status.filter({hasText:'Start wird abgebrochen'}).waitFor()
        pendingStart.resolve()
        await distance.waitFor()
        assert.deepEqual(probeCalls.slice(6),['startProbe','stopProbe'])
        assert.equal(localRun,undefined)
        assert.deepEqual(await watch(),[3,0,1,2])
        console.log('native return, deferred stop, invalid acknowledgement and explicit retry ok')
        // A start acknowledged after pagehide still owns a native run.
        await field.locator('a[href="/native-sensors"]').click()
        pendingStart=Promise.withResolvers()
        pendingStop=Promise.withResolvers()
        delayStop=true
        await activate.click()
        await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
        await status.filter({hasText:'Start unterbrochen'}).waitFor()
        pendingStart.resolve()
        // Leave the stop unresolved past the actual request deadline.
        await status.filter({hasText:'wird beendet'}).waitFor()
        await status.filter({hasText:'Stopp nicht bestätigt'}).waitFor({timeout:22000})
        assert.ok(await activate.isDisabled())
        await probe.getByRole('button',{name:'Stopp erneut versuchen'}).click()
        await status.filter({hasText:'Sensortest beendet.'}).waitFor()
        assert.equal(localRun,undefined)

        pendingStop.resolve()
        // Neither the old read nor arm reply should be needed to poll a new run.
        await page.evaluate(()=>{
          const call=window.Capacitor.nativePromise
          window.retiredReplies=[]
          window.Capacitor.nativePromise=async(plugin,method,options)=>{
            const reply=await call(plugin,method,options)
            if(method==='armSprint'||(method==='readProbe'&&reply?.status==='interrupted')){
              // Notify after the bridge promise and its handlers have settled.
              setTimeout(()=>window.retiredReplies.push(method),0)
            }
            return reply
          }
        })
        delayStart=false
        holdSensors=true
        const waitForCall=async signal=>{
          let timeout
          try{
            await Promise.race([signal.promise,new Promise((_,fail)=>{
              timeout=setTimeout(()=>fail(Error('Expected sensor call')),8000)
            })])
          }finally{clearTimeout(timeout)}
        }
        await activate.click()
        await waitForCall(readStarted)
        await probe.getByRole('button',{name:'Testlauf starten',exact:true}).click()
        await waitForCall(armStarted)
        await probe.getByRole('button',{name:'Beenden'}).click()
        await status.filter({hasText:'Sensortest beendet.'}).waitFor()
        holdSensors=false
        completeNextRead=true
        await activate.click()
        await status.filter({hasText:'Messung abgeschlossen.'}).waitFor({timeout:8000})
        releaseSensors.resolve()
        await page.waitForFunction(()=>window.retiredReplies.includes('armSprint')&&
          window.retiredReplies.includes('readProbe'),null,{timeout:5000})
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
        assert.equal(await status.innerText(),'Messung abgeschlossen.')
        assert.equal(localRun,undefined)
        assert.ok(await activate.isEnabled())
        await back.click()
        await distance.waitFor()
        console.log('late start after pagehide and restart without retired sensor replies ok')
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
    if(phase==='951'){
      const [saved,...empty]=await stored(page,archiveKey,activeKey,previousKey,currentKey,control)
      archive=saved
      assert.equal(JSON.parse(archive).targetDistanceM,75)
      assert.deepEqual(empty,[null,null,null,null])
      await page.evaluate(([a,r,k,p])=>{
        localStorage.setItem(a,r)
        localStorage.setItem(k,p)
      },[activeKey,race,previousKey,pending])
      assert.deepEqual(await stored(page,previousKey,currentKey),[pending,null])
    }else{
      await assertReceipts(page)
      if(phase==='upgrade'){
        const legacyControl=JSON.stringify({...JSON.parse(pending),userId:control.split(':').at(-1),
          duelId:'20000000-0000-4000-8000-000000000955'})
        await page.evaluate(([k,p])=>localStorage.setItem(k,p),[control,legacyControl])
        assert.deepEqual(await stored(page,control),[legacyControl])
      }
      if(phase==='verify')console.log('951 → candidate → 951 → candidate: 75 m and 60 m recovery records preserved')
    }
    await page.close()
    if(phase==='upgrade')await rollback951(ctx)
  }
  assert.deepEqual([...vault.keys()],[proof])
  await checkRelogin({ctx,root:resolve(regular),out,vault,pausedVault,key,proof,original,ghostKey,savedGhost,origin,serve})
  await ctx.close()
}finally{await browser.close()}
