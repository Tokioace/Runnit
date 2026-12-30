// node scripts/qa-account-street.mjs dist /tmp/account-street
// Production entry, synthetic sessions, intercepted HTTP only. No live map or routing service.
import { trainingTime } from '../src/lib/raceTimeDisplay.ts'
import { teamLook } from '../src/street/motion/studio/teamLook.ts'
import { inspectFinishJumps, inspectLiveLead } from './qa-account-duel.mjs'
import { createDistrict } from './street-qa-district.mjs'
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
import { checkInPageChoices } from './qa-in-page-choice.mjs'
import { captureFinishLayout, watchTrainingProgress } from './qa-training-progress.mjs'
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const [dist, output] = process.argv.slice(2)
assert.ok(dist && output, 'Expected offline preview dist and screenshot directory')
await mkdir(output, {recursive:true})
const root = resolve(dist)
const origin = 'http://127.0.0.1:4173'
const sessionKey = 'sb-runnit-preview-auth-token'
function account(n, display_name) {
  const id = '10000000-0000-4000-8000-00000000000'+n
  const session_id = '20000000-0000-4000-8000-00000000000'+n
  const payload = Buffer.from(JSON.stringify({sub:id,session_id})).toString('base64url')
  return {
    access_token:'header.'+payload+'.sig', refresh_token:'fixture-'+n, expires_at:Math.floor(Date.now()/1000)+3600,
    user:{id,user_metadata:{display_name},app_metadata:{provider:'email'},aud:'authenticated'}
  }
}
const owner = account(1, 'AeroPilot')

async function inspectLoginChange(page){
  // One live tab, same user. A token refresh may retain the draft, a new
  // login must discard it. No password is ever submitted in this probe.
  await page.goto(origin+'/profile?classic=1')
  const trigger=page.getByRole('button',{name:'Kontoeinstellungen öffnen'})
  const modal=page.locator('dialog.rp-modal-backdrop')
  for(const [width,height] of [[320,568],[390,844]]){
    await page.setViewportSize({width,height})
    await trigger.press('Enter')
    const entry=modal.getByRole('button',{name:/Ranglisten-Datenschutz/i})
    await entry.waitFor()
    await page.evaluate(()=>document.fonts.ready.then(()=>true))
    assert.ok(await entry.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.top>=0 && r.bottom<=innerHeight && [r.top+5,r.bottom-5].every(y=>
        el.contains(document.elementFromPoint(r.left+r.width/2,y)))
    }),'Privacy unavailable without scrolling at '+width)
    await modal.locator('.rp-login-portrait svg[data-view=portrait]').waitFor()
    assert.equal(await modal.locator('.rp-login-email small').count(),0,'No verification status without an address')
    const audio=modal.locator('.rp-account-audio summary')
    const effects=modal.getByRole('slider',{name:'Rennsignale'})
    assert.equal(await effects.isVisible(),false)
    const rename=modal.getByRole('button',{name:'Anzeigenamen bearbeiten'})
    assert.ok(await rename.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.bottom<=innerHeight && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }),'Nickname control should be reachable before scrolling at '+width)
    await captureGhost(page,'account-privacy-'+width)
    await page.keyboard.press('Tab')
    assert.ok(await entry.evaluate(el=>document.activeElement===el))
    await page.keyboard.press('Tab')
    assert.ok(await audio.evaluate(el=>document.activeElement===el))
    await page.keyboard.press('Enter')
    await effects.waitFor()
    const value=await effects.inputValue()
    await captureGhost(page,'account-sound-'+width)
    await audio.click()
    await effects.waitFor({state:'hidden'})
    await audio.click()
    assert.equal(await effects.inputValue(),value)
    await audio.click()
    await entry.click()
    await page.getByRole('dialog',{name:/Privatsphäre/i}).waitFor()
    await page.waitForFunction(()=>document.querySelector('dialog input[type=checkbox]:enabled'))
    assert.equal(await modal.getByRole('checkbox').isChecked(),false)
    await page.keyboard.press('Escape')
    await modal.waitFor({state:'hidden'})
  }
  await trigger.click()
  const edit=modal.getByRole('button',{name:'Passwort ändern'})
  await edit.click()
  const input=modal.locator('#new-account-password')
  await input.fill('fixture-draft')
  async function notifyLogin(event,n,label) {
    const claims={sub:owner.user.id,session_id:'20000000-0000-4000-8000-00000000000'+n,iat:1}
    const access_token='header.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.fixture'
    owner.access_token=access_token
    owner.user={...owner.user,user_metadata:{display_name:label},email:'synthetic-runner-at-the-finish-line@fixture.invalid',
      email_confirmed_at:'2026-02-01T10:00:00Z'}
    await page.evaluate(([key,event,session])=>{
      localStorage.setItem(key,JSON.stringify(session))
      const channel=new BroadcastChannel(key)
      channel.postMessage({event,session})
      channel.close()
    },[sessionKey,event,owner])
    await page.locator('.rp-hub-name').filter({hasText:label}).waitFor()
  }
  await notifyLogin('TOKEN_REFRESHED',1,'NeonRefresh')
  assert.equal(await input.inputValue(),'fixture-draft')
  await notifyLogin('SIGNED_IN',3,'NeonReturn')
  await modal.waitFor({state:'hidden'})
  await page.setViewportSize({width:320,height:568})
  await trigger.click()
  await modal.getByText('E-Mail-Adresse bestätigt',{exact:true}).waitFor()
  assert.ok(await modal.locator('.rp-login-email').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await captureGhost(page,'account-email-320')
  await edit.click()
  assert.equal(await input.inputValue(),'')
}

async function captureGhost(page,name){
  const session=await page.context().newCDPSession(page)
  try{
    const {data}=await session.send('Page.captureScreenshot',{format:'webp',quality:74})
    await writeFile(resolve(output,'../'+name+'.webp'),Buffer.from(data,'base64'))
  }finally{await session.detach()}
}

// Split a real Chromium gesture around a history response or finish frame.
// A normal tap() would release immediately, before the layout changes.
async function hold(button,input,during,release='touchEnd'){
  const view=button.page()
  if(input==='mouse'){
    await button.hover()
    await view.mouse.down()
    try{await during()}finally{await view.mouse.up()}
    return
  }
  await button.scrollIntoViewIfNeeded()
  const point=await button.evaluate(el=>{
    const r=el.getBoundingClientRect()
    window.soloGesture=[]
    for(const type of ['pointerdown','pointerup','pointercancel','click']){
      el.addEventListener(type,event=>window.soloGesture.push([type,event.pointerType]),{once:true})
    }
    return {x:r.x+r.width/2,y:r.y+r.height/2,id:1}
  })
  const touch=await view.context().newCDPSession(view)
  try{
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]})
    try{
      // No animation-frame polling while the demo clock is paused.
      assert.deepEqual(await view.evaluate(()=>window.soloGesture),[['pointerdown','touch']])
      await during()
    }finally{await touch.send('Input.dispatchTouchEvent',{type:release,touchPoints:[]})}
  }finally{await touch.detach()}
}

