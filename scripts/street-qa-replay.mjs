import assert from 'node:assert/strict'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'replay-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const gpu=process.env.STREET_QA_REPLAY_GL==='1'
const extra=process.env.STREET_QA_REPLAY_ACCESSORY
const team=extra||process.env.STREET_QA_REPLAY_KIT==='1'?'Zoe':'Zak'
const sheet=!extra||extra==='Visier'
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:gpu?['--enable-unsafe-swiftshader']:[]})
const page=await browser.newPage({baseURL:origin,viewport:{width:390,height:844},reducedMotion:'reduce',
  isMobile:true,hasTouch:true,serviceWorkers:'block'})
page.setDefaultTimeout(9000)
const errors=[]
page.on('pageerror',error=>errors.push(error.message))
// The City history is entirely local. Never query a real runner or record a GPS observation.
await page.route('**/*',route=>{
  const request=route.request()
  const url=new URL(request.url())
  if(url.origin!==origin)return route.abort()
  if(request.method()!=='GET'||url.pathname.startsWith('/api/')){
    errors.push(request.method()+' '+url.pathname)
    return route.abort()
  }
  return route.continue()
})
await page.addInitScript(gpu=>{
  window.locationReads=0
  for(const name of ['getCurrentPosition','watchPosition'])navigator.geolocation[name]=()=>{window.locationReads++}
  if(!gpu){
    const get=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(name,...args){
      if(name==='webgl2'&&this.matches('.st-replay-runner'))return null
      return get.call(this,name,...args)
    }
    return
  }
  // Capture compact draws before the unpreserved back buffer is cleared.
  const draw=WebGL2RenderingContext.prototype.drawElements
  WebGL2RenderingContext.prototype.drawElements=function(mode,count,type,...args){
    const result=draw.call(this,mode,count,type,...args)
    const node=this.canvas
    if(node.matches('.st-replay-runner')){
      node.drawType=type===this.UNSIGNED_INT?'team':type===this.UNSIGNED_SHORT?'profile':'unexpected'
      if(node.hasAttribute('data-mini')){
        const copy=node.frameCopy??=document.createElement('canvas')
        copy.width=copy.height=96
        copy.getContext('2d').drawImage(node,0,0,96,96)
      }
    }
    return result
  }
},gpu)
const inline=page.locator('.st-timeline:has(.st-expand)')
const dialog=page.locator('dialog.st-theater')
const large=dialog.locator('.st-timeline')
const button=(root,name)=>root.getByRole('button',{name,exact:true})
const expand=button(inline,'Replay vergrößern')
const close=button(dialog,'Replay schließen')
const cuts=root=>root.locator('.st-cuts button')
const lane=root=>root.getByRole('slider',{name:'Streckenposition im Replay'})
const timer=root=>root.getByRole('slider',{name:'Zeit im Replay'})
async function runner(root,failed=false){
  const mini=root===inline
  const useSheet=mini&&sheet
  const marker=failed||(!useSheet&&!gpu)
  await root.locator('.st-lane').scrollIntoViewIfNeeded()
  const match='[data-team="'+team+'"]:not([data-profile])'
  const unavailable=mini?'.st-profile-marker':'.st-trace-only[role="status"]'
  const target=marker?unavailable:useSheet?'.st-compact-runner img[data-ready]':
    'canvas.st-replay-runner[data-live=true]'+match+(mini?'[data-mini]':':not([data-mini])')
  const selected=root.locator(target)
  await selected.waitFor({timeout:20000})
  assert.equal(await root.locator('svg.stride').count(),0)
  assert.equal(await root.locator('.st-profile-marker:visible').count(),Number(mini&&marker))
  assert.equal(await root.locator('.st-trace-only:visible').count(),Number(!mini&&marker))
  if(marker&&!mini)assert.match(await selected.textContent(),/Zeitspur.*3D nicht verfügbar/)
  assert.equal(await root.locator('canvas[data-live]').count(),Number(!marker&&!useSheet))
  assert.equal(await root.locator('.st-compact-runner').count(),Number(useSheet))
  if(!marker&&useSheet){
    assert.equal(await selected.getAttribute('src'),'/street/replay/'+team.toLowerCase()+'-0.webp')
  }else if(!marker){
    assert.equal(await selected.evaluate(node=>node.drawType),'team')
    assert.equal(await selected.evaluate(node=>node.width),mini?192:448)
  }
}
async function position(root){
  await button(root,'Replay starten').waitFor()
  const readout=await timer(root).getAttribute('aria-valuetext')
  const visible=root===large
    ? (await root.locator('.st-clock b,.st-clock span').allTextContents()).join(' · ')
    : await root.locator('.st-readout>span').textContent()
  assert.equal(visible,readout,'Displayed replay time and distance must match the slider')
  return {
    ms:await timer(root).inputValue(),metres:await lane(root).inputValue(),
    readout,
    pace:await button(root,'Wiedergabetempo').innerText(),
  }
}
async function openReplay(touch){
  const before=await position(inline)
  if(touch)await expand.tap()
  else await expand.press('Enter')
  await dialog.locator('.st-close').waitFor()
  assert.ok(await dialog.evaluate(el=>el.matches(':modal')&&el.contains(document.activeElement)),
    'Native modal must own focus on open')
  assert.deepEqual(await position(large),before,'Opening the theater changed the paused replay')
  assert.equal(await cuts(large).count(),5)
  await large.locator('.st-lane').waitFor()
  await large.locator('.st-transport').waitFor()
  await runner(large)
}
async function closeReplay(escape){
  const before=await position(large)
  if(escape)await page.keyboard.press('Escape')
  else await close.tap()
  await dialog.waitFor({state:'hidden'})
  await page.waitForSelector('.st-expand:focus')
  await page.locator('.st-theater .st-replay-runner').waitFor({state:'detached'})
  await runner(inline)
  assert.deepEqual(await position(inline),before,'Closing the theater changed the paused replay')
}
async function inspect(distance,width,height){
  await page.setViewportSize({width,height})
  await page.evaluate(async()=>{
    await document.fonts.ready
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  })
  const name='replay-'+distance+'m-'+width+'x'+height
  await page.screenshot({path:join(output,name+'.jpg'),quality:83})
  const issues=await dialog.evaluate(modal=>{
    const missed=[]
    if(modal.scrollWidth>modal.clientWidth+1)missed.push('horizontal overflow')
    if(modal.scrollHeight>modal.clientHeight+1)missed.push('vertical overflow')
    for(const control of modal.querySelectorAll('.st-close,.st-cuts button,.st-transport button,.st-transport input,.st-sectors button')){
      const r=control.getBoundingClientRect()
      const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)
      if(!control.contains(hit)||r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1)
        missed.push(control.getAttribute('aria-label')||control.textContent)
    }
    return missed
  })
  if(issues.length)errors.push(name+' inaccessible controls: '+issues.join(', '))
}

