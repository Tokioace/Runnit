import { settleStudioImages } from './qa-studio-images.mjs'
import { choices, coachLooks, teamModel, teamLook } from '../src/street/motion/settings.ts'
import { creatorModel, creatorOptions } from '../src/street/motion/creatorChoices.ts'
// node scripts/qa-account-studio.mjs dist /tmp/account-studio
// Match the V172 profile, creator and intro-title captures from qa-v172-reference.mjs.
// Settings and a second model are additional views. No external HTTP or WebSockets.
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import {createHash} from 'node:crypto'
import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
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
const other = account(2, 'SecondRunner')
const field = 'runnit_outfit_v1'
const original = {display_name:'AeroPilot',runnit_profile_v1:{favorite:100},walking_calibration:{version:1}}
owner.user.user_metadata = structuredClone(original)
let current = owner, expectedPatch, writes = 0, readback = false
const saveResponse = Promise.withResolvers()
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try {
  const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
    timezoneId:'UTC',isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'})
  const errors = []
  let corruptZoe=false,brokenRequests=0
  await context.routeWebSocket('**/*', socket=>socket.close())
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    if (isInboxRPC(path)) return unavailableInbox(route, current, 'summary', errors)
    if(url.origin===origin&&req.method()==='GET'&&!path.startsWith('/api/')){
      if(corruptZoe&&path==='/street/athletes/zoe-comic.bin'){
        brokenRequests++
        return route.fulfill({status:200,contentType:'application/octet-stream',body:'invalid RCB2'})
      }
      const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
      if(file.startsWith(root+sep))return route.fulfill({path:file}).catch(async()=>{
        // Navigation can cancel background music or a catalogue tile.
        await access(file).catch(()=>errors.push('Missing offline asset '+path))
        return route.abort()
      })
    }
    if(url.origin==='https://runnit-preview.invalid'&&req.headers().authorization==='Bearer '+current.access_token){
      if(current===owner&&req.method()==='PUT'&&path==='/auth/v1/user'){
        const {code_challenge,code_challenge_method,...payload}=req.postDataJSON()
        // The SDK may supply null PKCE fields. Only allow the cosmetic patch.
        if(expectedPatch && code_challenge==null && code_challenge_method==null &&
           isDeepStrictEqual(payload,{data:expectedPatch})){
          const value=expectedPatch[field]
          expectedPatch=undefined
          writes++
          if(value!==null){
            current.user.user_metadata[field]=value
            // A lost save response must trigger identity-checked readback, never another PUT.
            await saveResponse.promise
            return route.fulfill({status:502,json:{message:'Bad Gateway'}})
          }
          delete current.user.user_metadata[field]
          return route.fulfill({json:current.user})
        }
      }
      if(req.method()==='GET'){
        if(path==='/auth/v1/user'){
          if(current===owner&&writes===1)readback=true
          return route.fulfill({json:current.user})
        }
        if(path==='/rest/v1/users')return route.fulfill({json:[{id:current.user.id,leaderboard_opt_in:false}]})
        if(path==='/rest/v1/duels'&&url.searchParams.get('or')?.includes(current.user.id))return route.fulfill({json:[]})
        if(['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path)&&
          url.searchParams.get('user_id')==='eq.'+current.user.id)return route.fulfill({json:[]})
      }
      if(req.method()==='POST'&&path==='/rest/v1/rpc/list_beta_runnit_records'&&
        [50,60,100].includes(req.postDataJSON().p_distance_m))return route.fulfill({json:[]})
    }
    errors.push(req.method()+' '+url.origin+' '+req.resourceType())
    return route.abort()
  })
  const page=await context.newPage()
  if(process.env.STREET_QA_STUDIO_FACE==='1'){
    await page.addInitScript(()=>{
      // Verify the full RCB2 vertex upload used by the actual on-screen
      // draw. A successfully fetched model might never reach the canvas.
      const uploads=new WeakMap(),attributes=new WeakMap()
      // Capture the angle of the live portrait. Product thumbnails use a
      // separate framebuffer and must not affect the observed direction.
      const proto=WebGL2RenderingContext.prototype
      const location=proto.getUniformLocation, uniform=proto.uniform3f
      const cameras=new WeakSet(),lids=new WeakSet()
      const styles=new WeakSet(),visorStyle=new WeakMap()
      const channels=new WeakMap(),teamColor=new WeakMap()
      window.studyBlink={moved:false,open:true,whileReduced:false}
      const scalar=proto.uniform1f
      proto.uniform1f=function(loc,v){
        if(styles.has(loc))visorStyle.set(this,v)
        if(lids.has(loc)&&this.canvas.matches('.athlete-scene canvas')){
          if(v>0){
            window.studyBlink.moved=true
            if(matchMedia('(prefers-reduced-motion: reduce)').matches)window.studyBlink.whileReduced=true
          }
          window.studyBlink.open=v===0
        }
        return scalar.call(this,loc,v)
      }
      proto.getUniformLocation=function(program,name){
        const loc=location.call(this,program,name)
        if(loc&&name==='camera')cameras.add(loc)
        if(loc&&name==='closing')lids.add(loc)
        if(loc&&name==='style')styles.add(loc)
        if(loc&&['accentColor','fabricColor','skinColor','hairColor'].includes(name))channels.set(loc,name.slice(0,-5))
        if(loc&&['features','outfit','welcome'].includes(name)){
          const uniforms=attributes.get(program)??{}
          uniforms[name]=loc
          attributes.set(program,uniforms)
        }
        return loc
      }
      proto.uniform3f=function(loc,x,y,z){
        if(channels.has(loc)){
          const palette=teamColor.get(this)??{}
          palette[channels.get(loc)]=[x,y,z].map(c=>Math.round(c*255))
          teamColor.set(this,palette)
        }
        if(cameras.has(loc)&&this.canvas.matches('.kit-canvas')&&this.getParameter(this.FRAMEBUFFER_BINDING)===null){
          window.portraitYaw=Math.atan2(Math.sin(x),Math.cos(x))
        }
        return uniform.call(this,loc,x,y,z)
      }
      const upload=proto.bufferData
      proto.bufferData=function(target,array,...rest){
        const result=upload.call(this,target,array,...rest)
        if(target===this.ARRAY_BUFFER && array instanceof Uint8Array && this.canvas.matches('.kit-canvas')){
          const offset=rest[1]??0
          const view=array.subarray(offset,rest[2]?offset+rest[2]:undefined)
          const signature=crypto.subtle.digest('SHA-256',view).then(bytes=>
            Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join(''))
          uploads.set(this.getParameter(this.ARRAY_BUFFER_BINDING),signature)
        }
        return result
      }
      const elements=proto.drawElements
      proto.drawElements=function(mode,count,type,offset){
        const result=elements.call(this,mode,count,type,offset)
        if(this.canvas.matches('.athlete-scene canvas'))window.athleteDraw={count,offset,
          model:this.canvas.parentElement.dataset.model,style:visorStyle.get(this)}
        if(this.canvas.matches('.kit-preview canvas.kit-canvas[data-team]')&&this.getParameter(this.FRAMEBUFFER_BINDING)===null){
          const program=this.getParameter(this.CURRENT_PROGRAM)
          const uniforms=attributes.get(program)
          const value=key=>uniforms?.[key]?this.getUniform(program,uniforms[key]):undefined
          window.profileHash=uploads.get(this.getVertexAttrib(0,this.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING))
          window.teamDraw={count,offset,name:this.canvas.dataset.team,...teamColor.get(this),
            packed:type===this.UNSIGNED_INT&&this.getVertexAttrib(0,this.VERTEX_ATTRIB_ARRAY_STRIDE)===14,
            outfit:Array.from(value('outfit')??[]),features:Array.from(value('features')??[]),welcome:value('welcome'),
            style:visorStyle.get(this),yaw:window.portraitYaw}
        }
        return result
      }
    })
  }
  page.on('pageerror',err=>errors.push(err.message))
  page.setDefaultTimeout(15000)
  async function checkAccentRail(scene,width){
    const rail=page.locator('.kit-samples[data-section="accent"]')
    const {centres,active,clear}=await rail.evaluate(el=>{
      const bounds=el.getBoundingClientRect()
      const dock=document.querySelector('.aero-base').getBoundingClientRect()
      const note=document.querySelector('.kit-actions + [role=status]').getBoundingClientRect()
      const buttons=[...el.querySelectorAll('button')]
      const centres=buttons.map(button=>{
        const r=button.getBoundingClientRect()
        const x=r.left+r.width/2
        if(r.width<44||r.height<44||r.top<bounds.top||r.bottom>bounds.bottom||
          r.left<bounds.left||r.right>bounds.right||
          ![r.top+3,r.bottom-3].every(y=>button.contains(document.elementFromPoint(x,y))))return null
        return [x,r.top+r.height/2]
      })
      return {centres,active:buttons.findIndex(b=>b.getAttribute('aria-pressed')==='true'),
        clear:scrollY===0&&el.scrollTop===0&&el.scrollHeight===el.clientHeight&&note.bottom<=dock.top}
    })
    assert.ok(clear&&centres.length===6&&centres.every(Boolean)&&active>=0,
      scene+' palette or save notice clipped at '+width+' '+JSON.stringify({centres,active,clear}))
    if(width!==320)return
    // Touch fixed screen coordinates. Locator.tap() would scroll a
    // partially hidden swatch into view and conceal the regression.
    for(let step=1;step<=centres.length;step++){
      const index=(active+step)%centres.length
      await page.touchscreen.tap(...centres[index])
      await rail.locator('button:nth-child('+(index+1)+')[aria-pressed=true]').waitFor()
      assert.ok(await rail.evaluate(el=>scrollY===0&&el.scrollTop===0))
    }
  }
  async function checkShirtRail(){
    const rail=page.locator('.kit-samples[data-section="top"]')
    const initial=await page.evaluate(()=>document.documentElement.style.fontSize)
    try{
      for(const [width,height,zoom] of [[390,844,false],[320,568,false],[320,568,true],[568,320,false]]){
        await page.setViewportSize({width,height})
        await page.evaluate(value=>{document.documentElement.style.fontSize=value},zoom?'125%':initial)
        await page.evaluate(settleStudioImages)
        const label=width+'×'+height+(zoom?' 125%':'')
        for(const target of ['selected','last','first']){
          // Avoid locator auto-scrolling a clipped thumbnail into view.
          const result=await rail.evaluate(async(el,target)=>{
            if(target!=='selected'){
              el.scrollTop=target==='last'?el.scrollHeight:0
              await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
            }
            const box=el.getBoundingClientRect(),items=[...el.querySelectorAll('button')]
            const wanted=target==='selected'?el.querySelector('[aria-pressed=true]'):
              target==='first'?items[0]:items[items.length-1]
            const visible=[],clipped=[]
            for(const item of items){
              const r=item.getBoundingClientRect()
              if(r.top>=box.bottom-1||r.bottom<=box.top+1)continue
              visible.push(item)
              if(r.width<44||r.height<44||r.top<box.top||r.bottom>box.bottom||
                ![r.top+4,r.bottom-4].every(y=>item.contains(document.elementFromPoint(r.x+r.width/2,y))))
                clipped.push(item.getAttribute('aria-label'))
            }
            return {shown:visible.includes(wanted),count:visible.length,clipped}
          },target)
          assert.ok(result.shown&&result.count>=2&&!result.clipped.length,
            'Shirt rail '+label+' '+target+' '+JSON.stringify(result))
        }
      }
    }finally{
      await page.evaluate(value=>{document.documentElement.style.fontSize=value},initial)
      await page.setViewportSize({width:390,height:844})
      await page.evaluate(settleStudioImages)
    }
  }
  async function checkPlatform(scene,width){
    const stage=page.locator('.kit-studio')
    const placement=await stage.evaluate(el=>{
      const style=getComputedStyle(el)
      const room=el.getBoundingClientRect()
      // The second layer is locker.webp. Its illuminated surface spans
      // 80–88% of the artwork, independent of the canvas's aspect ratio.
      const layer=style.backgroundSize.split(',')[1].trim().split(/\s+/)
      const height=room.height*parseFloat(layer[1])/100
      const inset=(room.height-height)*parseFloat(style.backgroundPositionY.split(',')[1])/100
      const podium=room.top+inset+height*.84
      const shadow=el.querySelector('.kit-preview[data-frame="body"] .kit-shadow').getBoundingClientRect()
      const tabs=el.querySelector('.kit-tabs button').getBoundingClientRect()
      const model=el.querySelector('.kit-preview canvas[data-team]')
      return {team:model.dataset.team,podium,sole:shadow.top+shadow.height/2,
        clear:shadow.height>0&&shadow.bottom<=tabs.top&&podium<tabs.top}
    })
    assert.equal(placement.team,scene==='creator'?'Zak':'Zoe')
    assert.ok(placement.clear&&Math.abs(placement.sole-placement.podium)<=8,
      scene+' platform at '+width+' '+JSON.stringify(placement))
  }
  async function capture(scene){
    const creator=scene.startsWith('creator')
    const sizes=[[390,844],[320,568]]
    if(creator)sizes.push([320,504],[568,320])
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height})
      await page.evaluate(settleStudioImages)
      if(creator){
        await page.locator('canvas.kit-canvas:visible').waitFor()
        const switches=await page.locator('.kit-models button').evaluateAll(nodes=>nodes.map(el=>{
          const r=el.getBoundingClientRect()
          const preview=document.querySelector('.kit-preview').getBoundingClientRect()
          const hit=[4,r.height/2,r.height-4].every(y=>el.contains(document.elementFromPoint(r.x+r.width/2,r.y+y)))
          return {hit,w:r.width,h:r.height,separate:r.bottom<=preview.top || r.left>=preview.right}
        }))
        assert.equal(switches.length,2)
        assert.ok(switches.every(s=>s.w>=44&&s.h>=44&&s.hit&&s.separate),scene+' '+width+'×'+height+' '+JSON.stringify(switches))
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),scene+' overflow at '+width)
      const suffix=height===504?'compact':width
      await page.screenshot({path:resolve(output,scene+'-'+suffix+'.png'),animations:'disabled',timeout:20000})
      if(creator&&(height===568||height===844)){
        await checkPlatform(scene,width)
        await checkAccentRail(scene,width)
      }
      if(scene==='settings'){
        // Check the initial 390px view. On the short phone use only normal
        // page scrolling, after capturing the same initial state.
        assert.ok(await page.locator('.st-settings .run-prefs').evaluate((panel,compact)=>{
          if(compact)window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})
          const dock=document.querySelector('.aero-base').getBoundingClientRect()
          const links=[...panel.querySelectorAll('.run-replay a')]
          return panel.getBoundingClientRect().bottom<=dock.top && links.length===2 && links.every(link=>{
            const box=link.getBoundingClientRect()
            return box.width>=44 && box.height>=44 && [box.top+3,box.bottom-3].every(y=>
              link.contains(document.elementFromPoint(box.x+box.width/2,y)))
          })
        },width===320),'Settings links obscured at '+width+'×'+height)
        if(width===320)await page.evaluate(()=>window.scrollTo(0,0))
      }
      if(creator && width===390){
        const model=page.locator('canvas.kit-canvas:visible')
        await model.press('ArrowRight')
        await page.evaluate(settleStudioImages)
        await page.screenshot({path:resolve(output,scene+'-turn.png'),animations:'disabled',timeout:20000})
        await model.press('Home')
        await page.evaluate(settleStudioImages)
      }
      assert.deepEqual(errors,[])
    }
    await page.setViewportSize({width:390,height:844})
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    console.log(scene,'ok')
  }
  const button = name=>page.getByRole('button',{name,exact:true})
  const pressed = async name=>assert.equal(await button(name).getAttribute('aria-pressed'),'true',name)
  async function switchSession(account){
    current=account
    await page.evaluate(([key,session])=>localStorage.setItem(key,JSON.stringify(session)),[sessionKey,account])
    await page.goto(origin+'/profile')
    await page.locator('.st-entry h1').filter({hasText:account.user.user_metadata.display_name}).waitFor()
    await page.locator('.st-entry progress').waitFor()
    assert.equal(await page.locator('.st-entry progress').getAttribute('value'),'0')
    assert.equal(await page.locator('.st-club a[href="/city"]').count(),0)
  }
  async function interruptedPreview(){
    const status=page.locator('.kit-preview .kit-render-status[data-failed][role="status"]')
    await status.waitFor({state:'visible'})
    assert.match(await status.innerText(),/3D nicht verfügbar/i)
    assert.equal(await page.locator('.kit-preview svg,.kit-preview canvas:visible,.kit-static:visible').count(),0)
    const retry=await button('3D erneut laden').boundingBox()
    assert.ok(retry&&retry.width>=44&&retry.height>=44)
  }
  async function openCreator(){
    await page.locator('.st-entry a[href="/runner"]').click()
    await button('Look speichern').waitFor()
    await page.locator('canvas.kit-canvas:visible').waitFor()
    assert.equal(await page.getByLabel(/Testkonto/).count(),0)
  }
  const backup=page.getByRole('dialog',{name:'Outfit sichern'})
  const openBackup=async()=>{
    await button('Privates Outfit im Konto').click()
    await backup.waitFor()
  }
  const deviceLook=(account=owner)=>page.evaluate(id=>JSON.parse(localStorage.getItem('runnit:street:v1:'+JSON.stringify([id,'runner']))),account.user.id)
  async function checkSaveNotice(kind,expected){
    const note=page.locator('.kit-actions + [role=status][data-notice='+kind+']')
    assert.match(await note.innerText(),expected)
    const positions=[]
    for(const [width,height] of [[320,504],[320,568],[568,320],[390,844]]){
      await page.setViewportSize({width,height})
      await page.evaluate(settleStudioImages)
      const layout=await note.evaluate(el=>{
        const box=el.getBoundingClientRect(),save=el.previousElementSibling.getBoundingClientRect()
        const dock=document.querySelector('.aero-base').getBoundingClientRect()
        const text=el.querySelector('span').getBoundingClientRect()
        return {save:save.top,dock:dock.top,bottom:box.bottom,
          clear:parseFloat(getComputedStyle(el).fontSize)>=13&&!!el.querySelector('svg[aria-hidden]')&&
            save.bottom<=box.top&&box.bottom<=dock.top&&text.left>=0&&text.right<=innerWidth&&
            text.top>=box.top&&text.bottom<=box.bottom&&text.height<=2*parseFloat(getComputedStyle(el).lineHeight)+1}
      })
      assert.ok(layout.clear,kind+' notice at '+width+'×'+height+' '+JSON.stringify(layout))
      positions.push(layout)
    }
    return positions
  }
  async function verifyModel(kit){
    const name=kit.model?'Zoe':'Zak'
    await page.locator('.kit-preview canvas.kit-canvas[data-team="'+name+'"]').waitFor({state:'visible'})
    await page.waitForFunction(name=>window.teamDraw?.name===name,name)
    const {draw,hash}=await page.evaluate(async()=>({draw:window.teamDraw,hash:await window.profileHash}))
    const mesh=await readFile(resolve(root,'street/athletes/'+name.toLowerCase()+'-comic.bin'))
    assert.equal(mesh.toString('ascii',0,4),'RCB2')
    const vertices=mesh.subarray(16,16+14*mesh.readUInt32LE(4))
    assert.equal(hash,createHash('sha256').update(vertices).digest('hex'),'Wrong body on '+name)
    assert.ok(draw.packed)
    assert.equal(draw.count+draw.offset/4,mesh.readUInt32LE(8))
    assert.deepEqual(draw.outfit,[kit.top,kit.legs,kit.shoes,Number(teamModel(kit)===undefined)])
    assert.deepEqual(draw.features,[kit.hair,kit.face,kit.build,kit.accessory])
    const original=teamLook(kit.model,false)
    const rgb=hex=>Array.from(Buffer.from(hex.slice(1),'hex'))
    assert.deepEqual(draw.fabric,rgb(choices.fabric[kit.fabric]))
    assert.deepEqual(draw.accent,rgb(choices.accent[kit.accent]))
    assert.deepEqual(draw.skin,kit.skin===original.skin?[0,0,0]:rgb(choices.skin[kit.skin]))
    assert.deepEqual(draw.hair,kit.tint===original.tint?[0,0,0]:rgb(choices.tint[kit.tint]))
    return draw
  }
  async function checkDefault(account,name){
    const zoe=name==='Zoe'
    await pressed(zoe?'Frau':'Mann')
    await page.locator('.kit-preview canvas.kit-canvas[data-team="'+name+'"]').waitFor({state:'visible'})
    await pressed(zoe?'Pink':'Cyan')
    if(process.env.STREET_QA_STUDIO_FACE==='1'){
      // Check the visible framebuffer, not the catalogue or a fallback portrait.
      const draw=await verifyModel(teamLook(zoe?1:0,false))
      assert.equal(draw.offset,0)
      assert.equal(draw.style,0)
      assert.deepEqual(draw.accent,zoe?[254,68,163]:[0,220,255])
      assert.deepEqual(draw.skin,[0,0,0])
      assert.deepEqual(draw.hair,[0,0,0])
    }
    assert.equal(await deviceLook(account),null,'A default preview must not save a look')
  }
  await page.goto(origin+'/?classic=1')
  await switchSession(owner)
  const defaultRender=async(root,part)=>{
    const image=page.locator(root+' svg image')
    await image.waitFor({state:'visible'})
    const path='/street/athletes/zak-'+part+'.webp'
    assert.equal(await image.getAttribute('href'),path)
    await page.evaluate(async path=>{
      const asset=new Image()
      asset.src=path
      await asset.decode()
    },path)
  }
  await defaultRender('.st-plinth','body')
  await capture('profile')
  // A look restored without runnerArt must paint its real 3D thumbnail.
  // This is a read-only UI recovery path, even with multiple badges.
  const runnerKey='runnit:street:v1:'+JSON.stringify([owner.user.id,'runner'])
  const artKey='runnit:street:v1:'+JSON.stringify([owner.user.id,'runnerArt'])
  const before=await page.evaluate(([k,a])=>[localStorage.getItem(k),localStorage.getItem(a)],[runnerKey,artKey])
  try{
    const preview=page.locator('.st-plinth svg[data-view=body] image')
    const capri={...coachLooks.Zoe,top:8,legs:7}
    for(const kit of [capri, {...capri,fabric:2}, {...coachLooks.Zak,top:6,legs:4}]){
      // Neither an outdated material pass nor an unmarked body should
      // appear, even if the cached preferences match the requested kit.
      // Only the first look loses its full-size export. Verify that the
      // fallback still displays the correct outfit without changing storage.
      const fallback=kit===capri
      await page.evaluate(([k,art,kit,fallback])=>{
        if(fallback){
          const proto=HTMLCanvasElement.prototype,encode=proto.toDataURL
          window.restoreBodyEncoder=()=>{proto.toDataURL=encode}
          proto.toDataURL=function(...args){
            if(args[0]==='image/webp'&&this.width===352&&this.height===752){
              window.restoreBodyEncoder()
              window.bodyExportFailed=true
              throw new Error('Simulated full-size export failure')
            }
            return encode.apply(this,args)
          }
        }
        const old=document.querySelector('.st-plinth image')?.getAttribute('href')
        window.oldBody=old
        if(old?.startsWith('data:image/'))localStorage.setItem(art,JSON.stringify({look:kit,body:old,portrait:old,head:old,rig:kit.legs===7?'rcb2':undefined}))
        window.originalArt=localStorage.getItem(art)
        localStorage.setItem(k,JSON.stringify(kit))
        if(fallback)window.dispatchEvent(new Event('runnit:outfit'))
        else window.dispatchEvent(new StorageEvent('storage',{key:k,storageArea:localStorage}))
      },[runnerKey,artKey,kit,fallback])
      await page.waitForFunction(()=>{
        const src=document.querySelector('.st-plinth image')?.getAttribute('href')
        return src?.startsWith('data:image/')&&src!==window.oldBody
      },null,{timeout:15000})
      const {pixels,width,height}=await preview.evaluate(async el=>{
        const img=new Image()
        img.src=el.getAttribute('href')
        await img.decode()
        const ctx=document.createElement('canvas').getContext('2d')
        ctx.drawImage(img,0,0,100,140)
        const pixels=ctx.getImageData(0,0,100,140).data.filter((v,i)=>i%4===3&&v>100).length
        return {pixels,width:img.naturalWidth,height:img.naturalHeight}
      })
      assert.ok(pixels>900,'Expected the complete profile runner')
      if(fallback)assert.equal(await page.evaluate(()=>window.bodyExportFailed),true)
      assert.deepEqual([width,height],fallback?[176,376]:[352,752])
      assert.deepEqual(await deviceLook(),kit)
      console.log('Restored profile body',width,height,fallback?'fallback':'full')
      if(kit.legs===7 && kit.fabric===2){
        // Only fabric changed. Compare the same opaque thigh/knee pixels
        // below the jersey, ignoring small WebP quantisation differences.
        const blue=await preview.evaluate(async el=>{
          async function crop(src){
            const img=new Image()
            img.src=src
            await img.decode()
            const canvas=document.createElement('canvas')
            canvas.width=176
            canvas.height=60
            const ctx=canvas.getContext('2d')
            // Use the entire decoded body at the same logical scale for
            // both pixel densities. The canvas clips rows 220 through 279.
            ctx.drawImage(img,0,-220,176,376)
            return ctx.getImageData(0,0,176,60).data
          }
          const before=await crop(window.oldBody),after=await crop(el.getAttribute('href'))
          let changed=0
          for(let i=0;i<after.length;i+=4){
            if(before[i+3]>230 && after[i+3]>230 && after[i+2]>before[i+2]+45 && after[i+2]>after[i]+55)changed++
          }
          return changed
        })
        assert.ok(blue>20,'Missing blue Capri panel, changed pixels: '+blue)
        console.log('Capri fabric change, blue pixels:',blue)
      }
      assert.ok(await page.evaluate(k=>localStorage.getItem(k)===window.originalArt,artKey))
    }
    // A syntactically valid but truncated WebP can pass the URL and kit
    // checks. Reload the profile via a different account with no saved kit.
    const expected=await preview.getAttribute('href')
    const stored=await deviceLook()
    const broken='data:image/webp;base64,AAAA'
    const corrupt=JSON.stringify({look:stored,rig:'rcb2',materials:2,body:broken})
    const captureBody=async label=>{
      const cdp=await page.context().newCDPSession(page)
      try{
        const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality:87})
        await writeFile(resolve(output,'../profile-cache-'+label+'.webp'),Buffer.from(data,'base64'))
      }finally{await cdp.detach()}
    }
    await captureBody('original')
    // Restored custom looks have no matching saved image. Unrelated writes
    // must not discard the only usable frame or trigger another GPU capture.
    const stable=await preview.evaluate(async(el,otherId)=>{
      const src=el.getAttribute('href')
      const proto=HTMLCanvasElement.prototype,encode=proto.toDataURL
      let exports=0
      proto.toDataURL=function(...args){
        if(args[0]==='image/webp'&&this.width===352&&this.height===752)exports++
        return encode.apply(this,args)
      }
      try{
        const keys=['unrelated',...['runner','runnerArt'].map(field=>
          'runnit:street:v1:'+JSON.stringify([otherId,field]))]
        for(const key of keys){
          window.dispatchEvent(new StorageEvent('storage',{key,storageArea:localStorage}))
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
          if(!el.isConnected||el.getAttribute('href')!==src)return false
        }
        return exports===0
      }finally{proto.toDataURL=encode}
    },other.user.id)
    assert.ok(stable,'Unrelated storage change discarded or redrew a restored runner')
    await page.evaluate(([key,value])=>localStorage.setItem(key,value),[artKey,corrupt])
    await switchSession(other)
    await defaultRender('.st-plinth','body')
    assert.equal(await deviceLook(other),null)
    const otherArt='runnit:street:v1:'+JSON.stringify([other.user.id,'runnerArt'])
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),otherArt),null)
    // Simulate an SVG error lost before React can handle it. Decoding the
    // current private data URL must still restore the exact original body.
    await page.addInitScript(src=>{
      const skip=event=>{
        if(event.target instanceof SVGImageElement && event.target.getAttribute('href') === src){
          event.stopImmediatePropagation()
        }
      }
      window.addEventListener('error',skip,true)
    },broken)
    await switchSession(owner)
    await page.waitForFunction(src=>{
      const body=document.querySelector('.st-plinth svg[data-view=body] image')
      return body?.getAttribute('href')===src
    },expected,{timeout:15000})
    await page.evaluate(settleStudioImages)
    await captureBody('recovered')
    assert.deepEqual(await deviceLook(),stored)
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),artKey),corrupt)
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),otherArt),null)
  }finally{
    await page.evaluate(entries=>{
      for(const [key,value] of entries){
        if(value===null)localStorage.removeItem(key)
        else localStorage.setItem(key,value)
      }
      window.restoreBodyEncoder?.()
      delete window.restoreBodyEncoder
      delete window.bodyExportFailed
      delete window.oldBody
      delete window.originalArt
      window.dispatchEvent(new Event('runnit:outfit'))
    },[[runnerKey,before[0]],[artKey,before[1]]])
  }
  await defaultRender('.st-plinth','body')
  await page.locator('.st-options a[href="/settings"]').click()
  await page.locator('.run-prefs').waitFor()
  await pressed('Zoe')
  await capture('settings')
  await page.locator('.run-replay a[href="/intro"]').click()
  await page.locator('.run-film.shot-8').waitFor()
  await capture('intro-title')
  await button('Start your run').click()
  await page.locator('.sr-welcome h1').filter({hasText:'AeroPilot'}).waitFor()
  await page.locator('.sr-board-body[aria-busy=false]').waitFor()
  const tutorial=page.getByRole('dialog',{name:'Tutorial'})
  await tutorial.waitFor()
  await capture('tutorial')
  // Fail just the cosmetic write, leaving authentication and tour progress intact.
  const coachKey='runnit:street:v1:'+JSON.stringify([owner.user.id,'coach'])
  const restoreCoach=await page.evaluateHandle(key=>{
    const set=Storage.prototype.setItem
    Storage.prototype.setItem=function(name,value){
      if(this===localStorage&&name===key)throw new DOMException('Full','QuotaExceededError')
      return set.call(this,name,value)
    }
    return ()=>{Storage.prototype.setItem=set}
  },coachKey)
  const warning=tutorial.getByText('Coach nur hier aktiv. Wahl nicht gespeichert.',{exact:true})
  try {
    await button('Zak').click()
    await warning.waitFor()
    await page.evaluate(()=>{
      window.dispatchEvent(new Event('runnit:coach'))
      window.dispatchEvent(new StorageEvent('storage',{key:'unrelated'}))
      return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
    })
    await pressed('Zak')
    assert.equal(await tutorial.locator('.run-guide').getAttribute('aria-label'),'Zak')
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),coachKey),null)
  } finally {
    await restoreCoach.evaluate(restore=>restore())
    await restoreCoach.dispose()
  }
  await button('Zoe').click()
  await warning.waitFor({state:'hidden'})
  await pressed('Zoe')
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),coachKey),'Zoe')
  await tutorial.getByRole('button',{name:'Tutorial überspringen'}).click()
  await tutorial.waitFor({state:'hidden'})
  await defaultRender('.sr-portrait','portrait')
  await page.locator('.sr-portrait').click()
  await openCreator()
  await checkDefault(owner,'Zak')
  await capture('creator')
  await button('Frau').click()
  await checkDefault(owner,'Zoe')
  await capture('creator-second')
  // An outfit saved before the new rig must still open on that rig.
  await button('Meine Looks').click()
  await button('Zoe im Hoodie anprobieren').click()
  await page.locator('.kit-preview canvas.kit-canvas[data-team=Zoe]').waitFor({state:'visible'})
  await button('Oberteil').click()
  await pressed('Street Hoodie')
  await checkShirtRail()
  if(process.env.STREET_QA_STUDIO_FACE==='1'){
    await page.evaluate(settleStudioImages)
    await verifyModel(coachLooks.Zoe)
  }
  assert.equal(await deviceLook(),null)
  if(process.env.STREET_QA_STUDIO_TURN==='1'){
    // Review both idle rigs with the narrow shorts fit on the second model.
    // Restore the preset before testing the private backup.
    await page.emulateMedia({reducedMotion:'no-preference'})
    await button('Körper').click()
    for(const [label,prefix] of [['Mann','first'],['Frau','second']]){
      await button(label).click()
      await page.locator('canvas.kit-canvas:visible').waitFor()
      if(label==='Frau'){
        await button('Schlank').click()
        await button('Hose').click()
        await pressed('Race Split')
        await button('Körper').click()
      }
      const model=page.locator('canvas.kit-canvas:visible')
      await model.press('Home')
      for(let step=0;step<6;step++){
        if(step)await model.press('ArrowRight')
        if(step===2 || step===4)continue
        await page.evaluate(settleStudioImages)
        // The studio eases over a maximum of 50 ms per frame, even on a
        // software rasterizer. Allow at least 15 frames and 700 ms of motion.
        await page.evaluate(()=>new Promise(resolve=>{
          const start=performance.now()
          let frames=0
          const next=t=>++frames>=15&&t-start>=700?resolve():requestAnimationFrame(next)
          requestAnimationFrame(next)
        }))
        await page.screenshot({path:resolve(output,prefix+'-idle-'+step+'.png'),timeout:20000})
      }
    }
    await button('Athletisch').click()
    await button('Oberteil').click()
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.locator('canvas.kit-canvas:visible').press('Home')
    await page.evaluate(settleStudioImages)
  }
  // The actual save still writes the look twice. Only the optional image
  // exports may be reused, and only in this same mounted studio.
  await page.evaluate(([look,art])=>{
    const encode=HTMLCanvasElement.prototype.toDataURL,store=Storage.prototype.setItem
    const saved=window.studioSaves={looks:0,sets:0,sizes:[]}
    HTMLCanvasElement.prototype.toDataURL=function(...args){
      const size=this.width+'x'+this.height
      if(args[0]==='image/webp'&&['352x752','176x376','160x160','144x144'].includes(size))saved.sizes.push(size)
      return encode.apply(this,args)
    }
    Storage.prototype.setItem=function(key,value){
      const result=store.call(this,key,value)
      if(this===localStorage){
        if(key===look)saved.looks++
        if(key===art)saved.sets++
      }
      return result
    }
  },[runnerKey,artKey])
  for(const looks of [1,2]){
    await button('Look speichern').click()
    const counts=await page.evaluate(()=>window.studioSaves)
    assert.deepEqual(counts,{looks,sets:1,sizes:['352x752','160x160','144x144']})
    console.log('Creator saves',looks,'image exports',counts.sizes.length)
  }
  await page.reload()
  await page.locator('canvas.kit-canvas:visible').waitFor()
  await pressed('Frau')
  assert.equal(writes,0,'Local save must not back up automatically')
  assert.deepEqual(errors,[])
  const look=await deviceLook()
  assert.deepEqual(look,coachLooks.Zoe)
  assert.equal(look.model,1)
  assert.ok(Object.values(look).every(Number.isInteger))
  await openBackup()
  expectedPatch={[field]:look}
  const save=button('Look sichern')
  try {
    await save.press('Enter')
    await backup.getByRole('status').filter({hasText:'Look wird gesichert'}).waitFor()
    assert.ok(await save.evaluate(el=>el===document.activeElement),'Save keeps keyboard focus during the request')
    for(const action of ['Look sichern','Vorschau laden','Sicherung löschen'])assert.ok(await button(action).isDisabled())
    assert.ok(await button('Sicherung schließen').isEnabled())
    await page.keyboard.press('Enter')
    assert.equal(await backup.getByRole('status').textContent(),'Look wird gesichert …')
  } finally { saveResponse.resolve() }
  await backup.getByText('Privat im Konto gesichert.',{exact:true}).waitFor()
  assert.ok(await save.isEnabled())
  assert.ok(await save.evaluate(el=>el===document.activeElement),'Readback leaves focus on Save')
  assert.equal(writes,1)
  assert.equal(readback,true)
  assert.deepEqual(owner.user.user_metadata,{...original,[field]:look})
  await capture('outfit-backup')
  await button('Sicherung schließen').click()
  await page.getByRole('link',{name:'Zurück zum Profil'}).click()
  await page.locator('.st-options a[href="/settings"]').click()
  await button('Zak').click()
  await pressed('Zak')
  await switchSession(other)
  await page.locator('.st-sound').filter({hasText:'Zoe'}).waitFor()
  await openCreator()
  await checkDefault(other,'Zak')
  await openBackup()
  await button('Vorschau laden').click()
  await backup.getByText('Noch kein Look im Konto.',{exact:true}).waitFor()
  await button('Sicherung schließen').click()
  await pressed('Mann')
  assert.deepEqual(other.user.user_metadata,{display_name:'SecondRunner'})
  await switchSession(owner)
  await page.locator('.st-sound').filter({hasText:'Zak'}).waitFor()
  await openCreator()
  await pressed('Frau')
  await button('Mann').click()
  await button('Look speichern').click()
  assert.equal((await deviceLook()).model,0)
  await openBackup()
  await button('Vorschau laden').click()
  await backup.waitFor({state:'hidden'})
  await pressed('Frau')
  assert.equal((await deviceLook()).model,0,'Preview must not overwrite the saved device look')
  const previewPositions=await checkSaveNotice('preview',/Vorschau aus dem Konto/)
  const restoreStorage=await page.evaluateHandle(key=>{
    const set=Storage.prototype.setItem
    Storage.prototype.setItem=function(name,value){
      if(this===localStorage&&name===key)throw new DOMException('Full','QuotaExceededError')
      return set.call(this,name,value)
    }
    return ()=>{Storage.prototype.setItem=set}
  },runnerKey)
  try{
    await button('Look speichern').click()
    assert.deepEqual(await checkSaveNotice('error',/Nicht gespeichert/),previewPositions)
    assert.equal((await deviceLook()).model,0,'Failed save replaced the stored runner')
  }finally{
    await restoreStorage.evaluate(restore=>restore())
    await restoreStorage.dispose()
  }
  await button('Look speichern').click()
  assert.deepEqual(await checkSaveNotice('saved',/Auf diesem Gerät gespeichert/),previewPositions)
  assert.deepEqual(await deviceLook(),look)
  await openBackup()
  page.once('dialog',dialog=>dialog.dismiss())
  await button('Sicherung löschen').click()
  assert.equal(writes,1)
  assert.deepEqual(errors,[])
  expectedPatch={[field]:null}
  page.once('dialog',dialog=>dialog.accept())
  await button('Sicherung löschen').click()
  await backup.getByText('Sicherung entfernt.',{exact:true}).waitFor()
  assert.equal(writes,2)
  assert.deepEqual(owner.user.user_metadata,original)
  await button('Vorschau laden').click()
  await backup.getByText('Noch kein Look im Konto.',{exact:true}).waitFor()
  await button('Sicherung schließen').click()
  assert.deepEqual(await deviceLook(),look)
  if(process.env.STREET_QA_STUDIO_FACE==='1'){
    // Synthetic accounts only. Save the final team look locally to check reload.
    const saveFrame=async name=>{
      await page.evaluate(settleStudioImages)
      await page.screenshot({path:resolve(output,name+'.png'),animations:'disabled',timeout:20000})
    }
    const category=name=>page.locator('.kit-options').getByRole('button',{name,exact:true})
    // Lose two consecutive catalogue transfers on the same rail. The rail must recover without
    // substituting a generic portrait, a second WebGL context or a page reload.
    await page.evaluate(()=>{
      const proto=WebGL2RenderingContext.prototype
      const wait=proto.clientWaitSync
      window.droppedFaceTiles=0
      proto.clientWaitSync=function(...args){
        if(this.canvas.matches('.kit-canvas')&&document.querySelector('.kit-samples[data-section="face"]')){
          window.droppedFaceTiles++
          if(window.droppedFaceTiles===2)proto.clientWaitSync=wait
          return this.WAIT_FAILED
        }
        return wait.apply(this,args)
      }
    })
    const inspectionYaw=-.16
    for(const [label,prefix] of [['Mann','first'],['Frau','second']]){
      await button(label).click()
      await page.locator('canvas.kit-canvas:visible').waitFor()
      await category('Gesicht').click()
      const selected=creatorModel({look},choices.model.indexOf(label))
      const faceIds=creatorOptions(selected.model,'face')
      const faces=page.locator('.kit-samples[data-section="face"] button')
      assert.deepEqual(await faces.evaluateAll(nodes=>nodes.map(el=>el.getAttribute('aria-label'))),
        faceIds.map(id=>choices.face[id]))
      const optics=button('Brille in der Vorschau')
      if(await optics.getAttribute('aria-pressed')==='true')await optics.click()
      // A decoded document can still contain only the numbered placeholders.
      // Check every visible face, without requiring offscreen captures.
      const allFaces=()=>page.waitForFunction(()=>{
        const rail=document.querySelector('.kit-samples[data-section="face"]')
        const tiles=[...rail.children].filter(el=>el.offsetTop<rail.scrollTop+rail.clientHeight&&
          el.offsetTop+el.offsetHeight>rail.scrollTop)
        return tiles.length>=3&&tiles.every(el=>{
          const img=el.querySelector('img')
          return img?.complete&&img.naturalWidth>0
        })
      },null,{polling:100,timeout:15000})
      await allFaces()
      await saveFrame(prefix+'-face')
      const spin=page.locator('.kit-spin')
      assert.ok(await spin.evaluate(el=>{
        const r=el.getBoundingClientRect()
        const style=getComputedStyle(el)
        return style.backgroundColor==='rgb(3, 25, 50)' && style.color==='rgb(255, 255, 255)' &&
          r.width>=44 && r.height>=44 && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }),'Rotation control needs a dark base even on white sleeves')
      await page.setViewportSize({width:320,height:568})
      await saveFrame(prefix+'-cut-compact')
      const visible=await optics.evaluate(button=>{
        const rect=button.getBoundingClientRect()
        const x=rect.left+rect.width/2,y=rect.top+rect.height/2
        return rect.height>=43 && rect.width>=43 && rect.left>=0 && rect.right<=innerWidth &&
          button.contains(document.elementFromPoint(x,y))
      })
      assert.ok(visible,'The glasses toggle needs an unobstructed compact tap target')
      await page.setViewportSize({width:390,height:844})
      await page.evaluate(settleStudioImages)
      const start=await faces.evaluateAll(nodes=>nodes.findIndex(n=>n.getAttribute('aria-pressed')==='true'))
      assert.notEqual(start,-1)
      assert.equal((await verifyModel(selected)).features[1],faceIds[start])
      const model=page.locator('canvas.kit-canvas:visible')
      await model.press('ArrowRight')
      await saveFrame(prefix+'-three-quarter')
      await model.press('Home')
      await optics.click()
      await allFaces()
      await saveFrame(prefix+'-visor')
      await optics.click()
      for(const [slot,face] of faceIds.entries()){
        if(slot===start)continue
        await faces.nth(slot).click()
        await saveFrame(prefix+'-cut-'+face)
        await verifyModel({...selected,face})
      }
      await faces.nth(start).click()
    }
    assert.equal(await page.evaluate(()=>window.droppedFaceTiles),2)
    await category('Haare').click()
    const hair=page.locator('.kit-samples[data-section="hair"] button')
    assert.deepEqual(await hair.evaluateAll(nodes=>nodes.map(el=>el.getAttribute('aria-label'))),
      creatorOptions(1,'hair').map(id=>choices.hair[id]))
    const savedHair=await hair.evaluateAll(nodes=>nodes.findIndex(n=>n.getAttribute('aria-pressed')==='true'))
    assert.notEqual(savedHair,-1)
    await page.setViewportSize({width:320,height:568})
    await button('Top Knot').click()
    await saveFrame('second-cut-knot')
    const checkAngle=async expected=>{
      await page.evaluate(settleStudioImages)
      const actual=await page.evaluate(()=>window.portraitYaw)
      assert.ok(Math.abs(expected-actual)<.002,'Unexpected portrait angle '+actual+' for '+expected)
    }
    await checkAngle(-1.26)
    const canvas=page.locator('canvas.kit-canvas:visible')
    await canvas.press('ArrowRight')
    await checkAngle(-1.26+Math.PI/4)
    await button('Wave Bob').click()
    await checkAngle(-1.26+Math.PI/4)
    await canvas.press('Home')
    await checkAngle(-.67)
    await saveFrame('second-cut-bob')
    await button('High Braids').click()
    await checkAngle(-.93)
    await saveFrame('second-cut-braids')
    await hair.nth(savedHair).click()
    await category('Gesicht').click()
    await checkAngle(inspectionYaw)
    await page.setViewportSize({width:390,height:844})
    await button('Hautton').click()
    await page.locator('.kit-samples[data-section="skin"] button').last().click()
    await saveFrame('deep-skin')
    await category('Farben').click()
    await button('Stofffarbe').click()
    await page.locator('.kit-samples[data-section="fabric"] button').nth(1).click()
    await category('Körper').click()
    await saveFrame('light-fabric')
    // Both full looks are optional previews. They must preserve the
    // saved owner, the three local slots and the remote outfit.
    const locker=()=>page.evaluate(ids=>ids.flatMap(id=>
      ['coach','runner','runnerArt','locker-1','locker-2','locker-3'].map(key=>{
        const raw=localStorage.getItem('runnit:street:v1:'+JSON.stringify([id,key]))
        return key.startsWith('locker-')&&raw===''?null:raw
      })),
      [owner.user.id,other.user.id,null])
    await button('Meine Looks').click()
    await button('Look 1 ablegen').click()
    await button('Look 1 anprobieren').waitFor()
    await button('Looks schließen').click()
    const before=await locker()
    await button('Meine Looks').click()
    await button('Athleten in 3D').click()
    const gallery=page.getByRole('dialog',{name:'Athleten in 3D'})
    const toggle=label=>gallery.getByRole('button',{name:label,exact:true}).click()
    for(const name of ['Zak','Zoe']){
      if(name==='Zoe')await toggle(name)
      const canvas=gallery.locator('.athlete-scene canvas[aria-label^="'+name+' "]')
      await canvas.waitFor({state:'visible'})
      await saveFrame('coach-'+name+'-athlete')
      await page.waitForFunction(id=>window.athleteDraw?.model===id,name==='Zak'?'0':'1')
      const complete=await page.evaluate(()=>window.athleteDraw)
      const mesh=await readFile(resolve(root,'street/athletes/'+name.toLowerCase()+'-comic.bin'))
      assert.equal(complete.count,mesh.readUInt32LE(8))
      assert.equal(complete.style,0)
      assert.ok(complete.count>100000&&complete.offset===0)
      await canvas.press('ArrowRight')
      await toggle('Porträt')
      await saveFrame('coach-'+name+'-comic')
      await toggle('Visier')
      await page.waitForFunction(()=>window.athleteDraw.offset>0)
      for(const [label,style] of [['Sprint',1],['Alpine',2],['Original',0]]){
        await toggle(label)
        await page.waitForFunction(id=>window.athleteDraw.style===id&&window.athleteDraw.offset===0,style)
        assert.equal(await gallery.getByRole('button',{name:label,exact:true}).getAttribute('aria-pressed'),'true')
        // The workflow collects *-visor.png in browser review. Keep these
        // four extra captures out of the studio archive with the GLBs.
        if(style)await saveFrame('gallery-'+name+'-'+label.toLowerCase()+'-visor')
      }
      await toggle('Visier')
      await page.waitForFunction(()=>window.athleteDraw.offset>0)
      const bare=await page.evaluate(()=>window.athleteDraw)
      assert.equal(bare.offset,4*mesh.readUInt32LE(12))
      assert.equal(bare.count+bare.offset/4,complete.count)
      await saveFrame('coach-'+name+'-portrait')
      if(name==='Zak'){
        assert.equal(await page.evaluate(()=>window.studyBlink.moved),false)
        await page.emulateMedia({reducedMotion:'no-preference'})
        await page.waitForFunction(()=>window.studyBlink.moved&&window.studyBlink.open,null,{timeout:16000})
        await page.emulateMedia({reducedMotion:'reduce'})
      }
      assert.equal(await page.evaluate(()=>window.studyBlink.whileReduced),false)
      await canvas.press('Home')
      await toggle('Visier')
      await toggle('Ganzer Körper')
      await page.waitForFunction(()=>window.athleteDraw.offset===0)
    }
    for(const [width,height] of [[320,504],[568,320],[390,844]]){
      await page.setViewportSize({width,height})
      await saveFrame('coach-athlete-'+width)
      const visible=await gallery.evaluate(el=>[...el.querySelectorAll('button,canvas')].every(node=>{
        const r=node.getBoundingClientRect()
        return r.width>=43&&r.height>=43&&node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }))
      assert.ok(visible,'Athlete controls at '+width)
    }
    await gallery.locator('canvas').evaluate(el=>el.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
    await toggle('Erneut laden')
    await gallery.locator('canvas').waitFor({state:'visible'})
    const restored=await gallery.locator('canvas').evaluateHandle(el=>el.getContext('webgl2'))
    try{
      assert.ok(await restored.evaluate(gl=>gl.canvas.isConnected&&!gl.isContextLost()))
      await toggle('Zurück zu Meine Looks')
      await page.waitForFunction(gl=>!gl.canvas.isConnected&&gl.isContextLost(),restored,{timeout:5000})
    }finally{
      await restored.dispose()
    }
    await button('Looks schließen').click()
    assert.deepEqual(await locker(),before)
    for(const [name,label] of [['Zak','Mann'],['Zoe','Frau']]){
      await button('Meine Looks').click()
      const closet=page.getByRole('dialog',{name:'Meine Looks'})
      await closet.waitFor()
      if(name==='Zak'){
        for(const [width,height] of [[320,504],[568,320],[390,844]]){
          await page.setViewportSize({width,height})
          await saveFrame('coach-locker-'+width)
          const fits=await closet.evaluate(el=>el.scrollHeight===el.clientHeight&&el.scrollWidth===el.clientWidth&&[...el.querySelectorAll('button')].every(node=>{
            const r=node.getBoundingClientRect()
            return r.width>=43&&r.height>=43&&node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
          }))
          assert.ok(fits,'Coach previews need a usable target at '+width)
          const aligned=await closet.evaluate(el=>{
            const slots=[...el.querySelectorAll('.kit-slot')]
            const edge=(node,selector)=>node.querySelector(selector).getBoundingClientRect().bottom
            const remove=el.querySelector('.kit-remove').getBoundingClientRect()
            const first=slots[0].getBoundingClientRect()
            return slots.length===3&&remove.top>=first.bottom-1&&remove.left>=first.left&&remove.right<=first.right&&
              ['.kit-stage','.kit-stripes'].every(part=>slots.every(slot=>Math.abs(edge(slot,part)-edge(slots[0],part))<1))
          })
          assert.ok(aligned,'Locker stages or remove control misaligned at '+width)
        }
      }
      await button(name+' im Hoodie anprobieren').click()
      await closet.waitFor({state:'hidden'})
      await pressed(label)
      assert.equal(await page.locator('.kit-actions + [data-notice=preview] span').innerText(),name+' · Vorschau')
      await canvas.waitFor()
      // Open the same stance as the coach card. The normal body and
      // saved thumbnail stay one tap away, without changing the account.
      await pressed('Begrüßungspose')
      await checkAngle(.61)
      await button('Begrüßungspose').click()
      await checkAngle(-.55)
      // All three builds share the live outfit and scale. Count the visible
      // silhouette so blank images or three copies cannot pass as previews.
      const builds=page.locator('.kit-samples[data-section="build"] button')
      const readyBuilds=()=>page.waitForFunction(()=>{
        const tiles=document.querySelectorAll('.kit-samples[data-section="build"] button img[src^="data:image/"]')
        return tiles.length===3&&[...tiles].every(img=>img.complete&&img.naturalWidth===112&&img.naturalHeight===140)
      })
      await readyBuilds()
      const areas=await builds.locator('img').evaluateAll(images=>{
        const canvas=document.createElement('canvas')
        canvas.width=112
        canvas.height=140
        const ctx=canvas.getContext('2d',{willReadFrequently:true})
        return images.map(img=>{
          ctx.clearRect(0,0,112,140)
          ctx.drawImage(img,0,0)
          const pixels=ctx.getImageData(0,0,112,140).data
          let solid=0
          for(let i=3;i<pixels.length;i+=4)if(pixels[i]>200)solid++
          return solid
        })
      })
      assert.ok(areas[0]>112*140*.1&&areas[0]<areas[1]&&areas[1]<areas[2],name+' build silhouettes '+areas)
      for(const build of choices.build.keys())await builds.nth(build).click({trial:true})
      await checkAngle(-.55)
      await saveFrame('coach-'+name+'-body')
      assert.equal((await verifyModel(coachLooks[name])).welcome,0)
      assert.deepEqual(await locker(),before)
      const slot=async n=>{
        await button('Meine Looks').click()
        await button('Look '+n+' ablegen').click()
        await button('Look '+n+' anprobieren').waitFor()
        await button('Looks schließen').click()
        await closet.waitFor({state:'hidden'})
      }
      await slot(2)
      await button('Begrüßungspose').click()
      await pressed('Begrüßungspose')
      await saveFrame('coach-'+name+'-pose')
      assert.equal((await verifyModel(coachLooks[name])).welcome,1)
      await checkAngle(.61)
      await canvas.press('ArrowLeft')
      await checkAngle(.61-Math.PI/4)
      if(name==='Zak'){
        await canvas.evaluate(el=>{
          window.restoreStudio=el.getContext('webgl2').getExtension('WEBGL_lose_context')
          window.portraitYaw=null
          window.restoreStudio.loseContext()
        })
        await interruptedPreview()
        await page.evaluate(()=>window.restoreStudio.restoreContext())
        await canvas.waitFor()
        assert.equal(await page.locator('.kit-render-status').count(),0)
        await page.waitForFunction(()=>window.portraitYaw!=null)
        await pressed('Begrüßungspose')
        await checkAngle(.61-Math.PI/4)
        await readyBuilds()
      }
      await page.setViewportSize({width:320,height:568})
      await saveFrame('coach-'+name+'-turn')
      // A wide, low viewport used to clip the crown at quarter turn.
      await page.setViewportSize({width:568,height:320})
      await canvas.press('Home')
      await canvas.press('ArrowRight')
      await canvas.press('ArrowRight')
      await checkAngle(.61+Math.PI/2)
      await saveFrame('coach-'+name+'-wide')
      await page.setViewportSize({width:320,height:568})
      await canvas.press('Home')
      await saveFrame('coach-'+name+'-compact')
      await checkAngle(.61)
      // A saved thumbnail is the normal body even during the hand pose.
      await slot(3)
      const [standing,posing]=(await locker()).slice(4,6)
      assert.ok(JSON.parse(standing).art?.startsWith('data:image/'))
      assert.equal(standing,posing,'The preview pose must never replace saved body art')
      await checkAngle(.61)
      await page.setViewportSize({width:390,height:844})
      await button('Meine Looks').click()
      for(const n of [2,3]){
        await button('Look '+n+' entfernen').click()
        await button('Ja').click()
      }
      await button('Looks schließen').click()
      await closet.waitFor({state:'hidden'})
      // Real edits clear the coach preview notice, so retain it for the frames above.
      for(const build of [0,2,1]){
        await builds.nth(build).click()
        await pressed(choices.build[build])
        await page.waitForFunction(index=>window.teamDraw?.features[2]===index,build)
      }
      // Preserve the coach undo entry for the later outfit and recovery tests.
      for(let i=0;i<3;i++)await button('Änderung rückgängig machen').click()
      await category('Oberteil').click()
      await pressed('Street Hoodie')
      // Inspect the editable shoulders in the live studio, independent
      // of the fixed gallery model. Keep the existing look and undo stack.
      await button('Singlet').click()
      await pressed('Singlet')
      await saveFrame('coach-'+name+'-singlet')
      await button('Nahaufnahme').click()
      await saveFrame('coach-'+name+'-shoulders')
      await button('Änderung rückgängig machen').click()
      await pressed('Street Hoodie')
      await saveFrame('coach-'+name+'-top')
      await category('Gesicht').click()
      await saveFrame('coach-'+name+'-eyes')
      await button('Brille in der Vorschau').click()
      await page.locator('canvas.kit-canvas:visible').press('ArrowRight')
      await saveFrame('coach-'+name+'-face')
      await button('Änderung rückgängig machen').click()
      await category('Körper').click()
      assert.deepEqual(await locker(),before)
    }
    assert.deepEqual(await deviceLook(),look)
    assert.equal(writes,2)

    // Re-saving this exact look during a transient decode failure must
    // keep all three existing images. The other model still loads fully.
    const art=JSON.parse(before[2])
    assert.deepEqual(art.look,look)
    for(const key of ['body','portrait','head'])assert.ok(/^data:image\/(webp|png);base64,./.test(art[key]))
    assert.equal(art.rig,'rcb2')
    corruptZoe=true
    await page.reload()
    await interruptedPreview()
    await pressed('Frau')
    await category('Gesicht').click()
    await saveFrame('owner-cut-fallback')
    assert.ok(brokenRequests>0)
    assert.equal(await page.evaluate(()=>window.teamDraw),undefined)
    await button('Look speichern').click()
    await page.getByText('Auf diesem Gerät gespeichert.',{exact:true}).waitFor()
    assert.ok(isDeepStrictEqual(await locker(),before),'Fallback save changed the existing look, art or locker')
    await button('Mann').click()
    await verifyModel(creatorModel({look},0))
    const misses=brokenRequests
    await button('Änderung rückgängig machen').click()
    await pressed('Frau')
    await interruptedPreview()
    assert.ok(brokenRequests>misses,'Undo must request the correct body again')
    corruptZoe=false
    await button('3D erneut laden').click()
    await canvas.waitFor()
    await checkAngle(inspectionYaw)
    await saveFrame('owner-cut-restored')
    await verifyModel(look)
    assert.ok(isDeepStrictEqual(await locker(),before),'Recovery changed stored images or selections')
    // Exercise the new full-body path only after the owner's recovery test.
    // Try-on, palette edits and rotation are ephemeral until an explicit save.
    assert.equal(before[4],null)
    const rgb=hex=>Array.from(Buffer.from(hex.slice(1),'hex'))
    const originalColor=[0,0,0]
    let baseline=before
    // Keep the original gallery path alongside the two alternative visors.
    await button('Meine Looks').click()
    await button('Athleten in 3D').click()
    await toggle('Original')
    await toggle('Team-Look anprobieren')
    await gallery.waitFor({state:'hidden'})
    await page.locator('.kit-preview canvas.kit-canvas[data-team="Zak"]').waitFor({state:'visible'})
    await page.waitForFunction(()=>window.teamDraw?.style===0&&window.teamDraw.offset===0)
    assert.ok(isDeepStrictEqual(await locker(),baseline),'Original preview modified storage')
    // Both shortcuts must select the gallery's original kit, including the
    // visor. Undo twice to leave the gallery selection and history intact.
    const checkOriginal=async name=>{
      await page.locator('.kit-preview canvas.kit-canvas[data-team="'+name+'"]').waitFor({state:'visible'})
      await page.waitForFunction(name=>window.teamDraw?.name===name&&window.teamDraw.style===0&&window.teamDraw.offset===0,name)
      await pressed(name==='Zak'?'Mann':'Frau')
      await pressed(name==='Zak'?'Cyan':'Pink')
      assert.ok(isDeepStrictEqual(await locker(),baseline),'Team shortcut or undo modified storage')
    }
    for(const name of ['Zoe','Zak']){
      await button('Meine Looks').click()
      await button(name+' Team-Look anprobieren').click()
      await checkOriginal(name)
      assert.equal(await page.locator('.kit-actions + [data-notice=preview] span').innerText(),'Team-Look · Vorschau')
    }
    for(const name of ['Zoe','Zak']){
      await button('Änderung rückgängig machen').click()
      await checkOriginal(name)
    }
    for(const [model,name] of ['Zak','Zoe'].entries()){
      const style=model+1,accessory=model+6
      await button('Meine Looks').click()
      await button('Athleten in 3D').click()
      if(model)await toggle(name)
      await gallery.locator('.athlete-scene canvas[aria-label^="'+name+' "]').waitFor({state:'visible'})
      await toggle(model?'Alpine':'Sprint')
      await page.waitForFunction(style=>window.athleteDraw?.style===style&&window.athleteDraw.offset===0,style)
      await toggle('Team-Look anprobieren')
      await gallery.waitFor({state:'hidden'})
      const team=page.locator('.kit-preview canvas.kit-canvas[data-team="'+name+'"]')
      await team.waitFor({state:'visible'})
      await page.waitForFunction(([name,style])=>window.teamDraw?.name===name&&window.teamDraw.style===style,[name,style])
      const start=await page.evaluate(()=>window.teamDraw)
      const mesh=await readFile(resolve(root,'street/athletes/'+name.toLowerCase()+'-comic.bin'))
      assert.equal(start.count,mesh.readUInt32LE(8))
      assert.equal(start.offset,0)
      assert.equal(start.style,style)
      assert.deepEqual(start.accent,model?[254,68,163]:[0,220,255])
      assert.deepEqual(start.skin,originalColor)
      assert.deepEqual(start.hair,originalColor)
      await pressed(model?'Frau':'Mann')
      await pressed(model?'Pink':'Cyan')
      assert.ok(isDeepStrictEqual(await locker(),baseline),'Team preview modified storage')
      // Route these two full-body captures to browser review, outside the GLB archive.
      await saveFrame('team-'+name+'-face')
      if(!model){
        await team.evaluate(el=>{
          window.lostTeamCanvas=el
          el.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()
        })
        await interruptedPreview()
        await button('3D erneut laden').click()
        await team.waitFor({state:'visible'})
        assert.equal(await page.locator('.kit-render-status').count(),0)
        assert.ok(await team.evaluate(el=>el!==window.lostTeamCanvas))
      }
      await team.press('ArrowRight')
      await page.waitForFunction(yaw=>Math.abs(window.teamDraw.yaw-yaw)>.2,start.yaw)
      assert.equal(await page.evaluate(()=>window.teamDraw.style),style)
      await team.press('Home')
      await page.locator('.kit-samples[data-section="accent"]').getByRole('button',{name:'Orange',exact:true}).click()
      await page.waitForFunction(()=>window.teamDraw.accent?.join()==='255,136,74')
      await pressed('Orange')
      await button('Änderung rückgängig machen').click()
      await page.waitForFunction(rgb=>window.teamDraw.accent?.join()===rgb,start.accent.join())
      await pressed(model?'Pink':'Cyan')
      assert.ok(isDeepStrictEqual(await locker(),baseline),'Accent edit or undo modified storage')
      const skin=model?1:4,tint=model?4:3
      const skinRGB=rgb(choices.skin[skin]),hairRGB=rgb(choices.tint[tint])
      await team.evaluate(el=>{window.colorTeamCanvas=el})
      const checkPalette=async (skin,hair,yaw,expectedStyle=style)=>{
        await page.evaluate(settleStudioImages)
        const draw=await team.evaluate(el=>el===window.colorTeamCanvas?window.teamDraw:null)
        assert.equal(draw?.name,name,'Changing a color replaced the team canvas')
        assert.ok(Math.abs(draw.yaw-yaw)<.002,'Changing a color reset the team camera')
        assert.equal(draw.style,expectedStyle)
        assert.deepEqual(draw.skin,skin)
        assert.deepEqual(draw.hair,hair)
        assert.deepEqual(draw.accent,start.accent)
      }
      await category('Gesicht').click()
      await button('Hautton').click()
      await team.press('ArrowRight')
      await checkAngle(inspectionYaw+Math.PI/4)
      await button(model?'Goldbraun':'Dunkelbraun').click()
      await pressed(model?'Goldbraun':'Dunkelbraun')
      await checkPalette(skinRGB,originalColor,inspectionYaw+Math.PI/4)
      assert.equal(await page.evaluate(()=>window.teamDraw.offset),4*mesh.readUInt32LE(12))
      await button('Brille in der Vorschau').click()
      await checkPalette(skinRGB,originalColor,inspectionYaw+Math.PI/4)
      assert.equal(await page.evaluate(()=>window.teamDraw.offset),0)
      await category('Haare').click()
      await button('Haarfarbe').click()
      const turned=(model?-.93:-.67)+Math.PI/4
      await team.press('ArrowRight')
      await checkAngle(turned)
      await button(model?'Petrol':'Silber').click()
      await pressed(model?'Petrol':'Silber')
      await checkPalette(skinRGB,hairRGB,turned)
      assert.equal(await page.evaluate(()=>window.teamDraw.offset),0)
      await saveFrame('team-'+name+'-color')
      if(!model){
        await button('Änderung rückgängig machen').click()
        await checkPalette(skinRGB,originalColor,turned)
        await button('Änderung rückgängig machen').click()
        await checkPalette(originalColor,originalColor,turned)
      }
      assert.ok(isDeepStrictEqual(await locker(),baseline),'Team colors modified storage before save')
      await button('Meine Looks').click()
      await button('Look 2 ablegen').click()
      const slot=button('Look 2 anprobieren').locator('.kit-stage img')
      await slot.waitFor({state:'visible'})
      const entry=JSON.parse((await locker())[4])
      assert.equal(Object.keys(entry.look).length,12)
      assert.ok(Object.values(entry.look).every(Number.isInteger))
      for(const [field,value] of Object.entries({model,skin:model?skin:2,tint:model?tint:0,
        top:2,legs:3,shoes:0,accessory,accent:model?3:1}))assert.equal(entry.look[field],value)
      assert.ok(entry.art?.startsWith('data:image/'))
      assert.ok(await slot.evaluate(async(img,src)=>{
        await img.decode()
        return img.src===src&&img.naturalWidth===176&&img.naturalHeight===376
      },entry.art),'Unexpected team slot thumbnail')
      await button('Look 2 entfernen').click()
      await button('Ja').click()
      await button('Looks schließen').click()
      assert.ok(isDeepStrictEqual(await locker(),baseline),'Team slot affected other preferences')
      await button('Look speichern').click()
      await page.getByText('Auf diesem Gerät gespeichert.',{exact:true}).waitFor()
      const saved=await locker()
      const images=JSON.parse(saved[2])
      assert.deepEqual(JSON.parse(saved[1]),entry.look)
      assert.deepEqual(images.look,entry.look)
      assert.equal(images.rig,'rcb2')
      // A 2x body and its 1x locker slot must show the same runner. Compare
      // at a common scale, allowing for the two different WebP encodings.
      assert.ok(await page.evaluate(async sources=>{
        const [full,slot]=await Promise.all(sources.map(async src=>{
          const image=new Image()
          image.src=src
          await image.decode()
          const target=document.createElement('canvas')
          target.width=176
          target.height=376
          const ctx=target.getContext('2d')
          ctx.drawImage(image,0,0,176,376)
          return ctx.getImageData(0,0,176,376).data
        }))
        let opaque=0,changed=0,edge=0
        for(let i=0;i<full.length;i+=4){
          if(Math.abs(full[i+3]-slot[i+3])>60)edge++
          if(full[i+3]<230||slot[i+3]<230)continue
          opaque++
          if(Math.abs(full[i]-slot[i])+Math.abs(full[i+1]-slot[i+1])+Math.abs(full[i+2]-slot[i+2])>75)changed++
        }
        return opaque>3300&&edge<opaque*.02&&changed<opaque*.08
      },[images.body,entry.art]),'Saved body differs from the slot preview')
      assert.ok(await page.evaluate(async images=>{
        for(const [key,width,height] of [['body',352,752],['portrait',160,160],['head',144,144]]){
          if(!images[key]?.startsWith('data:image/'))return false
          const image=new Image()
          image.src=images[key]
          await image.decode()
          if(image.naturalWidth!==width||image.naturalHeight!==height)return false
          // A correctly sized transparent canvas also encodes a valid WebP.
          const canvas=document.createElement('canvas')
          canvas.width=width
          canvas.height=height
          const ctx=canvas.getContext('2d')
          ctx.drawImage(image,0,0)
          const pixels=ctx.getImageData(0,0,width,height).data
          let solid=0
          for(let i=3;i<pixels.length;i+=4)if(pixels[i]>200)solid++
          if(solid<width*height*.05)return false
        }
        return true
      },images),'Incomplete team art')
      assert.equal(saved[0],baseline[0])
      assert.ok(isDeepStrictEqual(saved.slice(3),baseline.slice(3)),'Save modified a slot or another owner')
      await page.reload()
      await team.waitFor({state:'visible'})
      const restored=await page.evaluate(()=>window.teamDraw)
      assert.deepEqual(restored.skin,model?skinRGB:originalColor)
      assert.deepEqual(restored.hair,model?hairRGB:originalColor)
      assert.deepEqual(restored.accent,start.accent)
      assert.equal(restored.offset,0)
      assert.equal(restored.style,style)
      assert.ok(isDeepStrictEqual(await locker(),saved),'Reload changed saved team look')

      baseline=saved
      if(model===1){
        await team.evaluate(el=>{window.colorTeamCanvas=el})
        await category('Extras').click()
        await team.press('ArrowLeft')
        const angle=-.39-Math.PI/4
        await checkAngle(angle)
        // Only visible items are sampled, one idle readback at a time.
        // Wait for each supported tile without changing the selected look.
        const extras=page.locator('.kit-samples[data-section="accessory"] button')
        const checkTiles=async()=>{
          for(const index of choices.accessory.keys()){
            const tile=extras.nth(index)
            await tile.scrollIntoViewIfNeeded()
            await tile.locator('img[src^="data:image/"]').waitFor()
          }
          await page.locator('.kit-samples[data-section="accessory"] button[aria-pressed=true]').scrollIntoViewIfNeeded()
          await page.evaluate(settleStudioImages)
          assert.ok(await extras.locator('img').evaluateAll(images=>{
            const tiles=images
            if(tiles.length!==8||new Set(tiles.map(img=>img.src)).size!==8)return false
            const canvas=document.createElement('canvas')
            canvas.width=112
            canvas.height=140
            const ctx=canvas.getContext('2d',{willReadFrequently:true})
            return tiles.every(img=>{
              if(!img.src.startsWith('data:image/')||img.naturalWidth!==112||img.naturalHeight!==140)return false
              ctx.clearRect(0,0,112,140)
              ctx.drawImage(img,0,0)
              const pixels=ctx.getImageData(0,0,112,140).data
              let solid=0
              for(let i=3;i<pixels.length;i+=4)if(pixels[i]>200)solid++
              return solid>112*140*.05
            })
          }),'Expected eight distinct Zoe accessory portraits on the live rig')
        }
        await checkTiles()
        // Zoe's packed mesh puts 4032 hoop indices directly after the visor.
        const visor=mesh.readUInt32LE(12),both=visor+4032
        const checkExtra=async (label,skip,expectedStyle=0)=>{
          await pressed(label)
          await checkPalette(skinRGB,hairRGB,angle,expectedStyle)
          const draw=await page.evaluate(()=>window.teamDraw)
          assert.equal(draw.count,start.count-skip)
          assert.equal(draw.offset,4*skip)
        }
        await checkExtra('Alpine',0,2)
        await button('Visier').click()
        await checkExtra('Visier',0)
        await button('Änderung rückgängig machen').click()
        await checkExtra('Alpine',0,2)
        await button('Sprint Shield').click()
        await checkExtra('Sprint Shield',0,1)
        await button('Kreolen').click()
        await checkExtra('Kreolen',visor)
        await saveFrame('team-Zoe-hoops')
        await button('Ohne').click()
        await checkTiles()
        await checkExtra('Ohne',both)
        await saveFrame('team-Zoe-plain')
        await button('Änderung rückgängig machen').click()
        await checkExtra('Kreolen',visor)
        await button('Ohne').click()
        await checkExtra('Ohne',both)
        assert.ok(isDeepStrictEqual(await locker(),saved),'Accessory preview modified storage')
        // Reject just the first image-set write. The outfit itself still
        // fits, and the retry must contain the newly selected bare head.
        await page.evaluate(key=>{
          const store=Storage.prototype.setItem
          Storage.prototype.setItem=function(name,value){
            if(this===localStorage&&name===key){
              Storage.prototype.setItem=store
              window.rejectedLargeBody=JSON.parse(value).body
              throw new DOMException('Synthetic quota','QuotaExceededError')
            }
            return store.call(this,name,value)
          }
        },artKey)
        await button('Look speichern').click()
        await page.getByText('Auf diesem Gerät gespeichert.',{exact:true}).waitFor()
        const plain=await locker()
        assert.deepEqual(JSON.parse(plain[1]),{...entry.look,accessory:1})
        const plainArt=JSON.parse(plain[2])
        assert.deepEqual(plainArt.look,JSON.parse(plain[1]))
        assert.ok(plainArt.head&&plainArt.head!==images.head,'Saved the old visor portrait')
        assert.deepEqual(await page.evaluate(async src=>{
          const sizes=[]
          for(const data of [window.rejectedLargeBody,src]){
            const img=new Image()
            img.src=data
            await img.decode()
            sizes.push([img.naturalWidth,img.naturalHeight])
          }
          return sizes
        },plainArt.body),[[352,752],[176,376]])
        await page.reload()
        await team.waitFor({state:'visible'})
        assert.equal(await page.evaluate(()=>window.teamDraw.offset),4*both)
        assert.ok(isDeepStrictEqual(await locker(),plain),'Reload changed the unadorned look')
      }
    }
    assert.deepEqual(owner.user.user_metadata,original)
    assert.equal(writes,2)
  }
  await context.close()
  assert.deepEqual(errors,[])
  console.log('Coach, local look, private backup, preview, account isolation and metadata-preserving deletion ok')
} finally { await browser.close() }