// Same offline application and intercepted account as the other checks.
// The guest can sample the stadium without requesting any sensor or login.
async function checkHomeJourney(context,errors){
  const view=await context.newPage()
  view.setDefaultTimeout(12000)
  view.on('pageerror',e=>errors.push(e.message))
  const soloAction=view.locator('.sr-action .aero-cta.sr-free')
  const capture=async (scene,sizes=[[390,844],[320,568]])=>{
    for(const [width,height] of sizes){
      await view.setViewportSize({width,height})
      await view.evaluate(async()=>{
        await document.fonts.ready
        await Promise.all([...document.images].filter(el=>el.currentSrc).map(el=>el.decode()))
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      })
      assert.ok(await view.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Overflow on '+scene+' '+width)
      if(scene==='home-pending'){
        assert.ok(await view.locator('.sr-rivals').evaluate(async el=>{
          const image=new Image()
          image.src='/street/face-off.webp'
          await image.decode()
          const art=getComputedStyle(el,'::before')
          return el.dataset.art==='rivals' && el.checkVisibility() && art.backgroundImage.includes(image.src) &&
            art.visibility==='visible' && Number(art.opacity)>0 && parseFloat(art.width)>0 && parseFloat(art.height)>0
        }),'Missing rivals artwork during history load at '+width)
      }
      if(scene==='home'||scene==='home-pending'||scene==='comparison'){
        await captureGhost(view,'aero-'+scene+'-'+width)
        const button=scene==='home-pending'?soloAction:view.locator(scene==='home'?'.sr-compare':'.sr-clear-time')
        const hit=await button.evaluate(el=>{
          const box=el.getBoundingClientRect()
          const x=box.x+box.width/2, y=box.y+box.height/2
          const points=[[x,y]]
          if(el.classList.contains('sr-clear-time'))
            points.push([x,box.top+1],[x,box.bottom-1],[box.left+1,y],[box.right-1,y])
          return {width:box.width,height:box.height,
            visible:box.top>=0&&box.bottom<=innerHeight+1&&box.left>=0&&box.right<=innerWidth+1,
            fits:el.scrollWidth<=el.clientWidth+1,
            blocked:points.filter(([px,py])=>!el.contains(document.elementFromPoint(px,py)))}
        })
        assert.ok(hit.height>=43.99 && hit.width>=43.99 && hit.visible && hit.fits && !hit.blocked.length,
          'Comparison control at '+scene+' '+width+' '+JSON.stringify(hit))
        continue
      }
      if(scene==='comparison-start'||scene==='comparison-large'){
        assert.ok(await view.locator('.st-course').evaluate(el=>{
          const box=el.getBoundingClientRect()
          const track=el.querySelector('.st-course-track').getBoundingClientRect()
          const labels=[...el.children].slice(1,3).map(n=>n.getBoundingClientRect())
          const action=document.querySelector('[data-sprint] .race-arcade-primary').getBoundingClientRect()
          return el.scrollWidth<=el.clientWidth+1 && track.width>0 && track.height>0 &&
            labels.every(l=>l.left>=box.left-1 && l.right<=box.right+1 && l.bottom<=track.top-3) &&
            track.bottom+3<=action.top
        }),'Course, finish and runout must stay clear of sensor action at '+width)
      }
      if(['comparison-start','comparison-large','comparison-ghost','comparison-ghost-large'].includes(scene)){
        const reference=view.locator('.st-reference.st-personal-time')
        if(scene.startsWith('comparison-ghost')){
          assert.equal(await reference.textContent(),'Dein schnellster Ghost auf diesem Gerät · 8,124 s')
          assert.equal(await reference.locator('strong').textContent(),'8,124 s')
        }
        assert.ok(await reference.evaluate(el=>{
          const box=el.getBoundingClientRect()
          const label=el.firstElementChild.getBoundingClientRect()
          const value=el.querySelector('strong').getBoundingClientRect()
          return label.width>0 && label.right<=value.left && value.right<=box.right &&
            value.height>0 && value.top>=box.top && value.bottom<=box.bottom &&
            el.scrollWidth<=el.clientWidth
        }),scene+' reference must fit beside its label at '+width)
      }
      if(scene==='comparison-start'||scene==='comparison-large'){
        assert.ok(await view.getByRole('button',{name:/Sensoren freigeben/i}).evaluate(el=>{
          const r=el.getBoundingClientRect()
          return r.top>=0 && r.bottom<=innerHeight && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        }),'Sensor choice must stay visible at '+width)
      }
      if(scene==='history-retry'){
        const layout=await view.getByRole('link',{name:'Zeit übernehmen',exact:true}).evaluate(link=>{
          const button=link.getBoundingClientRect()
          const card=document.querySelector('#history-feature-time').closest('button').getBoundingClientRect()
          const dock=document.querySelector('.aero-base').getBoundingClientRect()
          const x=button.left+button.width/2
          return {left:button.left-card.left,right:button.right-card.right,
            gap:button.top-card.bottom,space:dock.top-button.bottom,height:button.height,
            visible:button.bottom<=innerHeight+1 && link.scrollWidth<=link.clientWidth+1 &&
              [button.top+3,button.bottom-3].every(y=>link.contains(document.elementFromPoint(x,y)))}
        })
        assert.ok(Math.abs(layout.left)<=1&&Math.abs(layout.right)<=1&&layout.gap>=4&&layout.gap<=13&&
          layout.space>=3&&layout.height>=43.99&&layout.visible,
          'Time must be selectable below its card at '+width+' '+JSON.stringify(layout))
      }
      if(scene==='demo-finish'){
        assert.ok(await view.locator('.demo-verdict h1').evaluate(title=>{
          const box=title.getBoundingClientRect()
          const digits=title.nextElementSibling.getBoundingClientRect()
          return box.height<parseFloat(getComputedStyle(title).lineHeight)*1.5&&box.right<=digits.left+1
        }),'Guest finish heading and distance at '+width)
        assert.ok(await view.locator('footer[data-guest] button').evaluateAll(buttons=>
          buttons.length===4&&buttons.every(button=>{
            const box=button.getBoundingClientRect()
            return box.height>=44&&box.bottom<=innerHeight+1&&
              button.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
          })
        ),'Guest finish controls at '+width)
      }
      if(scene==='stadium'){
        assert.equal(await view.locator('.demo-lane-paint').count(),0)
        const lanes=await view.locator('.demo-local-pacer').evaluateAll(nodes=>nodes.map(el=>{
          const box=el.getBoundingClientRect()
          return {top:box.top,bottom:box.bottom,lane:el.dataset.runner}
        }))
        assert.deepEqual(lanes.map(l=>l.lane),['ghost','self'])
        assert.ok(lanes.every(l=>l.bottom>l.top))
        assert.ok(lanes[0].bottom<=lanes[1].top,'Overlapping stadium lanes at '+width)
        const poses=view.locator('.demo-local-pacer img[data-ready]')
        await poses.nth(1).waitFor()
        assert.deepEqual(await poses.evaluateAll(images=>images.map(img=>[img.naturalWidth,img.naturalHeight,img.style.left])),
          [[768,384,'0%'],[768,384,'-100%']])
        assert.ok(await poses.evaluateAll(([ghost,self])=>{
          const runner=img=>getComputedStyle(img.parentElement).filter
          const matrix=ghost.closest('.demo-pacer').querySelector('filter feColorMatrix')
          return matrix && runner(ghost).includes(matrix.parentElement.id) && !runner(self).includes('url(')
        }),'Only the simulated Ghost gets a blue tint at '+width)
        // The pavement contact is relative to the square pose, not the
        // width of the track. Check the actual opaque sole in each crop.
        const offsets=await poses.evaluateAll(images=>images.map(img=>{
          const box=img.parentElement.getBoundingClientRect()
          const foot=img.closest('.demo-local-pacer').querySelector('.st-compact-contact i').getBoundingClientRect()
          const canvas=document.createElement('canvas')
          canvas.width=canvas.height=img.naturalHeight
          const ctx=canvas.getContext('2d')
          const size=canvas.width
          ctx.drawImage(img,img.style.left==='0%'?0:size,0,size,size,0,0,size,size)
          const pixels=ctx.getImageData(0,0,size,size).data
          const x=(foot.x+foot.width/2-box.x)/box.width*size
          const y=(foot.y+foot.height/2-box.y)/box.height*size
          for(let row=size-1;row>=0;row--){
            const sole=[]
            for(let col=0;col<size;col++)if(pixels[(row*size+col)*4+3]>=128)sole.push(col+.5)
            if(sole.length)return {dx:Math.min(...sole.map(v=>Math.abs(v-x)))*box.width/size,
              dy:Math.abs(row+1-y)*box.height/size,visible:foot.width>0&&foot.height>0,
              baseline:(foot.y+foot.height/2)/innerHeight}
          }
        }))
        assert.ok(offsets.length===2&&offsets.every(o=>o?.visible&&o.dx<=2&&o.dy<=2),
          'Stadium shoe contact at '+width+' '+JSON.stringify(offsets))
        if(width<height)assert.ok(offsets[0].baseline>.53 && offsets[0].baseline<.57 &&
          offsets[1].baseline>.72 && offsets[1].baseline<.76,'Soles inside the blue lanes at '+width)
        assert.ok(await view.locator('.sr-preview').evaluate(async el=>{
          const arena=new Image()
          arena.src='/street/intro-arena.webp'
          await arena.decode()
          return !getComputedStyle(el).backgroundImage.includes('live-track.webp')&&
            ['::before','::after'].every(part=>getComputedStyle(el,part).backgroundImage.includes(arena.src))
        }))
      }
      await captureGhost(view,'aero-'+scene+'-'+width)
    }
    await view.setViewportSize({width:390,height:844})
  }
  try{
    await view.addInitScript(()=>{
      window.locationChecks=0
      navigator.geolocation.getCurrentPosition=navigator.geolocation.watchPosition=()=>++window.locationChecks
    })
    await view.route('https://runnit-preview.invalid/rest/v1/rpc/list_beta_runnit_records',route=>{
      const req=route.request()
      if(req.method()==='POST'&&req.headers().authorization==='Bearer preview-not-a-real-key'&&
        req.postDataJSON().p_limit===3)return route.fulfill({json:[]})
      return route.fallback()
    })
    await view.goto(origin+'/home?distance=100')
    await view.locator('.sr-board-body[aria-busy=false]').waitFor()
    assert.equal(await view.locator('.sr-event-title h2').textContent(),'Dein Sprint')
    assert.equal(await view.locator('.sr-compare').count(),0)
    await capture('guest')
    const picker=m=>view.getByRole('button',{name:m+' Meter',exact:true})
    for(const d of [100,60,50]){
      await picker(d).click()
      assert.equal(await view.locator('.sr-demo').getAttribute('href'),'/demo?distance='+d+'&view=stadium')
      if(d!==50){
        await view.locator('.sr-demo').tap()
        assert.equal(await view.locator('.demo-label').textContent(),'DEMO · SPRINT · '+d+' m')
        await view.getByRole('button',{name:'Vorschau schließen'}).tap()
        await view.locator('.sr-distances button[aria-pressed=true][aria-label="'+d+' Meter"]').waitFor()
      }
      if(d===60){
        await view.locator('.sr-demo').tap()
        await view.getByRole('button',{name:'Pause',exact:true}).tap()
        await view.getByRole('button',{name:'Fortsetzen',exact:true}).waitFor()
        await view.getByRole('button',{name:'Zum Solo über 60 m',exact:true}).press('Enter')
        await view.locator('.sr-race-hero[data-mode=solo]').getByRole('button',{name:'60 m',exact:true,pressed:true}).waitFor()
        assert.equal(view.url(),origin+'/races?mode=solo&distance=60')
        assert.equal(await view.locator('#sr-solo-comparison').count(),0)
        assert.equal(await view.evaluate(()=>window.locationChecks),0)
        await view.getByRole('link',{name:'Zur Startseite',exact:true}).tap()
        await view.locator('.sr-distances button[aria-pressed=true][aria-label="60 Meter"]').waitFor()
      }
    }
    assert.equal(await view.locator('.sr-cup,[data-finished]').count(),0)
    await view.locator('.sr-demo').click()
    // Reduced motion deliberately hides the switch for the 3D camera.
    await view.locator('.demo-pacer[data-stadium=true][data-substitute=still]').waitFor()
    assert.ok(await view.locator('.demo-camera').isHidden())
    assert.ok(await view.locator('.demo-label').isVisible())
    assert.match(await view.locator('.demo-label').textContent(),/DEMO .*50 m/)
    await view.getByRole('button',{name:'Pause',exact:true}).tap()
    await view.getByRole('button',{name:'Fortsetzen',exact:true}).waitFor()
    assert.equal(await view.getByRole('button',{name:'Vorschau schließen',exact:true}).getAttribute('aria-description'),'Zurück zu Home')
    assert.equal(await view.getByRole('button',{name:'Zurück zu Home',exact:true}).count(),0)
    assert.ok(await view.getByRole('button',{name:'Zum Solo über 50 m',exact:true}).isVisible())
    assert.equal(await view.evaluate(()=>window.locationChecks),0)
    await capture('stadium',[[390,844],[320,568],[440,956],[568,320],[844,390]])
    const sound=view.getByRole('button',{name:'Stadionton'})
    if(await sound.getAttribute('aria-pressed')==='true')await sound.tap()
    await view.getByRole('button',{name:'Fortsetzen',exact:true}).tap()
    await view.locator('.sr-preview[data-sprint=finished]').waitFor()
    assert.equal(await view.locator('.demo-verdict .sr-speedtype').textContent(),'50 m')
    assert.deepEqual(await view.locator('.demo-board strong').allTextContents(),['6,95 s','7,18 s'])
    await capture('demo-finish',[[320,568],[390,844],[440,956],[844,390]])
    await view.getByRole('button',{name:'Reaktion testen'}).tap()
    await view.locator('.gt[data-step=idle]').waitFor()
    assert.match(await view.locator('.gt-tag').textContent(),/50 m · Ohne GPS/)
    assert.equal(await sound.getAttribute('aria-pressed'),'false')
    await capture('reaction')
    await view.locator('.gt-pad').tap()
    await view.locator('.gt[data-step=ready]').waitFor()
    await view.evaluate(()=>{
      document.dispatchEvent(new Event('pause'))
      document.dispatchEvent(new Event('resume'))
    })
    await view.locator('.gt[data-step=paused]').waitFor()
    assert.ok(await view.getByText('Start unterbrochen. Versuch es noch einmal.').isVisible())
    assert.equal(await view.locator('.gt-choice svg').count(),0)
    await view.getByRole('button',{name:'Zurück zu Home'}).tap()
    await view.locator('.sr-distances button[aria-pressed=true][aria-label="50 Meter"]').waitFor()
    assert.equal(await view.evaluate(()=>window.locationChecks),0)
    assert.equal(await view.evaluate(k=>localStorage.getItem(k)===null,sessionKey),true)
    await view.evaluate(([key,session])=>localStorage.setItem(key,JSON.stringify(session)),[sessionKey,owner])

    // Two personal records on different days. Never seed the shared test
    // account's history or infer a new day from a second same-day finish.
    // Freeze just the displayed calendar for this page so midnight cannot
    // split the comparison. The animation clock remains independent.
    const now=Date.now()
    await view.clock.setFixedTime(new Date(now))
    const runs=[1,2].map(n=>({
      id:'10000000-0000-4000-8000-00000000001'+n,user_id:owner.user.id,
      run_state:'finished',elapsed_ms:n===1?7536:7423,target_distance_m:50,observed_distance_m:50,
      steps_count:31,max_speed_mps:9.4,max_accel_mps2:3.4,created_at:new Date(now-n*86400000).toISOString()
    }))
    const timeFields='id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted'
    const reads=[]
    let firstHistory
    await view.route(/^https:\/\/runnit-preview\.invalid\/rest\/v1\/ghost_run_sessions\?/,async route=>{
      const req=route.request()
      const q=new URL(req.url()).searchParams
      if(req.method()==='GET'&&req.headers().authorization==='Bearer '+owner.access_token&&
        q.get('user_id')==='eq.'+owner.user.id){
        if(q.get('limit')==='150'){
          reads.push(q.get('select'))
          if(reads.length===1 && !(await firstHistory.promise))return route.abort()
          if(q.get('select')===timeFields)return route.fulfill({json:runs.map(({max_accel_mps2,...run})=>run)})
        }
        return route.fulfill({json:runs})
      }
      return route.fallback()
    })
    runs[0].interrupted=false
    const home=origin+'/home?distance=50&mode=solo'
    const compare=view.locator('.sr-compare')
    const headline=view.locator('.sr-event-title h2')
    async function assertFreeSolo(){
      await view.locator('.sr-race-hero[data-mode=solo]').waitFor()
      assert.equal(await view.locator('#sr-solo-comparison').count(),0)
      assert.equal(await view.locator('.sr-race-setup a.aero-cta').getAttribute('href'),'/ghost-run?mode=solo&distance=50')
      assert.equal(await view.evaluate(()=>window.locationChecks),0)
    }
    for(const input of ['mouse','touch']){
      firstHistory=Promise.withResolvers()
      reads.length=0
      try{
        await Promise.all([
          view.waitForRequest(req=>req.method()==='GET'&&new URL(req.url()).pathname==='/rest/v1/ghost_run_sessions'),
          view.goto(home)
        ])
        for(const distance of [50,60,100,50]){
          if(await picker(distance).getAttribute('aria-pressed')!=='true')await picker(distance).click()
          assert.equal(await headline.textContent(),'Zeiten laden …')
          assert.equal((await soloAction.innerText()).trim().toLowerCase(),'freies solo')
          assert.equal(await soloAction.getAttribute('href'),'/races?distance='+distance+'&mode=solo')
          assert.equal(await compare.count(),0)
        }
        if(input==='mouse')await capture('home-pending',[[320,568],[390,844]])
        // The account response must not convert a free press to a comparison.
        await hold(soloAction,input,async()=>{
          firstHistory.resolve(true)
          await compare.waitFor()
          assert.equal(await headline.textContent(),'Zuletzt · 7,536 s')
        })
        await assertFreeSolo()
        assert.deepEqual(reads,[timeFields])
      }finally{firstHistory.resolve(false)}
    }
    reads.length=0
    await view.goto(home)
    await view.locator('.sr-cup').waitFor()
    assert.deepEqual(reads,[timeFields],'Home should read the common training fields directly')
    const days=Math.min(2,new Date(now).getUTCDate()-1)
    assert.ok((await view.locator('.sr-cup').textContent()).includes(days+'/3'))
    assert.equal(await view.locator('.sr-distances [data-finished]').getAttribute('aria-label'),'50 Meter')
    assert.equal(await view.locator('.sr-demo').count(),0)
    assert.equal(await headline.textContent(),'Zuletzt · 7,536 s')
    assert.equal(await view.locator('.sr-records strong').textContent(),'7,423 s')
    await capture('home',[[390,844],[320,568],[440,956],[568,320],[844,390]])
    // Even a one-millisecond change while pressing an existing target
    // must not silently replace the selected time after a reconnect.
    for(const input of ['mouse','touch']){
      await hold(compare,input,async()=>{
        runs[0].elapsed_ms=7537
        await view.evaluate(()=>window.dispatchEvent(new Event('online')))
        await headline.filter({hasText:'7,537 s'}).waitFor()
        await view.locator('dialog.runnit-session-check').waitFor({state:'hidden'})
      })
      await assertFreeSolo()
      if(input==='touch'){
        await view.goto(home)
        await headline.filter({hasText:'7,537 s'}).waitFor()
        await hold(compare,input,async()=>{},'touchCancel')
        await view.waitForFunction(()=>window.soloGesture.length>1)
        assert.deepEqual(await view.evaluate(()=>window.soloGesture),[['pointerdown','touch'],['pointercancel','touch']])
        assert.equal(view.url(),home)
        assert.equal(await view.evaluate(()=>window.locationChecks),0)
        // A cancelled gesture must leave explicit keyboard activation intact.
        await compare.press('Enter')
        assert.equal(await view.locator('#sr-solo-comparison').textContent(),'Vergleich · 7,537 s')
        assert.equal(await view.locator('.sr-race-setup a.aero-cta').getAttribute('href'),'/ghost-run?mode=solo&distance=50')
        assert.equal(await view.evaluate(()=>window.locationChecks),0)
      }
      runs[0].elapsed_ms=7536
      await view.goto(home)
      await headline.filter({hasText:'7,536 s'}).waitFor()
    }
    console.log('Home Solo: mouse and touch stayed free through history refresh, cancelled touch stayed on Home, Enter chose 7,537 s without GPS')
    for(const distance of [100,60]){
      await picker(distance).click()
      assert.equal(await compare.count(),0)
    }
    await picker(50).click()
    const discipline=view.locator('.sr-event select')
    for(const mode of ['ghost','live']){
      await discipline.selectOption(mode)
      assert.equal(await compare.count(),0)
    }
    await discipline.selectOption('solo')
    assert.equal(await compare.getAttribute('href'),'/races?mode=solo&distance=50')
    await compare.tap()
    assert.equal(await view.locator('#sr-solo-comparison').textContent(),'Vergleich · 7,536 s')
    assert.equal(new URL(view.url()).search,'?mode=solo&distance=50')
    assert.equal(await view.evaluate(()=>history.state?.usr),null)
    await view.getByRole('button',{name:'Vergleich entfernen'}).tap()
    assert.equal(await view.locator('#sr-solo-comparison').count(),0)
    assert.equal(await view.locator('.sr-race-hero h2').textContent(),'Solo Run')
    assert.match(await view.locator('.sr-race-setup>p:last-child').textContent(),/70 m freie Bahn/)
    await view.getByRole('link',{name:'Solo vorbereiten',exact:true}).click()
    await view.locator('[data-sprint]').waitFor()
    assert.equal(await view.locator('[data-sprint] .st-reference').count(),0)
    const optIn=view.getByRole('checkbox',{name:'Privat im Konto speichern',exact:true})
    const effect=view.locator('#sprint-save-effect')
    assert.equal(await optIn.getAttribute('aria-describedby'),'sprint-save-effect')
    assert.ok(await optIn.isChecked())
    assert.match(await effect.textContent(),/nur auf diesem Gerät/)
    await optIn.uncheck()
    assert.match(await effect.textContent(),/Kein Eintrag und kein neuer Ghost/)
    const distances=view.getByRole('group',{name:'Distanz',exact:true})
    for(const d of [50,100,60,50]){
      const name=new RegExp('^'+d+'\\s*m$','i')
      await distances.getByRole('button',{name}).click()
      await distances.getByRole('button',{name,pressed:true}).waitFor()
      const course=view.locator('.st-course')
      assert.ok((await course.textContent()).includes('Mindestens '+(d+20)+' m freie Bahn'))
      assert.ok((await course.innerText()).includes(d+' m Sprint'))
      assert.match(await course.innerText(),/Mind\. 20 m Auslauf/)
      const ratio=await course.locator('.st-course-track').evaluate(el=>
        el.firstElementChild.getBoundingClientRect().width/el.getBoundingClientRect().width)
      assert.ok(Math.abs(ratio-d/(d+20))<0.001,'Finish placement at '+d+' m')
      assert.equal(await optIn.isChecked(),false)
      if(d===100)await capture('runout-100',[[390,844]])
    }
    await optIn.check()
    assert.equal(await view.evaluate(()=>window.locationChecks),0)
    // A historical training with an unknown interruption status remains
    // available in history, but cannot be suggested for a new comparison.
    delete runs[0].interrupted
    await view.goto(home)
    await view.locator('.sr-cup').waitFor()
    assert.equal(await compare.count(),0)
    await view.locator('.sr-dna').click()
    const summary=view.locator('.month-cup summary')
    await summary.waitFor()
    assert.ok((await summary.textContent()).includes(days+' von 3 Tagen'))
    await capture('dna')
    await summary.click()
    await view.locator('.month-cup[open] .mc-story').waitFor()
    await capture('details')
    await view.goto(origin+'/profile')
    await view.locator('.st-plinth .st-me image').waitFor()
    await view.locator('.st-identity-band').waitFor()
    await capture('profile')
    // Hide the latest 50 m behind eight newer results over another distance.
    // The cup must reopen that sprint and keep the distance for the next run.
    const sameDay=Math.floor(now/86400000)*86400000
    const at=new Date(Math.max(sameDay,now-9000)).toISOString()
    runs.unshift({...runs[0],id:'10000000-0000-4000-8000-000000000020',created_at:at,interrupted:false,elapsed_ms:8123})
    for(let i=0;i<8;i++)runs.unshift({...runs[0],id:'10000000-0000-4000-8000-00000000003'+i,
      target_distance_m:100,observed_distance_m:100,elapsed_ms:14720+i,
      created_at:new Date(Math.max(sameDay,now-7000+i*1000)).toISOString()})
    await view.goto(home)
    await view.locator('.sr-cup').waitFor()
    assert.equal(await headline.textContent(),'Heute im Ziel')
    assert.equal(await compare.count(),0)
    assert.equal(await view.locator('.sr-sprint .aero-cta').getAttribute('href'),'/races?distance=50&mode=solo')
    await capture('today',[[390,844]])
    await view.goto(origin+'/dna?distance=50')
    await summary.click()
    await view.getByRole('link',{name:'Meine Läufe · 50 m'}).click()
    const filtered=view.locator('.account-history .st-row')
    await filtered.first().waitFor()
    assert.equal(await filtered.count(),3)
    assert.ok((await filtered.allTextContents()).every(t=>t.includes('50 m')))
    assert.match(await filtered.first().textContent(),/8,123 s/)
    await filtered.first().click()
    assert.equal(await view.locator('.account-history .st-result .st-verdict b').textContent(),'8,123 s')
    const localKey='runnit:account:sprint:v1:'+owner.user.id+':50'
    await view.evaluate(k=>localStorage.setItem(k,JSON.stringify({timeMs:8124,
      points:[0,1,2,3,4].map(i=>({ms:i*2031,m:i*12.5}))})),localKey)
    await view.getByRole('link',{name:'Nochmal',exact:true}).click()
    await view.locator('.sr-race-hero[data-mode=solo]').waitFor()
    assert.equal(await view.locator('.sr-race-setup a.aero-cta').getAttribute('href'),'/ghost-run?mode=solo&distance=50')
    assert.equal(new URL(view.url()).searchParams.get('distance'),'50')
    const flag=view.locator('#sr-solo-comparison')
    assert.equal(await flag.textContent(),'Vergleich · 8,123 s')
    assert.equal(await view.locator('#ghost-summary b').textContent(),'8,124 s')
    await capture('comparison',[[320,568],[390,844],[440,956],[844,390]])
    await view.getByRole('group',{name:'Sprintdistanz'}).getByRole('button',{name:'50 m',exact:true}).click()
    await view.getByRole('group',{name:'Rennmodus'}).getByRole('button',{name:'Solo',exact:true}).click()
    assert.equal(await flag.textContent(),'Vergleich · 8,123 s')
    assert.equal(await view.evaluate(()=>history.state?.usr),null)
    await view.locator('.sr-race-setup a.aero-cta').click()
    const lobby=view.locator('[data-sprint] .st-reference')
    assert.equal(await lobby.textContent(),'Deine Vergleichszeit · 8,123 s')
    await view.locator('.runnit-ghost-metric strong').filter({hasText:'14,727 s'}).first().waitFor()
    await capture('comparison-start',[[390,844],[320,568],[844,390]])
    const enlarged=await view.addStyleTag({content:'html{font-size:125% !important}'})
    try{
      await capture('comparison-large',[[320,568]])
    }finally{
      await enlarged.evaluate(el=>el.remove())
    }
    assert.equal(new URL(view.url()).search,'?mode=solo&distance=50')
    assert.equal(await view.evaluate(()=>history.state?.usr),null)
    await view.goBack()
    await view.locator('.sr-race-hero[data-mode=solo]').waitFor()
    assert.equal(await flag.count(),0)
    await view.goBack()
    await filtered.first().click()
    await view.getByRole('link',{name:'Nochmal',exact:true}).click()
    await view.locator('.sr-race-setup a.aero-cta').click()
    assert.equal(await lobby.textContent(),'Deine Vergleichszeit · 8,123 s')
    const lobbyDistance=view.getByRole('group',{name:'Distanz',exact:true})
    await lobbyDistance.getByRole('button',{name:/100/}).click()
    await lobbyDistance.getByRole('button',{name:/50/}).click()
    assert.equal(await lobby.count(),0)
    // The personal comparison expired on distance change. The other
    // saved time still identifies the local Ghost down to the millisecond.
    const modePicker=view.getByRole('group',{name:'Sprintmodus',exact:true})
    await modePicker.getByRole('button',{name:'Ghost',exact:true}).click()
    await lobby.filter({hasText:'Dein schnellster Ghost auf diesem Gerät · 8,124 s'}).waitFor()
    await capture('comparison-ghost',[[320,568]])
    const largeGhost=await view.addStyleTag({content:'html{font-size:125% !important}'})
    try{
      await capture('comparison-ghost-large',[[320,568]])
    }finally{
      await largeGhost.evaluate(el=>el.remove())
    }
    await modePicker.getByRole('button',{name:'Solo',exact:true}).click()
    assert.equal(await lobby.count(),0)
    await view.goBack()
    await view.locator('.sr-race-hero[data-mode=solo]').waitFor()
    assert.equal(await flag.count(),0)
    assert.equal(await view.evaluate(()=>window.locationChecks),0)
    assert.equal(await view.evaluate(k=>JSON.parse(localStorage.getItem(k)).timeMs,localKey),8124)
    await view.evaluate(k=>localStorage.removeItem(k),localKey)
    // A training without reliable interruption evidence can be opened and
    // repeated. It must not supply a reference to the next sprint.
    reads.length=0
    await view.goto(origin+'/stats?distance=50')
    await filtered.nth(1).click()
    assert.deepEqual(reads,[timeFields],'Personal results should read the common training fields directly')
    await view.getByRole('link',{name:'Nochmal',exact:true}).click()
    await view.locator('.sr-race-hero[data-mode=solo]').waitFor()
    assert.equal(await flag.count(),0)
    await view.goto(origin+'/stats?distance=50')
    await filtered.first().click()
    await view.getByRole('link',{name:'Nochmal',exact:true}).click()
    await view.locator('.sr-race-setup a.aero-cta').click()
    assert.equal(await lobby.textContent(),'Deine Vergleichszeit · 8,123 s')
    const sprintMode=view.getByRole('group',{name:'Sprintmodus',exact:true})
    await sprintMode.getByRole('button',{name:'Ghost',exact:true}).click()
    await sprintMode.getByRole('button',{name:'Solo',exact:true}).click()
    assert.equal(await lobby.count(),0)
    runs.splice(0,9)
    // With just one result the history shortcut skips the detail screen.
    // Reopening the same URL must never restore its measurement.
    const previous=runs.splice(0,runs.length,{...runs[0],target_distance_m:60,observed_distance_m:60,
      interrupted:false,elapsed_ms:9120})
    await view.goto(origin+'/stats')
    await view.getByRole('link',{name:'60 m erneut laufen'}).click()
    assert.equal(await flag.textContent(),'Vergleich · 9,12 s')
    await capture('comparison-60',[[390,844]])
    await view.locator('.sr-race-setup a.aero-cta').click()
    assert.equal(await lobby.textContent(),'Deine Vergleichszeit · 9,12 s')
    await view.reload()
    await view.locator('[data-sprint=idle]').waitFor()
    assert.equal(await lobby.count(),0)
    assert.equal(await view.evaluate(()=>window.locationChecks),0)
    // A single eligible time *within* the selected distance may be
    // carried over even when the account has results at other distances.
    runs.push({...runs[0],id:'10000000-0000-4000-8000-000000000088',
      target_distance_m:100,observed_distance_m:100,elapsed_ms:15001})
    const take=view.getByRole('link',{name:'Zeit übernehmen',exact:true})
    for(const [d,label] of [[60,'9,12 s'],[100,'15,001 s'],[50,'7,536 s']]){
      if(d===50)Object.assign(runs[0],{target_distance_m:50,observed_distance_m:50,elapsed_ms:7536})
      await view.goto(origin+'/home?mode=solo&distance='+d)
      await view.locator('.sr-records strong').filter({hasText:label}).waitFor()
      await view.locator('.sr-records').tap()
      await take.waitFor()
      assert.equal(await filtered.count(),1)
      assert.equal(await view.locator('.account-history .st-quickest').count(),0)
      assert.equal(await view.locator('#history-feature-time b').textContent(),label)
      assert.equal(await take.getAttribute('aria-describedby'),'history-feature-time')
      if(d===100){
        await capture('history-retry',[[320,568],[390,844],[568,320],[844,390]])
        await view.setViewportSize({width:568,height:320})
        await filtered.tap()
        await view.getByRole('button',{name:'Zurück zum Verlauf'}).tap()
        await take.waitFor()
      }
      await take.tap()
      assert.equal(await flag.textContent(),'Vergleich · '+label)
      assert.equal(new URL(view.url()).search,'?mode=solo&distance='+d)
      assert.equal(await view.evaluate(()=>history.state?.usr),null)
      assert.equal(await view.evaluate(()=>window.locationChecks),0)
      if(d===100)await view.setViewportSize({width:390,height:844})
    }
    runs.pop()
    delete runs[0].interrupted
    await view.goto(origin+'/stats?distance=50')
    await filtered.first().waitFor()
    assert.equal(await take.count(),0)
    console.log('Distance history: 50/60/100 m single training selected, interruption evidence required, no GPS')
    runs.splice(0,1,...previous)
    // On devices without the API, a custom look cannot be drawn. Keep
    // the mark instead of loading the rig or substituting another look.
    const models=[]
    await view.addInitScript(()=>{
      Object.defineProperty(window,'WebGL2RenderingContext',{configurable:true,value:undefined})
    })
    const lookKey='runnit:street:v1:'+JSON.stringify([owner.user.id,'runner'])
    await view.evaluate(([key,look])=>localStorage.setItem(key,JSON.stringify(look)),[lookKey,teamLook(1,false,2)])
    view.on('request',req=>{
      if(/\.bin$/.test(new URL(req.url()).pathname))models.push(req.url())
    })
    await view.goto(origin+'/home?distance=50&mode=solo')
    await view.locator('.sr-cup').waitFor()
    await view.locator('.sr-portrait [data-unavailable=true]').waitFor()
    await view.waitForLoadState('networkidle')
    assert.deepEqual(models,[])
    assert.deepEqual(errors,[])
  }finally{await view.close()}
}

async function checkSprintClock(page,distance){
  await page.evaluate(()=>document.fonts.ready)
  const layout=await page.locator('.demo-clock-row').evaluate(row=>{
    const timer=row.querySelector('.runnit-ghost-timer')
    const label=row.querySelector('.demo-label')
    const board=row.nextElementSibling.getBoundingClientRect()
    const clock=timer.getBoundingClientRect(), badge=label.getBoundingClientRect()
    const title=row.closest('.sr-preview').querySelector('header').getBoundingClientRect()
    const fits=node=>{
      const line=document.createRange()
      line.selectNodeContents(node)
      const ink=line.getBoundingClientRect(), box=node.getBoundingClientRect()
      return ink.height<1.6*parseFloat(getComputedStyle(node).fontSize) &&
        ink.left>=box.left-1 && ink.right<=box.right+1
    }
    return {
      metres:label.querySelector('b').textContent,
      separate:title.bottom<=Math.min(clock.top,badge.top)+1 && badge.right+4<=clock.left &&
        Math.max(badge.bottom,clock.bottom)<=board.top+1,
      fits:clock.right<=innerWidth+1 &&
        [timer,label.querySelector('span'),label.querySelector('b')].every(fits),
      clear:board.bottom<innerHeight*.34,
    }
  })
  assert.deepEqual(layout,{metres:distance+' m',separate:true,fits:true,clear:true})
}

async function checkGuestFinish(page,distance){
  const footer=page.locator('footer[data-guest]')
  const action=footer.getByRole('button',{name:distance+' m selbst laufen',exact:true})
  await action.waitFor()
  const layout=await footer.evaluate(async el=>{
    await document.fonts.ready
    // Measure the rendered frame after a touch release or viewport change.
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    const buttons=[...el.querySelectorAll('button')]
    if(buttons.length!==4)return {count:buttons.length}
    const [solo,reaction,slow,replay]=buttons
    const boxes=buttons.map(b=>b.getBoundingClientRect())
    const [main,left,middle,right]=boxes
    const icon=replay.querySelector('svg')
    return {
      primary:solo.matches('.aero-cta.demo-slow.demo-solo') && main.left<=left.left+1 &&
        main.right>=right.right-1 && boxes.slice(1).every(r=>r.top>=main.bottom),
      secondary:[reaction.getAttribute('aria-label'),slow.textContent.trim(),replay.textContent.trim()],
      replayIcon:!!icon && (el.clientWidth<=350 || icon.getBoundingClientRect().width>0),
      separate:left.right<=middle.left && middle.right<=right.left,
      measurements:buttons.map((b,i)=>{
        const r=boxes[i]
        return {name:b.textContent.trim(),width:r.width,height:r.height,
          edge:Math.min(r.left,r.top,innerWidth+1-r.right,innerHeight+1-r.bottom),
          overflowX:b.scrollWidth-b.clientWidth,overflowY:b.scrollHeight-b.clientHeight,
          hit:b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}
      })
    }
  })
  const {measurements,...controls}=layout
  const label='Guest finish at '+distance+' m, '+page.viewportSize().width+' px'
  assert.deepEqual(controls,{primary:true,secondary:['Reaktion testen','Zeitlupe','Replay'],replayIcon:true,separate:true},label)
  console.log(label,JSON.stringify(measurements))
  for(const m of measurements){
    assert.ok(m.height>=44 && m.width>=44 && m.edge>=0 && m.overflowX<=1 && m.overflowY<=1 && m.hit,
      label+' '+JSON.stringify(m))
  }
  assert.ok(await footer.getByRole('button',{name:'Replay',exact:true}).isVisible())
  return action
}

// Skip the fictional clock only in this fresh guest context. The earlier
// guest journey still plays a full race in real time and opens Reaction.
async function checkDemoToSolo(context,errors){
  const page=await context.newPage()
  page.on('pageerror',err=>errors.push(err.message))
  page.setDefaultTimeout(8000)
  await page.clock.install()
  await page.addInitScript(()=>{
    window.locationChecks=0
    navigator.geolocation.getCurrentPosition=navigator.geolocation.watchPosition=()=>++window.locationChecks
  })
  await page.route('https://runnit-preview.invalid/rest/v1/rpc/list_beta_runnit_records',route=>
    route.fulfill({json:[]}))
  const fixture='athlete@example.invalid'
  const testPassword='Offline-Test-123456'
  await page.route('https://runnit-preview.invalid/auth/v1/token?grant_type=password',route=>{
    const req=route.request()
    if(req.method()!=='POST'||req.postDataJSON().email!==fixture||req.postDataJSON().password!==testPassword)
      return route.fallback()
    return route.fulfill({json:{...owner,expires_in:3600,token_type:'bearer',user:{...owner.user,email:fixture}}})
  })
  const login=page.getByRole('link',{name:'Für Solo anmelden',exact:true})
  const genericLogin=page.getByRole('link',{name:'Zum Rennen anmelden',exact:true})
  const signIn=page.getByRole('region',{name:'Bei RUNNIT anmelden',exact:true})
  const signUp=page.getByRole('region',{name:'Konto registrieren',exact:true})
  async function checkFlag(form,mode,meters){
    const flag=form.locator('.auth-sprint-flag')
    await flag.waitFor()
    await page.evaluate(()=>document.fonts.ready)
    assert.equal((await flag.textContent()).trim(),mode+' · '+meters+' m')
    const measurements=await flag.evaluate(el=>{
      const style=getComputedStyle(el)
      const root=parseFloat(getComputedStyle(document.documentElement).fontSize)
      const box=el.getBoundingClientRect()
      return {screen:innerWidth,root,font:parseFloat(style.fontSize),transform:style.textTransform,
        gradient:getComputedStyle(el,'::before').backgroundImage.includes('gradient'),
        edge:Math.min(box.left,innerWidth-box.right),gap:el.nextElementSibling.getBoundingClientRect().top-box.bottom,
        overflow:el.scrollWidth-el.clientWidth}
    })
    console.log('Sprint flag',mode,meters,JSON.stringify(measurements))
    assert.ok(measurements.font>=measurements.root*.875)
    assert.equal(measurements.transform,'none')
    assert.ok(measurements.gradient)
    assert.ok(measurements.edge>4 && measurements.gap>=0 && measurements.overflow<=1,
      'Sprint flag must fit above the form title')
  }
  for(const [distance,width,height] of [[50,320,568],[60,390,844],[100,844,390]]){
    await page.setViewportSize({width,height})
    await page.goto(origin+'/home?mode=live&distance='+distance)
    if(distance===50||distance===100){
      await page.locator('.sr-demo').waitFor()
      await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now()+1000)))
    }
    await page.locator('.sr-demo').tap()
    const solo=page.getByRole('button',{name:'Zum Solo über '+distance+' m',exact:true})
    const finished=page.locator('.sr-preview[data-sprint=finished]')
    const finish=async(fromPicker=false)=>{
      await page.locator('.demo-count').waitFor()
      if(!fromPicker)await solo.waitFor()
      if(distance===50){
        await page.clock.fastForward(3340)
        await page.locator('.runnit-ghost-timer').filter({hasText:'0,34'}).waitFor()
        const splits=page.locator('.demo-splits>div')
        async function checkFirstStep(){
          assert.ok((await page.locator('.runnit-ghost-timer').textContent()).includes('0,34'))
          assert.deepEqual(await splits.allTextContents(),['Distanz0,5 m','Tempo10,9 km/h','Rückstand0,02 s'])
          assert.equal(await page.getByRole('progressbar',{name:'Vorschau'}).getAttribute('aria-valuenow'),'1')
          assert.equal(await finished.count(),0)
          assert.equal(await page.evaluate(()=>window.locationChecks),0)
          assert.ok(await solo.isVisible())
        }
        await checkFirstStep()
        await page.locator('.demo-local-pacer img[data-ready]').nth(1).waitFor()
        // Capacitor can suspend the app while WebKit still reports visible.
        // Neither the native resume nor a page restore should restart the demo.
        const resume=page.getByRole('button',{name:'Fortsetzen',exact:true})
        await page.evaluate(()=>{
          document.dispatchEvent(new Event('pause'))
          document.dispatchEvent(new Event('resume'))
        })
        await resume.waitFor()
        await page.clock.fastForward(8000)
        await checkFirstStep()
        for(const large of [false,true]){
          const style=large?await page.addStyleTag({content:'html{font-size:125%!important}'}):null
          await checkSprintClock(page,50)
          assert.ok(await splits.evaluateAll(nodes=>nodes.every(n=>{
            const label=n.querySelector('span')
            const value=document.createRange()
            value.selectNodeContents(n)
            value.setStartAfter(label)
            return n.scrollWidth<=n.clientWidth+1 &&
              label.clientHeight<=parseFloat(getComputedStyle(label).lineHeight)+1 &&
              value.getBoundingClientRect().height<=1.6*parseFloat(getComputedStyle(n).fontSize)
          })),'Each sprint label and value fits on one line at '+(large?125:100)+'%')
          const gap=await page.locator('.demo-local-pacer[data-runner=self] .st-compact-contact i').evaluate(foot=>{
            const shadow=foot.getBoundingClientRect()
            const range=foot.closest('.sr-preview').querySelector('.demo-range')
            const [a,b]=[...range.querySelectorAll('.demo-ends span')].map(n=>n.getBoundingClientRect())
            const track=range.querySelector('.runnit-ghost-progress').getBoundingClientRect()
            const middle=track.top+track.height/2
            return shadow.height>0 && track.width>160 && track.height>0 && a.right<track.left && b.left>track.right &&
              [a,b].every(box=>box.top<middle&&box.bottom>middle) ? Math.min(a.top,b.top,track.top)-shadow.bottom : -1
          })
          assert.ok(gap>=5,'Keep the shoe shadow above the 50 m bar at '+(large?125:100)+'% ('+gap+'px)')
          console.log('50 m shoe shadow to progress bar (px)',large?125:100,gap)
          assert.ok(await resume.evaluate(el=>[el,el.nextElementSibling].every(node=>{
            const {height,bottom}=node.getBoundingClientRect()
            return height>=44 && bottom<=innerHeight+1 && node.scrollWidth<=node.clientWidth+1
          })))
          await captureGhost(page,'aero-stadium-first-340'+(large?'-large':''))
          if(style)await style.evaluate(node=>node.remove())
        }
        await resume.tap()
        await page.getByRole('button',{name:'Pause',exact:true}).waitFor()
        await page.evaluate(()=>{
          window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
          window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
        })
        await resume.waitFor()
        await page.clock.fastForward(8000)
        await checkFirstStep()
        console.log('50 m guest demo held 0.34 s through simulated app pause and page restore without GPS')
        await resume.tap()
        await page.getByRole('button',{name:'Pause',exact:true}).waitFor()
        // The finger stays on the old Solo shortcut as the result replaces it.
        // No result control may take over this press at its former coordinates.
        await hold(solo,'touch',async()=>{
          await page.clock.fastForward(8000)
          await finished.waitFor()
          await finished.evaluate(el=>el.addEventListener('click',event=>{
            if(event.target.closest('button'))window.soloGesture.push(['finish-click',event.pointerType])
          },{capture:true,once:true}))
        })
        await page.clock.resume()
        assert.equal(await page.evaluate(()=>window.soloGesture.some(([type])=>type.endsWith('click'))),false)
        assert.equal(new URL(page.url()).pathname,'/demo')
        assert.ok(await finished.isVisible())
      }else if(distance===100){
        // Freeze the chase in front of the bright horizon, then the
        // overtake. Require the actual team mesh, not a loading pose.
        await page.setViewportSize({width:390,height:844})
        await page.emulateMedia({reducedMotion:'no-preference'})
        const runner=page.locator('.demo-pacer[data-stadium=true] > canvas[data-live=true][data-team=Zak]')
        for(const [step,clock,name] of [[7920,'4,92','chase'],[7540,'12,46','plant'],[130,'12,59','line']]){
          await page.clock.fastForward(step)
          await page.locator('.runnit-ghost-timer').filter({hasText:clock}).waitFor()
          assert.equal(await page.locator('.demo-splits>div:last-child span').textContent(),
            name==='chase'?'Rückstand':'Vorsprung')
          await checkSprintClock(page,100)
          await runner.waitFor({timeout:15000})
          const gaps=await runner.evaluate(node=>{
            const gl=node.getContext('webgl2')
            if(node.width!==480 || node.height!==920 || !gl)return null
            const track=gl.getParameter(gl.CURRENT_PROGRAM)
            if(!track)return null
            const heights=[19,24,33,38].map(i=>{
              const slot=gl.getUniformLocation(track,'joints['+i+']')
              if(!slot)throw Error('Missing stadium contact '+i)
              return (gl.getUniform(track,slot)[1]-18)/190
            })
            return gl.getError()===gl.NO_ERROR?heights:null
          })
          assert.ok(gaps?.every(h=>Number.isFinite(h)&&h>=-.001),'Expected stadium contacts at '+clock)
          // Grounded Ghost before toe-off, both feet clear 130 ms later.
          if(name==='chase')assert.ok(gaps[0]>.1 && gaps[1]>.28 && gaps[2]<.01)
          if(name==='plant')assert.ok(gaps[2]<.01 && gaps[3]>.28)
          if(name==='line')assert.ok(gaps[1]<.09 && Math.min(gaps[2],gaps[3])>.15)
          console.log('Stadium sole clearance (mm)',clock,gaps.map(h=>Math.round(h*1000)))
          await captureGhost(page,'aero-stadium-ghost-'+name)
        }
        // Change just the synthetic guest model, leaving the camera and
        // clock at the same 99 m. Remove the fixture before signing in.
        const key='runnit:street:v1:'+JSON.stringify([null,'runner'])
        const saved=await page.evaluate(k=>localStorage.getItem(k),key)
        const changeLook=value=>page.evaluate(([k,v])=>{
          if(v===null)localStorage.removeItem(k)
          else localStorage.setItem(k,v)
          window.dispatchEvent(new Event('runnit:outfit'))
        },[key,value])
        try{
          await changeLook(JSON.stringify(teamLook(1,false)))
          const zoe=page.locator('.demo-pacer[data-stadium=true] > canvas[data-live=true][data-team=Zoe]')
          await zoe.waitFor({timeout:15000})
          assert.equal(await zoe.evaluate(node=>node.getContext('webgl2').getError()),0)
          await page.locator('.runnit-ghost-timer').filter({hasText:'12,59'}).waitFor()
          await captureGhost(page,'aero-stadium-ghost-line-zoe')
        }finally{await changeLook(saved)}
        await runner.waitFor({timeout:15000})
        await page.clock.fastForward(2410)
        await finished.waitFor()
        await page.clock.resume()
        await page.emulateMedia({reducedMotion:'reduce'})
        await page.setViewportSize({width,height})
      }else await page.clock.fastForward(18000)
      await finished.waitFor()
      const action=fromPicker?solo:await checkGuestFinish(page,distance)
      if(distance===50||distance===100){
        const style=await page.addStyleTag({content:'html{font-size:125%!important}'})
        try{
          for(const [w,h] of distance===50?[[320,568]]:[[320,568],[568,320]]){
            await page.setViewportSize({width:w,height:h})
            assert.deepEqual(await page.evaluate(()=>[innerWidth,innerHeight,getComputedStyle(document.documentElement).fontSize]),[w,h,'20px'])
            await checkGuestFinish(page,distance)
            await captureGhost(page,distance===50?'aero-demo-large-320':'aero-demo-large-100m-'+w)
          }
        }finally{
          await style.evaluate(el=>el.remove())
          await page.setViewportSize({width,height})
        }
      }
      assert.equal(await page.evaluate(()=>window.locationChecks),0)
      await action.tap()
      await page.locator('.sr-race-hero[data-mode=solo]').waitFor()
      const url=new URL(page.url())
      assert.equal(url.pathname,'/races')
      assert.deepEqual([...url.searchParams].sort(),[['distance',String(distance)],['mode','solo']])
      assert.equal(await page.locator('#sr-solo-comparison').count(),0)
    }
    await finish()
    const destination='/ghost-run?mode=solo&distance='+distance
    async function checkLogin(){
      assert.equal(await login.getAttribute('href'),'/login?next='+encodeURIComponent(destination))
      await page.evaluate(()=>document.fonts.ready)
      assert.ok(await login.evaluate(el=>el.matches('.sr-race-setup>a.aero-cta')&&
        el.nextElementSibling?.matches('.sr-practice')&&el.getBoundingClientRect().height>=44&&el.scrollWidth<=el.clientWidth+1))
    }
    await checkLogin()
    await captureGhost(page,'aero-demo-solo-'+width)
    if(distance!==100){
      const modes=page.getByRole('group',{name:'Rennmodus'})
      const duel=distance===50
      await modes.getByRole('button',{name:duel?'1v1':'Ghost',exact:true}).tap()
      await page.locator('.sr-race-hero[data-mode='+(duel?'live':'ghost')+']').waitFor()
      assert.equal(await login.count(),0)
      assert.equal(await genericLogin.getAttribute('href'),
        '/login?next='+encodeURIComponent(duel?'/map?distance=50':'/ghost-run?mode=ghost&distance=60'))
      await modes.getByRole('button',{name:'Solo',exact:true}).tap()
      await checkLogin()
    }
    if(distance===60){
      await page.locator('.sr-race-hero button[aria-pressed=true]').tap()
      await page.locator('.sr-race-setup button[aria-pressed=true]').tap()
      // Router navigation can finish after tap() returns. Require both
      // the pressed distance and its corresponding login link in each UI.
      const picker=page.getByRole('group',{name:'Sprintdistanz'})
      for(const d of [100,60]){
        const choice={name:new RegExp('^'+d+'\\s*m$','i')}
        await picker.getByRole('button',choice).tap()
        await picker.getByRole('button',{...choice,pressed:true}).waitFor()
        assert.equal(await login.getAttribute('href'),'/login?next='+encodeURIComponent('/ghost-run?mode=solo&distance='+d))
        assert.ok(await login.evaluate(el=>el.classList.contains('aero-cta')))
      }
      await page.getByRole('link',{name:'Rennvorschau ohne GPS'}).tap()
      await finish(true)
      await checkLogin()
      assert.equal(await page.locator('.sr-practice .aero-cta').count(),0)
    }
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),sessionKey),null)
    assert.equal(await page.evaluate(()=>window.locationChecks),0)
    const guestHome=signIn.getByRole('button',{name:'Als Gast zu Home',exact:true})
    async function openLogin(capture=false){
      await login.tap()
      await page.waitForURL(url=>url.pathname==='/login'&&url.searchParams.get('next')===destination)
      await guestHome.waitFor()
      if(capture){
        await page.evaluate(()=>document.fonts.ready)
        await captureGhost(page,'aero-demo-login-'+width)
      }
      await checkFlag(signIn,'Solo',distance)
    }
    await openLogin(true)
    if(distance!==100){
      // Leaving a login must not put the abandoned form back between
      // Home and the previous picker. Exercise both exits without a session.
      const home='/home?distance='+distance+'&mode=solo'
      const back=page.locator('.account-login .st-back')
      assert.equal(await back.getAttribute('href'),home)
      if(distance===50)await back.tap()
      else await guestHome.tap()
      await page.waitForURL(origin+home)
      await page.locator('.sr-demo').waitFor()
      if(distance===60)assert.equal(await page.evaluate(()=>sessionStorage.getItem('runnit:guest-mode')),'1')
      const panel=page.locator('.sr-home .sr-sprint')
      await panel.getByRole('button',{name:distance+' Meter',exact:true,pressed:true}).waitFor()
      assert.equal(await panel.locator('.sr-event select').inputValue(),'solo')
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),sessionKey),null)
      assert.equal(await page.evaluate(()=>window.locationChecks),0)
      await page.goBack()
      await checkLogin()
      await openLogin()
    }
    if(distance===60){
      // Both forms show the same distance. The URL can already be new while
      // the previous form still owns the email and password fields.
      for(const [name,path,form] of [['Jetzt registrieren','/register',signUp],['Jetzt anmelden','/login',signIn]]){
        await page.getByRole('link',{name,exact:true}).tap()
        await page.waitForURL(url=>url.pathname===path&&url.searchParams.get('next')===destination)
        await checkFlag(form,'Solo',60)
        if(form===signUp)await captureGhost(page,'aero-demo-signup-390')
        assert.equal(await form.locator('input[name=nickname]').count(),Number(form===signUp))
      }
    }
    const submit=signIn.getByRole('button',{name:'Anmelden',exact:true})
    await signIn.locator('#account-email').fill(fixture)
    await signIn.locator('#account-password').fill(testPassword)
    assert.ok(await submit.evaluate(el=>!el.disabled&&el.form?.checkValidity()),'Solo sign-in form not ready')
    const [response]=await Promise.all([
      page.waitForResponse(r=>r.request().method()==='POST'&&r.url()==='https://runnit-preview.invalid/auth/v1/token?grant_type=password'),
      submit.tap()
    ])
    assert.equal(response.status(),200)
    await page.waitForURL(origin+destination)
    await page.getByRole('group',{name:'Distanz',exact:true}).getByRole('button',
      {name:new RegExp('^'+distance+' *m$','i'),pressed:true}).waitFor()
    const course=page.locator('[data-sprint] .st-course')
    assert.ok((await course.textContent()).includes('Mindestens '+(distance+20)+' m freie Bahn'))
    assert.equal(await page.locator('[data-sprint] .st-reference').count(),0)
    assert.equal(await page.evaluate(()=>window.locationChecks),0)
    const unexpected=[]
    const watch=req=>{
      const path=new URL(req.url()).pathname
      if(req.method()==='POST' && (path==='/auth/v1/token'||path==='/rest/v1/ghost_run_sessions'))unexpected.push(path)
    }
    page.on('request',watch)
    if(distance===60){
      // Switching between both forms must not leave another login in the way.
      await page.goBack()
      await page.locator('.sr-race-hero[data-mode=solo]').getByRole('button',{name:'60 m',exact:true,pressed:true}).waitFor()
      assert.equal(await login.or(genericLogin).count(),0)
      assert.equal(await page.locator('#sr-solo-comparison').count(),0)
      const prepare=page.getByRole('link',{name:'Solo vorbereiten',exact:true})
      assert.equal(await prepare.getAttribute('href'),destination)
      await prepare.tap()
      await page.waitForURL(origin+destination)
      await course.waitFor()
      assert.ok((await course.textContent()).includes('Mindestens 80 m freie Bahn'))
      assert.equal(await page.locator('[data-sprint] .st-reference').count(),0)
    }
    const idle=page.locator('[data-sprint=idle]')
    const meters=distance===50?60:distance===60?100:50
    const mode=distance===100?'ghost':'solo'
    const options=idle.getByRole('group',{name:'Distanz',exact:true})
    const choice={name:new RegExp('^'+meters+' *m$','i')}
    await options.getByRole('button',choice).tap()
    await options.getByRole('button',{...choice,pressed:true}).waitFor()
    const modes=idle.getByRole('group',{name:'Sprintmodus',exact:true})
    if(mode==='ghost')await modes.getByRole('button',{name:'Ghost',exact:true}).tap()
    await modes.getByRole('button',{name:mode==='ghost'?'Ghost':'Solo',pressed:true,exact:true}).waitFor()
    assert.equal(await idle.locator('.st-personal-time').count(),0)
    const selection='?distance='+meters+'&mode='+mode
    await idle.getByRole('link',{name:'Zur Startseite',exact:true}).tap()
    await page.waitForURL(origin+'/home'+selection)
    const sprint=page.locator('.sr-home[aria-busy=false] .sr-sprint')
    await sprint.getByRole('button',{name:meters+' Meter',exact:true,pressed:true}).waitFor()
    assert.equal(await sprint.locator('.sr-event select').inputValue(),mode)
    assert.equal(await sprint.getByRole('link',{name:'Zum Rennen',exact:true}).getAttribute('href'),'/races'+selection)
    assert.equal(await page.locator('.sr-demo,.sr-compare').count(),0)
    assert.equal(await page.evaluate(()=>window.locationChecks),0)
    page.off('request',watch)
    assert.deepEqual(unexpected,[])
    await page.evaluate(k=>localStorage.removeItem(k),sessionKey)
  }
  // The public Solo URL alone must not imply the guest accepted a demo invitation.
  await page.goto(origin+'/races?mode=solo&distance=100')
  await genericLogin.waitFor()
  assert.equal(await login.count(),0)
  // A signed-out direct visit may restore public training choices only.
  for(const target of ['/ghost-run?mode=ghost&distance=100','/ghost-run?mode=solo&distance=60']){
    await page.goto(origin+target)
    const start=page.locator('.runnit-ghost-card a[href^="/login"]')
    assert.equal(await start.getAttribute('href'),'/login?next='+encodeURIComponent(target))
    await start.tap()
    const ghost=target.includes('mode=ghost')
    await checkFlag(signIn,ghost?'Ghost':'Solo',ghost?100:60)
    if(ghost){
      await page.setViewportSize({width:320,height:568})
      await page.addStyleTag({content:'html{font-size:125%!important}'})
      await checkFlag(signIn,'Ghost',100)
      await captureGhost(page,'aero-ghost-login-large-320')
    }
  }
  for(const suffix of ['&runner=fixture','#invite']){
    await page.goto(origin+'/ghost-run?mode=solo&distance=60'+suffix)
    const prompt=page.locator('.runnit-ghost-card')
    assert.equal(await prompt.locator('a[href^="/login"]').getAttribute('href'),'/login?next=%2Fghost-run')
    assert.equal(await prompt.getByRole('group',{name:'Distanz'}).count(),0)
  }
  await page.goto(origin+'/login?next='+encodeURIComponent('/ghost-run?mode=solo&distance=60&start=1'))
  await signIn.getByRole('button',{name:'Als Gast fortfahren',exact:true}).waitFor()
  assert.equal(await signIn.locator('.auth-sprint-flag').count(),0)
  assert.equal(await page.locator('.account-login .st-back').getAttribute('href'),'/')
  assert.equal(await page.evaluate(()=>window.locationChecks),0)
  console.log('Sprint return: both guest exits, form switch and Home after distance and mode changes passed')
  console.log('Guest demo: 50/60/100 m Solo selected from 1v1, simulated login reached matching preparation, no comparison or GPS')
}