try{
  if(extra||process.env.STREET_QA_REPLAY_KIT==='1'){
    await page.goto('/city/runner')
    await page.locator('.kit-canvas').waitFor()
    await button(page,'Frau').tap()
    if(extra){
      await button(page,'Extras').tap()
      const item=page.locator('.kit-samples').getByRole('button',{name:extra,exact:true})
      await item.tap()
      assert.equal(await item.getAttribute('aria-pressed'),'true')
    }
    await button(page,'Look speichern').tap()
    await page.getByText('Für diese Demo übernommen.').waitFor()
    await page.screenshot({path:join(output,'kit.jpg'),quality:95})
    await page.getByRole('link',{name:'Demo-Profil'}).tap()
    await page.getByRole('link',{name:'Meine Rennen',exact:true}).click()
  }else await page.goto('/city/stats')
  for(const [index,distance] of [[0,100],[2,50]]){
    const row=page.locator('.st-ledger button').nth(index)
    assert.match(await row.innerText(),new RegExp('^'+distance+' m'))
    await row.click()
    await expand.waitFor()
    assert.equal(await lane(inline).getAttribute('max'),String(distance))
    await cuts(inline).nth(2).click()
    await button(inline,'Wiedergabetempo').click()
    const paused=await position(inline)
    assert.equal(paused.pace,'2×')
    assert.ok(Number(paused.ms)>0)
    assert.equal(Number(paused.metres),distance/2)
    await runner(inline)
    await page.screenshot({path:join(output,'inline-'+distance+'.jpg'),quality:92})
    if(distance===100){
      for(const width of [320,390]){
        await page.setViewportSize({width,height:width===320?504:844})
        for(const i of [0,1,2,3,4]){
          await cuts(inline).nth(i).tap()
          await inline.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}))
          await runner(inline)
          const clear=await inline.evaluate(node=>{
            const strip=node.querySelector('.st-compact-runner img[data-ready]')
            const canvas=node.querySelector('canvas[data-live]')
            const actor=strip?.parentElement??canvas??node.querySelector('.st-profile-marker')
            const box=actor.getBoundingClientRect()
            let x=box.left+box.width/2,y=box.top+box.height/2
            if(strip||canvas){
              // Locate the top of the actual silhouette, not the square texture.
              const tile=document.createElement('canvas')
              tile.width=tile.height=96
              const ctx=tile.getContext('2d')
              if(strip){
                const w=strip.naturalWidth/12,h=strip.naturalHeight/8
                ctx.drawImage(strip,-parseFloat(strip.style.left)*w/100,-parseFloat(strip.style.top)*h/100,w,h,0,0,96,96)
              }else ctx.drawImage(canvas.frameCopy,0,0)
              const alpha=ctx.getImageData(0,0,96,96).data
              const first=alpha.findIndex((v,i)=>i%4===3&&v>128)
              if(first<0)return false
              x=box.left+Math.floor(first/4)%96*box.width/96
              y=box.top+(Math.floor(first/384)+5)*box.height/96
            }
            return Array.from(node.querySelectorAll('.st-readout>*')).every(el=>{
              const box=el.getBoundingClientRect()
              return x<box.left||x>box.right||y<box.top||y>box.bottom
            })
          })
          assert.ok(clear,'Runner head behind readout at width '+width+' and mark '+i)
          await inline.screenshot({path:join(output,'lane-'+width+'-'+i+'.jpg'),quality:92})
        }
      }
      await cuts(inline).nth(2).tap()
    }
    if(gpu)await page.emulateMedia({reducedMotion:'no-preference'})
    await openReplay(false)
    if(gpu){
      const canvas=large.locator('.st-replay-runner[data-live]')
      await canvas.waitFor()
      await runner(large)
      for(let i=0;i<5;i++){
        await cuts(large).nth(i).tap()
        await page.waitForTimeout(110)
        await large.locator('.st-lane').screenshot({path:join(output,'take-'+distance+'-'+i+'.jpg'),quality:96})
      }
      await cuts(large).nth(2).tap()
      assert.deepEqual(await position(large),paused)
      await canvas.evaluate(node=>{
        window.loss=node.getContext('webgl2').getExtension('WEBGL_lose_context')
        window.loss.loseContext()
      })
      await runner(large,true)
      assert.deepEqual(await position(large),paused)
      if(extra)await large.locator('.st-lane').screenshot({path:join(output,'fallback-'+distance+'.jpg'),quality:96})
      await page.evaluate(()=>window.loss.restoreContext())
      await canvas.waitFor()
      assert.deepEqual(await position(large),paused)
      await page.emulateMedia({reducedMotion:'reduce'})
      await runner(large)
      assert.deepEqual(await position(large),paused)
      await page.emulateMedia({reducedMotion:'no-preference'})
      await canvas.waitFor()
    }
    for(const [width,height] of [[320,504],[390,844]]){
      await inspect(distance,width,height)
      assert.deepEqual(await position(large),paused,'Resizing changed the replay')
      // Both outside ends must remain touchable after a viewport change.
      // The camera itself stays inset by nearly half the athlete's height.
      const seek=lane(large)
      const box=await seek.boundingBox()
      assert.ok(box.width>width*.80)
      for(const [x,metres] of [[3,0],[box.width-3,distance]]){
        await seek.tap({position:{x,y:box.height/2}})
        assert.equal(Number((await position(large)).metres),metres)
      }
      await cuts(large).nth(2).tap()
      assert.deepEqual(await position(large),paused)
      if(width===320){
        // The last sector can sit below the fold on a short phone.
        await large.locator('.st-sectors button').last().tap()
        assert.equal(Number(await lane(large).inputValue()),distance*.75)
        await cuts(large).nth(2).tap()
        assert.deepEqual(await position(large),paused)
      }
    }
    if(distance===100){
      for(const [w,h] of [[844,390],[568,320],[667,375],[740,340],[932,430]])await inspect(distance,w,h)
      await page.setViewportSize({width:390,height:844})
    }
    const rows=large.locator('.st-sectors button')
    assert.equal(await rows.count(),4)
    if(distance===100){
      const values=await rows.locator('b').allTextContents()
      assert.deepEqual(values,['3,32 s','2,68 s','2,49 s','2,37 s'])
      assert.equal(await large.locator('.st-sectors [data-fast=true] b').textContent(),'2,37 s')
    }
    const checkSector=async index=>{
      const active=large.locator('.st-sectors button[aria-current="step"]')
      assert.equal(await active.count(),1)
      assert.equal(await rows.nth(index).getAttribute('aria-current'),'step')
      assert.equal(await active.evaluate(el=>getComputedStyle(el,'::before').borderInlineStartWidth),'3px')
    }
    await rows.nth(1).tap()
    assert.equal(Number(await lane(large).inputValue()),distance*.25)
    await checkSector(1)
    await cuts(large).nth(3).tap()
    assert.equal(Number(await lane(large).inputValue()),distance*.75)
    await checkSector(3)
    await button(large,'Wiedergabetempo').click()
    assert.equal((await position(large)).pace,'5×')
    await closeReplay(true)

    await openReplay(true)
    await button(large,'Zielsprint in Zeitlupe').tap()
    await button(large,'Pause').tap()
    await timer(large).press('ArrowLeft')
    const slow=await position(large)
    assert.equal(slow.pace,'0,25×')
    assert.ok(Number(slow.ms)>Number(paused.ms))
    await closeReplay(false)
    await button(page,'Zurück zum Verlauf').click()
  }
  assert.equal(await page.evaluate(()=>window.locationReads),0)
  assert.deepEqual(errors,[])
  console.log('PASS City replay: 50/100 m, paused position/rate, modal focus and Escape, compact and landscape touch controls',output)
}finally{
  await browser.close()
}