// One paused, unscored frame for both captures. Keep the same camera,
// progress and account through the unavailable asset and GPU restart.
async function inspectStadium(page){
  const preview=page.locator('.sr-preview[data-sprint=running]')
  const stadium=preview.locator('.demo-pacer[data-stadium=true]')
  const canvas=stadium.locator('canvas')
  const still=stadium.locator('canvas:not([data-live]):not([data-team])')
  const team=stadium.locator('canvas[data-live=true][data-team=Zak]')
  await page.waitForFunction(()=>Number(document.querySelector('.sr-preview [role=progressbar]')?.getAttribute('aria-valuenow'))>=10)
  await preview.getByRole('button',{name:'Pause',exact:true}).tap()
  await preview.getByRole('button',{name:'Fortsetzen',exact:true}).waitFor()
  const timer=preview.locator('.runnit-ghost-timer')
  const time=await timer.textContent()
  async function checkFallback(mode){
    await still.waitFor()
    const file=mode==='still'?'zak-0-still.webp':'zak-0.webp'
    const sheet=preview.locator('.demo-pacer[data-substitute="'+mode+'"] .demo-local-pacer img[data-ready][src="/street/replay/'+file+'"]')
    await sheet.nth(1).waitFor()
    assert.deepEqual(await sheet.evaluateAll(images=>images.map(img=>{
      const lane=img.closest('.demo-local-pacer')
      const box=img.parentElement.getBoundingClientRect()
      return img.naturalWidth>0&&getComputedStyle(img).visibility==='visible'&&
        box.height>0&&box.left>=0&&box.right<=innerWidth+1&&lane.dataset.runner
    })),['ghost','self'])
    assert.equal(await canvas.evaluate(node=>getComputedStyle(node).opacity),'0')
    assert.equal(await timer.textContent(),time)
  }
  await checkFallback('still')
  const path='/street/athletes/zak-comic.bin'
  const gate=Promise.withResolvers()
  const missing=async route=>{
    await gate.promise
    await route.fulfill({status:404,body:''})
  }
  await page.route(origin+path,missing)
  try{
    await Promise.all([
      page.waitForRequest(origin+path),
      page.emulateMedia({reducedMotion:'no-preference'})
    ])
    // Hold the response beyond the old timer and check the same
    // athlete after the failed response has reached the canvas.
    await page.waitForTimeout(1050)
    await checkFallback('motion')
    const paint=stadium.locator('.demo-lane-paint i')
    const stripePositions=()=>paint.evaluateAll(nodes=>nodes.map(n=>n.style.transform))
    const frozen=await stripePositions()
    assert.equal(frozen.length,5)
    const response=page.waitForResponse(origin+path)
    gate.resolve()
    assert.equal((await response).status(),404)
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    await checkFallback('motion')
    assert.deepEqual(await stripePositions(),frozen)
    await captureGhost(page,'stadium-before')
  }finally{
    gate.resolve()
    await page.unroute(origin+path,missing)
  }
  await page.emulateMedia({reducedMotion:'reduce'})
  await checkFallback('still')
  const count=(await readFile(resolve(root,'.'+path))).readUInt32LE(8)
  await canvas.evaluate((node,count)=>{
    const gl=node.getContext('webgl2')
    const draw=gl.drawElements
    const uniform=gl.uniform4f
    gl.uniform4f=function(location,...values){
      if(values.length===4&&values[0]===8&&values[1]===7)window.stadiumOutfit=values
      return uniform.call(this,location,...values)
    }
    window.fullRunnerDraws=0
    gl.drawElements=function(mode,n,type,offset){
      const result=draw.call(this,mode,n,type,offset)
      if(type===this.UNSIGNED_INT&&n===count&&offset===0)window.fullRunnerDraws++
      return result
    }
  },count)
  await page.emulateMedia({reducedMotion:'no-preference'})
  await team.waitFor({timeout:15000})
  assert.ok(await page.evaluate(()=>window.fullRunnerDraws>=2))
  assert.equal(await timer.textContent(),time)
  await captureGhost(page,'stadium-after')
  // The same active document and paused clock must survive changes
  // from another tab and from the local Creator.
  const key='runnit:street:v1:'+JSON.stringify([owner.user.id,'runner'])
  const previous=await page.evaluate(k=>localStorage.getItem(k),key)
  try{
    await page.evaluate(([k,kit])=>{
      localStorage.setItem(k,JSON.stringify(kit))
      window.dispatchEvent(new StorageEvent('storage',{key:k,newValue:JSON.stringify(kit)}))
    },[key,teamLook(1,false)])
    await stadium.locator('canvas[data-live=true][data-team=Zoe]').waitFor({timeout:15000})
    assert.equal(await timer.textContent(),time)
    await captureGhost(page,'stadium-zoe')
    // A modular outfit must get both 3D lanes in the same stadium
    // without changing the paused time or leaving the team rig behind.
    await page.evaluate(([k,kit])=>{
      localStorage.setItem(k,JSON.stringify(kit))
      window.dispatchEvent(new Event('runnit:outfit'))
    },[key,{...teamLook(1,false),top:8,legs:7,shoes:2,fabric:2,skin:5,accent:0}])
    const profile=stadium.locator(':scope >canvas[data-live=true][data-team=Zoe]')
    await profile.waitFor({timeout:15000})
    await page.waitForFunction(()=>window.stadiumOutfit?.join(',')==='8,7,2,1')
    assert.equal(await profile.evaluate(node=>node.getContext('webgl2').getError()),0)
    assert.equal(await stadium.locator('.demo-local-pacer').count(),0)
    assert.equal(await timer.textContent(),time)
    await captureGhost(page,'stadium-profile')
  }finally{
    await page.evaluate(([k,v])=>{
      if(v===null)localStorage.removeItem(k)
      else localStorage.setItem(k,v)
      window.dispatchEvent(new Event('runnit:outfit'))
    },[key,previous])
  }
  await team.waitFor({timeout:15000})
  assert.equal(await timer.textContent(),time)
  await team.evaluate(node=>{
    window.stadiumContext=node.getContext('webgl2').getExtension('WEBGL_lose_context')
    window.stadiumContext.loseContext()
  })
  await checkFallback('motion')
  await page.evaluate(()=>{window.fullRunnerDraws=0;window.stadiumContext.restoreContext()})
  await team.waitFor({timeout:15000})
  assert.ok(await page.evaluate(()=>window.fullRunnerDraws>=2))
  assert.equal(await timer.textContent(),time)
  await page.emulateMedia({reducedMotion:'reduce'})
  await checkFallback('still')
}

const reactionTest=page=>page.getByRole('link',{name:/^Reaktionstest\s*Ohne GPS$/i})
async function checkReactionTest(page,distance){
  const link=reactionTest(page)
  assert.equal(await link.getAttribute('href'),'/demo?distance='+distance+'&duel=1')
  assert.ok(await link.evaluate(el=>{
    const r=el.getBoundingClientRect()
    const icon=el.querySelector('svg').getBoundingClientRect()
    const label=el.querySelector('span').getBoundingClientRect()
    return r.height>=44&&r.width>=44&&el.scrollWidth<=el.clientWidth&&
      icon.width>=16&&icon.left>=r.left&&icon.right<=label.left&&label.right<=r.right&&
      [r.top+3,r.bottom-3].every(y=>el.contains(document.elementFromPoint(r.left+r.width/2,y)))
  }),'Reaction test must fit beside the preview at '+page.viewportSize().width)
}

async function checkTrackSearch(page,scene){
  const valid=await page.locator('.sr-loc').evaluate(section=>{
    const dock=document.querySelector('.aero-base').getBoundingClientRect()
    const notice=section.querySelector(':scope > p').getBoundingClientRect()
    const button=section.querySelector(':scope > button')
    const rect=button.getBoundingClientRect()
    return notice.height>0&&notice.bottom<=dock.top-2&&notice.right<=rect.left&&
      rect.height>=44&&rect.width>=44&&rect.bottom<=dock.top-2&&
      button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.bottom-3))
  })
  assert.ok(valid,'Location notice or search clipped by dock in '+scene)
}

// Gate the existing offline handler. A second page-level handler with
// times:1 can race its own removal when falling back to the context.
let replayDelay,teamDelay,dropDuringCheck
async function inspectGhostMenu(menu,seed){
  const key=id=>'runnit:account:sprint:v1:'+id+':60'
  const mine=key(owner.user.id),foreign=key(account(2,'NeonRush').user.id)
  const trace=JSON.stringify({timeMs:8000,points:[0,1,2,3,4].map(i=>({ms:i*2000,m:i*15}))})
  const store=id=>seed.evaluate(([id,data])=>localStorage.setItem(id,data),[id,trace])
  const open=menu.getByRole('button',{name:'Ghost-Replay ansehen',exact:true})
  const dialog=menu.getByRole('dialog',{name:'Ghost-Replay',exact:true})
  const choose=name=>menu.getByRole('group',{name:'Rennmodus'}).getByRole('button',{name,exact:true}).tap()
  await menu.addInitScript(()=>{
    window.gpsRequests=0
    navigator.geolocation.getCurrentPosition=navigator.geolocation.watchPosition=()=>++window.gpsRequests
    // Hold just the first Ghost fetch in the page. Handing an aborted
    // Playwright route back to the offline server can fulfill it twice.
    const fetch=window.fetch.bind(window)
    window.fetch=(input,options)=>{
      const signal=options?.signal
      if(!window.ghostVoice && signal && /\/street\/voice\/(Zak|Zoe)-ghost\.mp3$/.test(input)){
        window.ghostVoice=signal
        return new Promise((_,reject)=>{
          signal.addEventListener('abort',()=>reject(signal.reason),{once:true})
        })
      }
      return fetch(input,options)
    }
    window.courseClips=[]
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      const result=start.apply(this,args)
      if(this.buffer?.duration>1 && !args.length && this.context.state==='running' &&
        document.querySelector('.sr-coach-slot')?.textContent.includes('prüfe die Strecke vor Ort'))
        window.courseClips.push(this.buffer.duration)
      return result
    }
  })
  console.log('Checking Ghost ownership')
  await store(foreign)
  // Previous menu fixtures can dismiss the tip. Start a fresh lesson in
  // this synthetic account and change only the ghost in a second tab.
  await seed.evaluate(id=>localStorage.removeItem('runnit:street:v1:'+JSON.stringify([id,'tip:/races?mode=ghost'])),owner.user.id)
  const tip=menu.locator('.run-tip[data-view="/races"]')
  const missing=tip.filter({hasText:'Ein Ghost braucht eine passende Aufzeichnung.'})
  const ready=tip.filter({hasText:'Wähle eine Distanz und prüfe die Strecke vor Ort.'})
  // Audio was enabled in the tutorial. Keep the old clip pending past
  // its timeout, then deliver a matching trace from a second window.
  await menu.goto(origin+'/races?distance=60&mode=ghost')
  await menu.getByText('Zum Solo-Lauf').waitFor()
  assert.equal(await open.count(),0,'Another account’s Ghost must stay private')
  await missing.waitFor()
  await menu.waitForFunction(()=>!!window.ghostVoice)
  await choose('Ghost')
  await menu.waitForTimeout(4650)
  assert.ok(await missing.isVisible(),'Pending voice lost its hint')
  assert.equal(await menu.evaluate(()=>window.ghostVoice.aborted),false)
  const [clip]=await Promise.all([menu.waitForRequest(/\/street\/voice\/(Zak|Zoe)-races\.mp3$/),store(mine)])
  await open.waitFor()
  await ready.waitFor()
  await menu.waitForFunction(()=>window.courseClips.length>0)
  assert.equal(await menu.evaluate(()=>window.ghostVoice.aborted),true)
  const durations=await menu.evaluate(()=>window.courseClips)
  assert.equal(durations.length,1)
  assert.ok(Math.abs(durations[0]-(clip.url().endsWith('Zak-races.mp3')?2.31:2.61))<.1)
  await seed.evaluate(id=>localStorage.removeItem(id),mine)
  await missing.waitFor()
  await store(mine)
  await open.waitFor()
  await ready.waitFor()
  const type=await menu.addStyleTag({content:'html{font-size:125% !important}'})
  for(const [width,height] of [[320,568],[568,320]]){
    await menu.setViewportSize({width,height})
    assert.ok(await ready.evaluate(async el=>{
      await document.fonts.ready
      const box=el.getBoundingClientRect()
      const coach=el.querySelector('.run-tip-coach').getBoundingClientRect()
      const [back,map]=Array.from(document.querySelectorAll('.sr-races header a'),a=>a.getBoundingClientRect())
      const row=document.querySelector('.sr-race-tabs').getBoundingClientRect()
      const card=document.querySelector('.sr-race-card').getBoundingClientRect()
      const close=el.querySelector('button').getBoundingClientRect()
      return box.height>0 && box.top>=0 && box.bottom<=card.top && coach.left>=back.right &&
        box.right<=map.left && (box.bottom<=row.top || box.right<=row.left) &&
        close.width>=44 && close.height>=44 && el.scrollWidth<=el.clientWidth+1
    }),'Large coach text overlapped the race controls at '+width)
    await captureGhost(menu,'aero-coach-large-'+width)
    const blocked=await menu.locator('.sr-race-card').evaluate(card=>{
      const dock=document.querySelector('.aero-base').getBoundingClientRect().top
      const targets=card.querySelectorAll('.sr-race-picks button,.sr-ghost-actions button,.sr-race-setup a')
      const failures=[]
      for(const target of targets){
        const r=target.getBoundingClientRect()
        if(r.width<44 || r.height<44 || r.top<0 || r.bottom>dock+1 ||
          !target.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))
          failures.push([target.getAttribute('aria-label')||target.textContent,r.toJSON(),dock])
      }
      const label=card.querySelector('#ghost-summary').firstChild
      const range=new Range()
      range.setStart(label,0)
      range.setEnd(label,'Lokaler'.length)
      if(range.getClientRects().length!==1)failures.push('Split word in local Ghost label')
      if(card.querySelector('.sr-race-setup>p:last-child').getBoundingClientRect().bottom>dock+1)
        failures.push('Runout notice behind dock')
      return failures
    })
    assert.deepEqual(blocked,[],'Ghost controls at 125% font size, width '+width+': '+JSON.stringify(blocked))
    await checkReactionTest(menu,60)
  }
  await type.evaluate(el=>el.remove())
  await menu.setViewportSize({width:390,height:844})
  console.log('Coach switched from pending Ghost to course guidance, large text and controls clear')
  await seed.evaluate(ids=>{
    window.ghostChanges=0
    window.addEventListener('storage',e=>{if(e.key===null||ids.includes(e.key))window.ghostChanges++})
  },[mine,foreign])
  await choose('1v1')
  await menu.locator('.sr-race-hero[data-mode=live]').waitFor()
  assert.equal(await open.count(),0)
  for(const [name,width,height] of [['Solo',320,568],['Ghost',390,844]]){
    console.log('Checking saved Ghost',name,width)
    await menu.setViewportSize({width,height})
    await choose(name)
    await menu.locator('.sr-race-hero[data-mode='+name.toLowerCase()+']').waitFor()
    await open.waitFor()
    await menu.evaluate(async()=>{
      scrollTo(0,0)
      await document.fonts.ready
      await document.querySelector('.sr-mode-art').decode()
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
    })
    assert.ok(await menu.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    assert.ok(await open.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.height>=44 && r.width>=44 && r.top>=0 && r.bottom<=innerHeight &&
        el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }))
    if(width===320){
      replayDelay=Promise.withResolvers()
      try{
        await open.tap()
        const cancel=menu.getByRole('button',{name:'Laden abbrechen',exact:true})
        await cancel.waitFor()
        const largeText=await menu.addStyleTag({content:'html{font-size:125% !important}'})
        await menu.setViewportSize({width:568,height:320})
        await menu.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
        await captureGhost(menu,'aero-cancel-large-568')
        assert.ok(await cancel.evaluate(el=>{
          const dock=document.querySelector('.aero-base').getBoundingClientRect().top
          const r=el.getBoundingClientRect()
          const start=document.querySelector('.sr-race-setup .aero-cta').getBoundingClientRect()
          const badge=el.querySelector('strong').getBoundingClientRect()
          return r.top>=0 && r.height>=44 && r.bottom<=dock && start.bottom<=dock &&
            el.scrollWidth<=el.clientWidth && badge.right<=r.right &&
            el.contains(document.elementFromPoint(badge.left+badge.width/2,badge.top+badge.height/2))
        }),'Replay cancellation hidden after rotation')
        await cancel.tap()
        await open.waitFor()
        assert.ok(await open.evaluate(el=>document.activeElement===el),'Lost replay focus on cancellation')
        assert.equal(await dialog.count(),0)
        await largeText.evaluate(el=>el.remove())
        await menu.setViewportSize({width,height})
        console.log('Rotated pending Ghost, cancelled at large type and retained replay focus')
      }finally{
        replayDelay.resolve()
        replayDelay=undefined
      }
    }
    if(width===390){
      await checkReactionTest(menu,60)
      await captureGhost(menu,'ghost-menu')
    }
    // A saved trace adds a second action beside Replay. Do not let the
    // extra height hide the location notice behind the fixed navigation.
    if(width!==320)await menu.setViewportSize({width:320,height:568})
    await menu.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    await checkTrackSearch(menu,'saved '+name)
    await checkReactionTest(menu,60)
    assert.ok(await menu.locator('.sr-ghost-actions').evaluate(el=>{
      const [play,remove]=[...el.querySelectorAll('button')].map(btn=>btn.getBoundingClientRect())
      return play.right<=remove.left&&[play,remove].every(r=>r.height>=44&&r.width>=44)&&
        el.scrollWidth<=el.clientWidth
    }))
    await menu.screenshot({path:resolve(output,'saved-'+name.toLowerCase()+'-320.png'),animations:'disabled'})
    if(width!==320)await menu.setViewportSize({width,height})
    await open.tap()
    await dialog.getByRole('heading',{name:'Ghost-Replay',exact:true}).waitFor()
    assert.ok(await dialog.evaluate(el=>el.matches(':modal')&&el.contains(document.activeElement)&&el.scrollWidth<=el.clientWidth+1))
    const time=dialog.getByRole('slider',{name:'Zeit im Replay'})
    assert.equal(await time.inputValue(),'0')
    const lane=dialog.getByRole('slider',{name:'Streckenposition im Replay'})
    // The first stored point is 15 m at 2 s. The illustration reaches
    // 0.3 m at 115 ms and rejoins the trace at 4.5 m after 600 ms.
    for(let i=0;i<3;i++)await lane.press('ArrowRight')
    assert.equal(await time.inputValue(),'115')
    assert.equal(await lane.inputValue(),'0.3')
    await time.press('Home')
    assert.equal(await lane.inputValue(),'0')
    await dialog.locator('.st-cuts button').nth(1).tap()
    assert.equal(await time.inputValue(),'2000')
    assert.equal(await lane.inputValue(),'15')
    await dialog.locator('.st-cuts button').last().tap()
    assert.equal(await time.inputValue(),'8000')
    assert.equal(await dialog.getByRole('slider',{name:'Streckenposition im Replay'}).inputValue(),'60')
    await dialog.getByRole('button',{name:'Replay schließen'}).tap()
    await dialog.waitFor({state:'hidden'})
    await open.and(menu.locator(':focus')).waitFor()
    assert.equal(await menu.evaluate(()=>window.gpsRequests),0)
    assert.equal(await seed.evaluate(()=>window.ghostChanges),0)
    assert.equal(await menu.evaluate(id=>localStorage.getItem(id),mine),trace)
  }
  console.log('Checking Ghost replacement')
  await open.tap()
  await dialog.waitFor()
  await dialog.locator('.st-cuts button').last().tap()
  await menu.evaluate(()=>{
    window.dispatchEvent(new Event('online'))
    return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
  })
  assert.equal(await dialog.getByRole('slider',{name:'Zeit im Replay'}).inputValue(),'8000')
  await seed.evaluate(([key,raw])=>{
    const run=JSON.parse(raw)
    run.points[1].m=13
    localStorage.setItem(key,JSON.stringify(run))
  },[mine,trace])
  await dialog.waitFor({state:'hidden'})
  await open.and(menu.locator(':focus')).waitFor()
  await open.tap()
  await dialog.waitFor()
  // Same-document writes produce no storage event in this tab. Mimic a
  // suspended WebView that missed both a replacement and then a deletion.
  for(const remove of [false,true]){
    await menu.evaluate(([key,remove])=>{
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
      if(remove)localStorage.removeItem(key)
      else {
        const run=JSON.parse(localStorage.getItem(key))
        run.points[1].m=14
        localStorage.setItem(key,JSON.stringify(run))
      }
      window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
    },[mine,remove])
    await dialog.waitFor({state:'hidden'})
    if(remove){
      await menu.getByText('Zum Solo-Lauf').waitFor()
      await store(mine)
    }else await open.and(menu.locator(':focus')).waitFor()
    await open.tap()
    await dialog.waitFor()
  }
  await seed.evaluate(ids=>ids.forEach(id=>localStorage.removeItem(id)),[mine,foreign])
  await dialog.waitFor({state:'hidden'})
  await menu.getByText('Zum Solo-Lauf').waitFor()
  assert.equal(await open.count(),0)
  await inspectGhostRemoval(menu,seed,mine,foreign,trace)
}

async function inspectGhostRemoval(menu,seed,mine,foreign,trace){
  console.log('Checking local-only Ghost removal')
  const remove=menu.getByRole('button',{name:'Lokalen Ghost entfernen',exact:true})
  const modal=menu.getByRole('dialog',{name:'Ghost von diesem Gerät entfernen?',exact:true})
  const cancel=modal.getByRole('button',{name:'Abbrechen',exact:true})
  const confirm=modal.getByRole('button',{name:'Ghost entfernen',exact:true})
  const short=JSON.stringify({timeMs:8000,points:[0,1,2,3,4].map(i=>({ms:i*2000,m:i*12.5}))})
  const untouched={[foreign]:trace,[mine.replace(':account:',':street:')]:trace,
    [mine.replace(/:60$/,':50')]:short,[foreign.replace(/:60$/,':50')]:short}
  const keys=[mine,...Object.keys(untouched)]
  const snapshot=()=>menu.evaluate(keys=>Object.fromEntries(keys.map(k=>[k,localStorage.getItem(k)])),keys)
  const original={[mine]:trace,...untouched}
  await seed.evaluate(rows=>Object.entries(rows).forEach(([k,v])=>localStorage.setItem(k,v)),original)
  await remove.waitFor()
  const begin=async()=>{
    await remove.tap()
    await cancel.and(menu.locator(':focus')).waitFor()
    assert.ok(await modal.evaluate(el=>el.matches(':modal')&&el.scrollWidth<=el.clientWidth+1))
  }
  const writes=[]
  const observe=req=>{
    const url=new URL(req.url())
    if(url.pathname.startsWith('/api/')||url.origin!==origin&&req.method()!=='GET')writes.push(url.pathname)
  }
  menu.on('request',observe)
  try{
    await menu.setViewportSize({width:320,height:568})
    await begin()
    await captureGhost(menu,'ghost-remove')
    await cancel.tap()
    await remove.and(menu.locator(':focus')).waitFor()
    await begin()
    await menu.keyboard.press('Escape')
    await modal.waitFor({state:'hidden'})
    assert.deepEqual(await snapshot(),original)
    // Keep the finish time identical. A pending removal must not follow
    // a replaced reference even if no storage event reached this page.
    for(const [writer,m] of [[seed,13],[menu,14]]){
      const replacement=JSON.parse(trace)
      replacement.points[1].m=m
      const changed=JSON.stringify(replacement)
      await begin()
      await writer.evaluate(([k,v])=>localStorage.setItem(k,v),[mine,changed])
      if(writer===menu)await confirm.tap()
      await modal.waitFor({state:'hidden'})
      assert.deepEqual(await snapshot(),{...original,[mine]:changed})
    }
    await begin()
    await confirm.tap()
    await menu.getByText('Lokaler Ghost entfernt. Deine Rekorde bleiben erhalten.',{exact:true}).waitFor()
    await menu.getByText('Zum Solo-Lauf').waitFor()
    assert.equal(await remove.count(),0)
    assert.deepEqual(await snapshot(),{...original,[mine]:null})
    assert.equal(await menu.evaluate(()=>window.gpsRequests),0)
    assert.deepEqual(writes,[])
  }finally{menu.off('request',observe)}
  await menu.reload()
  await menu.getByText('Zum Solo-Lauf').waitFor()
  assert.equal(await remove.count(),0)
  assert.deepEqual(await snapshot(),{...original,[mine]:null})
  await seed.evaluate(keys=>keys.forEach(k=>localStorage.removeItem(k)),keys)
}

// Accept the measurement summary only. Coordinates, traces and extra
// objects must never cross the simulated account transport.
const trainingFields=new Set([
  'id','user_id','target_distance_m','run_state','elapsed_ms','observed_distance_m',
  'steps_count','gps_accepted','gps_rejected','motion_samples','motion_gaps','max_speed_mps',
  'motion_permission','interrupted','source','max_accel_mps2'
])
function validTraining(run,distance){
  return run?.user_id===owner.user.id && run.target_distance_m===distance && run.run_state==='finished' &&
    Number.isSafeInteger(run.elapsed_ms) && run.elapsed_ms>0 && run.interrupted===false &&
    run.source==='ios-web-beta' && Object.entries(run).every(([field,value])=>
      trainingFields.has(field)&&typeof value!=='object')
}

// The share dialog covers both live lanes without hiding the document.
// Observe their actual WebGL draws, not the card encoder or the confetti.
async function inspectCardPause(page,panel,finishTime){
  const play=panel.getByRole('button',{name:'Replay starten',exact:true})
  const card=page.getByRole('dialog',{name:'Deine Zeitkarte',exact:true})
  const share=page.locator('[data-sprint=finished] .st-result').getByRole('button',{name:'Karte teilen',exact:true})
  const probe=await panel.evaluateHandle(el=>{
    const nodes=[...el.querySelectorAll('canvas.st-replay-runner[data-mini][data-live]')]
    const bar=el.querySelector('.st-transport input')
    const draws=nodes.map(()=>0)
    const contexts=nodes.map((node,i)=>{
      const gl=node.getContext('webgl2')
      const draw=gl.drawElements
      gl.drawElements=function(...args){
        draws[i]++
        return draw.apply(this,args)
      }
      return gl
    })
    return {
      read:()=>({time:bar.valueAsNumber,end:Number(bar.max),draws:[...draws],
        live:nodes.every(node=>node.isConnected&&node.dataset.live==='true'),
        playing:!!el.querySelector('.st-transport button[aria-label="Pause"]')}),
      restore:()=>{for(const gl of contexts)delete gl.drawElements},
    }
  })
  const read=()=>probe.evaluate(p=>p.read())
  async function progress(previous){
    await page.waitForFunction(({probe,previous})=>{
      const current=probe.read()
      return current.playing&&current.time>previous.time&&current.draws.every((n,i)=>n>previous.draws[i])
    },{probe,previous},{timeout:15000})
  }
  try{
    // Leave enough race time for a real tap on software WebGL. Still
    // require both lanes to advance before opening the card and after it.
    const tempo=panel.getByRole('button',{name:'Wiedergabetempo'})
    assert.equal(await tempo.textContent(),'1×')
    for(let i=0;i<4;i++)await tempo.tap()
    assert.equal(await tempo.textContent(),'0,25×')
    const start=await read()
    assert.equal(start.draws.length,2)
    await play.tap()
    await progress(start)
    await share.tap({timeout:20000})
    await card.waitFor()
    await page.waitForFunction(probe=>!probe.read().playing,probe)
    // The replay is inert under showModal, so inspect the committed DOM
    // directly rather than querying its buttons through the accessibility tree.
    const frozen=await read()
    assert.ok(frozen.live&&!frozen.playing&&frozen.time>0&&frozen.time<frozen.end)
    await card.locator('img').waitFor()
    assert.ok((await card.locator('img').getAttribute('alt')).includes(finishTime))
    await page.waitForTimeout(500)
    assert.deepEqual(await read(),frozen,'Replay advanced behind the time card')
    await card.getByRole('button',{name:'Zeitkarte schließen'}).tap()
    await card.waitFor({state:'hidden'})
    await play.waitFor()
    await page.waitForTimeout(150)
    assert.deepEqual(await read(),frozen,'Closing the card must not resume playback')
    await play.tap()
    await progress(frozen)
    await panel.getByRole('button',{name:'Pause',exact:true}).tap({timeout:20000})
    await panel.locator('.st-cuts button').first().tap()
    assert.equal((await read()).time,0)
    await tempo.tap()
    assert.equal(await tempo.textContent(),'1×')
  }finally{
    await probe.evaluate(p=>p.restore())
    await probe.dispose()
  }
}

async function inspectGhostPair(page,best,ms){
  // Both inline lanes must have already drawn the profile visor before
  // measuring the separate, shared request for the enlarged race.
  const panel=page.locator('[data-sprint=finished] section.account-replay')
  const small=panel.locator('canvas[data-mini][data-live][data-team=Zoe]')
  await panel.scrollIntoViewIfNeeded()
  await small.nth(1).waitFor({timeout:15000})
  await verifyGhostProfiles(small,192)
  await inspectCardPause(page,panel,trainingTime(best))
  const requests=[]
  const monitor=req=>{
    const path=new URL(req.url()).pathname
    if(path.endsWith('-comic.bin'))requests.push(path)
  }
  page.on('request',monitor)
  try{
    await inspectGhostDialog(page,best,ms,()=>page.off('request',monitor))
    assert.deepEqual(requests,['/street/athletes/zoe-comic.bin'])
  }finally{page.off('request',monitor)}
}
async function verifyGhostProfiles(nodes,size){
  const actual=await nodes.evaluateAll(list=>list.map(node=>{
    const gl=node.getContext('webgl2')
    const program=gl.getParameter(gl.CURRENT_PROGRAM)
    const uniform=name=>gl.getUniform(program,gl.getUniformLocation(program,name))
    return [node.width,node.height,uniform('model'),uniform('style'),
      ...Array.from(uniform('accentColor'),x=>Math.round(x*255))]
  }))
  const expected=[size,size,1,2,254,68,163]
  assert.deepEqual(actual,[expected,expected])
}
async function inspectGhostDialog(page,best,ms,stopCounting){
  const panel=page.locator('[data-sprint=finished] section.account-replay')
  await panel.getByRole('button',{name:'Replay vergrößern',exact:true}).tap()
  const theater=page.locator('dialog[open][aria-label="Sprint-Replay"]')
  const lane=theater.locator('.st-lane[data-pair=ghost]')
  const own=lane.locator('[data-side=own]')
  const rival=lane.locator('[data-side=rival]')
  await Promise.all([own,rival].map(side=>side.locator('canvas[data-live=true][data-team=Zoe]').waitFor({timeout:15000})))
  assert.equal(await lane.locator('canvas[data-live=true]').count(),2)
  await verifyGhostProfiles(lane.locator('canvas[data-live=true]'),288)
  assert.deepEqual(await Promise.all([own.count(),rival.count()]),[1,1])
  const time=theater.getByRole('slider',{name:'Zeit im Replay',exact:true})
  assert.equal(await time.getAttribute('max'),String(ms))
  await inspectFinishJumps(theater,best,ms,'ghost')
  // Select the exact millisecond on the real range, independent of its pixel width.
  async function seek(t){
    await time.evaluate((input,t)=>{
      input.valueAsNumber=t
      input.dispatchEvent(new Event('input',{bubbles:true}))
      return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
    },t)
    assert.equal(Number(await time.inputValue()),t)
    return Promise.all([own,rival].map(side=>side.evaluate(el=>Number(el.dataset.m))))
  }
  const [mine,theirs]=await seek(best)
  assert.equal(mine,100)
  assert.ok(theirs>0 && theirs<100)
  assert.deepEqual(await seek(ms),[100,100])
  const middle=await seek(Math.round(ms*.45))
  assert.ok(middle.every(m=>m>0 && m<100))
  await inspectLiveLead(theater,[own,rival],middle,'Ghost')
  const summary=theater.locator('.st-pair-times')
  assert.deepEqual(await summary.locator('div span').allTextContents(),['Du','Ghost'])
  assert.equal(await summary.locator('button b').count(),8)
  // A faster run throughout is not an overtake.
  assert.equal(await theater.getByRole('button',{name:'Überholszene in Zeitlupe',exact:true}).count(),0)
  await captureGhost(page,'ghost-pair')
  await summary.locator('button').nth(2).tap()
  const sectionTime=await time.inputValue()
  await theater.locator('.st-cuts button').nth(2).tap()
  assert.equal(await time.inputValue(),sectionTime)
  assert.ok(Number(sectionTime)>0&&Number(sectionTime)<best)
  stopCounting()
  await theater.getByRole('button',{name:'Replay schließen',exact:true}).tap()
  await theater.waitFor({state:'hidden'})
}

// Separate from the seeded checks. Only a confirmed Solo save can
// provide the local trace for a fresh visit to the Ghost menu.
async function inspectSavedTraining(page,training,seed,step){
  const {runs}=training
  // Use Playwright's bounded screenshot path for the animated finish.
  // Keep the actual viewport pixels and verify the image size before resizing.
  async function finishFrame(name,prepare){
    step('Capture '+name)
    const {width,height}=page.viewportSize()
    const capture=()=>page.screenshot({type:'png',timeout:20000})
    // Never retry the live confetti frame at a different point in time.
    const png=prepare ? await captureFinishLayout(prepare,capture,()=>step('Retry screenshot '+name)) : await capture()
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[width,height])
    await writeFile(resolve(output,'races-'+name+'.png'),png)
  }
  async function captureResult(mode){
    step('Verify '+mode+' finish photo')
    const result=page.locator('[data-sprint=finished] .st-result')
    const header=result.locator('header.st-victory')
    await header.waitFor()
    assert.ok(await header.evaluate(async el=>{
      const photo=new Image()
      photo.src='/street/finish.webp'
      await photo.decode()
      return getComputedStyle(el,'::before').backgroundImage.includes(photo.src)
    }))
    // Solo and a faster Ghost run share the static photo across outfit changes.
    assert.equal(await result.locator('.st-finish-portrait, :is(header,.st-race-pair) :is(.st-face,.sr-crest,[data-view],img,image,canvas:not(.sr-confetti))').count(),0)
    const viewport=page.viewportSize()
    try{
      for(const [width,height] of [[320,568],[390,844]]){
        step('Layout '+mode+' finish at '+width)
        await page.setViewportSize({width,height})
        await finishFrame(mode+'-finish-'+width,async()=>{
          await page.bringToFront()
          await header.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}))
          await page.waitForFunction(async([w,h])=>{
            const frame=()=>new Promise(done=>requestAnimationFrame(done))
            await frame()
            await frame()
            const box=document.querySelector('[data-sprint=finished] header.st-victory')?.getBoundingClientRect()
            return !document.hidden&&innerWidth===w&&innerHeight===h&&box?.width>0&&box.bottom>0&&box.top<h
          },[width,height])
          assert.match(await header.evaluate(el=>getComputedStyle(el,'::before').backgroundImage),/\/street\/finish\.webp/)
        })
        if(mode==='solo'){
          const stats=result.locator('.st-metrics:has(.st-finish-cup)')
          assert.ok(await stats.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth))
          await captureGhost(page,'aero-finish-'+width)
          // No automatic tap or scroll before measuring the first view.
          const clearance=await repeat.last().evaluate(el=>innerHeight-el.getBoundingClientRect().bottom)
          step('Solo targets at '+width+'px clear the first view by '+clearance+'px')
          assert.ok(clearance>=8,'Both comparison targets should fit below the receipt')
        }
      }
    }finally{await page.setViewportSize(viewport)}
  }
  const key='runnit:account:sprint:v1:'+owner.user.id+':100'
  const menu=origin+'/races?distance=100&mode=ghost'
  const repeat=page.locator('.st-repeat-solo')
  async function checkRepeat(mode,ms){
    const viewport=page.viewportSize()
    const pair=mode==='solo' && ms!==15001
    const latest=repeat.last()
    await latest.waitFor()
    assert.equal(await repeat.count(),pair?2:1)
    assert.equal(await latest.getAttribute('href'),'/races?mode=solo&distance=100')
    assert.equal(await latest.locator('strong').textContent(),trainingTime(ms))
    if(pair){
      const options=page.getByRole('group',{name:'Nächstes Solo über 100 m'})
      const prior=options.getByRole('link',{name:'Ziel behalten 15,001 s für das nächste Solo über 100 m',exact:true})
      const current=options.getByRole('link',{name:'Letzte Zeit '+trainingTime(ms)+' als Ziel für das nächste Solo über 100 m',exact:true})
      assert.equal(await prior.locator('strong').textContent(),'15,001 s')
      assert.equal(await current.locator('strong').textContent(),trainingTime(ms))
      await prior.focus()
      await page.keyboard.press('Tab')
      assert.ok(await current.evaluate(link=>document.activeElement===link))
      await page.keyboard.press('Shift+Tab')
      assert.ok(await prior.evaluate(link=>document.activeElement===link))
      assert.equal(await repeat.first().getAttribute('href'),await latest.getAttribute('href'))
      assert.equal(await page.getByRole('button',{name:/Freies Solo/i}).getAttribute('aria-description'),
        'Ohne Vergleichszeit vorbereiten')
    }else assert.equal(await latest.locator('small').textContent(),'Nächstes Solo · 100 m')
    await page.locator('[data-sprint=finished] section.account-replay .st-timeline').waitFor()
    let enlarged
    try{
      for(const [width,height,large] of [[320,568],[390,844],[320,568,true]]){
        await page.setViewportSize({width,height})
        if(large)enlarged=await page.addStyleTag({content:'html{font-size:125% !important}'})
        // Keep the two real finish exits below (cup and Nochmal). Check
        // touch actionability here without consuming the confirmed finish.
        await latest.evaluate(async el=>{
          await document.fonts.ready
          el.scrollIntoView({block:'center',behavior:'instant'})
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
        })
        if(pair){
          await repeat.first().tap({trial:true})
          assert.ok(await repeat.evaluateAll(([a,b])=>{
            const left=a.getBoundingClientRect(),right=b.getBoundingClientRect()
            return left.right+4<=right.left && Math.abs(left.top-right.top)<1 &&
              [a,b].every(link=>{
                const box=link.getBoundingClientRect()
                const value=link.querySelector('strong').getBoundingClientRect()
                return box.height>=44 && link.scrollWidth<=link.clientWidth+1 &&
                  value.width>0 && value.left>=box.left && value.right<=box.right &&
                  value.top>=box.top && value.bottom<=box.bottom &&
                  link.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2))
              })
          }),'Two separate Solo targets at '+width)
        }
        await latest.tap({trial:true})
        assert.ok(await latest.evaluate(el=>{
          const box=el.getBoundingClientRect(),value=el.querySelector('strong').getBoundingClientRect()
          const finish=el.closest('.runnit-ghost-finish')
          const replay=finish.querySelector('section.account-replay .st-timeline').getBoundingClientRect()
          const profile=finish.querySelector('a[href="/profile"]'),map=finish.querySelector('a[href="/map"]')
          const a=profile.getBoundingClientRect(),b=map.getBoundingClientRect()
          return box.bottom<=replay.top+1 && replay.bottom<=a.top+1 &&
            a.top===b.top && a.right<=b.left && a.height>=44 && b.height>=44 &&
            [profile,map].every(link=>link.scrollWidth<=link.clientWidth+1) &&
            box.width>=44 && box.height>=44 &&
            box.left>=0 && box.right<=innerWidth+1 && box.top>=0 && box.bottom<=innerHeight+1 &&
            value.width>0 && value.left>=box.left && value.right<=box.right &&
            value.top>=box.top && value.bottom<=box.bottom && el.scrollWidth<=el.clientWidth+1 &&
            [box.top+4,box.y+box.height/2,box.bottom-4].every(y=>el.contains(document.elementFromPoint(box.x+box.width/2,y)))
        }),mode+' comparison link before replay and paired exits at '+width+(large?' with large text':''))
        if(large){
          const splits=page.locator('.runnit-ghost-finish .account-replay .st-cuts button')
          assert.equal(await splits.count(),5)
          assert.ok(await splits.evaluateAll(buttons=>buttons.every(button=>{
            const time=button.querySelector('span')
            const box=button.getBoundingClientRect()
            const line=time.getBoundingClientRect()
            return time.getClientRects().length===1 && line.left>=box.left-1 && line.right<=box.right+1 &&
              box.height>=44 && parseFloat(getComputedStyle(time).fontSize)>=14
          })),'Split times and units must stay together at 125%')
        }
        if(mode==='solo')await captureGhost(page,'aero-repeat-solo-'+(large?'large-':'')+width)
        const exits=page.locator('.runnit-ghost-finish a.runnit-ghost-secondary')
        assert.equal(await exits.count(),2)
        for(const exit of await exits.all())await exit.tap({trial:true})
        if(mode==='solo' && large)await captureGhost(page,'aero-repeat-exits-large-320')
      }
    }finally{
      if(enlarged)await enlarged.evaluate(el=>el.remove())
      await page.setViewportSize(viewport)
    }
  }
  async function checkSoloReference(phase){
    const active=page.locator('[data-sprint='+phase+']')
    await active.waitFor({timeout:15000})
    assert.equal(await active.locator('.st-solo-reference strong').textContent(),'15,001 s')
    assert.equal(await active.locator('.st-start-pair,.st-sprint-versus,.st-sprint-track[data-ghost=true]').count(),0)
    if(phase==='running')assert.equal(await active.locator('.st-sprint-finish > div > div').count(),1)
    assert.equal(await repeat.count(),0)
    assert.ok(await active.locator('.race-arcade-danger-link').evaluate(async el=>{
      await document.fonts.ready
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      const box=el.getBoundingClientRect()
      const target=el.closest('[data-sprint]').querySelector('.st-solo-reference')
      const mark=target.getBoundingClientRect()
      return mark.width>0 && mark.height>0 && mark.left>=0 && mark.right<=innerWidth+1 &&
        mark.top>=0 && mark.bottom<=box.top && target.scrollWidth<=target.clientWidth+1 &&
        box.top>=0 && box.bottom<=innerHeight+1 && !el.disabled &&
        el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
    }),'Reference and abort action must be visible together during '+phase)
  }
  await page.addInitScript(()=>{
    window.gpsRequests=0
    window.watches=new Set()
    let start
    const fix=()=>{
      const now=performance.now()
      if(document.querySelector('[data-sprint=running]'))start??=now
      // Synthetic displacement with a smooth acceleration from rest.
      const t=start===undefined?0:(now-start)/1000
      const m=(window.ghostSpeed??9.5)*(t-1.5*(1-Math.exp(-t/1.5)))
      return {timestamp:Date.now(),coords:{latitude:10+m/111195,longitude:0,accuracy:3,
        altitude:null,altitudeAccuracy:null,heading:null,speed:null}}
    }
    Object.defineProperty(navigator,'geolocation',{value:{
      getCurrentPosition(cb){window.gpsRequests++;setTimeout(()=>cb(fix()),0)},
      watchPosition(cb){
        window.gpsRequests++
        const id=setInterval(()=>cb(fix()),500)
        window.watches.add(id)
        return id
      },
      clearWatch(id){
        window.watches.delete(id)
        clearInterval(id)
        if(!window.watches.size)start=undefined
      }
    }})
  })
  await page.goto(menu)
  const solo=page.getByRole('link',{name:'Zum Solo-Lauf',exact:true})
  await solo.waitFor()
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null)
  assert.equal(await solo.getAttribute('href'),'/ghost-run?mode=solo&distance=100')
  await checkReactionTest(page,100)
  await solo.tap()
  const pendingKey='runnit:pending-finish:v2:'+owner.user.id
  const releaseSensors=page.getByRole('button',{name:/Sensoren freigeben/i})
  await releaseSensors.waitFor()
  // A read error is not an empty slot. Retrying must not start the sensors.
  await page.evaluate(key=>{
    const read=Storage.prototype.getItem
    Storage.prototype.getItem=function(k){
      if(k===key)throw new DOMException('storage unavailable','SecurityError')
      return read.call(this,k)
    }
    window.restoreRead=()=>{Storage.prototype.getItem=read}
  },pendingKey)
  await releaseSensors.tap()
  await page.getByText(/Lokale Zielzeiten konnten nicht geprüft werden/).waitFor()
  await page.evaluate(()=>window.restoreRead())
  await page.locator('[data-sprint=error]').getByRole('button',{name:/Erneut prüfen/i}).tap()
  await releaseSensors.waitFor()
  assert.equal(await page.evaluate(()=>window.gpsRequests),0)
  // Another tab received an unconfirmed time while the device clock was behind.
  const heldFinish=JSON.stringify({userId:owner.user.id,duelId:'20000000-0000-4000-8000-000000000071',
    timeMs:8200,targetDistanceM:60,startedAt:Date.now()+90000})
  await seed.evaluate(([k,v])=>localStorage.setItem(k,v),[pendingKey,heldFinish])
  await releaseSensors.tap()
  const blocked=page.locator('[data-sprint=error]')
  await blocked.getByText(/automatische Uhrzeit/).waitFor()
  const review=blocked.getByRole('link',{name:/Zielzeit prüfen/i})
  assert.equal(await review.getAttribute('href'),'/map?view=list')
  assert.equal(await blocked.locator('.st-signal').first().textContent(),'Inaktiv')
  assert.equal(await page.evaluate(()=>window.gpsRequests+window.watches.size),0)
  assert.equal(training.posts,0)
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),pendingKey),heldFinish)
  await review.scrollIntoViewIfNeeded()
  await captureGhost(page,'ghost-clock-hold')
  step('Solo start after pending finish cleared')
  await seed.evaluate(k=>localStorage.removeItem(k),pendingKey)
  // Only the history request sees the earlier measurement. The existing
  // sensor and readback checks still begin with no local Ghost or new write.
  const historyURL=/^https:\/\/runnit-preview\.invalid\/rest\/v1\/ghost_run_sessions\?/
  const earlier=route=>{
    const req=route.request(),params=new URL(req.url()).searchParams
    if(req.method()!=='GET'||params.has('id')||params.get('user_id')!=='eq.'+owner.user.id||
      req.headers().authorization!=='Bearer '+owner.access_token)return route.fallback()
    return route.fulfill({json:[{id:'10000000-0000-4000-8000-000000000093',user_id:owner.user.id,
      run_state:'finished',target_distance_m:100,observed_distance_m:100,steps_count:56,
      elapsed_ms:15001,interrupted:false,created_at:new Date(Date.now()-86400000).toISOString()}]})
  }
  await page.route(historyURL,earlier)
  await page.goto(origin+'/stats?distance=100')
  await page.locator('.account-history .st-row').click()
  await page.unroute(historyURL,earlier)
  const originalSize=page.viewportSize()
  for(const [width,height] of [[320,568],[390,844]]){
    await page.setViewportSize({width,height})
    const verdict=page.locator('.account-history .st-result .st-verdict')
    assert.equal(await verdict.locator('b').textContent(),'15,001 s')
    assert.ok(await verdict.evaluate(async el=>{
      await document.fonts.ready
      const h=el.querySelector('h2').getBoundingClientRect(), t=el.querySelector('b').getBoundingClientRect()
      return h.right<=t.left && Math.max(h.top,t.top)<Math.min(h.bottom,t.bottom)
    }),'Long training time should stay next to its label at '+width)
    await captureGhost(page,'aero-selected-training-'+width)
  }
  await page.setViewportSize(originalSize)
  await page.getByRole('link',{name:'Nochmal',exact:true}).tap()
  await page.locator('.sr-race-setup a.aero-cta').tap()
  assert.equal(await page.locator('[data-sprint] .st-reference').textContent(),'Deine Vergleichszeit · 15,001 s')
  await releaseSensors.tap()
  const start=page.getByRole('button',{name:/Solo starten/i})
  const gps=page.getByRole('button',{name:/GPS aktivieren/i})
  const startSolo=async()=>{
    await start.or(gps).waitFor({timeout:11000})
    assert.equal(await page.locator('.st-course').count(),0,'Active checks must replace the planning strip')
    if(await gps.isVisible())await gps.tap()
    await start.tap({timeout:11000})
  }
  await startSolo()
  await checkSoloReference('countdown')
  step('App pause cancels solo countdown until sensors are released again')
  const requestsAtPause=await page.evaluate(()=>{
    const audio=document.createElement('audio')
    document.body.append(audio)
    audio.dispatchEvent(new Event('pause',{bubbles:true}))
    audio.remove()
    if(!window.watches.size)throw Error('Audio pause interrupted GPS')
    document.dispatchEvent(new Event('pause'))
    if(window.watches.size)throw Error('Live GPS watch after app pause')
    return window.gpsRequests
  })
  await page.locator('[data-sprint=idle]').waitFor()
  await releaseSensors.tap()
  await page.evaluate(()=>document.dispatchEvent(new Event('resume')))
  await releaseSensors.waitFor()
  assert.deepEqual(await page.evaluate(()=>[window.gpsRequests,window.watches.size]),[requestsAtPause,0])
  assert.equal(await page.locator('[data-sprint=idle] .st-personal-time strong').textContent(),'15,001 s')
  assert.equal(await repeat.count(),0)
  assert.equal(training.posts,0)
  assert.equal(runs.length,0)
  await releaseSensors.tap()
  await startSolo()
  const verdict=page.locator('[data-sprint=finished] .st-result .st-verdict')
  const pending=verdict.locator('.st-pending-target')
  const comparison=page.locator('[data-sprint=finished] .st-result .st-gap')
  const secondsExact=ms=>(ms/1000).toFixed(3).replace('.',',')+' s'
  async function checkOpenGoal(){
    assert.deepEqual(await pending.locator(':scope > span').allTextContents(),['Ziel 15,001 s','Vergleich offen'])
    assert.equal(await comparison.count(),0)
    assert.equal(await repeat.count(),0)
    assert.equal(await page.locator('.st-next-solo,.account-save-receipt').count(),0)
  }
  // Hold just the acknowledgement of the existing write until the saving
  // state has rendered. A fast local response can otherwise skip this frame.
  training.firstWrite=Promise.withResolvers()
  // The write committed, but its acknowledgement was lost. Neither an
  // empty read nor a row with the same ID and wrong time confirms this run.
  // Arm readback before either screenshot, allowing for the countdown.
  const [mismatch]=await Promise.all([
    page.waitForResponse(response=>{
      const url=new URL(response.url())
      return url.pathname==='/rest/v1/ghost_run_sessions' && url.searchParams.has('id') &&
        response.ok() && training.reads>=2
    },{timeout:39000}),
    (async()=>{
      await checkSoloReference('countdown')
      await captureGhost(page,'aero-solo-countdown-390')
      await page.waitForFunction(()=>Number(document.querySelector('[data-sprint=running] [role=progressbar]')?.getAttribute('aria-valuenow'))>0,
        null,{timeout:18000})
      await checkSoloReference('running')
      await captureGhost(page,'aero-solo-running-390')
      await page.getByText('Speichere private Zusammenfassung …',{exact:true}).waitFor({timeout:20000})
      await checkOpenGoal()
    })().finally(()=>training.firstWrite.resolve())
  ])
  step('Solo readback with wrong finish time')
  await mismatch.finished()
  const saved=page.getByText(/Messzusammenfassung privat im Konto gespeichert/)
  const retry=page.getByRole('button',{name:'Speicherstatus prüfen',exact:true})
  await retry.and(page.locator('button:not([aria-busy=true])')).waitFor()
  await retry.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
  await page.getByText(/Speicherstatus unklar/).waitFor()
  assert.equal(await saved.count(),0)
  await checkOpenGoal()
  const cupLink=page.locator('.st-metrics:has(.st-finish-cup)')
  assert.equal(await cupLink.count(),0)
  assert.equal(await page.locator('.st-save-pass').count(),0)
  assert.equal(await page.locator('section.account-replay').count(),0)
  assert.equal(await repeat.count(),0)
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null)
  assert.equal(training.posts,1)
  const receiptKey='runnit:training-receipts:v1:'+owner.user.id
  const unfinished=await page.evaluate(k=>localStorage.getItem(k),receiptKey)
  assert.ok(unfinished)
  const [receipt]=JSON.parse(unfinished)
  assert.deepEqual(Object.keys(receipt).sort(),['acceleration','at','digest','id'])
  assert.equal(receipt.id,runs[0].id)
  assert.match(receipt.digest,/^[0-9a-f]{64}$/)
  await captureGhost(page,'ghost-save-unknown')
  async function captureGoal(label,width,height){
    const confirmed=label==='confirmed'
    step('Solo comparison '+label)
    let enlarged
    try{
      await page.setViewportSize({width,height})
      if(label==='large')enlarged=await page.addStyleTag({content:'html{font-size:125% !important}'})
      if(confirmed)assert.equal(await pending.count(),0)
      else await checkOpenGoal()
      assert.equal(await verdict.locator('b').textContent(),secondsExact(runs[0].elapsed_ms))
      const target=confirmed?page.locator('.account-save-receipt'):retry
      const layout=await target.evaluate(async el=>{
        await document.fonts.ready
        const header=document.querySelector('[data-sprint=finished] header.st-victory')
        header.scrollIntoView({block:'start',behavior:'instant'})
        el.scrollIntoView({block:'nearest',behavior:'instant'})
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
        const box=node=>node.getBoundingClientRect()
        const title=box(header.querySelector('.st-verdict h2')),time=box(header.querySelector('.st-verdict b'))
        const line=header.querySelector('.st-pending-target,.st-gap')
        const row=box(line),button=box(el)
        const visible=b=>b.width>0 && b.height>0 && b.top>=0 && b.bottom<=innerHeight+1 && b.left>=0 && b.right<=innerWidth+1
        const parts=[...line.children].map(box)
        const fits=[title,time,row,button].every(visible) && title.right<=time.left &&
          Math.max(title.bottom,time.bottom)<=row.top+1 && row.bottom<=box(header).bottom &&
          line.scrollWidth<=line.clientWidth+1 && parts.every(b=>visible(b) && b.left>=row.left-1 &&
            b.right<=row.right+1 && b.top>=row.top-1 && b.bottom<=row.bottom+1) &&
          button.width>=44 && button.height>=44 && el.scrollWidth<=el.clientWidth+1 &&
          el.contains(document.elementFromPoint(button.x+button.width/2,button.y+button.height/2))
        return {fits,boxes:[title,time,row,...parts,button].map(({x,y,width,height})=>[x,y,width,height])}
      })
      await captureGhost(page,'aero-open-goal-'+label)
      assert.ok(layout.fits,'Goal and save control at '+label+' '+JSON.stringify(layout.boxes))
    }finally{
      if(enlarged)await enlarged.evaluate(el=>el.remove())
      await page.setViewportSize(originalSize)
    }
  }
  await captureGoal('320',320,568)
  await captureGoal('large',320,568)
  await captureGoal('390',390,844)
  // The preparation may pass a sprint choice to Home. A pending receipt
  // belongs to this result and must survive declining the exit instead.
  const leave=page.locator('[data-sprint=finished] .runnit-ghost-back')
  assert.equal(await leave.getAttribute('href'),'/home')
  const resultURL=page.url()
  const [question]=await Promise.all([
    page.waitForEvent('dialog').then(async dialog=>{
      const details=[dialog.type(),dialog.message()]
      await dialog.dismiss()
      return details
    }),
    leave.tap()
  ])
  assert.equal(question[0],'confirm')
  assert.match(question[1],/Speicherung ist nicht bestätigt/)
  assert.equal(page.url(),resultURL)
  await retry.waitFor()
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),receiptKey),unfinished)
  assert.equal(training.posts,1)
  await retry.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
  step('Declined Home exit kept the unconfirmed receipt and did not repeat the save')
  // An early online event can arrive while a suspended page still reports
  // visible. The exact confirmation must wait for pageshow, even on a tap.
  const readsAtHide=training.reads
  await retry.evaluate(el=>{
    window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
    window.dispatchEvent(new Event('online'))
    window.dispatchEvent(new Event('focus'))
    el.click()
  })
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
  assert.equal(training.reads,readsAtHide)
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),receiptKey),unfinished)
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'onLine',{configurable:true,value:false})
    window.dispatchEvent(new Event('offline'))
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
  })
  const offline=page.getByRole('button',{name:'Warte auf Verbindung …',exact:true})
  await offline.waitFor()
  await page.getByRole('status').filter({hasText:'Offline. RUNNIT prüft die Speicherung automatisch'}).waitFor()
  assert.ok(await offline.isDisabled())
  await checkOpenGoal()
  assert.equal(await repeat.count(),0)
  assert.equal(await cupLink.count(),0)
  assert.equal(await page.locator('.st-save-pass').count(),0)
  assert.ok(await offline.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&getComputedStyle(el).opacity==='1'))
  await captureGhost(page,'ghost-save-offline')
  assert.equal(training.reads,readsAtHide)
  const fresh=page.waitForResponse(response=>{
    const url=new URL(response.url())
    return url.pathname==='/rest/v1/ghost_run_sessions'&&url.searchParams.get('id')==='eq.'+receipt.id&&response.ok()
  })
  await page.evaluate(()=>{
    delete navigator.onLine
    window.dispatchEvent(new Event('online'))
  })
  await (await fresh).finished()
  await page.locator('dialog.runnit-session-check').waitFor({state:'hidden'})
  await retry.waitFor()
  assert.ok(await retry.isEnabled())
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),receiptKey),unfinished)
  assert.equal(training.posts,1)
  assert.equal(await saved.count(),0)
  await checkOpenGoal()
  step('Solo readback resumed after pageshow without a second insert')
  // Focus or online events must not unlock an exact match before the tap.
  await retry.evaluate(el=>el.addEventListener('click',()=>{window.qaCheckSave=true},{capture:true,once:true}))
  const before=training.reads
  const point=await retry.evaluate(el=>{
    const r=el.getBoundingClientRect()
    if(!el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))throw Error('Save retry obscured')
    return [r.left+r.width/2,r.top+r.height/2]
  })
  await page.touchscreen.tap(...point)
  await saved.waitFor()
  await page.locator('.account-save-receipt').waitFor()
  // The same tap after a fast reply must not open another screen.
  assert.ok(await page.evaluate(([x,y])=>{
    const hit=document.elementFromPoint(x,y)
    return !!hit?.closest('.account-save-receipt') && !hit.closest('a,button,[role=button]')
  },point))
  await page.touchscreen.tap(...point)
  await saved.waitFor()
  assert.equal(await pending.count(),0)
  assert.equal(await comparison.count(),1)
  assert.equal(new URL(page.url()).pathname,'/ghost-run')
  assert.equal(await cupLink.getAttribute('href'),'/dna?distance=100')
  assert.ok(await page.locator('.st-save-pass[role=status]').isVisible())
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),receiptKey),null)
  step('Solo confirmed after retry')
  const measured=runs[0].elapsed_ms
  const gap=Math.abs(15001-measured)
  assert.equal(await comparison.textContent(),gap===0?'Gleiche Messzeit wie im gewählten Lauf':
    'GPS · '+(gap<10?gap+' ms':secondsExact(gap))+(measured<15001?' unter ':' über ')+'15,001 s')
  assert.ok((await page.locator('.account-save-receipt').textContent()).includes(secondsExact(measured)))
  await captureGhost(page,'ghost-save-confirmed')
  await captureGoal('confirmed',320,568)
  await captureResult('solo')
  assert.ok(training.reads>=3&&training.reads>before)
  assert.equal(training.posts,1)
  assert.equal(await retry.count(),0)
  assert.ok(await page.evaluate(()=>window.gpsRequests>0))
  const ms=runs[0].elapsed_ms
  await page.waitForFunction(([k,ms])=>JSON.parse(localStorage.getItem(k))?.timeMs===ms,[key,ms])
  const raw=await page.evaluate(k=>localStorage.getItem(k),key)
  const trace=JSON.parse(raw)
  assert.deepEqual(Object.keys(trace).sort(),['points','timeMs'])
  assert.ok(trace.points.length>2 && trace.points.every(p=>Object.keys(p).sort().join(',')==='m,ms'))
  assert.deepEqual(trace.points.at(-1),{m:100,ms})
  await checkRepeat('solo',ms)
  await cupLink.tap()
  const cup=page.locator('.month-cup summary')
  await cup.waitFor()
  assert.ok((await cup.locator('.mc-season').textContent()).endsWith('100 m'))
  const currentMonth=await page.evaluate(()=>new Date().toISOString().slice(0,7))
  const day=runs[0].created_at.startsWith(currentMonth) ? 1 : 0
  assert.equal(await cup.locator('.mc-track b').textContent(),day+' von 3 Tagen')
  assert.equal(training.posts,1)
  // A later change to the runner's kit must not change the stored run.
  const lookKey='runnit:street:v1:'+JSON.stringify([owner.user.id,'runner'])
  await page.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[lookKey,teamLook(1,false,2)])
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.goto(menu)
  // The init script resets the counter on this full navigation.
  const dialog=page.getByRole('dialog',{name:'Ghost-Replay',exact:true})
  // Simulate an immediate tap before the first model arrives. Pause
  // through the real control while the response is still withheld.
  step('Saved Solo slow start with delayed model')
  teamDelay=Promise.withResolvers()
  try{
    await page.getByRole('button',{name:'Ghost-Replay ansehen',exact:true}).tap()
    await dialog.evaluate(el=>{
      const clock=el.querySelector('.st-clock span')
      const observer=new MutationObserver(()=>{
        if(clock.textContent!=='3D lädt …')return
        observer.disconnect()
        el.querySelector('button[aria-label="Pause"]').click()
      })
      observer.observe(clock,{childList:true,characterData:true,subtree:true})
    })
    await dialog.getByRole('button',{name:'Start in Zeitlupe'}).tap()
    await dialog.getByRole('button',{name:'Replay starten',exact:true}).waitFor()
    assert.equal(await dialog.locator('.st-clock span').textContent(),'3D lädt …')
    assert.equal(await dialog.getByRole('status').textContent(),'3D-Start wird geladen.')
  }finally{
    teamDelay.resolve()
    teamDelay=undefined
  }
  await dialog.locator('canvas.st-replay-runner[data-live="true"][data-team="Zoe"]').waitFor({timeout:15000})
  await dialog.getByText('Startposition',{exact:true}).waitFor()
  assert.equal(await dialog.getByRole('status').textContent(),'')
  assert.equal(await dialog.getByRole('slider',{name:'Zeit im Replay'}).inputValue(),'0')
  const lane=dialog.getByRole('slider',{name:'Streckenposition im Replay'})
  for(let i=0;i<6;i++)await lane.press('ArrowRight')
  assert.equal(await lane.inputValue(),'0.6')
  await page.evaluate(async()=>{
    await document.fonts.ready
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
  })
  await captureGhost(page,'ghost-drive')
  // Both shoes clear the track near the top of the first flight.
  for(let i=0;i<3;i++)await lane.press('ArrowRight')
  assert.equal(await lane.inputValue(),'0.9')
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
  // Inspect the first loaded step just before the shoe leaves the lane.
  for(let i=0;i<8;i++)await lane.press('ArrowRight')
  assert.equal(await lane.inputValue(),'1.7')
  // Follow the rear shoe during high recovery in the middle of the sprint.
  await dialog.locator('.st-cuts button').nth(2).tap()
  for(let i=0;i<9;i++)await lane.press('ArrowLeft')
  assert.equal(await lane.inputValue(),'49.1')
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
  const tempo=dialog.getByRole('button',{name:'Wiedergabetempo'})
  const paused=dialog.getByRole('button',{name:'Replay starten',exact:true})
  const clock=dialog.getByRole('slider',{name:'Zeit im Replay'})
  const stamp=await clock.inputValue()
  assert.equal(await tempo.textContent(),'1×')
  for(const speed of ['2×','5×','0,5×','0,25×']){
    await tempo.tap()
    assert.equal(await tempo.textContent(),speed)
    assert.ok(await paused.isVisible())
    assert.equal(await lane.inputValue(),'49.1')
    assert.equal(await clock.inputValue(),stamp)
  }
  assert.equal(await tempo.getAttribute('aria-description'),'Aktuell 0,25×, nächstes Tempo 1×')
  await captureGhost(page,'ghost-stride')
  await dialog.locator('.st-cuts button').nth(2).tap()
  assert.equal(await lane.inputValue(),'50')
  assert.equal(await tempo.textContent(),'0,25×')
  // Simulate a cached page transition without a visibilitychange event.
  // A delayed model or frame must not resume the replay on return.
  const halfway=Number(await clock.inputValue())
  await paused.tap()
  await page.waitForFunction(t=>Number(document.querySelector(
    'dialog[open] input[aria-label="Zeit im Replay"]').value)>t,halfway)
  const canvas=dialog.locator('canvas.st-replay-runner')
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})))
  await paused.waitFor()
  assert.equal(await canvas.getAttribute('data-live'),null)
  const held=await clock.inputValue()
  assert.ok(Number(held)>halfway&&Number(held)<ms)
  step('Solo replay resume')
  const resumed=[]
  const countModel=req=>{
    const path=new URL(req.url()).pathname
    if(path.endsWith('-comic.bin'))resumed.push(path)
  }
  page.on('request',countModel)
  try{
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})))
    await dialog.locator('canvas.st-replay-runner[data-live="true"][data-team="Zoe"]').waitFor({timeout:15000})
    // Saving the same look again must keep the actual linked WebGL program.
    assert.ok(await canvas.evaluate(async node=>{
      const gl=node.getContext('webgl2')
      const program=gl.getParameter(gl.CURRENT_PROGRAM)
      window.dispatchEvent(new Event('runnit:outfit'))
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      return program && node.dataset.live==='true' && gl.getParameter(gl.CURRENT_PROGRAM)===program
    }))
    assert.deepEqual(resumed,['/street/athletes/zoe-comic.bin'])
  }finally{page.off('request',countModel)}
  assert.ok(await paused.isVisible())
  assert.equal(await clock.inputValue(),held)
  assert.equal(await tempo.textContent(),'0,25×')
  await tempo.tap()
  assert.equal(await tempo.textContent(),'1×')
  assert.ok(await paused.isVisible())
  assert.equal(await clock.inputValue(),held)
  await dialog.locator('.st-cuts button').last().tap()
  assert.equal(Number(await dialog.getByRole('slider',{name:'Zeit im Replay'}).inputValue()),ms)
  assert.equal(await dialog.getByRole('slider',{name:'Streckenposition im Replay'}).inputValue(),'100')
  // A real outfit change still replaces the runner without restarting the race.
  await seed.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[lookKey,teamLook(0,false)])
  await dialog.locator('canvas[data-live="true"][data-team="Zak"]').waitFor({timeout:15000})
  assert.equal(Number(await clock.inputValue()),ms)
  assert.ok(await paused.isVisible())
  await dialog.getByRole('button',{name:'Replay schließen'}).tap()
  await dialog.waitFor({state:'hidden'})
  await page.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[lookKey,teamLook(1,false,2)])
  assert.equal(await page.evaluate(()=>window.gpsRequests),0)
  assert.ok(await page.evaluate(([k,raw])=>localStorage.getItem(k)===raw,[key,raw]))

  // The race screen must keep its local reference current until arming.
  step('Ghost replacement and recovery before start')
  const race=page.getByRole('link',{name:'Ghost vorbereiten',exact:true})
  assert.equal(await race.getAttribute('href'),'/ghost-run?mode=ghost&distance=100')
  await checkReactionTest(page,100)
  await race.tap()
  const idle=page.locator('[data-sprint=idle]')
  const reference=idle.locator('.st-reference')
  const sensors=idle.getByRole('button',{name:/Sensoren freigeben/i})
  const fallback=idle.getByRole('button',{name:/Zum Solo-Lauf/i})
  const original=trainingTime(ms)
  await reference.filter({hasText:original}).waitFor()
  await sensors.waitFor()
  const foreign='runnit:account:sprint:v1:'+account(2,'NeonRush').user.id+':100'
  assert.equal(await seed.evaluate(id=>localStorage.getItem(id),foreign),null)
  const faster=JSON.stringify({timeMs:11000,points:[0,1,2,3,4,5].map(i=>({ms:i*2200,m:i*20}))})
  await seed.evaluate(([id,data])=>localStorage.setItem(id,data),[key,faster])
  await reference.filter({hasText:'11,00 s'}).waitFor()
  await seed.evaluate(([other,id,data])=>{
    localStorage.setItem(other,data)
    localStorage.removeItem(id)
  },[foreign,key,raw])
  await reference.filter({hasText:'Noch kein Ghost für 100 m'}).waitFor()
  await fallback.waitFor()
  assert.ok(await fallback.isEnabled())
  assert.equal(await sensors.count(),0)
  assert.equal(await page.evaluate(()=>window.gpsRequests),0)
  // No storage event in the writing tab. Resume must re-read the saved run.
  await page.evaluate(([id,data])=>{
    window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
    localStorage.setItem(id,data)
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
  },[key,raw])
  await reference.filter({hasText:original}).waitFor()
  await sensors.waitFor()
  assert.equal(await fallback.count(),0)
  assert.equal(await page.evaluate(()=>window.gpsRequests),0)
  await seed.evaluate(id=>localStorage.removeItem(id),foreign)
  // Another run with the same time, written in this tab immediately before
  // the tap. Neither a storage event nor a finish-time comparison can help.
  await sensors.evaluate((el,k)=>{
    const changed=JSON.parse(localStorage.getItem(k))
    changed.points[1].m+=0.01
    localStorage.setItem(k,JSON.stringify(changed))
    el.click()
  },key)
  await idle.getByText(/Ghost hat sich geändert/).waitFor()
  assert.equal(await page.evaluate(()=>window.gpsRequests),0)
  // The motion prompt or the duel read may complete after a local deletion.
  dropDuringCheck=key
  await sensors.tap()
  const missing=page.getByRole('button',{name:/Zum Solo-Lauf/i})
  await missing.or(gps).waitFor({timeout:11000})
  if(await gps.isVisible())await gps.tap()
  await missing.waitFor()
  assert.equal(dropDuringCheck,undefined)
  assert.equal(await page.evaluate(()=>window.gpsRequests),0)
  const restore=()=>seed.evaluate(([k,v])=>localStorage.setItem(k,v),[key,raw])
  const startGhost=page.locator('[data-sprint=ready]').getByRole('button',{name:/Ghost starten/i})
  async function prepareGhost(){
    await restore()
    await page.locator('.st-reference').filter({hasText:original}).waitFor()
    await page.getByRole('button',{name:/Sensoren freigeben/i}).tap()
    await startGhost.or(gps).waitFor({timeout:11000})
    if(await gps.isVisible())await gps.tap()
    await startGhost.waitFor({timeout:11000})
    assert.ok(await page.evaluate(()=>window.watches.size>0))
  }
  await prepareGhost()
  // Remove the ghost at the last possible tap. No countdown and no orphaned watch.
  await startGhost.evaluate((el,k)=>{localStorage.removeItem(k);el.click()},key)
  await page.locator('[data-sprint=error]').getByRole('button',{name:/Zum Solo-Lauf/i}).waitFor()
  assert.equal(await page.evaluate(()=>window.watches.size),0)
  assert.equal(await page.locator('[data-sprint=countdown]').count(),0)

  // Once armed, another tab's change must not swap the running opponent.
  assert.equal(runs.length,1)
  await page.evaluate(()=>{window.ghostSpeed=11})
  await prepareGhost()
  step('Ghost countdown and finish')
  await startGhost.tap()
  await page.locator('[data-sprint=countdown]').waitFor()
  assert.equal(await page.locator('.st-solo-reference').count(),0)
  await seed.evaluate(([k,v])=>localStorage.setItem(k,v),[key,faster])
  const opponent=page.locator('[data-sprint=running] .st-sprint-versus span')
  await opponent.waitFor({timeout:15000})
  assert.equal(await opponent.textContent(),'Ghost · '+original)
  assert.equal(await page.locator('.st-solo-reference').count(),0)
  await restore()
  await page.getByText(/Messzusammenfassung privat im Konto gespeichert/).waitFor({timeout:24000})
  assert.equal(training.posts,2)
  assert.equal(runs.length,2)
  const best=runs[0].elapsed_ms
  assert.ok(best<ms)
  await page.waitForFunction(([k,t])=>JSON.parse(localStorage.getItem(k))?.timeMs===t,[key,best])
  assert.equal(await page.evaluate(()=>window.watches.size),0)
  const result=page.locator('[data-sprint=finished] .st-result')
  const time=t=>(t/1000).toFixed(t%10?3:2).replace('.',',')+' s'
  assert.equal(await result.locator('.st-verdict h2').textContent(),'Sieg!')
  assert.equal(await result.locator('.st-verdict b').textContent(),time(best))
  assert.deepEqual(await result.locator('.st-split b').allTextContents(),[time(best),time(ms)])
  // Keep the celebration behind the result and entirely inside the photo.
  const confetti=result.locator('header > canvas.sr-confetti[data-event=win]')
  await confetti.waitFor()
  assert.ok(await confetti.evaluate(canvas=>{
    const box=canvas.getBoundingClientRect()
    const header=canvas.parentElement.getBoundingClientRect()
    const style=getComputedStyle(canvas)
    return box.width>0&&box.height>0&&box.left>=header.left&&box.right<=header.right&&
      box.top>=header.top&&box.bottom<=header.bottom&&style.pointerEvents==='none'&&
      style.maskImage!=='none'&&Number(style.zIndex)<0&&
      Number(getComputedStyle(canvas.parentElement,'::before').zIndex)<Number(style.zIndex)
  }))
  // Wait for buffer release so the automatic burst cannot pass the repeat check.
  await page.waitForFunction(()=>{
    const canvas=document.querySelector('.st-result header > canvas.sr-confetti')
    return canvas?.width===1&&canvas.height===1
  })
  await result.getByRole('button',{name:'Jubel wiederholen'}).tap()
  await page.waitForFunction(()=>{
    const canvas=document.querySelector('.st-result header > canvas.sr-confetti')
    return canvas?.width>1 && canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some(v=>v)
  })
  await page.waitForTimeout(450)
  await finishFrame('ghost-finish')
  // Finish the second burst before changing the canvas viewport twice.
  step('Release repeated Ghost celebration')
  await page.waitForFunction(()=>{
    const canvas=document.querySelector('.st-result header > canvas.sr-confetti')
    return canvas?.width===1&&canvas.height===1
  })
  await captureResult('ghost')
  await checkRepeat('ghost',best)
  assert.equal(await page.locator('.account-replay .st-cuts button:last-child span').textContent(),time(best))
  assert.equal(await repeat.locator('strong').textContent(),time(best))
  step('Ghost result, split and next Solo show '+time(best))
  step('Ghost comparison and time card')
  await inspectGhostPair(page,best,ms)
  await page.emulateMedia({reducedMotion:'reduce'})
  await confetti.waitFor({state:'detached'})
  // Only the next race and its replay should target the new personal best.
  step('New best time in the Ghost menu')
  await result.getByRole('button',{name:/Nochmal/i}).tap()
  await reference.filter({hasText:trainingTime(best)}).waitFor()
  assert.equal(await repeat.count(),0)
  await page.goto(menu)
  assert.equal(await page.locator('#ghost-summary b').textContent(),trainingTime(best))
  await page.getByRole('button',{name:'Ghost-Replay ansehen',exact:true}).tap()
  await dialog.locator('.st-cuts button').last().tap()
  assert.equal(Number(await clock.inputValue()),best)
  assert.equal(await dialog.locator('.st-lane[data-pair=ghost]').count(),0)
  await dialog.getByRole('button',{name:'Replay schließen'}).tap()
  await dialog.waitFor({state:'hidden'})
  assert.equal(await page.evaluate(()=>window.gpsRequests),0)

  // Reopen with just the marker captured after the missing acknowledgement.
  // The newer, faster Ghost must not be overwritten by this older receipt.
  step('Recover the exact earlier Solo after a cold start')
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),receiptKey),null)
  const fastest=await page.evaluate(k=>localStorage.getItem(k),key)
  await page.evaluate(([k,v])=>localStorage.setItem(k,v),[receiptKey,unfinished])
  training.recovering=receipt.id
  const url=origin+'/ghost-run?mode=solo&distance=100'
  await page.goto(url)
  const card=page.getByRole('region',{name:'Frühere Trainings'})
  const reviewEarlier=card.getByRole('button',{name:'Frühere Läufe prüfen'})
  await reviewEarlier.waitFor()
  assert.match(await card.innerText(),/noch nicht bestätigt/)
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),receiptKey),unfinished)
  await page.evaluate(()=>{window.qaCheckSave=true})
  await reviewEarlier.tap()
  await card.getByText('Privat gespeichert · 100 m · '+trainingTime(ms),{exact:true}).waitFor()
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),receiptKey),null)
  assert.ok(await page.evaluate(([k,v])=>localStorage.getItem(k)===v,[key,fastest]))
  assert.equal(await page.evaluate(()=>window.gpsRequests),0)
  assert.equal(training.posts,2)
  await page.reload()
  await releaseSensors.waitFor()
  assert.equal(await card.count(),0)
  assert.equal(training.posts,2)

  // The two 100 m results left via the cup and a free Ghost retry. Exercise
  // the separate Solo comparison link with a fresh, shorter run in this account.
  step('50 m finish to Solo reference without another save or GPS request')
  await page.goto(origin+'/ghost-run?mode=solo&distance=50')
  await releaseSensors.waitFor()
  assert.equal(await page.locator('.st-personal-time').count(),0)
  training.repeat50=true
  await releaseSensors.tap()
  await startSolo()
  await page.locator('[data-sprint=running]').waitFor({timeout:15000})
  assert.equal(await page.locator('.st-solo-reference').count(),0)
  // A definitive rejection allows an explicit retry with the same run ID.
  // The second tap must hit a passive receipt, never the next Solo.
  const resubmit=page.getByRole('button',{name:/Speichern erneut versuchen/i})
  await resubmit.waitFor({timeout:20000})
  assert.equal(training.posts,3)
  assert.equal(runs.length,2)
  assert.equal(await repeat.count(),0)
  await resubmit.tap({trial:true})
  const retryPoint=await resubmit.evaluate(el=>{
    const box=el.getBoundingClientRect()
    return [box.x+box.width/2,box.y+box.height/2]
  })
  await page.touchscreen.tap(...retryPoint)
  await repeat.waitFor()
  assert.ok(await page.evaluate(([x,y])=>!!document.elementFromPoint(x,y)?.closest('.account-save-receipt'),retryPoint))
  await page.touchscreen.tap(...retryPoint)
  assert.equal(new URL(page.url()).pathname,'/ghost-run')
  assert.equal(training.posts,4)
  assert.equal(runs.length,3)
  assert.equal(runs[0].id,training.rejected.id)
  assert.equal(runs[0].target_distance_m,50)
  const selected=trainingTime(runs[0].elapsed_ms)
  assert.equal(await page.locator('.account-save-receipt').textContent(),'50 m · '+selected)
  assert.equal(await page.locator('[data-sprint=finished] .st-verdict b').textContent(),selected)
  assert.equal(await page.locator('.runnit-ghost-finish .account-replay .st-cuts button:last-child span').textContent(),selected)
  assert.equal(await repeat.locator('strong').textContent(),selected)
  const free=result.getByRole('button',{name:/^Freies Solo$/i})
  assert.equal(await free.getAttribute('aria-description'),'Ohne Vergleichszeit vorbereiten')
  assert.equal(await result.getByRole('button',{name:/^Nochmal$/i}).count(),0)
  await free.tap({trial:true})
  const firstViewport=page.viewportSize()
  try{
    await page.setViewportSize({width:320,height:568})
    await result.locator('header').evaluate(async el=>{
      el.scrollIntoView({block:'start',behavior:'instant'})
      await document.fonts.ready
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
    })
    await captureGhost(page,'aero-first-solo-320')
    for(const action of [free,repeat]){
      assert.ok(await action.evaluate(el=>{
        const b=el.getBoundingClientRect()
        return b.width>=44 && b.height>=44 && b.top>=0 && b.bottom+8<=innerHeight &&
          el.scrollWidth<=el.clientWidth+1 && el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
      }),'Both the free Solo and the measured target must be directly reachable')
    }
  }finally{await page.setViewportSize(firstViewport)}
  await repeat.evaluate(async el=>{
    await document.fonts.ready
    el.scrollIntoView({block:'center',behavior:'instant'})
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
  })
  await captureGhost(page,'aero-repeat-finish-50')
  const requests=await page.evaluate(()=>window.gpsRequests)
  // Inspect the private preview without sharing or downloading it.
  await result.getByRole('button',{name:'Karte teilen',exact:true}).tap()
  const timeCard=page.getByRole('dialog',{name:'Deine Zeitkarte',exact:true})
  assert.ok((await timeCard.locator('img').getAttribute('alt')).includes(selected))
  await timeCard.getByRole('button',{name:'Zeitkarte schließen'}).tap()
  await timeCard.waitFor({state:'hidden'})
  await page.getByRole('button',{name:'Replay vergrößern'}).tap()
  const full=page.getByRole('dialog',{name:'Sprint-Replay',exact:true})
  await full.locator('.st-cuts button').last().tap()
  assert.equal(await full.locator('.st-clock b').textContent(),selected)
  assert.equal(await full.getByRole('slider',{name:'Zeit im Replay',exact:true}).getAttribute('aria-valuetext'),
    selected+' · 50,0 m')
  await full.getByRole('button',{name:'Replay schließen'}).tap()
  await full.waitFor({state:'hidden'})
  step('50 m result, private card and replay clock match '+selected)
  await repeat.tap()
  const chosen=page.locator('#sr-solo-comparison')
  await chosen.waitFor()
  assert.equal(await chosen.textContent(),'Vergleich · '+selected)
  assert.equal(new URL(page.url()).search,'?mode=solo&distance=50')
  assert.equal(await page.evaluate(()=>history.state?.usr),null)
  await page.locator('.sr-race-setup a.aero-cta').tap()
  await releaseSensors.waitFor()
  assert.equal(await page.locator('.st-personal-time strong').textContent(),selected)
  assert.equal(new URL(page.url()).search,'?mode=solo&distance=50')
  assert.equal(await page.evaluate(()=>history.state?.usr),null)
  assert.deepEqual(await page.evaluate(()=>[window.gpsRequests,window.watches.size]),[requests,0])
  await releaseSensors.tap({trial:true})
  assert.ok(await releaseSensors.evaluate(button=>{
    const mark=document.querySelector('[data-sprint] .st-personal-time strong').getBoundingClientRect()
    const box=button.getBoundingClientRect()
    return mark.top>=0 && mark.bottom<=box.top && box.bottom<=innerHeight+1
  }),'The selected time and sensor control must be visible together')
  await captureGhost(page,'aero-repeat-selected-50')
  // Interrupt the next attempt in motion. There must be no comparison
  // with a partial time or overwrite of the first confirmed Ghost.
  const shortKey='runnit:account:sprint:v1:'+owner.user.id+':50'
  const originalGhost=await page.evaluate(k=>localStorage.getItem(k),shortKey)
  assert.equal(JSON.parse(originalGhost)?.timeMs,runs[0].elapsed_ms)
  await page.getByRole('checkbox',{name:'Privat im Konto speichern'}).uncheck()
  await releaseSensors.tap()
  await startSolo()
  const active=page.locator('[data-sprint=running]')
  await page.waitForFunction(()=>{
    const live=document.querySelector('[data-sprint=running]')
    const metres=Number(live?.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow'))
    return metres>=5 && metres<=20 && live.querySelector('[data-fresh=true]')
  },null,{timeout:18000})
  assert.equal(await active.locator('.st-solo-reference strong').textContent(),selected)
  await captureGhost(page,'aero-repeat-running-50')
  const atPause=await page.evaluate(time=>{
    const live=document.querySelector('[data-sprint=running]')
    const metres=Number(live?.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow'))
    if(!(metres>0&&metres<50)||live.querySelector('.st-solo-reference strong')?.textContent!==time)
      throw Error('Expected the original target in a moving follow-up Solo')
    if(!window.watches.size)throw Error('Missing watch during follow-up Solo')
    document.dispatchEvent(new Event('pause'))
    if(window.watches.size)throw Error('Live GPS watch after interrupting follow-up Solo')
    return window.gpsRequests
  },selected)
  const stopped=page.locator('[data-sprint=stopped]')
  await stopped.waitFor()
  await page.evaluate(()=>document.dispatchEvent(new Event('resume')))
  await stopped.getByText(/Unterbrechung erkannt/).waitFor()
  assert.equal(await stopped.locator('.st-gap,.st-repeat-solo,.account-replay').count(),0)
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),shortKey),originalGhost)
  await stopped.getByRole('button',{name:/Neuer Sprint/i}).tap()
  await releaseSensors.waitFor()
  assert.equal(await page.locator('.st-personal-time').count(),0)
  assert.deepEqual(await page.evaluate(()=>[window.gpsRequests,window.watches.size]),[atPause,0])
  await page.goBack()
  await page.locator('.sr-race-hero[data-mode=solo]').waitFor()
  assert.equal(await chosen.count(),0)
  assert.equal(training.posts,4)
  assert.equal(runs.length,3)
  console.log('Solo comparison after 50 m finish',selected,'interrupted during run, original Ghost kept, GPS stopped, no extra write')

  // Reopen only the saved 50 m result. Neither deliberate choice should
  // copy a time into navigation state, acquire GPS or submit a new result.
  step('Keep the original 50 m target after a different confirmed Solo')
  async function carryOriginal50(link,posts,gpsCount){
    async function checkIdle(path){
      assert.equal(page.url(),origin+path+'?mode=solo&distance=50')
      assert.deepEqual(await page.evaluate(()=>[history.state?.usr,window.gpsRequests,window.watches.size]),[null,gpsCount,0])
      assert.equal(training.posts,posts)
    }
    await link.tap()
    assert.equal(await chosen.textContent(),'Vergleich · '+selected)
    await checkIdle('/races')
    await page.locator('.sr-race-setup a.aero-cta').tap()
    await releaseSensors.waitFor()
    assert.equal(await page.locator('[data-sprint=idle] .st-personal-time strong').textContent(),selected)
    await checkIdle('/ghost-run')
  }
  await page.goto(origin+'/stats?distance=50')
  assert.equal(await page.locator('#history-feature-time b').textContent(),selected)
  await carryOriginal50(page.getByRole('link',{name:'Zeit übernehmen',exact:true}),4,0)
  await page.evaluate(()=>{window.ghostSpeed=11})
  await page.getByRole('checkbox',{name:'Privat im Konto speichern'}).check()
  await releaseSensors.tap()
  await startSolo()
  await active.waitFor({timeout:15000})
  assert.equal(await active.locator('.st-solo-reference strong').textContent(),selected)
  training.keepTarget50=true
  const next50=page.getByRole('group',{name:'Nächstes Solo über 50 m'})
  await next50.waitFor({timeout:20000})
  assert.equal(training.posts,5)
  assert.equal(runs.length,4)
  const latest50=trainingTime(runs[0].elapsed_ms)
  assert.notEqual(latest50,selected)
  assert.deepEqual(await next50.locator('a strong').allTextContents(),[selected,latest50])
  assert.equal(await page.locator('.account-save-receipt').count(),0)
  await captureGhost(page,'aero-next-solo-50')
  const keep50=next50.getByRole('link',{name:'Ziel behalten '+selected+' für das nächste Solo über 50 m',exact:true})
  await carryOriginal50(keep50,5,await page.evaluate(()=>window.gpsRequests))
  step('Kept '+selected+' instead of '+latest50+' through 50 m preparation')
}

const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  const options={viewport:{width:390,height:844},serviceWorkers:'block',
    timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'}
  const context = await browser.newContext(options)
  const center={latitude:48.761,longitude:10.237}
  const district=createDistrict(origin,center)
  let looking=false,consent=false,queries=0,styles=0
  const errors = []
  const socialReads = []
  let soloPage
  const runs=[]
  const training={runs,posts:0,reads:0}
  await context.routeWebSocket('**/*', socket=>socket.close())
  const serveOffline=async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    if(looking && url.href==='https://overpass-api.de/api/interpreter'){
      queries++
      const query=new URLSearchParams(req.postData()).get('data')
      if(!query?.includes('around:3500,48.76,10.24') || /48\.761|10\.237/.test(query) ||
         req.headers().authorization || req.headers().referer)errors.push('Unexpected location data')
      return route.fulfill({json:{elements:[{type:'way',id:12345,
        tags:{name:'Testoval',leisure:'track',sport:'running',surface:'tartan',access:'yes'},
        geometry:[{lat:center.latitude,lon:center.longitude},{lat:48.7623,lon:center.longitude}]}]}})
    }
    if(path.startsWith('/qa/') || url.href==='https://tiles.openfreemap.org/styles/liberty'){
      if(!consent || req.headers().authorization)errors.push('Unexpected map request')
      if(url.hostname==='tiles.openfreemap.org')styles++
      return district.handle(route)
    }
    if (isInboxRPC(path)) return unavailableInbox(route, owner, 'summary', errors)
    if(url.origin===origin&&req.method()==='GET'&&!path.startsWith('/api/')){
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep)){
        // A fulfill attempt consumes the route even when Playwright fails
        // to read the asset. Never mask that failure with a second handler.
        if(!statSync(file,{throwIfNoEntry:false})?.isFile()){
          errors.push('Missing local asset '+path)
          return route.abort()
        }
        if(replayDelay&&/^\/assets\/SprintReplay-[^/]+\.js$/.test(path))await replayDelay.promise
        if(teamDelay&&path==='/street/athletes/zoe-comic.bin')await teamDelay.promise
        return route.fulfill({path:file})
      }
    }
    if(url.origin==='https://runnit-preview.invalid'&&req.headers().authorization==='Bearer '+owner.access_token){
      if(soloPage && req.frame().page()===soloPage && path==='/rest/v1/ghost_run_sessions'){
        if(req.method()==='POST'){
          training.posts++
          const run=req.postDataJSON()
          const expected=training.posts<=2 ? 100 : training.repeat50 && training.posts<=(training.keepTarget50?5:4) ? 50 : null
          if(req.headers()['x-client-info']!=='runnit/sprint-60-v1'||!expected||
              !validTraining(run,expected)||!run.id||runs.some(row=>row.id===run.id)){
            errors.push('Unexpected training summary')
            return route.abort()
          }
          if(training.posts===3){
            training.rejected=run
            return route.fulfill({status:400,json:{code:'23514',message:'Rejected before insert'}})
          }
          if(training.posts===4)assert.deepEqual(run,training.rejected)
          runs.unshift({...run,created_at:new Date().toISOString()})
          // Without the REST guard the SDK returns a 200 without an error.
          if(training.posts===1){
            await training.firstWrite.promise
            return route.fulfill({status:404,json:[]})
          }
          return route.fulfill({status:201,body:''})
        }
        if(req.method()==='GET'&&url.searchParams.has('id')){
          const query=url.searchParams
          const fields=query.get('select')?.split(',')??[]
          const row=training.recovering ? runs.find(run=>run.id===training.recovering) : runs[0]
          if(!row||runs.length!==(training.recovering?2:1)||query.size!==3||query.get('user_id')!=='eq.'+owner.user.id||
            query.get('id')!=='eq.'+row.id||fields.some(field=>!trainingFields.has(field))||
            Object.keys(row).some(field=>field!=='created_at'&&!fields.includes(field))){
            errors.push('Unexpected training readback')
            return route.abort()
          }
          if(++training.reads===1)return route.fulfill({json:[]})
          const exact=Object.fromEntries(fields.map(field=>[field,row[field]]))
          if(!await soloPage.evaluate(()=>window.qaCheckSave===true))exact.elapsed_ms++
          return route.fulfill({json:[exact]})
        }
      }
      if(req.method()==='GET'){
        if(path==='/auth/v1/user')return route.fulfill({json:owner.user})
        if(path==='/rest/v1/users')return route.fulfill({json:[{id:owner.user.id,leaderboard_opt_in:false}]})
        if(path==='/rest/v1/duels'&&url.searchParams.get('or')?.includes(owner.user.id)){
          if(dropDuringCheck && req.frame().page()===soloPage && url.searchParams.get('select')==='id'){
            await soloPage.evaluate(k=>localStorage.removeItem(k),dropDuringCheck)
            dropDuringCheck=undefined
          }
          return route.fulfill({json:[]})
        }
        if(['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path)&&
          url.searchParams.get('user_id')==='eq.'+owner.user.id)
          return route.fulfill({json:path==='/rest/v1/ghost_run_sessions'?runs:[]})
      }
      if(req.method()==='POST'&&path.startsWith('/rest/v1/rpc/rival_')){
        const name=path.split('/').at(-1)
        const common={p_user_id:owner.user.id}
        const list={...common,p_action:'list',p_peer_id:null,p_version:null}
        const reads={
          rival_contacts:[list,{ok:true,contacts:[]}],
          rival_calendar:[common,{ok:true,entries:[]}],
          rival_crews:[{...list,p_crew_id:null,p_revision:null,p_title:null},{ok:true,crews:[]}]
        }
        if(Object.hasOwn(reads,name)){
          const [contract,json]=reads[name]
          try{assert.deepEqual(req.postDataJSON(),contract)}catch{
            errors.push('Unexpected action '+name)
            return route.abort()
          }
          socialReads.push(name)
          return route.fulfill({json})
        }
      }
      if(req.method()==='POST'&&path==='/rest/v1/rpc/list_beta_runnit_records'&&
        [50,60,100].includes(req.postDataJSON().p_distance_m))return route.fulfill({json:[]})
    }
    errors.push(req.method()+' '+url.origin+' '+req.resourceType())
    return route.abort()
  }
  await context.route('**/*',serveOffline)
  // Keep the original cold-start context empty, including audio and intro preferences.
  const journey=await browser.newContext(options)
  try{
    await journey.routeWebSocket('**/*',socket=>socket.close())
    await journey.route('**/*',serveOffline)
    await checkHomeJourney(journey,errors)
  }finally{await journey.close()}
  const demo=await browser.newContext(options)
  try{
    await demo.routeWebSocket('**/*',socket=>socket.close())
    await demo.route('**/*',serveOffline)
    await checkDemoToSolo(demo,errors)
  }finally{await demo.close()}
  const page=await context.newPage()
  page.on('pageerror',err=>errors.push(err.message))
  page.setDefaultTimeout(7500)
  async function capture(scene){
    const sizes=[[390,844],[320,568]]
    if(scene==='rivals')sizes.push([568,320])
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height})
      await page.evaluate(async()=>{
        scrollTo(0,0)
        await document.fonts.ready
        await Promise.all([...document.images].filter(el=>el.currentSrc).map(el=>el.decode()))
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
      })
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      if(scene==='track-draft'){
        const sketch=page.locator('.rt-map[data-map=sketch]')
        const draft=page.locator('.rt-draft-note')
        assert.match(await draft.textContent(),/App-Neustart oder Abmelden/)
        const dock=await page.locator('.aero-base').boundingBox()
        for(const target of [draft,sketch.locator('.rt-locate'),sketch.locator('.rt-state'),
          page.getByRole('link',{name:'GPS-Training',exact:true})]){
          const box=await target.boundingBox()
          assert.ok(box && box.y>=0 && box.y+box.height<=dock.y+1,'Draft control hidden at '+width)
        }
        for(const target of ['.rt-retry button','.sr-height summary']){
          const box=await page.locator(target).boundingBox()
          assert.ok(box && box.width>=44 && box.height>=44 && box.y>=0 && box.y+box.height<=dock.y+1,
            'Draft action '+target+' at '+width+' '+JSON.stringify({box,dock}))
        }
        for(const pin of ['A','B']){
          const label=sketch.locator('[data-pin="'+pin+'"] text')
          assert.ok(await label.evaluate(el=>Math.abs(el.getScreenCTM().a)*parseFloat(getComputedStyle(el).fontSize)>=10),
            'Route endpoint too small at '+width)
        }
      }
      if(scene==='rivals'){
        const fits=await page.locator('.account-rivals .soc-head .soc-caption').evaluate(el=>{
          const links=[...el.querySelectorAll('a')]
          const first=links[0].getBoundingClientRect()
          const destinations=['/rivals?tab=contacts&open=inbox','/rivals?tab=contacts','/rivals?tab=crew','/rivals?tab=calendar']
          return links.length===destinations.length&&el.scrollWidth<=el.clientWidth&&links.every((link,i)=>{
            const r=link.getBoundingClientRect()
            const aligned=innerHeight>innerWidth?r.y===first.y:(i%2===0?r.x===first.x:r.x>first.x)
            return link.getAttribute('href')===destinations[i]&&aligned&&r.height>=44&&r.width>=44&&
              [r.top+3,r.bottom-3].every(y=>link.contains(document.elementFromPoint(r.x+r.width/2,y)))
          })
        })
        assert.ok(fits,'Rivals destinations must stay together above the dock at '+width)
      }
      if(scene.startsWith('races-')){
        await checkReactionTest(page,60)
        if(width===320)await checkTrackSearch(page,scene)
      }
      await page.screenshot({path:resolve(output,scene+'-'+width+'.png'),animations:'disabled'})
      assert.deepEqual(errors,[])
    }
    await page.setViewportSize({width:390,height:844})
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    console.log(scene,'ok')
  }
  await page.goto(origin+'/?classic=1')
  await page.evaluate(([key,session])=>localStorage.setItem(key,JSON.stringify(session)),[sessionKey,owner])
  // Check play attempts as well as requests. Autoplay policy can reject an
  // early play() before Chromium fetches a single byte of the lobby track.
  const launch=await context.newPage()
  launch.setDefaultTimeout(7500)
  launch.on('pageerror',err=>errors.push(err.message))
  try {
    await launch.emulateMedia({reducedMotion:'no-preference'})
    let lobbyRequests=0
    launch.on('request',req=>{if(req.url()===origin+'/street/murr-rush.mp3')lobbyRequests++})
    await launch.addInitScript(()=>{
      window.menuPlays={early:0,home:0}
      const play=HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play=function(...args){
        if(this.src.endsWith('/street/murr-rush.mp3'))
          window.menuPlays[location.pathname==='/home'?'home':'early']++
        return play.apply(this,args)
      }
    })
    await launch.goto(origin+'/')
    const skip=launch.getByRole('button',{name:'Überspringen',exact:true})
    await skip.waitFor()
    assert.equal(lobbyRequests,0,'Cold launch must not fetch menu music before the intro')
    await skip.tap()
    await launch.locator('.sr-home').waitFor()
    await launch.waitForFunction(()=>window.menuPlays.home>0)
    assert.equal(await launch.evaluate(()=>window.menuPlays.early),0,'Lobby play attempted before Home')
    assert.deepEqual(errors,[])
  } finally { await launch.close() }
  // A stale link must never turn into an automatic start or a 50 m offer.
  // Inspect the regular entry before loading the timed menu tests below.
  const retired=await context.newPage()
  try {
    const mounted=[]
    retired.on('request',req=>{
      const path=new URL(req.url()).pathname
      if(/\/(MapScreen|GhostRunScreen|RacePreview)-[^/]+\.js$/.test(path) ||
        /\/rpc\/(join_duel|get_duels_nearby)$/.test(path))mounted.push(path)
    })
    for(const url of ['/map?distance=75&view=list','/ghost-run?mode=ghost&distance=60&distance=75',
      '/demo?distance=%37%35&start=1&duel=1']){
      await retired.goto(origin+url)
      await retired.waitForURL(origin+'/races')
      const hero=retired.locator('.sr-race-hero')
      await hero.waitFor()
      assert.deepEqual(await hero.locator('.sr-race-picks button').allTextContents(),['50 m','60 m','100 m'])
      assert.equal(await retired.locator('a[href*="distance=75"],[data-sprint=running]').count(),0)
    }
    assert.deepEqual(mounted,[])
    console.log('Retired sprint links return to the three-distance picker without entering a race')
  }finally{await retired.close()}
  // Independent tabs, one fresh and one with an older Ghost selection.
  // Hold the sprint module until a second tap and keyboard navigation.
  for (const choice of ['','?distance=50&mode=solo']) {
    const raceChunk=Promise.withResolvers()
    const probe=await context.newPage()
    probe.setDefaultTimeout(7500)
    probe.on('pageerror',err=>errors.push(err.message))
    try {
      await probe.route(/\/assets\/AccountRaces-[^/]+\.js$/,async route=>{
        await raceChunk.promise
        await route.fallback()
      })
      if(choice){
        await probe.goto(origin+'/?classic=1')
        await probe.evaluate(()=>sessionStorage.setItem('runnit.home.sprint','distance=100&mode=ghost'))
      }
      await probe.goto(origin+'/races'+choice,{waitUntil:'domcontentloaded'})
      await probe.locator('main.run-loading[data-menu]').waitFor()
      const map=probe.locator('.aero-dock [aria-label=Karte]')
      const profile=probe.locator('.aero-dock [aria-label=Profil]')
      const initialMap=await map.getAttribute('href')
      if(choice)await probe.locator('.aero-dock [aria-label=Rennen]').click()
      await profile.focus()
      assert.ok(await profile.evaluate(el=>el===document.activeElement))
      raceChunk.resolve()
      await probe.locator('.sr-race-hero').waitFor()
      const loadedMap=await map.getAttribute('href')
      const focus=await profile.evaluate(el=>el===document.activeElement)
      const mode=await probe.locator('.sr-race-hero').getAttribute('data-mode')
      assert.equal(initialMap,choice?'/map?distance=50':'/map?distance=60')
      assert.equal(loadedMap,initialMap)
      assert.equal(mode,'solo')
      assert.equal(focus,true,'The keyboard user should stay on Profile after loading')
      assert.deepEqual(errors,[])
    }finally{
      raceChunk.resolve()
      await probe.close()
    }
  }
  await page.goto(origin+'/home?distance=60&mode=solo')
  await page.locator('.sr-welcome h1').filter({hasText:'AeroPilot'}).waitFor()
  await page.locator('.sr-welcome progress').waitFor()
  await page.locator('.sr-board-body[aria-busy=false]').waitFor()
  assert.equal(await page.locator('.sr-bar a[aria-label="Meldungen"]').getAttribute('href'),'/rivals?tab=contacts')
  assert.equal(await page.locator('.sr-welcome progress').getAttribute('value'),'0')
  assert.ok(await page.locator('.aero-dock a[aria-current=page] svg path:first-child').evaluate(el=>{
    const style=getComputedStyle(el)
    return style.fill===style.color && style.fill!=='none'
  }),'The active Home icon should have the original filled door')
  // Check the installed web entry against the packaged account build.
  const shortcut=await page.evaluate(async()=>{
    const manifest=document.querySelector('link[rel=manifest]')
    if(manifest?.getAttribute('href')!=='/manifest.webmanifest')throw Error('Missing account manifest')
    const data=await (await fetch(manifest.href)).json()
    const touch=document.querySelector('link[rel=apple-touch-icon]')
    const images=[{src:touch?.getAttribute('href'),sizes:'180x180'},...data.icons]
    for(const {src,sizes} of images){
      const icon=new Image()
      icon.src=src
      await icon.decode()
      if(icon.naturalWidth+'x'+icon.naturalHeight!==sizes)throw Error('Invalid launcher image')
    }
    return data.shortcuts.map(item=>item.url)
  })
  assert.deepEqual(shortcut,['/start?distance=60','/races','/routes'])
  await capture('home')
  const crew=page.getByRole('link',{name:'Crew finden',exact:true})
  const planning=page.locator('a.sr-rivals')
  assert.equal(await crew.getAttribute('href'),'/rivals?tab=crew')
  assert.equal(await planning.getAttribute('href'),'/rivals?tab=calendar')
  assert.equal(await planning.locator('strong').textContent(),'Deine Crew')
  assert.equal(await planning.locator('p').textContent(),'Duell planen')
  assert.deepEqual(socialReads,[],'Home cannot prefetch private rosters or appointments')
  await crew.click()
  await page.getByRole('textbox',{name:'Crew-Name'}).waitFor()
  assert.deepEqual(socialReads,['rival_crews'])
  await page.goBack()
  await page.locator('.sr-board-body[aria-busy=false]').waitFor()
  await planning.click()
  await page.getByRole('heading',{name:'Noch keine Termine'}).waitFor()
  assert.deepEqual(socialReads,['rival_crews','rival_contacts','rival_calendar'])
  await page.goBack()
  await page.locator('.sr-board-body[aria-busy=false]').waitFor()
  assert.equal(await page.locator('.sr-action .aero-cta').getAttribute('href'),'/races?distance=60&mode=solo')
  // Exercise a cold navigation with the actual sprint module held back.
  const cdp=await context.newCDPSession(page)
  const dockPosition=()=>page.locator('.aero-dock a[aria-current=page]').evaluate(async link=>{
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
    const box=link.getBoundingClientRect()
    const hit=[box.top+2,box.bottom-2].every(y=>link.contains(document.elementFromPoint(box.x+box.width/2,y)))
    const stationary=getComputedStyle(link).transform==='none' &&
      !link.getAnimations().some(anim=>anim.effect?.target===link&&!anim.effect.pseudoElement)
    return {x:box.x,y:box.y,width:box.width,height:box.height,hit,stationary}
  })
  let loadingTab
  const raceChunk=Promise.withResolvers()
  await page.route(/\/assets\/AccountRaces-[^/]+\.js$/,async route=>{
    await raceChunk.promise
    await route.fallback()
  })
  const waiting=page.locator('main.run-loading[data-menu]')
  const soloHint=page.locator('.run-tip[data-view="/races"]')
  const seen=()=>page.evaluate(id=>localStorage.getItem('runnit:street:v1:'+JSON.stringify([id,'tip:/races?mode=solo'])),owner.user.id)
  try{
    await page.locator('.sr-action .aero-cta').click()
    await waiting.waitFor()
    assert.equal(await waiting.locator('p').innerText(),'Sprint wird geladen …')
    assert.doesNotMatch(await page.locator('body').innerText(),/AeroPilot/)
    assert.equal(await page.locator('.aero-dock [aria-current=page]').getAttribute('aria-label'),'Rennen')
    assert.equal(await waiting.evaluate(el=>el.getAnimations({subtree:true}).length),0)
    const reducedTab=await dockPosition()
    assert.ok(reducedTab.hit && reducedTab.stationary && reducedTab.height>=44 && reducedTab.width>=44)
    // Hold past the 4.5 s hint timeout. No message, voice or seen flag
    // should be consumed on the loading screen.
    assert.equal(await soloHint.count(),0)
    await capture('loading')
    await page.waitForTimeout(4800)
    assert.equal(await soloHint.count(),0)
    assert.equal(await seen(),null)
    await page.locator('.aero-dock [aria-label=Home]').press('Enter')
    // This fixture entered through a deep link. Its first bare Home
    // navigation legitimately offers the tutorial.
    await page.getByRole('dialog',{name:'Tutorial'}).waitFor()
    assert.equal(await page.locator('.aero-dock a:focus').count(),0,'Loading dock stole focus from Home')
    await page.getByRole('button',{name:'Tutorial überspringen'}).click()
    await page.getByRole('dialog',{name:'Tutorial'}).waitFor({state:'hidden'})
    await page.locator('.sr-board-body[aria-busy=false]').waitFor()
    assert.deepEqual(socialReads,['rival_crews','rival_contacts','rival_calendar'])
    // Now repeat with motion and an iPhone-sized safe area. Record short
    // animations too, even when they finish before the screenshot.
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:47,bottom:34,left:0,right:0}})
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.evaluate(()=>{
      window.dockEntries=[]
      document.addEventListener('animationstart',event=>{
        if(!event.pseudoElement&&event.target.matches('.aero-dock a[aria-label=Rennen][aria-current=page], .run-loading, .run-loading *'))
          window.dockEntries.push(event.animationName)
      })
    })
    await page.locator('.sr-action .aero-cta').click()
    await waiting.waitFor()
    assert.ok(await waiting.locator('.run-loading-center').evaluate(el=>{
      const style=getComputedStyle(el)
      const bounds=el.getBoundingClientRect()
      return style.opacity==='1' && style.transform==='none' &&
        bounds.bottom<document.querySelector('.aero-dock').getBoundingClientRect().top &&
        getComputedStyle(el.querySelector('.run-loading-track'),'::before').animationName==='run-loading-pass'
    }),'The loading label must be steady and immediately readable with motion enabled')
    loadingTab=await dockPosition()
    assert.ok(loadingTab.hit && loadingTab.stationary && loadingTab.height>=44 && loadingTab.width>=44)
    await page.screenshot({path:resolve(output,'dock-loading.png')})
  }finally{raceChunk.resolve()}
  await page.locator('.sr-race-hero[data-mode=solo]').waitFor()
  await soloHint.waitFor()
  const loadedTab=await dockPosition()
  await page.screenshot({path:resolve(output,'dock-ready.png')})
  const entries=await page.evaluate(()=>window.dockEntries)
  console.log('Dock transition',JSON.stringify({entries,loadingTab,loadedTab}))
  assert.deepEqual(entries,[],'The active tab, logo and message must stay still on mount')
  assert.deepEqual(loadedTab,loadingTab,'The race target moved during the module handoff')
  await page.emulateMedia({reducedMotion:'reduce'})
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{}})
  assert.match(await soloHint.innerText(),/Wähle eine Distanz und prüfe die Strecke vor Ort/)
  assert.equal(await seen(),null)
  for(const [width,height] of [[320,568],[390,844]]){
    await page.setViewportSize({width,height})
    assert.ok(await soloHint.evaluate(el=>{
      const bounds=el.getBoundingClientRect()
      const coach=el.querySelector('.run-tip-coach').getBoundingClientRect()
      const tabs=document.querySelector('.sr-race-tabs').getBoundingClientRect()
      const [back,map]=Array.from(document.querySelectorAll('.sr-races header a'),item=>item.getBoundingClientRect())
      return coach.left>=back.right && bounds.right<=map.left &&
        coach.top>=0 && coach.bottom<=tabs.top && bounds.bottom<=tabs.top &&
        el.scrollWidth<=el.clientWidth
    }),'Coach tip overlaps the sprint controls at '+width)
    await page.screenshot({path:resolve(output,'solo-tip-'+width+'.png'),animations:'disabled'})
  }
  await soloHint.getByRole('button',{name:'Hinweis schließen'}).click()
  assert.equal(await seen(),'seen')
  await checkInPageChoices(page,[['Sprintdistanz',0],['Sprintdistanz',1],['Rennmodus',1],['Rennmodus',0]])
  const obscured=[]
  for(const mode of ['solo','ghost','live']){
    if(mode!=='solo')await page.getByRole('group',{name:'Rennmodus'}).locator('button').nth(mode==='ghost'?1:2).click()
    await page.locator('.sr-race-hero[data-mode='+mode+']').waitFor().catch(async error=>{
      await page.screenshot({path:resolve(output,'failure.png')})
      console.log(new URL(page.url()).pathname,errors)
      throw error
    })
    assert.equal(await page.locator('.sr-race-setup a.aero-cta').getAttribute('href'),
      mode==='live'?'/map?distance=60':'/ghost-run?mode=solo&distance=60')
    assert.equal(await page.getByRole('button',{name:'Ghost-Replay ansehen',exact:true}).count(),0)
    await capture('races-'+mode)
    for(const [width,height,top,bottom] of [[402,874,62,34],[375,812,44,34],[390,844,47,34],[393,852,59,34],[440,956,62,34]]){
      await page.setViewportSize({width,height})
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,bottom,left:0,right:0}})
      const layout=await page.evaluate(async()=>{
        scrollTo(0,0)
        await document.fonts.ready
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
        const dock=document.querySelector('.aero-base').getBoundingClientRect().top
        const stage=parseFloat(getComputedStyle(document.querySelector('.sr-races')).paddingTop)
        const button=document.querySelector('.sr-loc>button')
        const r=button.getBoundingClientRect()
        const hit=[r.top+3,r.bottom-3].every(y=>button.contains(document.elementFromPoint(r.left+r.width/2,y)))
        return {stage,hit,height:r.height,clearance:dock-r.bottom}
      })
      console.log('sprint insets',mode,width,JSON.stringify(layout))
      assert.equal(layout.stage,top)
      assert.ok(layout.height>=44)
      if(!layout.hit || layout.clearance<0)obscured.push([mode,width,layout])
      await page.screenshot({path:resolve(output,'insets-'+mode+'-'+width+'.png'),animations:'disabled'})
    }
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{}})
    await page.setViewportSize({width:390,height:844})
  }
  await cdp.detach()
  assert.deepEqual(obscured,[],'Location search behind the dock')
  await reactionTest(page).click()
  await page.locator('.gt-pad').waitFor()
  await capture('trial')
  await page.getByLabel('Zurück zur Auswahl').click()
  await page.getByLabel('Rennvorschau ohne GPS').click()
  await page.locator('.sr-preview').waitFor()
  await capture('stadium')
  await inspectStadium(page)
  await page.goto(origin+shortcut[0])
  await page.locator('.rx-pad').click()
  await page.locator('.rx-pad').click()
  await page.getByText('Fehlstart',{exact:true}).waitFor()
  await capture('reaction')
  await page.evaluate(id=>localStorage.removeItem('runnit:street:v1:'+JSON.stringify([id,'tip:/rivals'])),owner.user.id)
  await page.goto(origin+'/rivals')
  await page.getByRole('heading',{name:/Rivals/i}).first().waitFor()
  const rivalTip=page.locator('.run-tip')
  await rivalTip.filter({hasText:'Vergleiche Zeiten über dieselbe Distanz.'}).waitFor()
  await capture('rivals')
  const balance=page.locator('.account-rivals')
  const filters=balance.getByRole('group',{name:'Bilanz nach Distanz'})
  const destination=name=>balance.getByRole('link',{name,exact:true})
  for(const distance of [60,50,null,100]){
    const option=filters.getByRole('button',{name:distance?distance+' m':'Alle',exact:true})
    await option.tap()
    assert.equal(await option.getAttribute('aria-pressed'),'true')
    const suffix=distance?'&distance='+distance:''
    assert.equal(await destination('Rekorde').getAttribute('href'),'/leaderboard?tab=records'+suffix)
    assert.equal(await destination('Offene Duelle').getAttribute('href'),'/map?view=list'+suffix)
    assert.equal(await destination('Zur Karte').getAttribute('href'),distance?'/map?distance='+distance:'/map')
  }
  // Verify a non-default distance at the destination, not just its URL.
  const [records]=await Promise.all([
    page.waitForResponse(response=>{
      const req=response.request()
      return new URL(response.url()).pathname==='/rest/v1/rpc/list_beta_runnit_records'&&
        req.method()==='POST'&&req.postDataJSON().p_distance_m===100
    }),
    destination('Rekorde').tap()
  ])
  assert.equal(records.status(),200)
  await page.locator('.account-rankings .soc-open-cup').getByText('Noch keine öffentliche Zeit über 100 m.',{exact:true}).waitFor()
  await page.locator('.account-rankings').getByRole('button',{name:'100 m',pressed:true}).waitFor()
  await page.locator('.account-rankings .ranking-more summary').tap()
  assert.equal(await page.getByRole('link',{name:'1v1 · 100 Meter – Duellkarte öffnen',exact:true}).getAttribute('href'),'/map?distance=100')
  // Only a rounded search point may leave the picker. Consent to load the
  // map and inspection on site are separate from creating the local draft.
  await page.goto(origin+'/races?distance=60&mode=solo')
  await page.evaluate(coords=>{
    window.trackFixes=0
    navigator.geolocation.getCurrentPosition=success=>{
      window.trackFixes++
      success({coords:{...coords,accuracy:3},timestamp:Date.now()})
    }
  },center)
  looking=true
  await page.locator('.sr-loc>button').click()
  const detail=page.locator('.sr-loc-detail')
  const load=detail.getByRole('button',{name:'Karte laden',exact:true})
  const draft=detail.getByRole('button',{name:'Als Entwurf öffnen'})
  await load.waitFor()
  assert.equal(queries,1)
  assert.equal(styles,0)
  assert.equal(await draft.count(),0)
  const searchDialog=page.locator('dialog.sr-search')
  const retrySearch=searchDialog.getByRole('button',{name:'Erneut suchen',exact:true})
  const searchCounts=async()=>[await page.evaluate(()=>window.trackFixes),queries,styles,district.tiles]
  async function resumeSearch(){
    await retrySearch.waitFor()
    assert.equal(await detail.count(),0)
    assert.ok(await searchDialog.evaluate(el=>el.matches(':modal')&&el.contains(document.activeElement)))
    assert.ok(await retrySearch.evaluate(button=>{
      const notice=document.getElementById(button.getAttribute('aria-describedby'))
      const r=button.getBoundingClientRect()
      return notice?.innerText.includes('OSM Overpass')&&notice.getBoundingClientRect().top>=0&&
        r.height>=44&&r.bottom<=innerHeight&&button.contains(document.elementFromPoint(r.left+r.width/2,r.top+3))
    }))
    await searchDialog.getByRole('status').filter({hasText:'Suche pausiert'}).waitFor()
  }
  // A finished search has no active fetch. Its stale distance still
  // needs to disappear without reading GPS or loading tiles again.
  const beforeHide=await searchCounts()
  await load.focus()
  await page.evaluate(()=>{
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'})
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.visibilityState
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await resumeSearch()
  assert.deepEqual(await searchCounts(),beforeHide)
  await retrySearch.click()
  await load.waitFor()
  assert.equal(queries,2)
  assert.equal(styles,0)
  consent=true
  await load.click()
  await detail.locator('.rt-map[data-map=mapped]').waitFor({timeout:20000})
  assert.ok(styles>0 && district.tiles>0)
  assert.equal(await draft.isDisabled(),true)
  // Resizing can invalidate the mapped state until the new tiles arrive.
  // Inspect each fully rendered map independently, just like a runner.
  for(const [width,height] of [[320,568],[390,844]]){
    await page.setViewportSize({width,height})
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    await detail.locator('.rt-map[data-map=mapped]').waitFor({timeout:20000})
    await detail.getByRole('checkbox').check()
    await draft.scrollIntoViewIfNeeded()
    assert.ok(await draft.isEnabled())
    assert.ok(await detail.evaluate(el=>el.scrollWidth<=el.clientWidth))
    const clearance=await detail.locator('.rt-map').evaluate(el=>{
      const box=sel=>el.querySelector(sel).getBoundingClientRect()
      const a=box('.rt-pin.is-start'), b=box('.rt-track-finish'), tail=box('.rt-runout')
      const caption=getComputedStyle(el.querySelector('.rt-track-finish'),'::before')
      const offset=new DOMMatrixReadOnly(caption.transform)
      const r=parseFloat(caption.width)/2
      const x=b.x+b.width/2+offset.e+r, y=b.y+b.height/2+offset.f+parseFloat(caption.height)/2
      const gap=rect=>Math.hypot(x-rect.x-rect.width/2,y-rect.y-rect.height/2)-rect.width/2-r
      const view=el.getBoundingClientRect()
      return {start:gap(a),runout:gap(tail),edge:Math.min(x-view.left,box('.rt-map-tools').left-x,
        y-view.top,view.bottom-y)-r}
    })
    for(const [part,gap] of Object.entries(clearance))
      assert.ok(gap>=2,'Finish caption too close to '+part+' at '+width+' ('+gap+' px)')
    await page.screenshot({path:resolve(output,'track-confirm-'+width+'.png'),animations:'disabled'})
    const tools=detail.locator('.sr-loc-tools')
    assert.equal(await tools.locator('a[target="_blank"][rel="noreferrer"]').count(),2)
    for(const scale of [100,125]){
      const previous=await page.evaluate(scale=>{
        const root=document.documentElement
        const before=root.style.fontSize
        if(scale!==100)root.style.fontSize=scale+'%'
        return before
      },scale)
      try{
        await tools.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}))
        const geometry=await tools.evaluate(row=>{
          const rect=row.getBoundingClientRect()
          return [...row.children].map(node=>{
            const {left,top,width,height,right}=node.getBoundingClientRect()
            return {top,ok:width>=44 && height>=44 && left>=rect.left-1 && right<=rect.right+1 &&
              node.scrollWidth<=node.clientWidth+1 && node.scrollHeight<=node.clientHeight+1 &&
              node.contains(document.elementFromPoint(left+width/2,top+height/2))}
          })
        })
        assert.equal(geometry.length,3)
        assert.ok(geometry.every(tool=>tool.ok),'Inaccessible map tool at '+width+' and '+scale+'%')
        if(scale===100)assert.ok(geometry.every(tool=>tool.top===geometry[0].top),'Map tools need a single row')
      }finally{await page.evaluate(previous=>{document.documentElement.style.fontSize=previous},previous)}
    }
  }
  // A page-cache restoration also drops the map and its on-site
  // confirmation, even when the next search returns the very same way.
  // Finish the final permitted pan/resize before taking the privacy
  // baseline. Focusing a scrolled-off draft can still move the map.
  await draft.focus()
  // MapLibre throttles its ResizeObserver for 50 ms. Two frames can
  // still report the old mapped viewport. Require the final map to stay
  // mapped without a tile request across multiple resize intervals.
  const mapped=detail.locator('.rt-map[data-map=mapped]')
  const deadline=Date.now()+20000
  for(;;){
    await mapped.waitFor({timeout:20000})
    const count=district.tiles
    await page.waitForTimeout(200)
    if(await mapped.isVisible() && count===district.tiles)break
    assert.ok(Date.now()<deadline,'Track map did not settle after the last resize')
  }
  const beforeRestore=await searchCounts()
  consent=false
  const detached=await detail.evaluate(el=>{
    window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
    const gone=!el.isConnected
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
    return gone
  })
  assert.ok(detached,'Track map must detach before pageshow')
  await resumeSearch()
  await page.setViewportSize({width:320,height:568})
  await resumeSearch()
  await captureGhost(page,'track-paused-320')
  assert.deepEqual(await searchCounts(),beforeRestore)
  await retrySearch.tap()
  await load.waitFor()
  assert.deepEqual(await searchCounts(),[3,3,beforeRestore[2],beforeRestore[3]])
  assert.equal(await draft.count(),0)
  consent=true
  await load.tap()
  await detail.locator('.rt-map[data-map=mapped]').waitFor({timeout:20000})
  assert.equal(await detail.getByRole('checkbox').isChecked(),false)
  assert.ok(await draft.isDisabled())
  await detail.getByRole('checkbox').check()
  await draft.click()
  await page.waitForURL(/^http:\/\/127\.0\.0\.1:4173\/routes\?id=local-[a-f0-9-]{36}$/)
  await page.getByRole('heading',{name:'60 m · Testoval',exact:true}).waitFor()
  assert.equal(await page.locator('.rt-spec b').textContent(),'60 m')
  assert.equal(await page.locator('.rt-map').getAttribute('data-map'),'sketch')
  assert.ok(!await page.evaluate(()=>/Testoval|48\.761|10\.237/.test(
    JSON.stringify([localStorage,sessionStorage,history.state,location.href]))))
  await capture('track-draft')
  await page.reload()
  await page.getByRole('heading',{name:'Strecke nicht verfügbar'}).waitFor()
  await page.close()

  // Replay the tutorial in a cold tab. Jump past Sprint before its shared
  // module arrives. Only the final visible lesson may start speaking.
  const tour=await context.newPage()
  tour.setDefaultTimeout(7500)
  tour.on('pageerror',err=>errors.push(err.message))
  const chapters=[]
  tour.on('request',req=>{
    const clip=new URL(req.url()).pathname.match(/^\/street\/voice\/(?:Zak|Zoe)-(\d+)\.mp3$/)
    if(clip)chapters.push(clip[1])
  })
  await tour.addInitScript(()=>{
    window.tutorialStarts=[]
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      const result=start.apply(this,args)
      if(this.buffer?.duration>1 && !args.length){
        const chapter=location.pathname==='/rivals'&&document.querySelector('.account-rivals')&&
          document.querySelector('dialog.run-coach[open] h2')?.textContent==='Rivalen'
        window.tutorialStarts.push(chapter?'rivals':document.querySelector('.sr-race-hero')?.dataset.mode ?? 'welcome')
      }
      return result
    }
  })
  const tourChunk=Promise.withResolvers()
  await tour.route(/\/assets\/AccountRaces-[^/]+\.js$/,async route=>{
    await tourChunk.promise
    await route.fallback()
  })
  const lesson=tour.getByRole('dialog',{name:'Tutorial'})
  const tap=name=>lesson.getByRole('button',{name,exact:true}).click()
  try{
    await tour.goto(origin+'/coach')
    await tap('Stimme an')
    await tour.waitForFunction(()=>window.tutorialStarts.length>0)
    await tap('Los geht’s')
    await tour.locator('main.run-loading[data-menu]').waitFor()
    await tap('Ghost Run erklären')
    await lesson.getByRole('heading',{name:'Ghost',exact:true}).waitFor()
    await tap('Nochmal')
    assert.ok(await tour.locator('main.run-loading[data-menu]').isVisible())
    assert.deepEqual(chapters,['0'],'No narration requests while sprint controls are loading')
  }finally{tourChunk.resolve()}
  await tour.waitForFunction(()=>window.tutorialStarts.length>=2)
  assert.deepEqual(await tour.evaluate(()=>window.tutorialStarts),['welcome','ghost'])
  assert.deepEqual(chapters,['0','4'])
  await tap('Weiter')
  await tour.waitForFunction(()=>window.tutorialStarts[2]==='live')
  await tap('Weiter')
  await lesson.getByRole('heading',{name:'Rivalen',exact:true}).waitFor()
  await tour.waitForFunction(()=>window.tutorialStarts.length===4)
  assert.deepEqual(chapters,['0','4','5','6'])
  assert.deepEqual(await tour.evaluate(()=>window.tutorialStarts),['welcome','ghost','live','rivals'])
  assert.match(await lesson.innerText(),/Verabrede dich im Chat mit deiner Crew zu einem Lauf\./)
  await captureGhost(tour,'coach-rivals')
  const cues=await tour.evaluate(async()=>{
    const ctx=new OfflineAudioContext(1,1,24000)
    return Promise.all(['Zak','Zoe'].map(async name=>{
      const response=await fetch('/street/voice/'+name+'-races.mp3')
      return (await ctx.decodeAudioData(await response.arrayBuffer())).duration
    }))
  })
  assert.ok(cues.every((duration,i)=>Math.abs(duration-[2.31,2.61][i])<.1))
  await tap('Tutorial überspringen')
  await lesson.waitFor({state:'hidden'})
  await tour.evaluate(id=>localStorage.removeItem('runnit:street:v1:'+JSON.stringify([id,'tip:/rivals'])),owner.user.id)
  const [hintRequest]=await Promise.all([
    tour.waitForRequest(req=>/\/street\/voice\/(Zak|Zoe)-(leaderboard|rivals)\.mp3$/.test(new URL(req.url()).pathname)),
    tour.reload()
  ])
  assert.match(new URL(hintRequest.url()).pathname,/-leaderboard\.mp3$/)
  await tour.locator('.run-tip').filter({hasText:'Vergleiche Zeiten über dieselbe Distanz.'}).waitFor()
  const menu=await context.newPage()
  menu.setDefaultTimeout(7500)
  menu.on('pageerror',err=>errors.push(err.message))
  try{
    await inspectGhostMenu(menu,tour)
  }catch(error){
    console.error('Ghost menu check failed',error.message,errors)
    throw error
  }
  await menu.close()
  // A stalled page must unwind to browser.close() even if it never
  // answers a screenshot or animation-frame request.
  await watchTrainingProgress(async step=>{
    soloPage=await context.newPage()
    soloPage.setDefaultTimeout(7500)
    soloPage.on('pageerror',err=>errors.push(err.message))
    await inspectSavedTraining(soloPage,training,tour,step)
    step('Profile and login change')
    await soloPage.close()
    const profilePage=await context.newPage()
    profilePage.setDefaultTimeout(7500)
    profilePage.on('pageerror',err=>errors.push(err.message))
    for(const other of context.pages())if(other!==profilePage)await other.close()
    await inspectLoginChange(profilePage)
    assert.deepEqual(errors,[])
    step('Close synthetic browser context')
    await context.close()
  })
} finally { await browser.close() }
