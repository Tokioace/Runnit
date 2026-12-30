// Recovered 1v1 on the normal entry. Intercept all HTTP and WebSocket traffic.
// Use a synthetic PostgREST peer and server clock, not the Street preview API.
import { duelComparison, formatRaceSeconds, trainingTime } from '../src/lib/raceTimeDisplay.ts'
import { decodeGhost } from '../src/lib/sprintGhost.ts'
import { atTime } from '../src/street/geometry.ts'
import { isInboxRPC, unavailableInbox } from './qa-inbox-unavailable.mjs'
import { isRunnerImage,parseLook,visorStyle } from '../src/street/motion/settings.ts'
import { comicModel } from '../src/street/motion/studio/comicModel.ts'
import { createHash } from 'node:crypto'
import { teamLook,teamColors } from '../src/street/motion/studio/teamLook.ts'
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'

const replayKit=process.env.STREET_QA_ACCOUNT_REPLAY_KIT==='1'
const origin = 'http://127.0.0.1:4173'
const host = '10000000-0000-4000-8000-000000000001'
const peer = '10000000-0000-4000-8000-000000000002'
// Fixed, distinct Creator choices. Neither runner has a matching sprite.
// The two clients must draw these exact colours on either side of the race.
function sharedLook(actor){
  return actor===host ? {...teamLook(1,false),accessory:7,skin:1,tint:4,accent:2,fabric:2}
    : {...teamLook(0,false),accessory:6,skin:4,tint:3,accent:0,fabric:5}
}
const runnerKey=id=>'runnit:street:v1:'+JSON.stringify([id,'runner'])
// Only the replay may draw the profile rig. Verify the actual decorative
// background as well as the absence of both cached and live portraits.
async function checkDuelArt(result,won){
  const hero=result.locator(won?'header.st-victory':'header.st-chase')
  await hero.waitFor()
  assert.ok(await hero.evaluate(async(el,path)=>{
    const photo=new Image()
    photo.src=path
    await photo.decode()
    return getComputedStyle(el,'::before').backgroundImage.includes(photo.src)
  },won?'/street/finish.webp':'/street/duel.webp'))
  assert.equal(await result.locator('.st-finish-portrait, :is(header,.st-race-pair) :is(.st-face,.sr-crest,[data-view],img,image,canvas:not(.sr-confetti))').count(),0)
}
// Compare the bytes submitted for the actual full-body draw. The Creator
// uses the same context for catalogue samples on a separate framebuffer.
// Only fingerprints leave the page, including across the race navigation.
function watchProfileUploads(){
  const gl=WebGL2RenderingContext.prototype
  const buffer=gl.bufferData,draw=gl.drawElements
  const uploaded=new WeakMap()
  window.qaProfiles=new WeakMap()
  window.qaFinishFrames=[]
  const finish=canvas=>!canvas.isConnected&&!!document.querySelector('.race-arcade-finish .st-result')
  const subject=canvas=>canvas.matches('.kit-preview .kit-canvas,.st-replay-runner')
  async function hash(data){
    const bytes=await crypto.subtle.digest('SHA-256',data)
    return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('')
  }
  gl.bufferData=function(target,data,...args){
    const result=buffer.call(this,target,data,...args)
    if(!this.canvas.isConnected && target===this.ARRAY_BUFFER && data instanceof Uint8Array &&
        data.length>400000 && data.length%14===0 && document.querySelector('.race-arcade-lobby,.race-arcade-count-center')){
      window.qaStartPortraitUpload=true
    }
    if(!subject(this.canvas)||this.isContextLost())return result
    const vertex=target===this.ARRAY_BUFFER && data instanceof Uint8Array
    const index=target===this.ELEMENT_ARRAY_BUFFER && data instanceof Uint32Array
    if(vertex||index){
      const binding=this.getParameter(vertex?this.ARRAY_BUFFER_BINDING:this.ELEMENT_ARRAY_BUFFER_BINDING)
      const start=args[1]??0
      const view=data.subarray(start,args[2]?start+args[2]:undefined)
      if(binding)uploaded.set(binding,hash(view))
    }
    return result
  }
  gl.drawElements=function(mode,count,type,offset){
    const result=draw.call(this,mode,count,type,offset)
    if(finish(this.canvas)&&count>200000)window.qaFinishFrames.push([this.canvas.width,this.canvas.height])
    if(window.qaProfiles.has(this.canvas)||!subject(this.canvas)||mode!==this.TRIANGLES||type!==this.UNSIGNED_INT||
        this.isContextLost()||this.getParameter(this.DRAW_FRAMEBUFFER_BINDING))return result
    const points=uploaded.get(this.getVertexAttrib(0,this.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING))
    const faces=uploaded.get(this.getParameter(this.ELEMENT_ARRAY_BUFFER_BINDING))
    const stride=this.getVertexAttrib(0,this.VERTEX_ATTRIB_ARRAY_STRIDE)
    const program=this.getParameter(this.CURRENT_PROGRAM)
    const value=name=>this.getUniform(program,this.getUniformLocation(program,name))
    const model=value('model'),style=value('style')
    const outfit=Array.from(value('outfit')),features=Array.from(value('features'))
    const rgb=name=>Array.from(value(name+'Color'),x=>Math.round(x*255))
    const colors=['accent','fabric','skin','hair'].map(rgb)
    window.qaProfiles.set(this.canvas,Promise.all([points,faces]).then(([vertices,indices])=>
      ({vertices,indices,count,offset,stride,model,style,outfit,features,colors})))
    return result
  }
}

async function profileUpload(canvas,kit){
  await canvas.waitFor({timeout:20000})
  const node=await canvas.elementHandle()
  await canvas.page().waitForFunction(el=>window.qaProfiles.has(el),node,{timeout:20000})
  const profile=await node.evaluate(el=>window.qaProfiles.get(el))
  await node.dispose()
  const look=parseLook(kit)
  const {model,accessory,top,legs,shoes,hair,face,build}=look
  const bytes=await readFile(new URL('../public/street/athletes/'+(model?'zoe':'zak')+'-comic.bin',import.meta.url))
  const mesh=comicModel(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),model)
  const hash=data=>createHash('sha256').update(data).digest('hex')
  const palette=teamColors(look)
  const colors=['accent','fabric','skin','hair'].map(key=>Array.from(Buffer.from((palette[key]??'#000000').slice(1),'hex')))
  assert.deepEqual(profile,{vertices:hash(mesh.vertices),indices:hash(mesh.indices),count:mesh.indices.length,
    offset:0,stride:14,model,style:visorStyle(accessory),outfit:[top,legs,shoes,1],features:[hair,face,build,accessory],colors})
  return profile
}

async function checkRunner(view,marker=false){
  if(marker){
    await view.locator('.st-trace-only[role="status"]').filter({hasText:'3D nicht verfügbar'}).waitFor()
    assert.ok(await view.locator('.st-cursor').isVisible())
  }
  assert.equal(await view.locator('svg.stride:visible').count(),0)
  assert.equal(await view.locator('.st-profile-marker:visible').count(),0)
  assert.equal(await view.locator('.st-trace-only:visible').count(),Number(marker))
  if(marker)assert.equal(await view.locator('canvas[data-live]').count(),0)
}

async function inspectLaneSeek(theater,slider,distance,touch){
  const {width,height,rail,marks}=await slider.evaluate(input=>{
    const lane=input.closest('.st-lane')
    const edge=lane.getBoundingClientRect().left+lane.clientLeft
    const gates=lane.querySelector('.st-gates').getBoundingClientRect()
    const box=input.getBoundingClientRect()
    return {width:box.width,height:box.height,
      rail:[box.left-edge,lane.clientWidth-box.width,gates.left-edge,lane.clientWidth-gates.width],
      marks:Array.from(lane.querySelectorAll('.st-gates i'),mark=>{
        const rect=mark.getBoundingClientRect()
        return rect.left+rect.width/2-gates.left
      })}
  })
  assert.deepEqual(rail.map(Math.round),[6,12,16,32])
  const span=width-20
  assert.equal(marks.length,5)
  marks.forEach((x,i)=>assert.ok(Math.abs(x-span*i/4)<.5,'Misaligned replay gate '+i))
  const verifyPosition=async (m,step)=>{
    const {fill,cursor,visible,current,cleared}=await theater.evaluate(el=>{
      const rect=selector=>el.querySelector(selector).getBoundingClientRect()
      const left=rect('.st-gates').left
      return {fill:rect('.st-progress').right-left,cursor:rect('.st-cursor').left-left,
        visible:getComputedStyle(el.querySelector('.st-cursor')).visibility==='visible',
        current:[...el.querySelectorAll('.st-cuts button')].findIndex(b=>b.getAttribute('aria-current')==='step'),
        cleared:el.querySelectorAll('.st-gates i[data-cleared=true]').length}
    })
    assert.equal(current,step)
    assert.equal(cleared,step+1)
    assert.equal(visible,m<distance)
    // Native input values snap to tenths. The visual stroke keeps the
    // exact interpolated distance, including sub-step fractions.
    assert.ok(Math.abs(fill-m/distance*span)<.05/distance*span+.02)
    assert.ok(Math.abs(cursor-fill)<.1)
  }
  // Hit the native thumb track, including both end caps. Aim just past
  // quarter splits so pixel rounding cannot select the preceding sector.
  for(const i of [0,1,3,4]){
    const x=i===0?3:i===4?width-3:10+marks[i]+1.5
    const position={x,y:height/2}
    if(touch)await slider.tap({position})
    else await slider.click({position})
    const m=Number(await slider.inputValue())
    if(i===0||i===4)assert.equal(m,distance*i/4)
    else assert.ok(Math.abs(m/distance*span-marks[i])<2.5,'Replay seek missed gate '+i)
    await verifyPosition(m,i)
  }
  await theater.locator('.st-cuts button').nth(2).click()
  for(const [key,m,step] of [[null,distance/2,2],['ArrowLeft',distance/2-.1,1],['ArrowRight',distance/2,2]]){
    if(key)await slider.press(key)
    assert.equal(Number(await slider.inputValue()),m)
    await verifyPosition(m,step)
  }
}

// The lane and the split are already hit-tested in the running frame.
// Dispatch real input immediately, without another scroll/stability pass.
// A stuck renderer must still fail within the browser action budget.
async function pressDuringReplay(page,{x,y},touch){
  let deadline
  try{
    await Promise.race([
      touch?page.touchscreen.tap(x,y):page.mouse.click(x,y),
      new Promise((_,reject)=>{
        deadline=setTimeout(()=>reject(new Error('Replay input exceeded the browser action limit')),9000)
      })
    ])
  }finally{clearTimeout(deadline)}
}

// Read each silhouette in its own WebGL draw. Reading a paused canvas on
// the next frame is invalid when preserveDrawingBuffer is false.
async function inspectPairPixels(time,ms,stress=false){
  const metrics=await time.evaluate(async(input,{ms,stress})=>{
    const inline=input.closest('.st-timeline.aero-glass')
    const lane=(inline||input.closest('dialog')).querySelector('.st-lane[data-pair]')
    const runners=[...lane.querySelectorAll('canvas.st-replay-runner[data-live=true]')]
    function fail(reason){throw Error(lane.dataset.pair+' '+innerWidth+'px '+ms+'ms: '+reason)}
    if(runners.length!==2||input.valueAsNumber===ms)fail('Expected two runners and a new seek')
    const frames=new Map()
    const contexts=runners.map(node=>node.getContext('webgl2'))
    try{
      for(const gl of contexts){
        const draw=gl.drawElements
        gl.drawElements=function(...args){
          draw.apply(this,args)
          const {drawingBufferWidth:w,drawingBufferHeight:h}=this
          const rgba=new Uint8Array(w*h*4)
          this.readPixels(0,0,w,h,this.RGBA,this.UNSIGNED_BYTE,rgba)
          frames.set(this.canvas,{w,h,rgba})
        }
      }
      input.valueAsNumber=ms
      input.dispatchEvent(new Event('input',{bubbles:true}))
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
    }finally{for(const gl of contexts)delete gl.drawElements}
    if(frames.size!==2||input.valueAsNumber!==ms)fail('Both runners must redraw on the same seek')
    const shared=lane.querySelector('.st-pair-track').getBoundingClientRect()
    const [top,bottom]=[...lane.querySelectorAll('.st-pair-bar')].map(b=>b.getBoundingClientRect())
    const heights=[]
    function verify(zoom){
      const occupied=new Set()
      for(const [i,node] of runners.entries()){
        const side=node.closest('[data-side]').dataset.side
        // In the compact view each distance bar is below its runner.
        // In the theatre the bars frame a single shared stadium.
        const track=inline?node.closest('.st-pair-track').getBoundingClientRect():shared
        const ceiling=inline?track.top:top.bottom
        const floor=inline&&i===0?top.top:bottom.top
        const rect=node.getBoundingClientRect()
        const scale=new DOMMatrix(getComputedStyle(node.closest('.st-pacer')).transform).a
        if(!node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})||
          !rect.width||!rect.height||Math.abs(scale-zoom)>.001)fail(side+' hidden or wrong zoom '+scale)
        const ground=node.previousElementSibling
        if(!ground?.matches('.st-replay-ground')||!ground.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))
          fail(side+' missing ground shadow')
        const box=ground.getBoundingClientRect()
        if(['left','top','width','height'].some(key=>Math.abs(box[key]-rect[key])>.1))
          fail(side+' ground and runner are misaligned')
        if(ground.children.length!==3||![...ground.children].every(layer=>
          layer.matches('i')&&layer.style.transform&&Number(layer.style.opacity)>0&&
          layer.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})))fail(side+' missing contact shadows')
        const {w,h,rgba}=frames.get(node)
        let solid=0,minY=h,maxY=-1
        for(let j=0;j<w*h;j++){
          if(rgba[4*j+3]<128)continue
          const x=j%w,y=h-1-Math.floor(j/w)
          const u=rect.left+(x+.5)*rect.width/w,v=rect.top+(y+.5)*rect.height/h
          if(!x||!y||x===w-1||y===h-1||u<track.left||u>=track.right||v<ceiling||v>=floor)
            fail(side+' clipped at '+u+','+v+' zoom '+zoom)
          const key=Math.floor(v)*innerWidth+Math.floor(u)
          if(!i)occupied.add(key)
          else if(occupied.has(key))fail('Overlapping silhouettes at '+u+','+v+' zoom '+zoom)
          if(inline){minY=Math.min(minY,y);maxY=Math.max(maxY,y)}
          solid++
        }
        if(solid<w*h*.01)fail(side+' missing silhouette')
        if(inline)heights.push({side,track:track.height,visible:(maxY-minY+1)*rect.height/h})
      }
    }
    if(inline){
      verify(1)
      const visible=heights.map(row=>row.visible)
      return {width:innerWidth,ms,minVisible:Math.min(...visible),maxVisible:Math.max(...visible),lanes:heights}
    }
    const initial=lane.style.getPropertyValue('--pair-zoom')
    verify(Number(initial))
    // The measured gap varies with GPS callbacks. Stress the exact CSS cap
    // on the same wide-gap poses, independently of the natural camera check.
    if(stress){
      if(!(Number(initial)>1&&Number(initial)<=1.17))fail('Expected a zoomed pursuit')
      try{lane.style.setProperty('--pair-zoom','1.17');verify(1.17)}
      finally{lane.style.setProperty('--pair-zoom',initial)}
    }
  },{ms,stress})
  if(metrics){
    console.log('Inline duel heights (CSS px)',JSON.stringify(metrics))
    const minimum={320:60,390:72}[metrics.width]
    for(const {side,visible} of metrics.lanes)assert.ok(visible>=minimum,
      side+' runner at '+metrics.width+'px is '+visible+' CSS px tall, expected at least '+minimum)
  }
}

// At a paused chase frame, check the arithmetic a viewer can actually see.
export async function inspectLiveLead(theater,sides,positions,opponent){
  const readings=await Promise.all(sides.map(side=>side.locator('.st-pair-label b').textContent()))
  assert.deepEqual(readings,positions.map(m=>m.toFixed(1).replace('.',',')+' m'))
  const [mine,theirs]=readings.map(value=>Number(value.replace(' m','').replace(',','')))
  const lead=(Math.abs(mine-theirs)/10).toFixed(1).replace('.',',')+' m'
  const leader=mine>theirs?'Du':opponent
  assert.equal(await theater.locator('.st-clock span').textContent(),leader+' +'+lead)
}

async function inspectFinishWidth(theater,width){
  // The simulated timings vary slightly between runs. Measure the live
  // split and a fixed millisecond case in a hidden copy of the same grid.
  const fits=await theater.locator('.st-cuts').evaluate(async grid=>{
    await document.fonts.ready
    const check=(button,selector='span')=>{
      const range=document.createRange()
      range.selectNodeContents(button.querySelector(selector))
      const rects=range.getClientRects(),bounds=button.getBoundingClientRect()
      return bounds.height>=44&&rects.length===1&&rects[0].left>=bounds.left&&rects[0].right<=bounds.right&&
        rects[0].bottom<=bounds.bottom
    }
    const probe=grid.cloneNode(true)
    probe.setAttribute('aria-hidden','true')
    Object.assign(probe.style,{position:'absolute',visibility:'hidden',width:grid.getBoundingClientRect().width+'px'})
    if(!check(grid.lastElementChild))return false
    grid.before(probe)
    try{
      const split=probe.children[3]
      split.querySelector('small').textContent='37,5 m'
      for(const time of ['14,00 s','104,00 s']){
        split.dataset.timeChars=String(time.length)
        split.querySelector('span').textContent=time
        if(!check(split)||!check(split,'small'))return false
      }
      const finish=probe.lastElementChild
      return ['12,021 s','120,085 s'].every(time=>{
        finish.querySelector('span').textContent=time
        return check(finish)
      })
    }finally{probe.remove()}
  })
  assert.ok(fits,'A split and millisecond finish must fit their own buttons at '+width)
}

// Check the actual hit areas in the open player, including the space left
// for seeking after the wider quarter-speed shortcuts have been laid out.
async function inspectReplayControls(theater){
  return theater.evaluate(async dialog=>{
    await document.fonts.ready
    const bar=dialog.querySelector('.st-transport')
    const bounds=bar.getBoundingClientRect()
    const box=node=>node.getBoundingClientRect()
    const size=node=>parseFloat(getComputedStyle(node).fontSize)
    const fail=reason=>{throw Error('Replay at '+innerWidth+'px: '+reason)}
    let edge=bounds.left
    for(const node of bar.children){
      const {left,right,top,height,width}=box(node)
      const hit=document.elementFromPoint(left+width/2,top+height/2)
      if(!node.contains(hit)||left<edge||right>bounds.right||width<44||height<44)
        fail('unreachable or overlapping '+node.getAttribute('aria-label'))
      if(node.matches('button')&&(node.scrollWidth>node.clientWidth+1||node.scrollHeight>node.clientHeight+1))
        fail('clipped '+node.textContent)
      edge=right
    }
    const slider=box(bar.querySelector('input'))
    if(slider.width<88)fail('time slider width '+slider.width)
    const jumps=bar.querySelectorAll('.st-slo')
    if(jumps.length!==2)fail('missing slow motion shortcut')
    for(const jump of jumps){
      if(box(jump).width<50||box(jump).height<48||size(jump)<15||size(jump.querySelector('small'))<13)
        fail('small '+jump.textContent)
    }
    for(const row of dialog.querySelectorAll('.st-sectors button')){
      if(box(row).height<44||row.scrollWidth>row.clientWidth+1||
         [...row.querySelectorAll('b,span')].some(node=>size(node)<14||node.scrollWidth>node.clientWidth+1))
        fail('section layout '+row.textContent)
    }
    return [slider.left,slider.width]
  })
}

// Exercise the lane shortcuts from a running clock in both full-screen layouts.
export async function inspectFinishJumps(theater,ownMs,rivalMs,mode){
  const page=theater.page(),viewport=page.viewportSize()
  const lane=theater.locator('.st-lane[data-pair='+mode+']')
  const time=theater.getByRole('slider',{name:'Zeit im Replay',exact:true})
  const distance=Number(await lane.getByRole('slider',{name:'Streckenposition im Replay',exact:true}).getAttribute('max'))
  const touch=await page.evaluate(()=>navigator.maxTouchPoints>0)
  const times=[ownMs,rivalMs]
  const names=['Du',mode==='ghost'?'Ghost':'Rivale']
  const exact=t=>(t/1000).toFixed(t%10?3:2).replace('.',',')+' s'
  const display=mode==='ghost'?{mine:exact(ownMs),rival:exact(rivalMs)}:duelComparison(ownMs,rivalMs)
  assert.notEqual(ownMs,rivalMs)
  assert.equal(await lane.getByRole('button').count(),2)
  try{
    for(const [width,height] of [[320,568],[390,844]]){
      await page.setViewportSize({width,height})
      await inspectFinishWidth(theater,width)
      const clockFits=await theater.locator('.st-clock').evaluate(clock=>{
        // Exercise the same width, font and track spacing as the actual
        // paired clock without altering the running time or the controls.
        const probe=clock.cloneNode(true)
        probe.setAttribute('aria-hidden','true')
        Object.assign(probe.style,{position:'absolute',visibility:'hidden',width:clock.getBoundingClientRect().width+'px'})
        clock.before(probe)
        try{
          const time=probe.querySelector('b'),lead=probe.querySelector('span')
          const line=el=>{
            const range=document.createRange()
            range.selectNodeContents(el)
            return range.getClientRects().length===1&&range.getBoundingClientRect()
          }
          return [['12,08 s','Rivale +14,6 m'],['12,085 s','Rivale +1 ms'],['120,085 s','Rivale +110,081 s']].every(([a,b])=>{
            probe.dataset.long=String(a.length>=8)
            time.textContent=a
            lead.textContent=b
            const t=line(time),l=line(lead),box=probe.getBoundingClientRect()
            return t&&l&&t.left>=box.left-.1&&t.right+6<=l.left&&l.right<=box.right+.1&&
              getComputedStyle(lead).letterSpacing==='normal'&&Math.abs(box.height-clock.getBoundingClientRect().height)<1
          })
        }finally{probe.remove()}
      })
      assert.ok(clockFits,'Leader and time must remain legible at '+width)
      await time.press('Home')
      await inspectPairPixels(time,mode==='duel'?3500:Math.round(Math.min(...times)*.8),true)
      for(const [i,name] of names.entries()){
        const jump=lane.getByRole('button',{name:name+' – zum Zieleinlauf springen',exact:true})
        const seek=lane.getByRole('slider',{name:i?'Streckenposition '+name:'Streckenposition im Replay',exact:true})
        const side=i?'rival':'own'
        assert.ok(await seek.evaluate((input,side)=>{
          const r=input.getBoundingClientRect()
          const track=input.closest('.st-lane').querySelector('[data-side='+side+'] .st-pair-track').getBoundingClientRect()
          const middle=r.top+r.height/2
          return r.width>=44&&r.height>=44&&track.top<middle&&middle<track.bottom&&
            document.elementFromPoint(r.x+r.width/2,middle)===input
        },side),name+' must own its distance slider at '+width)
        // The middle of either visible lane is a distance seek for that
        // runner. End must then land on its exact finish on the shared clock.
        await theater.locator('.st-cuts button').first().click()
        if(touch)await seek.tap()
        else await seek.click()
        const halfway=Number(await time.inputValue())
        assert.ok(halfway>0&&halfway<times[i])
        assert.ok(Math.abs(Number(await lane.locator('[data-side='+side+']').getAttribute('data-m'))-distance/2)<1)
        const bar=await lane.locator('[data-side='+side+'] .st-pair-bar').boundingBox()
        const input=await seek.boundingBox()
        for(const portion of [.25,.75]){
          const position={x:bar.x-input.x+bar.width*portion,y:input.height/2}
          if(touch)await seek.tap({position})
          else await seek.click({position})
          const measured=Number(await lane.locator('[data-side='+side+']').getAttribute('data-m'))
          assert.ok(Math.abs(measured-distance*portion)<=.1+distance/bar.width,name+' distance bar mismatch at '+portion)
        }
        // Both thumbs now reach their limit, but each End still owns a different instant.
        await time.press('End')
        assert.equal(Number(await time.inputValue()),Math.max(...times))
        await seek.press('End')
        assert.equal(Number(await time.inputValue()),times[i])
        await seek.press('Home')
        assert.equal(Number(await time.inputValue()),0)
        await theater.locator('.st-cuts button').nth(1).click()
        const start=Number(await time.inputValue())
        // Arm the hit test before playback. Crossing the browser protocol
        // twice after the first live frame can consume the rest of the race
        // on a software GPU. Still require real input on a moving clock.
        const [hit]=await Promise.all([jump.evaluate(async(el,start)=>{
          const clock=el.closest('.st-timeline').querySelector('.st-transport input')
          const deadline=performance.now()+9000
          while(clock.isConnected&&clock.valueAsNumber<=start&&performance.now()<deadline)
            await new Promise(resolve=>requestAnimationFrame(resolve))
          if(!clock.isConnected||!(clock.valueAsNumber>start))return
          const r=el.getBoundingClientRect(),badge=el.querySelector('strong').getBoundingClientRect()
          const track=el.nextElementSibling.getBoundingClientRect()
          const slider=el.closest('.st-lane').querySelector('input').getBoundingClientRect()
          const events=[]
          el.jumpEvents=window.qaJumpEvents=events
          for(const type of ['pointerdown','pointerup','pointercancel','click'])
            el.addEventListener(type,e=>events.push([type,e.target===el,e.pointerType,e.isTrusted,
              !!el.closest('.st-timeline').querySelector('button[aria-label="Pause"]')]),{once:true})
          const tappable=!el.disabled&&r.width>=44&&r.height>=44&&r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&
            r.right<=Math.min(track.left,slider.left)+.1&&badge.left>=r.left&&badge.right<=r.right&&
            el.querySelector('strong svg').getBoundingClientRect().width>0&&
            [r,badge,el.querySelector('b').getBoundingClientRect()].every(b=>
              document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===el)
          if(tappable&&el.closest('.st-timeline').querySelector('button[aria-label="Pause"]'))
            return {x:r.x+r.width/2,y:r.y+r.height/2}
        },start,{timeout:11000}),theater.getByRole('button',{name:'Replay starten',exact:true}).click()])
        assert.ok(hit,name+' finish must be tappable outside the track during playback at '+width)
        try{
          await pressDuringReplay(page,hit,touch)
          await theater.getByRole('button',{name:'Replay starten',exact:true}).waitFor()
          const events=await jump.evaluate(el=>el.jumpEvents)
          assert.deepEqual(events.map(([type,direct])=>[type,direct]),
            [['pointerdown',true],['pointerup',true],['click',true]])
          assert.equal(events[0][2],touch?'touch':'mouse')
          assert.ok(events.every(event=>event[3]&&event[4]),'Finish input must reach the running replay')
          assert.equal(Number(await time.inputValue()),times[i])
        }catch(error){
          console.error('Replay jump',mode,side,width,touch?'touch':'mouse',await page.evaluate(()=>{
            const dialog=document.querySelector('dialog[open].st-theater')
            const controls=document.querySelector('.duel-pair-controls')
            return {visible:document.visibilityState,online:navigator.onLine,
              result:!!document.querySelector('.st-result'),pair:!!document.querySelector('.st-lane[data-pair]'),
              status:controls?.querySelector('[role=status]')?.textContent,
              open:!!dialog,playing:!!dialog?.querySelector('button[aria-label="Pause"]'),
              events:window.qaJumpEvents}
          }))
          throw error
        }
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
        assert.equal(Number(await time.inputValue()),times[i])
        assert.equal(await jump.getAttribute('aria-current'),'time')
        assert.equal(await theater.locator('.st-clock b').textContent(),i?display.rival:display.mine)
        if(mode==='ghost'){
          assert.equal(await jump.locator('b').textContent(),exact(times[i]))
          assert.ok((await time.getAttribute('aria-valuetext')).startsWith(exact(times[i])+' · '))
        }
        for(const [j,side] of ['own','rival'].entries()){
          const row=lane.locator('[data-side='+side+']')
          const m=Number(await row.getAttribute('data-m'))
          if(times[j]<=times[i])assert.equal(m,distance)
          else assert.ok(m>0&&m<distance)
          assert.equal(await row.locator('.st-pair-pace small').textContent()==='Im Ziel',times[j]<=times[i])
        }
      }
    }
  }finally{await page.setViewportSize(viewport)}
}

// Exercise the exact result shown to this runner. The browser harnesses
// intercept every request. Neither waveform nor opponent motion is supplied.
export async function inspectAccountReplay(page,ms,distance,capture,touch=false,kit,studio,confirmedFinish) {
  const panel=page.locator('section.account-replay')
  assert.equal(await panel.getAttribute('aria-label'),'Rennwiederholung')
  const replay=panel.locator('section.st-timeline').first()
  const button=(within,name)=>within.getByRole('button',{name,exact:true})
  const slider=(within,name)=>within.getByRole('slider',{name,exact:true})
  const time=within=>slider(within,'Zeit im Replay')
  const lane=within=>slider(within,'Streckenposition im Replay')
  const cuts=within=>within.locator('.st-cuts button')
  const box=page.viewportSize()
  await button(replay,'Replay starten').waitFor()
  assert.equal(await time(replay).getAttribute('max'),String(ms))
  assert.equal(await lane(replay).getAttribute('max'),String(distance))
  assert.equal(await time(replay).inputValue(),'0')
  assert.equal(await lane(replay).inputValue(),'0')
  assert.equal(await cuts(replay).count(),5)
  await button(replay,'Replay starten').click()
  await page.waitForFunction(()=>Number(document.querySelector('section.account-replay .st-transport input')?.value)>0)
  await button(replay,'Pause').click()
  await cuts(replay).nth(2).click()
  const split=Number(await time(replay).inputValue())
  assert.ok(split>0 && split<ms)
  assert.ok(Math.abs(Number(await lane(replay).inputValue())-distance/2)<.1)
  await replay.evaluate(el=>el.scrollIntoView({block:'center'}))
  const profile='canvas.st-replay-runner[data-live=true][data-team]'
  let reference=studio
  async function compare(view,mini=false){
    const upload=await profileUpload(view.locator(profile+(mini?'[data-mini]':'')),kit)
    reference??=upload
    assert.deepEqual(upload,reference,'RCB2 geometry and appearance must match the complete Creator draw')
    await checkRunner(view)
  }
  if(replayKit&&kit)await compare(replay,true)
  await capture('replay')
  if(replayKit)await page.emulateMedia({reducedMotion:'no-preference'})
  await button(replay,'Replay vergrößern').click()
  const theater=page.getByRole('dialog',{name:'Sprint-Replay',exact:true})
  await theater.waitFor()
  if(replayKit&&kit)await compare(theater)
  assert.equal(Number(await time(theater).inputValue()),split)
  assert.ok(await theater.evaluate(el=>el.matches(':modal')&&el.contains(document.activeElement)))
  for(const [width,height] of [[390,844],[320,568]]){
    await page.setViewportSize({width,height})
    await page.evaluate(async()=>{
      await document.fonts.ready
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
    })
    await inspectFinishWidth(theater,width)
    if(replayKit){
      const canvas=await theater.locator('.st-replay-runner[data-live]').boundingBox()
      const shadow=theater.locator('.st-replay-ground')
      assert.ok(await shadow.isVisible())
      assert.deepEqual(await shadow.boundingBox(),canvas)
      assert.ok(await shadow.evaluate(el=>el.children.length===3&&
        [...el.children].every(layer=>layer.style.transform&&Number(layer.style.opacity)>0)))
    }
    if(width===390&&distance===60&&replayKit&&kit){
      await theater.locator(profile).evaluate(canvas=>window.qaProfiles.delete(canvas))
      const paused=await observeStart(theater,'lead',true)
      assert.equal(paused.lead.elapsed,0)
      await compare(theater)
      await capture('start-replay-390')
      await theater.locator(profile).evaluate(canvas=>window.qaProfiles.delete(canvas))
      await cuts(theater).nth(2).click()
      await compare(theater)
      assert.equal(Number(await time(theater).inputValue()),split)
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    }
    await capture('replay-'+width)
    assert.ok(await theater.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Replay overflow at '+width)
    if(replayKit&&kit&&distance===60){
      const rail=await inspectReplayControls(theater)
      const tempo=button(theater,'Wiedergabetempo')
      for(const rate of ['2×','5×','0,5×','0,25×','1×']){
        await tempo.click()
        assert.equal(await tempo.textContent(),rate)
        assert.deepEqual(await inspectReplayControls(theater),rail,'Moving scrubber at '+rate)
        assert.equal(Number(await time(theater).inputValue()),split)
      }
    }
    assert.equal(Number(await time(theater).inputValue()),split)
    if(replayKit){
      await inspectLaneSeek(theater,lane(theater),distance,touch)
      assert.equal(Number(await time(theater).inputValue()),split)
    }
  }
  await cuts(theater).last().click()
  assert.equal(Number(await time(theater).inputValue()),ms)
  assert.equal(Number(await lane(theater).inputValue()),distance)
  const expected=(confirmedFinish??(formatRaceSeconds(ms).replace('.',',')+' s'))+' · '+distance+',0 m'
  assert.equal(await time(theater).getAttribute('aria-valuetext'),expected)
  // One millisecond before the line the rounded distance used to pin
  // the native range at its maximum and swallow the final seek.
  await time(theater).press('ArrowLeft')
  assert.equal(Number(await time(theater).inputValue()),ms-1)
  assert.ok(Number(await lane(theater).inputValue())<distance)
  assert.equal(await lane(theater).getAttribute('aria-valuetext'),'unter '+distance+' m')
  assert.equal(await theater.locator('.st-clock span').textContent(),'<'+distance+' m')
  await lane(theater).press('End')
  assert.equal(Number(await time(theater).inputValue()),ms)
  assert.equal(await time(theater).getAttribute('aria-valuetext'),expected)
  if(replayKit&&kit){
    assert.ok(await page.evaluate(()=>!window.qaStartPortraitUpload),'Unexpected offscreen athlete upload during start')
    // Lose the actual paused model at the same split captured above.
    // Restoration must draw a fresh copy before we compare either buffer.
    await page.setViewportSize({width:390,height:844})
    await cuts(theater).nth(2).click()
    const atSplit=async()=>{
      assert.equal(Number(await time(theater).inputValue()),split)
      assert.equal(Number(await lane(theater).inputValue()),distance/2)
    }
    await atSplit()
    await theater.locator(profile).evaluate(canvas=>{
      window.qaProfiles.delete(canvas)
      window.lostReplay=canvas.getContext('webgl2').getExtension('WEBGL_lose_context')
      window.lostReplay.loseContext()
    })
    await checkRunner(theater,true)
    assert.equal(await theater.locator('.st-replay-ground').isVisible(),false)
    await atSplit()
    if(distance===60)await capture('marker-390')
    await page.evaluate(()=>window.lostReplay.restoreContext())
    await compare(theater)
    await atSplit()
    if(distance===60)await capture('visor-390')
    await cuts(theater).last().click()
    assert.equal(await time(theater).getAttribute('aria-valuetext'),expected)
  }
  await button(theater,'Replay schließen').click()
  await theater.waitFor({state:'hidden'})
  if(replayKit)await page.emulateMedia({reducedMotion:'reduce'})
  await page.setViewportSize(box)
  assert.equal(await time(replay).getAttribute('aria-valuetext'),expected)
  assert.equal(await replay.isVisible(),true)
  if(replayKit&&kit){
    await replay.scrollIntoViewIfNeeded()
    await compare(replay,true)
  }
}

// Record the first committed frame of each phase. Polling the clock and
// speed separately can combine two different poses on a busy GPU runner.
async function observeStart(theater,until,pause=false,action='Start in Zeitlupe'){
  await theater.evaluate((el,{until,pause})=>{
    const frames={}
    window.slowFrames=frames
    const observer=new MutationObserver(()=>{
      const stop=el.querySelector('button[aria-label="Pause"]')
      if(!stop)return
      const label=el.querySelector('.st-clock span').textContent
      const elapsed=Number(el.querySelector('.st-transport input').value)
      const rate=el.querySelector('button[aria-label="Wiedergabetempo"]').textContent
      const phase=label==='Startposition'||label==='Fertig'?'lead':
        elapsed>0?(rate==='1×'?'normal':'go'):null
      if(!phase||frames[phase])return
      frames[phase]={elapsed,rate,label}
      if(phase===until){
        observer.disconnect()
        if(pause)stop.click()
      }
    })
    observer.observe(el,{subtree:true,characterData:true,childList:true,
      attributes:true,attributeFilter:['aria-label','aria-valuetext']})
  },{until,pause})
  await theater.getByRole('button',{name:action,exact:true}).click()
  const page=theater.page()
  // Real frames. The 780 ms lead-in and first 1.5 s at quarter speed
  // together take longer than the suite's 9 s timeout.
  await page.waitForFunction(phase=>window.slowFrames[phase],until,{timeout:20000})
  if(pause)await theater.getByRole('button',{name:'Replay starten',exact:true}).waitFor()
  return page.evaluate(()=>window.slowFrames)
}

async function inspectSlowStart(theater,model,split,finish){
  const button=name=>theater.getByRole('button',{name,exact:true})
  const start=button('Start in Zeitlupe')
  const rate=button('Wiedergabetempo')
  const time=theater.getByRole('slider',{name:'Zeit im Replay',exact:true})
  const mid=theater.locator('.st-cuts button').nth(2)
  assert.match((await start.textContent()).trim(),/^Start\s*0,25×$/)
  // The target is already in view. Measure it on the committed frame and
  // send a real pointer click without waiting for more animation frames.
  // A click intercepted by another element or delayed until finish fails.
  await mid.evaluate(button=>{
    window.splitPress=null
    button.addEventListener('click',event=>{
      const lane=button.closest('.st-timeline')
      window.splitPress={trusted:event.isTrusted,playing:!!lane.querySelector('button[aria-label="Pause"]')}
    },{once:true})
  })
  const {lead,go,normal}=await observeStart(theater,model?'lead':'normal')
  assert.deepEqual(lead,{elapsed:0,rate:'0,25×',label:'Startposition'})
  if(model===0){
    assert.equal(go.rate,'0,25×')
    assert.ok(go.elapsed>0&&go.elapsed<=1500)
    assert.ok(normal.elapsed>=1500&&normal.elapsed<Number(finish))
  }
  const hit=await mid.evaluate(button=>{
    const rect=button.getBoundingClientRect()
    const x=rect.left+rect.width/2,y=rect.top+rect.height/2
    if(!button.disabled&&button.contains(document.elementFromPoint(x,y)))return {x,y}
  })
  assert.ok(hit,'Midpoint button is disabled or covered during playback')
  const page=theater.page()
  await pressDuringReplay(page,hit,false)
  assert.deepEqual(await page.evaluate(()=>window.splitPress),{trusted:true,playing:true})
  assert.equal(await time.inputValue(),split)
  assert.equal(await rate.textContent(),'1×')
  assert.ok(await button('Replay starten').isVisible())
  if(model===1){
    // At the midpoint even an uncancelled start cut would report 1×.
    // Jump back into its slow interval to prove that the cut was dropped.
    await theater.locator('.st-cuts button').first().click()
    assert.equal(await rate.textContent(),'1×')
    // Run the other slow cut on the second account in parallel.
    await button('Zielsprint in Zeitlupe').click()
    await rate.filter({hasText:'0,25×'}).waitFor()
    const elapsed=Number(await time.inputValue())
    assert.ok(elapsed>=Number(finish)-1500&&elapsed<Number(finish))
    await button('Replay starten').waitFor({timeout:15000})
    assert.equal(await time.inputValue(),finish)
    assert.equal(await rate.textContent(),'1×')
    await mid.click()
  }
}

// A second expansion mounts a fresh SprintLane with this synthetic account's
// Team look. Keep the modular replay, lost-context and atlas checks above.
async function inspectTeamReplay(page,actor,distance,capture,shared){
  const model=actor===host?1:0,name=model?'Zoe':'Zak'
  const key='runnit:street:v1:'+JSON.stringify([actor,'runner'])
  // The same non-default colours used in the Creator try-on.
  const outfit=JSON.stringify({...teamLook(model,false),accessory:model+6,skin:model?1:4,tint:model?4:3})
  const replay=page.locator('section.account-replay section.st-timeline').first()
  const theater=page.getByRole('dialog',{name:'Sprint-Replay',exact:true})
  const time=within=>within.getByRole('slider',{name:'Zeit im Replay',exact:true})
  await replay.locator('.st-cuts button').nth(2).click()
  const split=await time(replay).inputValue()
  assert.equal(await replay.getByRole('button',{name:'Start in Zeitlupe'}).count(),0)
  const previous=await page.evaluate(key=>localStorage.getItem(key),key)
  assert.ok(previous)
  const requests=[]
  const monitor=req=>{
    const path=new URL(req.url()).pathname
    if(path.startsWith('/street/athletes/'))requests.push(path)
  }
  page.on('request',monitor)
  try{
    await page.evaluate(([key,outfit])=>{
      window.teamDraws=[]
      localStorage.setItem(key,outfit)
    },[key,outfit])
    await page.emulateMedia({reducedMotion:'no-preference'})
    await replay.getByRole('button',{name:'Replay vergrößern'}).click()
    await theater.locator('canvas.st-replay-runner[data-live="true"][data-team="'+name+'"]').waitFor()
    await theater.getByRole('button',{name:'Replay starten'}).waitFor()
    const lane=theater.getByRole('slider',{name:'Streckenposition im Replay'})
    assert.ok(Math.abs(Number(await lane.inputValue())-distance/2)<.1)
    await checkRunner(theater)
    const marks=theater.locator('.st-replay-marks')
    const stripe=marks.locator('path')
    assert.ok(await marks.isVisible())
    const overlay=await marks.boundingBox()
    const runner=await theater.locator('.st-replay-runner').boundingBox()
    for(const key of ['x','y','width','height'])assert.ok(Math.abs(overlay[key]-runner[key])<.5,'Misaligned track '+key)
    const mid=await stripe.getAttribute('transform')
    assert.match(mid,/^matrix\(/)
    assert.equal(await theater.locator('.st-hashmarks').evaluate(el=>getComputedStyle(el).backgroundImage),'none')
    const draws=await page.evaluate(()=>window.teamDraws)
    assert.deepEqual(draws.at(-1),{offset:0,style:model+1,accent:model?[254,68,163]:[0,220,255],fabric:[16,40,74],
      skin:model?[223,147,93]:[88,42,38],hair:model?[16,85,121]:[230,232,237]})
    // Keep the 390px full screens for one compact review sheet.
    await capture('team-'+name)
    assert.equal(await time(theater).inputValue(),split)
    await theater.locator('.st-cuts button').last().click()
    const finish=await time(theater).getAttribute('max')
    assert.equal(await time(theater).inputValue(),finish)
    assert.equal(Number(await lane.inputValue()),distance)
    await capture('line-'+name)
    await theater.locator('.st-cuts button').nth(1).click()
    await page.waitForFunction(count=>window.teamDraws.length>count,draws.length)
    // Do not synchronously query five GL uniforms on every later animation
    // frame. The next wardrobe capture arms its own short sample.
    await page.evaluate(()=>{delete window.teamDraws})
    assert.ok(Math.abs(Number(await lane.inputValue())-distance/4)<.1)
    await theater.locator('.st-cuts button').first().click()
    const first=await stripe.getAttribute('transform')
    assert.notEqual(first,mid)
    await capture('start-'+name)
    // Observe the lead-in as it is committed, independent of how fast
    // SwiftShader can draw a frame under load on the browser runner.
    await theater.evaluate(el=>{
      const clock=el.querySelector('.st-clock')
      const observer=new MutationObserver(()=>{
        if(clock.querySelector('span').textContent!=='Startposition')return
        window.startTime=[clock.querySelector('b').textContent,el.querySelector('.st-transport input').value]
        observer.disconnect()
      })
      observer.observe(clock,{childList:true,subtree:true,characterData:true})
    })
    await theater.getByRole('button',{name:'Replay starten'}).click()
    await page.waitForFunction(()=>window.startTime)
    assert.deepEqual(await page.evaluate(()=>window.startTime),['0,00 s','0'])
    await page.waitForFunction(()=>Number(document.querySelector('.st-theater .st-transport input')?.value)>0)
    await theater.getByRole('button',{name:'Pause',exact:true}).click()
    const paused=await time(theater).inputValue()
    assert.ok(Number(paused)>0)
    await theater.locator('.st-cuts button').first().click()
    for(let i=0;i<3;i++)await lane.press('ArrowRight')
    assert.ok(Math.abs(Number(await lane.inputValue())-.3)<.051)
    assert.notEqual(await stripe.getAttribute('transform'),first)
    await capture('drive-'+name)
    await theater.locator('.st-cuts button').nth(2).click()
    assert.equal(await stripe.getAttribute('transform'),mid)
    await inspectSlowStart(theater,model,split,finish)
    if(model===1){
      // Pause on the very first lead-in render. Do not rely on the CI
      // renderer completing any particular number of frames in 780 ms.
      await theater.locator('.st-cuts button').first().click()
      await theater.evaluate(el=>{
        const clock=el.querySelector('.st-clock span')
        const observer=new MutationObserver(()=>{
          if(clock.textContent!=='Startposition')return
          observer.disconnect()
          el.querySelector('button[aria-label="Pause"]').click()
        })
        observer.observe(clock,{childList:true,subtree:true,characterData:true})
      })
      await theater.getByRole('button',{name:'Replay starten'}).click()
      await theater.getByRole('button',{name:'Replay starten'}).waitFor()
      assert.equal(await theater.locator('.st-clock span').textContent(),'Startposition')
    }
    await checkRunner(theater)
    await page.emulateMedia({reducedMotion:'reduce'})
    // Reduced motion skips the lead-in, but keeps the same paused 3D athlete.
    await marks.waitFor()
    assert.ok(await theater.locator('canvas[data-live=true][data-team="'+name+'"]').isVisible())
    assert.equal(await theater.locator('.stride').isVisible(),false)
    assert.equal(await theater.locator('.st-hashmarks').evaluate(el=>getComputedStyle(el).backgroundImage),'none')
    if(model===1){
      await theater.locator('.st-clock span').filter({hasText:/^0,0 m$/}).waitFor()
      assert.equal(await theater.locator('.st-clock b').textContent(),'0,00 s')
      assert.ok(await theater.getByRole('button',{name:'Replay starten'}).isVisible())
    }
    assert.equal(await time(theater).inputValue(),model===1?'0':split)
    assert.deepEqual(requests,['/street/athletes/'+name.toLowerCase()+'-comic.bin'])
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),outfit)
    if(model===1){
      // Re-open Zoe at the same position with the saved "Ohne" option.
      // The live draw must skip all 51120 visor and 4032 hoop indices.
      await theater.getByRole('button',{name:'Replay schließen'}).click()
      await time(replay).waitFor()
      await replay.scrollIntoViewIfNeeded()
      await replay.locator('canvas[data-live=true][data-team="Zoe"]').waitFor()
      assert.equal(await replay.locator('svg.stride').isVisible(),false)
      assert.equal(await time(replay).inputValue(),'0')
      const plain=JSON.stringify({...JSON.parse(outfit),accessory:1})
      await page.evaluate(([key,value])=>{
        window.teamDraws=[]
        localStorage.setItem(key,value)
      },[key,plain])
      await page.emulateMedia({reducedMotion:'no-preference'})
      await replay.getByRole('button',{name:'Replay vergrößern'}).click()
      await theater.locator('canvas.st-replay-runner[data-live="true"][data-team="Zoe"]').waitFor()
      const lastDraw=await page.evaluate(()=>{
        const last=window.teamDraws.at(-1)
        delete window.teamDraws
        return last
      })
      assert.deepEqual(lastDraw,{...draws.at(-1),style:0,offset:4*(51120+4032)})
      assert.equal(await time(theater).inputValue(),'0')
      assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),plain)

      // Lose WebGL while paused in the slow lead-in. There is no pending
      // animation frame that could repair a stale clock after this handoff.
      const pausedStart=await observeStart(theater,'lead',true)
      assert.deepEqual(pausedStart.lead,{elapsed:0,rate:'0,25×',label:'Startposition'})
      const position=theater.locator('.st-clock span')
      assert.equal(await position.textContent(),'Startposition')
      const canvas=theater.locator('canvas.st-replay-runner')
      const lose=()=>canvas.evaluate(el=>{
        window.lostReplay=el.getContext('webgl2').getExtension('WEBGL_lose_context')
        window.lostReplay.loseContext()
      })
      const restore=async()=>{
        await page.evaluate(()=>window.lostReplay.restoreContext())
        await theater.locator('canvas.st-replay-runner[data-live="true"][data-team="Zoe"]').waitFor()
      }
      await lose()
      await checkRunner(theater,true)
      await marks.waitFor({state:'hidden'})
      assert.notEqual(await theater.locator('.st-hashmarks').evaluate(el=>getComputedStyle(el).backgroundImage),'none')
      await position.filter({hasText:/^0,0 m$/}).waitFor()
      assert.equal(await time(theater).inputValue(),'0')
      assert.equal(await theater.locator('.st-clock b').textContent(),'0,00 s')
      assert.ok(await theater.getByRole('button',{name:'Replay starten',exact:true}).isVisible())
      const marker=await observeStart(theater,'go',true)
      assert.equal(marker.lead,undefined,'The marker cannot show the 3D lead-in')
      assert.ok(marker.go.elapsed>0)
      assert.equal(marker.go.rate,'0,25×')
      await checkRunner(theater,true)
      await restore()
      // An explicit seek to zero re-arms the normal start. A resume at
      // zero after a context failure must not replay the set a second time.
      await theater.locator('.st-cuts button').first().click()
      const normal=await observeStart(theater,'lead',true,'Replay starten')
      assert.equal(normal.lead.rate,'1×')
      await lose()
      await position.filter({hasText:/^0,0 m$/}).waitFor()
      await restore()
      const resumed=await observeStart(theater,'normal',true,'Replay starten')
      assert.equal(resumed.lead,undefined)
      assert.ok(resumed.normal.elapsed>0)
    }
  }finally{
    page.off('request',monitor)
    await page.evaluate(([key,value])=>{
      delete window.teamDraws
      localStorage.setItem(key,value)
      window.dispatchEvent(new Event('runnit:outfit'))
    },[key,shared?JSON.stringify(sharedLook(actor)):previous])
  }
  await theater.getByRole('button',{name:'Replay schließen'}).click()
  await theater.waitFor({state:'hidden'})
  await page.emulateMedia({reducedMotion:'reduce'})
  await replay.locator('.st-cuts button').last().click()
}

async function download(page,control){
  const [file]=await Promise.all([page.waitForEvent('download'),control.click()])
  assert.equal(await file.failure(),null)
  return {name:file.suggestedFilename(),bytes:await readFile(await file.path())}
}

async function inspectDuelCard(page,result,time,distance,capture){
  // Record the real canvas text and prevent any external share sheet.
  await page.evaluate(()=>{
    window.qaCardLabels=[]
    window.qaShares=0
    const draw=CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText=function(...args){
      if(this.canvas.width===1080&&this.canvas.height===1080)window.qaCardLabels.push(args[0])
      return draw.apply(this,args)
    }
    Object.defineProperties(navigator,{
      canShare:{value:({files})=>files?.length===1&&files[0].type==='image/png'},
      share:{value:async()=>{window.qaShares++}}
    })
  })
  await result.getByRole('button',{name:/^Karte teilen$/i}).click()
  const dialog=page.getByRole('dialog',{name:/Zeitkarte/i})
  const image=dialog.locator('img')
  await image.waitFor()
  assert.ok(await dialog.evaluate(el=>el.matches(':modal')&&el.contains(document.activeElement)))
  const labels=await page.evaluate(()=>window.qaCardLabels)
  const alt=await image.getAttribute('alt')
  assert.equal(labels.length,3)
  assert.equal(labels[0],'1V1  /  '+distance+' M')
  assert.equal(labels[1],time)
  assert.equal(labels[2],'Persönliche Laufzeit  ·  1v1  ·  ungeprüft')
  assert.equal(alt,labels[0]+' · '+time+' · 1v1, ungeprüft')
  assert.doesNotMatch([...labels,alt].join(' '),/AeroPilot|NeonRush|[a-f0-9]{8}-[a-f0-9]{4}-|latitude|longitude|https?:/i)
  assert.deepEqual(await image.evaluate(async img=>{
    await img.decode()
    return [img.naturalWidth,img.naturalHeight]
  }),[1080,1080])
  const link=dialog.locator('a[download]')
  assert.equal(await link.getAttribute('href'),await image.getAttribute('src'))
  await capture('card')
  const png=await download(page,link)
  assert.match(png.name,/\.png$/i)
  assert.equal(png.bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.deepEqual([png.bytes.readUInt32BE(16),png.bytes.readUInt32BE(20)],[1080,1080])
  await dialog.getByRole('button',{name:/Zeitkarte schließen/i}).click()
  await dialog.waitFor({state:'hidden'})
  assert.equal(await page.evaluate(()=>window.qaShares),0)
}

// Browser resource timing can fill up before the two-lane review begins.
// Observe pending calls as well, without recording URLs, bodies or tokens.
export function watchReplayChecks(page){
  const recent=[],pending=new WeakMap()
  function begin(req){
    const path=new URL(req.url()).pathname
    const kind=path==='/auth/v1/user'?'login':path==='/rest/v1/rpc/duel_replay'?'consent':null
    if(!kind)return
    const check={kind,start:performance.now(),state:'pending'}
    pending.set(req,check)
    recent.push(check)
    if(recent.length>8)recent.shift()
  }
  function response(res){
    const check=pending.get(res.request())
    if(check)Object.assign(check,{status:res.status(),headers:performance.now()})
  }
  function end(req,state){
    const check=pending.get(req)
    if(check)Object.assign(check,{state,end:performance.now()})
  }
  const finished=req=>end(req,'finished'),failed=req=>end(req,'failed')
  page.on('request',begin)
  page.on('response',response)
  page.on('requestfinished',finished)
  page.on('requestfailed',failed)
  return {
    read(){
      const now=performance.now()
      return recent.map(({kind,start,state,end,status,headers})=>({kind,state,status,
        ...(headers===undefined?{}:{headersMs:Math.round(headers-start)}),
        ageMs:Math.round(now-start),durationMs:Math.round((end??now)-start)}))
    },
    stop(){
      page.off('request',begin)
      page.off('response',response)
      page.off('requestfinished',finished)
      page.off('requestfailed',failed)
    }
  }
}

// Serialized into the isolated Chromium fixture. Long frames can contain
// script URLs and stacks. Copy only relative times and counts, never entries.
export function observeReplayFrames(){
  const types=PerformanceObserver.supportedEntryTypes
  const entries=['longtask','long-animation-frame'].filter(type=>types.includes(type))
  const tasks=[],frames=[]
  const collect=list=>{
    for(const event of list){
      const target=event.entryType==='longtask'?tasks:frames
      const {startTime,duration,renderStart}=event
      target.push({startTime,duration,...(renderStart>0?{renderStart}:{})})
      if(target.length>8)target.shift()
    }
  }
  const observer=new PerformanceObserver(list=>collect(list.getEntries()))
  if(entries.length)observer.observe({entryTypes:entries})
  return ()=>{
    collect(observer.takeRecords())
    observer.disconnect()
    const now=performance.now()
    const summary=({startTime,duration,renderStart})=>({
      ageMs:Math.round(now-startTime),durationMs:Math.round(duration),
      ...(renderStart?{renderMs:Math.round(Math.max(0,startTime+duration-renderStart))}:{})
    })
    return {tasks:entries.includes('longtask')?tasks.map(summary):null,
      frames:entries.includes('long-animation-frame')?frames.map(summary):null}
  }
}

// The synthetic chase has one crossing. Search to adjacent integer ticks,
// then test the half-millisecond boundary directly. A rounded midpoint
// after a fixed iteration count can fall on the wrong side of an exact tie.
export function nearestPassTicks(delta,low,high){
  assert.ok(Number.isSafeInteger(low)&&Number.isSafeInteger(high)&&low<high)
  assert.ok(delta(low)<0&&delta(high)>0)
  while(high-low>1){
    const mid=low+Math.floor((high-low)/2)
    if(delta(mid)>0)high=mid
    else low=mid
  }
  const gap=delta(low+.5)
  assert.ok(Number.isFinite(gap))
  // Only floating-point noise in metres, never a one-tick allowance.
  if(Math.abs(gap)<=1e-12){
    assert.ok(delta(low)<0&&delta(high)>0)
    return [low,high]
  }
  return [gap>0?low:high]
}

async function saveDuelView(page,output,file){
  const cdp=await page.context().newCDPSession(page)
  try{
    const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality:84})
    await writeFile(resolve(output,'../'+file+'.webp'),Buffer.from(data,'base64'))
  }finally{await cdp.detach()}
}

// Both runners finish their independent local replay checks before either
// opens sharing. No stored traces, account metadata or consent on entry.
function sharedDuelReplay(duel,results,output){
  const clients=new Map(),runs=new Map(),done=Promise.withResolvers()
  const opened=new Set(),available=new Set(),supported=new Set(),consent=new Set(),taken=new Set()
  const suspended=new Set(),resuming=new Map()
  const distance=duel.target_distance_m
  let revoking=false,closed=false,withdrawals=0,uncertainReads=0,failNextPoll=false
  let awaitingRetry=false
  let beforeFailure
  async function rpc(actor,body){
    assert.ok(opened.has(actor)&&!suspended.has(actor)&&results.size===2&&duel.status==='completed')
    const {p_action:action,p_run:run}=body
    assert.equal(Object.keys(body).sort().join(','),'p_action,p_duel_id,p_run,p_user_id')
    assert.ok(body.p_user_id===actor&&body.p_duel_id===duel.id)
    assert.ok(['status','look_support','share_look','take_look','revoke'].includes(action))
    if(actor===host&&awaitingRetry){
      assert.equal(resuming.get(actor),'status','A failed poll may not silently restart sharing')
      awaitingRetry=false
    }
    if(resuming.has(actor)){
      assert.equal(action,resuming.get(actor))
      if(action==='status')resuming.set(actor,'take_look')
      else resuming.delete(actor)
    }
    if(actor===host&&failNextPoll){
      assert.equal(action,'status')
      assert.equal(run,null)
      assert.ok(taken.has(host)&&runs.size===2)
      // Only the moving-playback case holds this synthetic response. Auth
      // and the production request/freshness deadlines have already started.
      if(beforeFailure){
        const start=beforeFailure
        beforeFailure=undefined
        await start()
      }
      failNextPoll=false
      awaitingRetry=true
      return null
    }
    if(action==='share_look'){
      assert.ok(!closed&&supported.has(actor)&&consent.has(actor)&&!runs.has(actor))
      const {look,...trace}=run
      const clean=decodeGhost(distance,trace)
      assert.ok(clean&&isDeepStrictEqual(trace,clean)&&clean.timeMs===results.get(actor).time_ms)
      assert.ok(clean.points.slice(0,-1).every(point=>point.m<distance))
      // Explicit wire order, independent of the app's codec and object ordering.
      assert.deepEqual(look,actor===host?[1,1,1,5,4,1,2,3,0,7,2,2]:[0,0,4,0,3,1,2,3,0,6,0,5])
      runs.set(actor,{...clean,look})
    }else assert.equal(run,null)
    if(action==='look_support'){
      assert.ok(available.has(actor)&&!supported.has(actor)&&!consent.has(actor))
      supported.add(actor)
      return {state:'available',mine:null,peer:null}
    }
    if(action==='revoke'){
      assert.ok(actor===host&&revoking)
      // The first request fails before the server has changed either consent.
      if(++withdrawals===1)return null
      assert.equal(withdrawals,2)
      assert.equal(uncertainReads,2)
      closed=true
      runs.clear()
    }
    if(actor===host&&withdrawals===1){
      assert.equal(action,'status')
      assert.equal(runs.size,2)
      // The 60 m SQL contract can return closed despite an active
      // consent. The next read sees the real state again.
      if(++uncertainReads===1)return {state:'closed',mine:null,peer:null}
    }
    if(action==='take_look'){
      assert.equal(runs.size,2)
      assert.ok(!taken.has(actor))
      taken.add(actor)
      return {state:'ready',mine:runs.get(actor),peer:runs.get(actor===host?peer:host),remainingMs:480000}
    }
    const state=closed?'closed':!runs.has(actor)?'available':runs.size===1?'waiting':'ready'
    if(state==='available')available.add(actor)
    return {state,mine:null,peer:null}
  }
  const button=(page,name)=>page.getByRole('button',{name,exact:true})
  const pair='.st-lane[data-pair=duel]'
  async function assertPairKits(lane,actor,size){
    if(size===192)await lane.scrollIntoViewIfNeeded()
    assert.equal(await lane.locator('.st-replay-marks').count(),0)
    assert.equal(await lane.locator('.st-replay-ground').count(),2)
    const sides=['own','rival'].map(side=>lane.locator('[data-side='+side+']'))
    await Promise.all(sides.map(async(side,i)=>{
      const model=actor===host?1-i:i
      const canvas=side.locator('canvas[data-live=true][data-team="'+(model?'Zoe':'Zak')+'"]')
      await canvas.waitFor({timeout:15000})
      const paint=await canvas.evaluate(node=>{
        const ground=node.previousElementSibling
        const box=node.getBoundingClientRect(),shadow=ground?.getBoundingClientRect()
        if(!ground?.matches('.st-replay-ground')||ground.querySelectorAll(':scope > i').length!==3||
          !ground.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})||
          ['left','top','width','height'].some(key=>Math.abs(box[key]-shadow[key])>.1))
          throw Error('Missing or misaligned ground shadow for '+node.dataset.team)
        const gl=node.getContext('webgl2')
        const program=gl.getParameter(gl.CURRENT_PROGRAM)
        const uniform=name=>gl.getUniform(program,gl.getUniformLocation(program,name))
        const color=name=>Array.from(uniform(name),c=>Math.round(c*255))
        return {size:[node.width,node.height],model:uniform('model'),style:uniform('style'),
          outfit:Array.from(uniform('outfit')),features:Array.from(uniform('features')),
          accent:color('accentColor'),fabric:color('fabricColor'),skin:color('skinColor'),hair:color('hairColor')}
      })
      // The same outfit must be drawn on both screens, regardless of lane.
      assert.deepEqual(paint,{size:[size,size],model,style:model+1,
        outfit:[2,3,0,0],features:model?[5,1,1,7]:[0,0,1,6],
        accent:model?[255,136,74]:[189,255,0],fabric:model?[32,110,218]:[11,118,111],
        skin:model?[223,147,93]:[88,42,38],hair:model?[16,85,121]:[230,232,237]})
      assert.equal(await side.locator('svg.stride').isVisible(),false)
    }))
    assert.equal(await lane.locator('canvas[data-live=true]').count(),2)
    assert.equal(await lane.locator('.st-compact-runner').count(),0)
    return sides
  }
  async function checkPanel(page){
    const controls=page.locator('.duel-pair-controls')
    const result=await controls.evaluate(el=>{
      const panel=el.getBoundingClientRect()
      const items=[...el.querySelectorAll('button,p')].filter(node=>node.getClientRects().length)
      return items.every((node,i)=>{
        const box=node.getBoundingClientRect()
        return (node.tagName!=='BUTTON'||(box.width>=44&&box.height>=44))&&
          node.scrollWidth<=node.clientWidth+1&&box.left>=panel.left&&box.right<=panel.right&&
          items.slice(i+1).every(other=>{
            const b=other.getBoundingClientRect()
            return box.right<=b.left||b.right<=box.left||box.bottom<=b.top||b.bottom<=box.top
          })
      })&&panel.left>=0&&panel.right<=innerWidth
    })
    assert.ok(result,'Replay consent text and controls must stay separate and fit the panel')
  }
  const review=(page,file)=>saveDuelView(page,output,file)
  async function profile(actor){
    // Reopen the same local render after the revoke. Do not save it
    // again here, since doing so could hide damage to the original.
    const page=clients.get(actor)
    const name=actor===host?'Zoe':'Zak'
    await page.locator('.aero-dock a[href="/profile"]').click()
    await page.locator('.st-entry progress').waitFor()
    const preview=page.locator('.st-plinth svg[data-view=body] image')
    await preview.waitFor()
    const saved=await preview.evaluate(async(el,id)=>{
      const art=JSON.parse(localStorage.getItem('runnit:street:v1:'+JSON.stringify([id,'runnerArt'])))
      if(!art?.body || el.getAttribute('href')!==art.body)return null
      const img=new Image()
      img.src=art.body
      await img.decode()
      if(img.naturalWidth!==352||img.naturalHeight!==752)return null
      return {look:art.look,body:art.body}
    },actor)
    assert.deepEqual(saved?.look,sharedLook(actor))
    // Keep the synthetic source separate from the scaled, recompressed
    // screenshot. Never export storage keys, session details or traces.
    const prefix='data:image/webp;base64,'
    assert.ok(isRunnerImage(saved.body)&&saved.body.startsWith(prefix))
    await writeFile(resolve(output,'../duel-profile-source-'+name.toLowerCase()+'.webp'),
      Buffer.from(saved.body.slice(prefix.length),'base64'))
    await review(page,'duel-profile-'+name.toLowerCase())
  }
  // Use the two existing guest visits. At 5.25 s the upper lane is
  // chasing, so its label must fit all four lines below the expand button.
  const pursuitMs=5250
  let sharedPassMs
  async function inspectInlineFlags(page,lane,compact){
    const width=page.viewportSize().width
    assert.equal(width,compact?320:390)
    const clock=page.getByRole('slider',{name:'Zeit im Replay',exact:true})
    // The restored 320px session is already paused at this instant.
    // Seek from the start so the real player paints both silhouettes again.
    if(Number(await clock.inputValue())===pursuitMs)await clock.press('Home')
    await clock.evaluate(async input=>{
      await document.fonts.ready
      input.closest('.st-timeline').scrollIntoView({block:'center',behavior:'instant'})
    })
    await inspectPairPixels(clock,pursuitMs)
    assert.ok(await lane.evaluate(el=>{
      const panel=el.closest('.st-timeline')
      const box=panel.getBoundingClientRect()
      return box.top>=0&&box.bottom<=innerHeight&&box.left>=0&&box.right<=innerWidth&&
        [box.top+2,box.bottom-2].every(y=>panel.contains(document.elementFromPoint(box.left+box.width/2,y)))
    }),'Entire inline replay must be visible at '+width)
    await review(page,'duel-inline-chase-'+width)
    assert.equal(await lane.getByRole('button').count(),2)
    assert.ok(await lane.evaluate(async el=>{
      await document.fonts.ready
      const top=el.previousElementSibling.querySelector('.st-expand').getBoundingClientRect().bottom
      const slider=el.querySelector('input').getBoundingClientRect()
      return slider.top>=top-.1&&[...el.querySelectorAll('.st-pair-label')].every(button=>{
        const row=button.getBoundingClientRect(),badge=button.querySelector('strong').getBoundingClientRect()
        const icon=button.querySelector('strong svg'),flag=icon.getBoundingClientRect()
        const speed=button.querySelector('.st-pair-pace small'),pace=speed.getBoundingClientRect()
        const cue=button.querySelector('.st-pair-cue')?.getBoundingClientRect()
        return row.width>=44&&row.height>=44&&row.top>=top-.1&&row.right<=slider.left+.1&&
          parseFloat(getComputedStyle(speed).fontSize)>=12&&pace.right<=row.right&&
          pace.height<1.5*parseFloat(getComputedStyle(speed).fontSize)&&speed.scrollWidth<=speed.clientWidth+1&&
          badge.left>=row.left&&badge.right<=row.right&&badge.top>=row.top&&badge.bottom<=button.querySelector('b').getBoundingClientRect().top+.1&&
          icon.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&flag.width>=12&&flag.height>=12&&
          document.elementFromPoint(flag.x+flag.width/2,flag.y+flag.height/2)===button&&
          (!cue||cue.top>=pace.bottom-.1&&cue.bottom<=row.bottom&&cue.right<=row.right)
      })
    }),'Inline flags and pursuit must fit between the expand control and the track at '+width)
    assert.ok(await lane.locator('[data-side=rival] .st-pair-cue').isVisible())
    assert.ok(await clock.evaluate(el=>{
      if(!el.matches(':focus-visible'))return true
      const style=getComputedStyle(el)
      return parseFloat(style.outlineWidth)>=2 && parseFloat(style.outlineOffset)<=-2 &&
        parseFloat(style.borderTopLeftRadius)>=12
    }),'Keep the keyboard focus ring inside the replay slider')
    const finish=button(page,'Zielsprint in Zeitlupe')
    assert.match(await finish.getAttribute('aria-description'),/1,5 Sekunden vor den ersten Zieleinlauf.*Vierteltempo/)
    assert.ok(await finish.evaluate(el=>{
      const bar=el.closest('.st-transport')
      const [play,slider,tempo,jump]=[...bar.children].map(node=>node.getBoundingClientRect())
      const rate=el.querySelector('small')
      return el.firstChild.textContent==='Ziel'&&rate.innerText==='0,25×'&&
        rate.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
        el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1&&
        jump.width>=44&&jump.height>=44&&slider.width>=88&&slider.height>=44&&
        play.right<=slider.left&&slider.right<=tempo.left&&tempo.right<=jump.left&&
        jump.right<=bar.getBoundingClientRect().right+.1
    }),'Inline finish shortcut must leave the tempo button and slider usable at '+width)
    for(const [name,id] of [['Du',peer],['Rivale',host]]){
      const jump=button(lane,name+' – zum Zieleinlauf springen')
      await jump.click()
      assert.equal(Number(await clock.inputValue()),runs.get(id).timeMs)
      assert.equal(await jump.getAttribute('aria-current'),'time')
    }
    // The runner leads early but loses. Use the biggest measured deficit,
    // seeking this runner's clock, even though the other lane is faster.
    const winner=quarters(host)
    const [focus,next]=quarters(peer).map((row,i)=>({...row,loss:row.cs-winner[i].cs}))
      .sort((x,y)=>y.loss-x.loss)
    assert.ok(focus.from>0&&focus.loss>0&&focus.loss>next.loss)
    const gain=page.locator('.st-timeline.aero-glass .st-gain[data-training-focus=true]')
    assert.equal(await gain.locator('b').textContent(),focus.label)
    assert.equal(await gain.locator('small').textContent(),'Trainingsfokus')
    assert.equal(await gain.locator('strong').textContent(),'Rivale '+(focus.loss/100).toFixed(2).replace('.',',')+' s schneller')
    assert.ok(await gain.evaluate(el=>el.getBoundingClientRect().height>=44&&el.scrollWidth<=el.clientWidth+1))
    await gain.click()
    assert.equal(Number(await clock.inputValue()),focus.from)
    assert.equal(await gain.getAttribute('aria-current'),'time')
    assert.ok(await button(page,'Replay starten').isVisible())
    await review(page,'duel-inline-focus-'+width)
    console.log('Inline training focus at',width,focus)
    await clock.press('Home')
    assert.equal(await clock.inputValue(),'0')
  }
  // Reconstruct quarter times independently from the submitted observations.
  // Use the same rounded display units to check both the shortcut and table.
  function quarters(id){
    const {timeMs,points}=runs.get(id)
    let previous=0
    return [15,30,45,60].map(target=>{
      let lo=0,hi=timeMs
      for(let step=0;step<40;step++){
        const mid=(hi+lo)/2
        if(atTime(points,mid)<target)lo=mid
        else hi=mid
      }
      const stamp=target===60?timeMs:Math.round(hi)
      const row={from:previous,cs:Math.round((stamp-previous)/10),label:(target-15)+'–'+target+' m'}
      previous=stamp
      return row
    })
  }
  async function inspectMovingGain(page){
    const rival=quarters(peer)
    const [best,next]=quarters(host).map((row,i)=>({...row,gain:rival[i].cs-row.cs}))
      .sort((a,b)=>b.gain-a.gain)
    assert.ok(best.from>0&&best.gain>0&&best.gain>next.gain,'Host must have one later strongest gain')
    const panel=page.locator('.st-timeline.aero-glass')
    const gain=panel.locator('.st-gain')
    const clock=panel.getByRole('slider',{name:'Zeit im Replay',exact:true})
    assert.equal(await gain.locator('b').textContent(),best.label)
    assert.equal(await gain.locator('strong').textContent(),'Du '+(best.gain/100).toFixed(2).replace('.',',')+' s schneller')
    await clock.press('Home')
    assert.equal(await clock.inputValue(),'0')
    await panel.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    // Click on the first moving frame inside the page. Another protocol
    // round trip could consume the whole race on a busy software renderer.
    await button(panel,'Replay starten').click()
    await page.waitForFunction(()=>{
      const panel=document.querySelector('.st-timeline.aero-glass')
      const time=panel?.querySelector('.st-transport input')
      if(!time||!time.valueAsNumber)return false
      const gain=panel.querySelector('.st-gain')
      const r=gain.getBoundingClientRect()
      if(!panel.querySelector('button[aria-label="Pause"]')||gain.disabled||
        !gain.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
        throw Error('Section jump unavailable during playback')
      gain.click()
      return true
    },null,{timeout:10000})
    await button(panel,'Replay starten').waitFor()
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    assert.ok(Math.abs(Number(await clock.inputValue())-best.from)<=1,'Replay must pause at '+best.from+' ms')
    assert.equal(await gain.getAttribute('aria-current'),'time')
    console.log('Inline moving section gain',best)
    await review(page,'duel-inline-gain-zoe')
    await clock.press('Home')
    assert.equal(await clock.inputValue(),'0')
    assert.equal(await gain.getAttribute('aria-current'),null)
  }
  async function inspect(actor,compact=false){
    const page=clients.get(actor)
    const lane=page.locator('.st-timeline.aero-glass '+pair)
    const name=actor===host?'zoe':'zak'
    await lane.waitFor({timeout:15000})
    assert.ok(taken.has(actor))
    // Custom kits have no exact sheet. Check the actual inline WebGL draw
    // before changing the motion preference or opening the large player.
    await assertPairKits(lane,actor,192)
    await checkPanel(page)
    await checkDuelArt(page.locator('.st-result'),results.get(actor).time_ms<results.get(actor===host?peer:host).time_ms)
    assert.deepEqual(await page.evaluate(()=>window.qaFinishFrames),[])
    if(actor===host){
      await review(page,'duel-inline-'+name)
      await inspectMovingGain(page)
    }
    if(actor===peer)await inspectInlineFlags(page,lane,compact)
    await page.emulateMedia({reducedMotion:'no-preference'})
    assert.equal(await page.evaluate(()=>window.teamDraws),undefined)
    // Count requests for expansion only. Returning to the smaller canvas
    // may separately load assets for its two newly mounted renderers.
    const requests=[]
    const monitor=req=>{
      const path=new URL(req.url()).pathname
      if(path.endsWith('-comic.bin'))requests.push(path)
    }
    const frames=await page.evaluateHandle(observeReplayFrames)
    const checks=watchReplayChecks(page)
    page.on('request',monitor)
    try{
      await inspectPair(page,actor,compact)
    }catch(error){
      console.error('Full-screen duel',name,compact?'compact':'standard',await page.evaluate(()=>{
        const controls=document.querySelector('.duel-pair-controls')
        const dialog=document.querySelector('dialog.st-theater')
        return {visibility:document.visibilityState,online:navigator.onLine,controls:!!controls,
          status:controls?.querySelector('[role=status]')?.textContent,dialog:dialog?.open,
          pair:!!document.querySelector('.st-lane[data-pair=duel]')}
      }))
      throw error
    }finally{
      checks.stop()
      page.off('request',monitor)
      try{
        const data=await frames.evaluate(finish=>finish())
        console.log('Replay timing',name,compact?'compact':'standard',JSON.stringify({checks:checks.read(),...data}))
      }finally{await frames.dispose()}
    }
    assert.deepEqual(requests.sort(),['/street/athletes/zak-comic.bin','/street/athletes/zoe-comic.bin'])
    await review(page,'duel-expanded-'+name+(compact?'-320':''))
    if(actor===peer&&!compact){
      await button(page,'Replay schließen').click()
      await assertPairKits(lane,actor,192)
      await review(page,'duel-inline-'+name)
      await review(page,'duel-inline')
    }
    assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),runnerKey(actor)),sharedLook(actor))
  }
  async function inspectPair(page,actor,compact){
    const theater=page.getByRole('dialog',{name:'Sprint-Replay',exact:true})
    const lane=theater.locator(pair)
    const clock=theater.getByRole('slider',{name:'Zeit im Replay',exact:true})
    if(compact){
      // Hold only the second runner. Pause on the first committed clock
      // update so the test is independent of the software renderer's FPS.
      assert.equal(actor,peer)
      const delayed='**/street/athletes/zoe-comic.bin'
      let release
      const gate=new Promise(resolve=>{release=resolve})
      const hold=async route=>{await gate;await route.fallback()}
      await page.route(delayed,hold)
      try{
        await button(page,'Replay vergrößern').click()
        await lane.locator('[data-side=own] canvas[data-live=true]').waitFor({timeout:15000})
        await theater.evaluate(el=>{
          const status=el.querySelector('.st-clock span')
          const observer=new MutationObserver(()=>{
            observer.disconnect()
            el.querySelector('button[aria-label="Pause"]').click()
          })
          observer.observe(status,{childList:true,subtree:true,characterData:true})
        })
        await button(theater,'Replay starten').click()
        await button(theater,'Replay starten').waitFor()
        assert.equal(await theater.locator('.st-clock span').textContent(),'3D lädt …')
        assert.equal(await clock.inputValue(),'0')
      }finally{
        release()
        await page.unroute(delayed,hold)
      }
      await lane.locator('[data-side=rival] canvas[data-live=true]').waitFor({timeout:15000})
      await theater.locator('.st-clock span').filter({hasText:'Startposition'}).waitFor()
      assert.equal(await clock.inputValue(),'0')
    }else await button(page,'Replay vergrößern').click()
    const first=runs.get(host).timeMs,last=runs.get(peer).timeMs
    assert.ok(first<last)
    assert.equal(await clock.getAttribute('max'),String(last))
    const sides=await assertPairKits(lane,actor,288)
    // Check both arrivals, a completed pass and the earlier pursuit
    // from both perspectives against the submitted observations.
    const chase=pursuitMs
    const ids=actor===host?[host,peer]:[peer,host]
    const comparison=theater.locator('.st-pair-times')
    const rows=comparison.locator('button')
    assert.deepEqual(await comparison.locator('div span').allTextContents(),['Du','Rivale'])
    assert.equal(await rows.count(),4)
    await inspectReplayControls(theater)
    const sections=ids.map(quarters)
    for(const [laneIndex,track] of sections.entries()){
      for(const [i,{cs}] of track.entries()){
        const expected=(cs/100).toFixed(2).replace('.',',')+' s'
        assert.equal(await rows.nth(i).locator('b').nth(laneIndex).textContent(),expected)
      }
    }
    async function checkSections(ms){
      const i=sections[0].findLastIndex(row=>row.from<=ms)
      const {label,cs}=sections[0][i],delta=sections[1][i].cs-cs
      assert.notEqual(delta,0)
      assert.equal(await rows.nth(i).getAttribute('aria-current'),'step')
      assert.equal(await comparison.locator('.st-pair-insight').textContent(),
        label+' '+(delta>0?'Du':'Rivale')+' '+(Math.abs(delta)/100).toFixed(2).replace('.',',')+' s schneller')
      await comparison.evaluate(async panel=>{
        await document.fonts.ready
        const box=panel.getBoundingClientRect(),range=document.createRange()
        const header=panel.querySelector('.st-pair-insight')
        const names=[...panel.querySelectorAll('div > *')].filter(node=>node.getClientRects().length)
        const compactGrid=innerHeight<=620&&innerWidth<=innerHeight
        const expected=compactGrid?'Du Rivale Du Rivale':'Abschnitt Du Rivale'
        const titles=names.map(node=>node.textContent).join(' ')
        if(titles!==expected)throw Error('Unexpected section labels at '+innerWidth+': '+titles)
        for(const label of [header,...names]){
          if(label.scrollWidth>label.clientWidth+1)
            throw Error('Clipped '+label.textContent+' at '+innerWidth+': '+label.scrollWidth+' of '+label.clientWidth)
        }
        if(innerWidth===568&&innerHeight===320){
          const player=panel.closest('.st-timeline')
          for(const node of player.querySelectorAll('.st-cuts button,.st-reconstruction')){
            const r=node.getBoundingClientRect()
            if(r.bottom>innerHeight+1||r.top<0)throw Error('Outside landscape replay at '+r.bottom+': '+node.textContent)
          }
        }
        // Cover the decimal quarters of a 50 m replay with the longest
        // label format. Never replace the live split or insert a fake time.
        const probe=header.cloneNode(false)
        probe.setAttribute('aria-hidden','true')
        Object.assign(probe.style,{position:'absolute',visibility:'hidden',width:header.getBoundingClientRect().width+'px'})
        const text=document.createElement('strong')
        text.textContent='Rivale 120,08 s schneller'
        probe.append('37,5–50 m ',text)
        header.after(probe)
        try{
          if(probe.scrollWidth>probe.clientWidth+1||probe.offsetHeight>header.offsetHeight+1)
            throw Error('Long split label at '+innerWidth+' needs '+probe.scrollWidth+' of '+probe.clientWidth)
        }finally{probe.remove()}
        function checkRow(row,visible){
          const r=row.getBoundingClientRect()
          if(r.height<44||row.scrollWidth>row.clientWidth+1||visible&&(r.left<box.left||r.right>box.right||
            !row.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))))
            throw Error('Unreachable section at '+innerWidth+': '+row.textContent)
          for(const cell of row.querySelectorAll('span,b')){
            range.selectNodeContents(cell)
            if(cell.firstElementChild?.matches('svg'))range.setStartAfter(cell.firstElementChild)
            const bounds=cell.getBoundingClientRect(),text=range.getBoundingClientRect()
            // React can render the distance and unit in separate text nodes.
            if(!text.width||bounds.left<r.left-1||bounds.right>r.right+1||
              [...range.getClientRects()].some(line=>line.top>text.top+1)||
              text.left<bounds.left-1||text.right>bounds.right+1||cell.scrollWidth>cell.clientWidth+1)
              throw Error('Clipped section at '+innerWidth+': '+cell.textContent)
          }
        }
        for(const row of panel.querySelectorAll('button'))checkRow(row,true)
        // Stress both time columns with the winner's flag still in place.
        const source=panel.querySelector('button:has(svg)')
        const longRow=source.cloneNode(true)
        longRow.setAttribute('aria-hidden','true')
        longRow.tabIndex=-1
        longRow.querySelector('span').textContent='37,5–50 m'
        Object.assign(longRow.style,{position:'absolute',visibility:'hidden',width:source.getBoundingClientRect().width+'px'})
        source.after(longRow)
        try{
          for(const time of ['14,00 s','104,00 s']){
            longRow.dataset.timeChars=String(time.length)
            for(const cell of longRow.querySelectorAll('b'))cell.lastChild.textContent=time
            checkRow(longRow,false)
          }
        }finally{longRow.remove()}
      })
    }
    // Locate the interpolated crossover independently of the bookmark.
    // The host is behind at 5.25 s and clearly ahead at 7.6 s.
    const delta=t=>atTime(runs.get(host).points,t)-atTime(runs.get(peer).points,t)
    const nearest=nearestPassTicks(delta,chase,7600)
    const pass=button(theater,'Überholszene in Zeitlupe')
    const close=button(theater,'Replay schließen')
    const tempo=button(theater,'Wiedergabetempo')
    await pass.waitFor({timeout:5000})
    async function checkPassHeader(){
      assert.ok(await pass.evaluate(async el=>{
        await document.fonts.ready
        const title=el.previousElementSibling,close=el.nextElementSibling
        const badge=el.querySelector('span'),r=el.getBoundingClientRect()
        if(badge?.textContent!=='0,25×'||!badge.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return false
        const rate=badge.getBoundingClientRect()
        if(rate.width<=0||rate.left<r.left||rate.right>r.right||rate.top<r.top||rate.bottom>r.bottom)return false
        return r.left>=title.getBoundingClientRect().right&&r.right<=close.getBoundingClientRect().left&&
          title.scrollWidth<=title.clientWidth+1&&[el,close].every(node=>{
            const box=node.getBoundingClientRect()
            return box.height>=44&&box.width>=44&&box.right<=innerWidth&&node.scrollWidth<=node.clientWidth+1&&
              node.scrollHeight<=node.clientHeight+1&&[box.left+4,box.right-4].every(x=>
                node.contains(document.elementFromPoint(x,box.top+box.height/2)))
          })
      }),'Overtake and close must fit beside the title and remain separately tappable')
    }
    async function pausedPass(){
      await button(theater,'Replay starten').waitFor()
      const [held,painted]=await theater.evaluate(async dialog=>{
        const frame=()=>({
          ms:dialog.querySelector('input[aria-label="Zeit im Replay"]').valueAsNumber,
          clock:dialog.querySelector('.st-clock').textContent,
          positions:['own','rival'].map(side=>Number(dialog.querySelector('[data-side='+side+']').dataset.m))
        })
        const held=frame()
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
        return [held,frame()]
      })
      assert.deepEqual(painted,held,'Pause must hold the overtake clock and both athletes')
      assert.equal(await tempo.textContent(),'0,25×')
      return held
    }
    await checkPassHeader()
    const keyboard=actor===host
    if(keyboard){
      await close.focus()
      await page.keyboard.press('Shift+Tab')
      assert.ok(await pass.evaluate(el=>el===document.activeElement))
    }
    // Pause on the first committed UI change before frame rate affects
    // the clock. A restart from either perspective uses the same stamp.
    await pass.evaluate(el=>{
      const dialog=el.closest('dialog')
      const observer=new MutationObserver(()=>{
        const pause=dialog.querySelector('button[aria-label="Pause"]')
        if(!pause)return
        clearTimeout(deadline)
        observer.disconnect()
        pause.click()
      })
      const deadline=setTimeout(()=>observer.disconnect(),9000)
      observer.observe(dialog,{subtree:true,attributes:true,attributeFilter:['aria-label']})
    })
    if(keyboard)await page.keyboard.press('Enter')
    else await pass.click()
    const start=await pausedPass()
    const passMs=start.ms+750
    assert.ok(nearest.includes(passMs),'Overtake '+passMs+' ms must match '+nearest.join(' or ')+' ms')
    sharedPassMs??=passMs
    assert.equal(passMs,sharedPassMs,'Both perspectives and the compact player must agree exactly')
    assert.ok(start.positions.every((m,i)=>Math.abs(m-atTime(runs.get(ids[i]).points,start.ms))<.001))
    await inspectLiveLead(theater,sides,start.positions,'Rivale')
    if(keyboard){
      assert.ok(await pass.evaluate(el=>el===document.activeElement))
      await page.keyboard.press('Tab')
      assert.ok(await close.evaluate(el=>el===document.activeElement))
    }
    if(compact){
      // Restart the cut while it is actually playing. Let the app clock,
      // not a slider seek, carry both runners past the crossover.
      await pass.click()
      const progress=async target=>page.waitForFunction(t=>{
        const bar=document.querySelector('dialog[open] input[aria-label="Zeit im Replay"]')
        return bar&&Number(bar.value)>=t
      },target,{timeout:10000})
      await progress(passMs-540)
      await button(theater,'Pause').waitFor()
      assert.equal(await pass.evaluate(el=>new Promise((resolve,reject)=>{
        const bar=el.closest('dialog').querySelector('input[aria-label="Zeit im Replay"]')
        const observer=new MutationObserver(()=>{
          clearTimeout(deadline)
          observer.disconnect()
          resolve(Number(bar.value))
        })
        const deadline=setTimeout(()=>{
          observer.disconnect()
          reject(new Error('Restart did not commit a new overtake time'))
        },9000)
        observer.observe(bar,{attributes:true,attributeFilter:['aria-valuetext']})
        el.click()
      })),passMs-750)
      // Pause on the actual committed overtake frame, without a second
      // Playwright round trip while software WebGL is drawing both lanes.
      await page.waitForFunction(target=>{
        const dialog=document.querySelector('dialog[open].st-theater')
        const bar=dialog?.querySelector('input[aria-label="Zeit im Replay"]')
        const pause=dialog?.querySelector('button[aria-label="Pause"]')
        if(!bar||!pause||Number(bar.value)<target)return false
        pause.click()
        return true
      },passMs+200,{timeout:12000})
      const after=await pausedPass()
      assert.ok(after.ms>=passMs+200)
      assert.ok(after.positions[1]>after.positions[0],'The guest must see the host go ahead in continuous playback')
      // Continuous playback uses fractional milliseconds. The range snaps
      // to a whole tick, so compare the displayed lead to the rendered lanes.
      await inspectLiveLead(theater,sides,after.positions,'Rivale')
    }
    async function resetTempo(){
      assert.equal(await tempo.textContent(),'0,25×')
      await tempo.click()
      assert.equal(await tempo.textContent(),'1×')
    }
    if(!compact){
      await resetTempo()
      await inspectFinishJumps(theater,runs.get(ids[0]).timeMs,runs.get(ids[1]).timeMs,'duel')
    }
    let finishView
    for(const t of [passMs,first,Math.round((first+last)/2),last,7600,chase]){
      if(t===passMs)await inspectPairPixels(clock,t)
      else await clock.evaluate((input,t)=>{
        input.valueAsNumber=t
        input.dispatchEvent(new Event('input',{bubbles:true}))
        return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      },t)
      assert.equal(Number(await clock.inputValue()),t)
      const positions=await Promise.all(sides.map(side=>side.evaluate(el=>Number(el.dataset.m))))
      assert.ok(positions.every((m,i)=>Math.abs(m-atTime(runs.get(ids[i]).points,t))<.001))
      if(t===chase)await checkSections(t)
      if(t===passMs){
        assert.ok(Math.abs(positions[0]-positions[1])<.01)
        assert.equal(await theater.locator('.st-clock span').textContent(),'Gleichauf')
        assert.ok(await lane.evaluate(el=>{
          const [back,front]=[...el.querySelectorAll('.st-pacer')].map(p=>p.getBoundingClientRect())
          const bars=[...el.querySelectorAll('.st-pair-bar')].map(b=>b.getBoundingClientRect())
          const track=el.getBoundingClientRect()
          return Math.abs(back.left-front.left)<1 && back.top<front.top &&
            bars[0].top<track.top+track.height*.1 &&
            bars[1].top>track.top+track.height*.9
        }),'A pass must align both runners with the two distance bars outside the shared race')
        if(compact){
          const viewport=page.viewportSize()
          const large=await page.addStyleTag({content:'html{font-size:125% !important}'})
          try{
            for(const [width,height] of [[320,568],[568,320]]){
              if(width!==viewport.width)await page.setViewportSize({width,height})
              assert.deepEqual(await page.evaluate(()=>[innerWidth,innerHeight,getComputedStyle(document.documentElement).fontSize]),[width,height,'20px'])
              await checkPassHeader()
              assert.equal((await pausedPass()).ms,passMs)
              await review(page,'duel-expanded-pass-'+width+'-large')
              await inspectFinishWidth(theater,width)
              await checkSections(passMs)
              const labels=await theater.evaluate(dialog=>{
                const names=dialog.querySelectorAll('.st-pair-label strong,.st-pair-insight')
                return Array.from(names,node=>{
                  const range=document.createRange()
                  range.selectNodeContents(node.firstChild)
                  const text=range.getBoundingClientRect()
                  const bounds=(node.closest('button')??node).getBoundingClientRect()
                  const right=(node.querySelector('svg')??node).getBoundingClientRect().right
                  return range.getClientRects().length===1 && text.left>=bounds.left-1 &&
                    Math.max(text.right,right)<=bounds.right+1 && node.scrollWidth<=node.clientWidth+1
                })
              })
              assert.deepEqual(labels,[true,true,true],'Both lane names and the split heading must fit on one line')
              if(width===320)await inspectReplayControls(theater)
            }
          }finally{
            await large.evaluate(node=>node.remove())
            await page.setViewportSize(viewport)
          }
          await resetTempo()
        }
      }
      if(t===passMs||t===chase){
        assert.ok(await lane.evaluate(el=>{
          const track=el.getBoundingClientRect()
          const runners=[...el.querySelectorAll('canvas[data-live]')].map(c=>c.getBoundingClientRect())
          return runners.length===2 && runners.every(r=>r.height>0 && r.top>=track.top-1 &&
            r.bottom<=track.bottom+1 && r.left+r.width/2>=track.left && r.left+r.width/2<=track.right) &&
            runners[1].top-runners[0].top>track.height*.27
        }),'Both profile canvases must stay inside the stadium vertically with room between heads')
      }
      if(t>=first){
        const [line,behind,stadium,...flags]=await lane.evaluate((el,winner)=>{
          const x=selector=>el.querySelector(selector).getBoundingClientRect().left
          return [x('[data-side='+winner+'] .st-pacer'),x('[data-side]:not([data-side='+winner+']) .st-pacer'),x('.st-stadium'),
            ...Array.from(el.querySelectorAll('.st-pair-line'),flag=>flag.getBoundingClientRect().left)]
        },ids[0]===host?'own':'rival')
        assert.equal(flags.length,2)
        assert.ok(flags.every(x=>Math.abs(x-line)<1),'Both finish flags should align with the winner')
        const gap=60-positions[ids.indexOf(peer)]
        if(t===first){
          assert.ok(line>behind&&gap>0)
          finishView={line,behind,stadium,gap}
        }
        assert.equal(line,finishView.line)
        assert.equal(stadium,finishView.stadium)
        const expected=(finishView.line-finishView.behind)*gap/finishView.gap
        assert.ok(Math.abs(line-behind-expected)<1,'Trailing athlete must close the measured gap to the fixed line')
      }
      if(t===first||t===last){
        const winner=t===first?host:peer
        const displayed=duelComparison(first,last)
        const expected=t===first?displayed.mine:displayed.rival
        const arriving=sides[ids.indexOf(winner)]
        assert.equal(await arriving.locator('.st-pair-label b').textContent(),expected)
        assert.equal(await theater.locator('.st-clock b').textContent(),expected)
        assert.ok((await clock.getAttribute('aria-valuetext')).startsWith(expected+' · '))
        const leader=actor===host?'Du':'Rivale'
        const liveGap=Math.abs(positions[0]-positions[1]).toFixed(1).replace('.',',')+' m'
        assert.equal(await theater.locator('.st-clock span').textContent(),leader+' +'+(t===first?liveGap:displayed.gap))
        if(t===first){
          const behind=sides[ids.indexOf(peer)]
          assert.notEqual(await behind.locator('.st-pair-pace small').textContent(),'Im Ziel')
          assert.notEqual(await behind.locator('.st-pair-label b').textContent(),'60,0 m')
        }
        if(compact){
          const cdp=await page.context().newCDPSession(page)
          try{
            const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality:80})
            const file=t===first?'../duel-arrival-320.webp':'../duel-second-arrival-320.webp'
            await writeFile(resolve(output,file),Buffer.from(data,'base64'))
          }finally{await cdp.detach()}
        }
      }
      if(t===7600||t===chase){
        assert.equal(await lane.locator('.st-pair-line').count(),0)
        const ahead=positions[0]>positions[1]?ids[0]:ids[1]
        assert.equal(ahead,t===chase?peer:host)
        await inspectLiveLead(theater,sides,positions,'Rivale')
      }
      if(t!==chase)assert.equal(await lane.locator('.st-pair-cue').count(),0)
    }
    for(const [i,side] of sides.entries()){
      const at=t=>atTime(runs.get(ids[i]).points,t)
      const speed=(at(chase)-at(chase-1000)).toFixed(1).replace('.',',')
      assert.equal(await side.locator('.st-pair-pace small').textContent(),'Ø '+speed+' m/s')
    }
    const cue=sides[ids.indexOf(host)].locator('.st-pair-cue')
    assert.equal(await cue.textContent(),actor===host?'Holst auf und legst zu':'Holt auf und legt zu')
    assert.ok(await cue.locator('svg').isVisible())
    assert.ok(await cue.evaluate(el=>{
      const row=el.closest('.st-pair-label').getBoundingClientRect()
      const pace=el.previousElementSibling.getBoundingClientRect()
      const box=el.getBoundingClientRect()
      return box.top>=pace.bottom-.1&&box.bottom<=row.bottom&&box.right<=row.right
    }),'Chase must fit below the average pace and outside the track')
    if(actor===host||compact){
      const cdp=await page.context().newCDPSession(page)
      try{
        for(const quality of [68,48,28]){
          const {data}=await cdp.send('Page.captureScreenshot',{format:'webp',quality})
          const image=Buffer.from(data,'base64')
          if(image.length<(compact?70000:90000)){
            await writeFile(resolve(output,compact?'../duel-pair-320.webp':'../duel-pair.webp'),image)
            break
          }
          assert.ok(quality>28,'Shared replay image exceeds review budget')
        }
      }finally{await cdp.detach()}
    }
  }
  async function localOnly(actor){
    const page=clients.get(actor)
    await page.locator(pair).waitFor({state:'detached'})
    assert.equal(await page.locator('dialog[open].st-theater,[data-side=rival],.st-gain').count(),0)
    const local=page.locator('section.account-replay').getByRole('slider',{name:'Zeit im Replay'})
    const ms=results.get(actor).time_ms
    const time=duelComparison(ms,results.get(actor===host?peer:host).time_ms).mine
    assert.equal(await local.getAttribute('max'),String(ms))
    assert.equal(await page.locator('.account-replay .st-cuts button:last-child span').textContent(),time)
  }
  const replayClock=page=>page.locator('section.account-replay input[aria-label="Zeit im Replay"]')
  async function pausedAt(page,expected){
    assert.equal(Number(await replayClock(page).inputValue()),expected)
    assert.ok(await button(page,'Replay starten').isVisible())
  }
  async function suspend(actor){
    const page=clients.get(actor)
    if(actor===host)await page.context().setOffline(true)
    else await page.evaluate(()=>{
      // Capacitor 8.6.2 forwards the scene transition to document. It can
      // arrive while the page is still visible and before any pagehide.
      const lanes='dialog[open].st-theater,[data-side=rival]'
      const audio=document.createElement('audio')
      document.body.append(audio)
      audio.dispatchEvent(new Event('pause',{bubbles:true}))
      audio.remove()
      if(!document.querySelector(lanes))throw Error('Media pause hid the duel')
      document.dispatchEvent(new Event('pause'))
      if(document.querySelector(lanes))throw Error('Shared lanes remained during scene suspension')
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
    })
    await page.getByText(/Vergleich pausiert/).waitFor()
    await localOnly(actor)
    await button(page.locator('.st-result'),'Zur Karte').waitFor()
    suspended.add(actor)
    taken.delete(actor)
  }
  async function resume(actor){
    const page=clients.get(actor)
    suspended.delete(actor)
    resuming.set(actor,'status')
    if(actor===host)await page.context().setOffline(false)
    else await page.evaluate(()=>document.dispatchEvent(new Event('resume')))
    await page.locator(pair).waitFor({timeout:15000})
    await page.locator('.st-result').getByRole('button',{name:/Revanche/i}).waitFor()
    assert.ok(taken.has(actor)&&!resuming.has(actor))
  }
  async function reconnectAfterError(page){
    failNextPoll=true
    const notice=page.getByText(/Freigabe konnte nicht geprüft werden/)
    await notice.waitFor({timeout:15000})
    assert.ok(!failNextPoll&&awaitingRetry)
    const seek=3600
    await replayClock(page).evaluate((input,t)=>{
      input.valueAsNumber=t
      input.dispatchEvent(new Event('input',{bubbles:true}))
    },seek)
    await suspend(host)
    suspended.delete(host)
    await page.context().setOffline(false)
    await notice.waitFor()
    // The rematch contact check resumes independently. It must not
    // reauthorize the comparison or keep the rematch button hidden.
    await page.locator('.st-result').getByRole('button',{name:/Revanche/i}).waitFor()
    await localOnly(host)
    await pausedAt(page,seek)
    assert.ok(await button(page,'Freigabe widerrufen').isVisible())
    await checkPanel(page)
    await review(page,'duel-inline-reconnected')
    assert.ok(awaitingRetry&&!taken.has(host))
    resuming.set(host,'status')
    await button(page,'Erneut prüfen').click()
    await page.locator(pair).waitFor({timeout:15000})
    assert.ok(!awaitingRetry&&taken.has(host)&&!resuming.has(host))
    await pausedAt(page,seek)
    await assertPairKits(page.locator(pair),host,192)
    await review(page,'duel-inline-reconnected-approved')
  }
  async function interruptPlayback(page,playhead){
    // Keep the real clock and the normal grant. Start the lanes only once
    // the next status POST reaches the fixture, then fail it during motion.
    await playhead.evaluate(input=>{
      input.valueAsNumber=500
      input.dispatchEvent(new Event('input',{bubbles:true}))
    })
    const tempo=button(page,'Wiedergabetempo')
    for(let i=0;i<4;i++)await tempo.click()
    assert.equal(await tempo.textContent(),'0,25×')
    // A previous status request can still be in flight after the seek and
    // tempo changes. Wait for a successful poll before arming the next one.
    const statusResponse=response=>{
      const req=response.request()
      return new URL(response.url()).pathname==='/rest/v1/rpc/duel_replay'&&
        req.method()==='POST'&&req.postDataJSON()?.p_action==='status'
    }
    const approved=await page.waitForResponse(statusResponse,{timeout:15000})
    assert.equal(approved.status(),200)
    assert.equal((await approved.json()).state,'ready')
    assert.ok(await page.locator(pair).isVisible())
    await playhead.evaluate(input=>{
      const observer=new MutationObserver(records=>{
        for(const record of records)for(const node of record.removedNodes){
          if(!node.contains(input))continue
          observer.disconnect()
          // The range input displays whole milliseconds. Keep no opponent
          // values, model data or DOM references beyond this callback.
          window.qaRemovedClock=node.querySelector('button[aria-label="Pause"]')?input.valueAsNumber:null
          return
        }
      })
      observer.observe(input.closest('.duel-pair-replay'),{childList:true})
    })
    const checks=watchReplayChecks(page)
    const armed=performance.now()
    let moving=false,delivered=false
    beforeFailure=async()=>{
      await button(page,'Replay starten').click()
      await page.waitForFunction(()=>{
        const panel=document.querySelector('.duel-pair-replay')
        const input=panel?.querySelector('input[aria-label="Zeit im Replay"]')
        return input?.valueAsNumber>500&&!!panel.querySelector('button[aria-label="Pause"]')&&
          panel.querySelectorAll('.st-lane[data-pair=duel] [data-side]').length===2
      })
      moving=true
    }
    failNextPoll=true
    try{
      await Promise.all([
        page.waitForResponse(statusResponse,{timeout:15000}).then(response=>{
          assert.equal(response.status(),502)
          delivered=true
        }),
        page.getByText(/Freigabe konnte nicht geprüft werden/).waitFor({timeout:15000})
      ])
      assert.ok(moving&&delivered&&!failNextPoll&&awaitingRetry)
      await localOnly(host)
    }finally{
      beforeFailure=undefined
      checks.stop()
      console.log('Replay interruption',JSON.stringify({elapsedMs:Math.round(performance.now()-armed),
        moving,failureDelivered:delivered,checks:checks.read()}))
    }
    const held=await page.evaluate(()=>{
      const time=window.qaRemovedClock
      delete window.qaRemovedClock
      return time
    })
    assert.ok(Number.isSafeInteger(held)&&held>500&&held<runs.get(host).timeMs)
    const paused=async()=>{
      assert.equal(Number(await playhead.inputValue()),held)
      assert.ok(await button(page,'Replay starten').isVisible())
    }
    await paused()
    await review(page,'duel-inline-motion-lost')
    await paused()
    assert.ok(taken.delete(host))
    resuming.set(host,'status')
    await button(page,'Erneut prüfen').click()
    await page.locator(pair).waitFor({timeout:15000})
    assert.ok(taken.has(host)&&!resuming.has(host))
    await assertPairKits(page.locator(pair),host,192)
    await paused()
    await review(page,'duel-inline-motion-restored')
  }
  async function compare(){
    assert.equal(runs.size,0)
    for(const actor of [host,peer]){
      const page=clients.get(actor)
      opened.add(actor)
      await button(page,'Gemeinsames Replay').click()
      const traceOnly=button(page,'Meine Spur freigeben')
      const share=button(page,'Spur mit Look freigeben')
      if(actor===host){
        const controls=page.locator('.duel-pair-controls')
        await controls.getByRole('status').filter({hasText:'Dieser Server bietet noch kein gemeinsames Replay an.'}).waitFor()
        assert.equal(await share.count(),0)
        assert.equal(await traceOnly.count(),0)
        assert.equal(supported.size,0)
        assert.equal(await button(page,'Freigabe widerrufen').count(),0)
        assert.equal(available.size,0)
        assert.equal(runs.size,0)
        await localOnly(actor)
        await button(controls,'Erneut prüfen').click()
      }
      await share.waitFor()
      assert.ok(available.has(actor)&&supported.has(actor))
      assert.ok(await traceOnly.isVisible())
      await checkPanel(page)
      for(const action of [share,traceOnly]){
        assert.ok(await action.evaluate(el=>el.getAttribute('aria-describedby')?.split(' ')
          .some(id=>document.getElementById(id)?.textContent.includes('10 Minuten'))))
      }
      if(actor===host){
        await page.locator('.duel-pair-controls').scrollIntoViewIfNeeded()
        await review(page,'duel-inline-consent')
      }
      assert.ok(await share.evaluate(el=>el.getAttribute('aria-describedby')?.split(' ')
        .some(id=>document.getElementById(id)?.textContent.includes('Profilfoto bleibt privat'))))
      assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),runnerKey(actor)),sharedLook(actor))
      assert.equal(runs.size,consent.size)
      assert.equal(await page.locator(pair).count(),0)
      consent.add(actor)
      await share.click()
      await button(page,'Freigabe widerrufen').waitFor()
      assert.ok(runs.has(actor))
      if(actor===host)assert.equal(await page.locator(pair).count(),0)
    }
    // Both sessions stay connected and polling. Check their fullscreen
    // controls in turn so one CI renderer only draws one pair at a time.
    await Promise.all([host,peer].map(id=>clients.get(id).locator(pair).waitFor({timeout:15000})))
    await inspect(peer)
    await inspect(host)
    // A lost status response must remove the peer even with both runners
    // on screen. Manual recovery requires a fresh status and a fresh take.
    const owner=clients.get(host)
    assert.ok(await owner.locator('dialog[open] '+pair).isVisible())
    const playhead=owner.locator('section.account-replay input[aria-label="Zeit im Replay"]')
    const chase=Number(await playhead.inputValue())
    assert.equal(chase,5250)
    failNextPoll=true
    await owner.getByText(/Freigabe konnte nicht geprüft werden/).waitFor({timeout:15000})
    assert.equal(failNextPoll,false)
    await localOnly(host)
    assert.equal(Number(await playhead.inputValue()),chase)
    assert.ok(await button(owner,'Replay starten').isVisible())
    assert.ok(await button(owner,'Vergleich schließen').evaluate(el=>el===document.activeElement))
    assert.equal(await button(owner,'Spur mit Look freigeben').count(),0)
    assert.ok(await button(owner,'Freigabe widerrufen').isVisible())
    assert.ok(await clients.get(peer).locator(pair).isVisible())
    await review(owner,'duel-inline-interrupted')
    // The owner can inspect another instant without access to the peer.
    // A freshly authorized comparison must honor this newer local seek.
    const requested=6000
    await playhead.evaluate((input,t)=>{
      input.valueAsNumber=t
      input.dispatchEvent(new Event('input',{bubbles:true}))
    },requested)
    assert.equal(Number(await playhead.inputValue()),requested)
    await localOnly(host)
    assert.ok(taken.delete(host))
    resuming.set(host,'status')
    await button(owner,'Erneut prüfen').click()
    await owner.locator(pair).waitFor({timeout:15000})
    assert.ok(taken.has(host)&&!resuming.has(host))
    const restored=await assertPairKits(owner.locator(pair),host,192)
    assert.equal(Number(await playhead.inputValue()),requested)
    assert.ok(await button(owner,'Replay starten').isVisible())
    for(const [index,id] of [host,peer].entries()){
      const m=Number(await restored[index].getAttribute('data-m'))
      assert.ok(Math.abs(m-atTime(runs.get(id).points,requested))<.001)
    }
    assert.deepEqual(await owner.evaluate(k=>JSON.parse(localStorage.getItem(k)),runnerKey(host)),sharedLook(host))
    await review(owner,'duel-inline-restored')
    await button(owner,'Replay starten').click()
    await owner.waitForFunction(t=>{
      const bar=document.querySelector('section.account-replay input[aria-label="Zeit im Replay"]')
      if(!bar||Number(bar.value)===t)return false
      if(Number(bar.value)<t)throw Error('Recovered comparison restarted at the line')
      document.querySelector('section.account-replay button[aria-label="Pause"]')?.click()
      return true
    },requested)
    await interruptPlayback(owner,playhead)
    // At the rival's later finish, only the host's own finish can survive.
    // The guest is still paused mid-race in the fullscreen player.
    await playhead.press('End')
    assert.equal(Number(await playhead.inputValue()),runs.get(peer).timeMs)
    const guest=clients.get(peer)
    assert.equal(Number(await replayClock(guest).inputValue()),pursuitMs)
    await Promise.all([host,peer].map(suspend))
    await pausedAt(owner,runs.get(host).timeMs)
    await pausedAt(guest,pursuitMs)
    // Both online and pageshow can precede the scene's foreground event.
    await guest.evaluate(()=>{
      window.dispatchEvent(new Event('online'))
      window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
    })
    await resume(host)
    await pausedAt(owner,runs.get(host).timeMs)
    await localOnly(peer)
    assert.ok(await button(clients.get(peer).locator('.st-result'),'Zur Karte').isVisible())
    assert.ok(await clients.get(peer).getByText(/Vergleich pausiert/).isVisible())
    assert.ok(!taken.has(peer))
    await resume(peer)
    await pausedAt(guest,pursuitMs)
    console.log('60 m pair: simulated Capacitor pause removed both lanes synchronously, pageshow waited for resume and fresh permission')
    await reconnectAfterError(owner)
    console.log('60 m pair: own finish, fullscreen position and manual seek preserved across suspension and fresh consent checks')
    await guest.setViewportSize({width:320,height:568})
    await inspect(peer,true)
    // The guest is still viewing both lanes when the host withdraws.
    revoking=true
    const retry=button(owner,'Freigabe widerrufen')
    await retry.click()
    const uncertain=owner.getByText(/Widerruf nicht bestätigt/)
    await uncertain.waitFor()
    await localOnly(host)
    for(const expected of [1,2]){
      await button(owner,'Vergleich schließen').click()
      await button(owner,'Gemeinsames Replay').click()
      await uncertain.waitFor()
      assert.equal(uncertainReads,expected)
      assert.equal(withdrawals,1)
      await localOnly(host)
      assert.ok(await guest.locator('dialog[open] '+pair).isVisible())
    }
    await retry.click()
    for(const [id,page] of clients){
      await page.getByText('Das gemeinsame Replay ist nicht verfügbar. Deine eigene Spur bleibt hier.',{exact:true})
        .waitFor({timeout:15000})
      await localOnly(id)
      if(id===peer)assert.ok(await button(page,'Vergleich schließen').evaluate(el=>el===document.activeElement))
      // After revocation only the local track remains. The personal finish
      // still has the same precision as the confirmed result above it.
      const clock=page.getByRole('slider',{name:'Zeit im Replay',exact:true})
      await page.locator('.account-replay .st-cuts button').last().click()
      const finish=await page.locator('.st-result .st-verdict b').textContent()
      assert.equal(Number(await clock.inputValue()),results.get(id).time_ms)
      assert.ok((await clock.getAttribute('aria-valuetext')).startsWith(finish+' · '))
    }
    await guest.setViewportSize({width:390,height:844})
    assert.ok(closed&&runs.size===0&&withdrawals===2)
    opened.clear()
  }
  return {opened,suspended,rpc,profile,review,join(actor,page){
    clients.set(actor,page)
    if(clients.size===2)done.resolve(compare())
    return done.promise
  }}
}

if(import.meta.main){
  const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
  const [dist, output] = process.argv.slice(2)
  assert.ok(dist && output)
  await mkdir(output,{recursive:true})
  const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:replayKit?['--enable-unsafe-swiftshader']:[]})
  try { await exerciseDuels(browser,resolve(dist),output) }
  finally { await browser.close() }
}

// A second read of a confirmed start must not open a new recovery window
// when the phone clock moves back during suspension. Only Date.now changes.
async function checkMissedReturn(page,lobby,duel,actor) {
  const missed=lobby.getByRole('button',{name:'START VERPASST',exact:true})
  await missed.waitFor()
  assert.ok(await missed.isDisabled())
  const fresh=page.waitForRequest(req=>{
    const url=new URL(req.url())
    return req.method()==='GET' && url.pathname==='/rest/v1/duels' &&
      url.searchParams.get('status')==='eq.matched' && url.searchParams.get('select')?.includes('start_at')
  })
  await page.evaluate(({start,id,actor})=>{
    // Observe the accepted row as well as its HTTP response. Seeing only
    // a disabled button while the second read is in flight is insufficient.
    const put=Storage.prototype.setItem
    Storage.prototype.setItem=function(key,value){
      put.call(this,key,value)
      if(key==='runnit:active-duel:v1:'+actor && value===id)window.acceptedAgain=Date.now()-start
    }
    const race='.race-arcade-countdown,.race-arcade-live,.race-arcade-finish'
    window.reentered=!!document.querySelector(race)
    new MutationObserver(records=>{
      for(const record of records)for(const node of record.addedNodes){
        if(node.matches?.(race)||node.querySelector?.(race))window.reentered=true
      }
    }).observe(document.body,{childList:true,subtree:true})
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'})
    document.dispatchEvent(new Event('visibilitychange'))
    const now=Date.now,shift=now()-start+2000
    Date.now=()=>now()-shift
    delete document.visibilityState
    document.dispatchEvent(new Event('visibilitychange'))
  },{start:Date.parse(duel.start_at),id:duel.id,actor})
  const response=await (await fresh).response()
  assert.equal(response?.status(),200)
  assert.deepEqual(await response.json(),[duel])
  await page.waitForFunction(()=>Number.isFinite(window.acceptedAgain))
  assert.ok(await page.evaluate(()=>window.acceptedAgain<10000),'the changed wall clock alone would permit this start')
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
  assert.equal(await page.evaluate(()=>window.reentered),false)
  assert.ok(await missed.isVisible() && await missed.isDisabled())
}

// The renderer may already be stuck. A second timeout while collecting a
// diagnostic must never hide the failed check or turn it into a pass.
export async function reportDuelFailure(error,context,capture,log=console.error){
  log('Duel check failed',context,error)
  try{
    await capture('failure',3000)
  }catch{
    log('Duel diagnostic screenshot unavailable')
  }
  throw error
}

async function exerciseDuels(browser,root,output) {
  // Run both clients against one shared contact state. A separate negative
  // run simulates a revoked contact instead of inventing asymmetric consent.
  const accepted=process.env.STREET_QA_REMATCH_BLOCKED!=='1'
  // STREET_QA_DUEL_60=1 isolates the two-account 60 m race. Keep the default
  // 60 m abort case intact and use a separate output directory for this run.
  const paired60=process.env.STREET_QA_DUEL_60==='1'
  const checkActivation=paired60 && process.env.RUNNIT_QA_951_CONTRACT==='true'
  const gaps=process.env.STREET_QA_REPLAY_GAP
  const both=gaps==='both'
  assert.ok(!both||!paired60,'Select either the isolated 60 m duel or the interrupted 100 m duel')
  const recoveryOnly=process.env.STREET_QA_DUEL_RECOVERY==='1'
  const distances=paired60?[60]:both?[100,60]:!accepted?[100,50]:recoveryOnly?[75,60]:[75,50,60,100]
  for (const distance of distances) {
    const paired = paired60 || distance === 100 || (!accepted && distance === 50)
    const denyLocation=distance===50 && !paired
    const deviceClock=paired && !paired60
    const results = new Map()
    const peerPrimed=paired60?Promise.withResolvers():null
    const hostConfirmed=paired60?Promise.withResolvers():null
    const hiddenStatus=paired60 && process.env.STREET_QA_DUEL_HIDDEN==='1' ? Promise.withResolvers() : null
    const peerAtFinish=paired60?Promise.withResolvers():null
    const waitingReplay=paired60?Promise.withResolvers():null
    const finalRead=paired60?Promise.withResolvers():null
    const names = {[host]:'AeroPilot',[peer]:'NeonRush'}
    const duel = {id:'20000000-0000-4000-8000-000000000001',host_user_id:host,challenger_user_id:peer,
      status:'matched',target_distance_m:distance,host_ready:false,challenger_ready:!paired,start_at:null}
    const missedReturn=recoveryOnly&&!paired&&distance===60
    if(missedReturn)Object.assign(duel,{host_ready:true,start_at:new Date(Date.now()-20000).toISOString()})
    const shared=paired60&&replayKit&&accepted&&!gaps?sharedDuelReplay(duel,results,output):null
    const bothFitted=shared?Promise.withResolvers():null
    let completedFittings=0
    // Two phones have independent GPUs. On the software renderer, avoid
    // piling simultaneous catalogue readbacks and independent slow-motion
    // inspections on one GPU. Race, barrier and two-lane playback stay live.
    let graphics=Promise.resolve()
    function inspectGraphics(work){
      const next=graphics.then(work)
      graphics=next.catch(()=>{})
      return next
    }
    async function participant(actor) {
      const touch=replayKit&&actor===peer
      const page = await browser.newPage({hasTouch:touch,viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
      const failures = [], mutations = []
      const other=actor===host?peer:host
      const version='30000000-0000-4000-8000-000000000001'
      const session_id='40000000-0000-4000-8000-'+actor.slice(-12)
      const token='header.'+Buffer.from(JSON.stringify({sub:actor,session_id})).toString('base64url')+'.sig'
      const user={id:actor,user_metadata:{display_name:names[actor]},app_metadata:{provider:'email'},aud:'authenticated'}
      const reads=[]
      const recovery=new Set()
      const showReadyError=paired60?Promise.withResolvers():null
      let readyLost=false,readyReads=0,readyLists=0,readStart=null
      const lostAbort=both && distance===60
      const abortProof=lostAbort?Promise.withResolvers():null
      let checkingAbort=false,abortReads=0,abortLists=0
      // The first result snapshot predates the failed acknowledgement.
      // A fresh successful read is available only on the manual status check.
      const beforeCommit=paired60&&actor===host?Promise.withResolvers():null
      const failRead=beforeCommit?Promise.withResolvers():null
      const confirmTime=beforeCommit?Promise.withResolvers():null
      // At 50 and 100 m the host sees the missing RPC in the lobby. The guest
      // enters countdown with a request still pending. Both use device time.
      // At 60 m both clocks recover before Ready.
      const lateClock=deviceClock && actor===peer ? Promise.withResolvers() : null
      let clockMissing=paired || denyLocation,clockFailures=0,clockSamples=0
      // Both reconnect and BFCache return revalidate the contact and replay.
      // Their two authenticated reads can interleave before either RPC.
      let verified=0
      function requireAuth(){
        assert.ok(verified>0)
        verified--
      }
      let finishStatus=null,finishReads=0,probes=0
      let hideDuel=false,resultsOffline=false
      let planning=false, ranking=false, rankingReads=0, menuOpen=true
      let missingReplay=!!shared&&actor===host
      let blockPlayer=!!beforeCommit && !hiddenStatus, deniedPlayerRequests=0
      page.on('pageerror', e=>failures.push(e.message))
      await page.routeWebSocket('**/*', socket=>socket.close())
      // An outage interrupts local playback evidence, not the other
      // runner or the server's subsequent confirmation of both times.
      const interrupt=paired && (both || (actor===peer && gaps==='1'))
      // Allow time for the first runner's lost response and subsequent
      // authenticated read before the shorter race is complete.
      const speed=actor===host?8:distance<=60?5:6
      // Separate local Creator choices for the two synthetic accounts. Neither
      // the replay nor the duel API may replace them with a shared default.
      const kit=actor===host?{model:1,top:8,hair:5,accent:0,fabric:2,accessory:7,face:1,skin:5,shoes:2,legs:7}
        :{model:0,top:6,accent:3,fabric:1,accessory:6,legs:4}
      if(replayKit)await page.addInitScript(watchProfileUploads)
      await page.addInitScript(([user,token,denied,speed,failureCode,outfit,pairedReplay])=>{
        if(outfit){
          const key='runnit:street:v1:'+JSON.stringify([user.id,'runner'])
          if(localStorage.getItem(key)===null)localStorage.setItem(key,JSON.stringify(outfit))
          // Check the colors bound at the actual Team draw. A successful
          // download or data attribute alone would also pass on a fallback.
          const elements=WebGL2RenderingContext.prototype.drawElements
          WebGL2RenderingContext.prototype.drawElements=function(mode,count,...rest){
            const result=elements.call(this,mode,count,...rest)
            if(window.teamDraws&&count>200000&&this.canvas.matches('.st-theater .st-replay-runner')){
              const program=this.getParameter(this.CURRENT_PROGRAM)
              const color=name=>{
                const loc=this.getUniformLocation(program,name)
                return loc&&Array.from(this.getUniform(program,loc),c=>Math.round(c*255))
              }
              const style=this.getUniformLocation(program,'style')
              window.teamDraws.push({offset:rest[1],style:style&&this.getUniform(program,style),
                accent:color('accentColor'),fabric:color('fabricColor'),skin:color('skinColor'),hair:color('hairColor')})
            }
            return result
          }
        }
        localStorage.setItem('sb-runnit-preview-auth-token', JSON.stringify({
          access_token:token,refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,user
        }))
        let start
        const fix = ()=>{
          if (document.querySelector('.race-arcade-live')) start ??= performance.now()
          const t=start===undefined?0:(performance.now()-start)/1000
          // Only the shared replay fixture starts the eventual winner
          // behind. Ramp from 2.5 to 9.5 m/s between seconds 3 and 4.
          const ramp=Math.max(0,Math.min(1,t-3))
          // The other runner banks a 3 m lead over their usual pace
          // and gives it back after 7 s, preserving the original finish.
          let m=t*speed
          if(pairedReplay==='chaser')m=2.5*t+3.5*ramp*ramp+7*Math.max(0,t-4)
          if(pairedReplay==='leader')m+=Math.min(t,3,Math.max(0,10-t))
          return {timestamp:Date.now(),coords:{latitude:10+m/111195,longitude:0,accuracy:3,
            altitude:null,altitudeAccuracy:null,heading:null,speed:null}}
        }
        Object.defineProperty(navigator,'geolocation',{value:{
          getCurrentPosition(cb,fail){setTimeout(()=>denied?fail({code:1}):cb(fix()),0)},
          watchPosition(cb,fail,options){
            let sent=false
            const id=setInterval(()=>{
              if(denied)return fail({code:1})
              if(failureCode && !sent && options?.timeout===5000 && performance.now()-start>2000){
                sent=true
                window.qaInterrupted=failureCode
                return fail({code:failureCode})
              }
              cb(fix())
            },500)
            if(options?.timeout===5000 && document.querySelector('.race-arcade-live')){
              window.qaRaceWatch=id
              window.qaRevokeLocation=()=>{
                fail({code:1})
                // A position and transient error already queued by the provider.
                cb(fix())
                fail({code:3})
              }
            }
            return id
          },
          clearWatch(id){
            if(id===window.qaRaceWatch)window.qaRaceWatch=null
            clearInterval(id)
          }
        }})
      },[user,token,denyLocation,speed,interrupt?(actor===host?2:3):null,shared?sharedLook(actor):replayKit?kit:null,shared?(actor===host?'chaser':'leader'):null])
      await page.route('**/*',async route=>{
        const req=route.request(), url=new URL(req.url()), path=url.pathname
        if (url.origin===origin && !path.startsWith('/api/')) {
          if (blockPlayer && /^\/assets\/SprintReplay-[^/]+\.js$/.test(path)) {
            deniedPlayerRequests++
            return route.abort('failed')
          }
          const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
          if (file.startsWith(root+sep)) return route.fulfill({path:file}).catch(()=>route.abort())
        }
        if (url.origin==='https://runnit-preview.invalid' && req.headers().authorization==='Bearer '+token) {
          if (paired60 && path.startsWith('/rest/v1/') && req.headers()['x-client-info']!=='runnit/sprint-60-v1')
            failures.push('Missing client capability on '+path)
          if(checkActivation && path==='/rest/v1/rpc/runnit_sprint_capability' &&
              req.method()==='POST' && !url.search && req.postData()==='{}' &&
              req.headers().apikey==='preview-not-a-real-key'){
            probes++
            return route.fulfill({json:'runnit/sprint-60-v1'})
          }
          // The map can mount the bubble before restoring a match with an
          // existing start_at, and again after abort. Its authenticated
          // counter checks must never count as proof for a rematch or replay.
          const menuRead=menuOpen || ranking || !duel.start_at || duel.status==='abandoned'
          if((menuRead || planning) && isInboxRPC(path))
            return unavailableInbox(route,{user,access_token:token},'summary',failures)
          if(menuRead && path==='/auth/v1/user' && req.method()==='GET' && !url.search)
            return route.fulfill({json:user})
          if(!accepted && actor===peer && duel.status==='completed' &&
             path==='/rest/v1/ghost_run_sessions' && req.method()==='GET' &&
             url.searchParams.get('user_id')==='eq.'+actor)return route.fulfill({json:[]})
          if (ranking && req.method()==='GET') {
            if(path==='/rest/v1/users' && url.searchParams.get('id')==='eq.'+actor)
              return route.fulfill({json:[{id:actor,leaderboard_opt_in:actor===host}]})
            if(['/rest/v1/ghost_run_sessions','/rest/v1/duel_results'].includes(path) &&
                url.searchParams.get('user_id')==='eq.'+actor)return route.fulfill({json:[]})
          }
          if (req.method()==='GET') {
            if (paired && path==='/auth/v1/user' && !url.search) {
              if(duel.status!=='completed')failures.push('Premature contact lookup')
              if(!planning&&shared?.opened.has(actor))verified++
              else reads.push('auth')
              return route.fulfill({json:user})
            }
            if (path==='/rest/v1/duels') {
              const exact=url.searchParams.get('id')==='eq.'+duel.id
              const matched=url.searchParams.get('status')==='eq.matched'
              if (hideDuel && (exact || matched)) return route.fulfill({json:[]})
              if(checkingAbort && matched)abortLists++
              if(checkingAbort && exact){
                abortReads++
                const row={...duel}
                await abortProof.promise
                return route.fulfill({json:[row]})
              }
              if (paired && matched) {
                if (url.searchParams.get('or')!=='(host_user_id.eq.'+actor+',challenger_user_id.eq.'+actor+')' ||
                    url.searchParams.get('limit')!=='1') failures.push('Unscoped match recovery')
                // Once our Ready write commits, discovery cannot supply the
                // acknowledgement or the start. Count calls until recovery.
                if(readyLost && !readStart && duel.status==='matched'){
                  readyLists++
                  return route.fulfill({status:503,json:{message:'discovery unavailable'}})
                }
                if(duel.status==='matched')recovery.add('matched')
              }
              if(readyLost && exact && !readStart && duel.status==='matched'){
                const row={...duel}
                const columns=url.searchParams.get('select')?.split(',')
                if(!['host_ready','challenger_ready','start_at'].every(key=>columns?.includes(key)))
                  failures.push('Incomplete Ready recovery query')
                await showReadyError.promise
                readyReads++
                readStart=row.start_at
                return route.fulfill({json:[row]})
              }
              // Track only the finish screen's own status read, not a concurrent
              // lobby or map lookup. Each client's refresh queue is serial.
              if(paired60 && exact && url.searchParams.get('select')===
                  'id,status,host_user_id,challenger_user_id,target_distance_m,start_at'){
                finishStatus=duel.status
                finishReads++
              }
              if (paired && exact && duel.status==='completed') recovery.add('completed')
              return route.fulfill({json:exact || (matched && duel.status==='matched') ? [duel] : []})
            }
            if (path==='/rest/v1/users') return route.fulfill({json:[host,peer].map(id=>({id,username:names[id]}))})
          }
          if (req.method()==='POST') {
            if(shared&&path==='/rest/v1/rpc/duel_replay'){
              try{
                assert.equal(url.search,'')
                requireAuth()
                if(missingReplay){
                  assert.ok(shared.opened.has(actor)&&duel.status==='completed')
                  assert.deepEqual(req.postDataJSON(),{p_action:'status',p_user_id:actor,p_duel_id:duel.id,p_run:null})
                  missingReplay=false
                  return route.fulfill({status:404,json:{code:'PGRST202',
                    message:'Could not find the function public.duel_replay(p_action, p_duel_id, p_run, p_user_id) in the schema cache'}})
                }
                const json=await shared.rpc(actor,req.postDataJSON())
                if(json===null)return route.fulfill({status:502,json:{message:'No receipt'}})
                return route.fulfill({json,headers:{'cache-control':'no-store'}})
              }catch{
                failures.push('Unexpected shared replay request: '+req.postDataJSON()?.p_action)
                return route.abort()
              }
            }
            if(ranking && path==='/rest/v1/rpc/list_runnit_sprint_page'){
              const expected={p_offset:0,p_scope:'global',p_city:null,p_country:null,p_distance_m:60}
              if(!isDeepStrictEqual(req.postDataJSON(),expected) || duel.status!=='completed' || results.size!==2)
                failures.push('Unexpected post-finish sprint page request')
              rankingReads++
              return route.fulfill({json:{total:1,revision:'a'.repeat(32),rows:[
                {rank_position:1,user_id:host,username:names[host],metric_value:results.get(host).time_ms,
                  races_count:1,wins_count:1,look:null},
              ]}})
            }
            if(ranking && path==='/rest/v1/rpc/list_beta_runnit_records'){
              const args=req.postDataJSON()
              if(args.p_limit!==100 || args.p_distance_m!==60 || args.p_metric!=='times' ||
                 Object.keys(args).length!==3 || duel.status!=='completed' || results.size!==2)
                failures.push('Unexpected post-finish ranking request')
              rankingReads++
              // An account can appear in the private finish pair without
              // consenting to public results. The server returns one row.
              return route.fulfill({json:[{rank_position:1,user_id:host,username:names[host],
                metric_value:results.get(host).time_ms,races_count:1,wins_count:1}]})
            }
            if(paired && ['/rest/v1/rpc/rival_contacts','/rest/v1/rpc/rival_duel_plans'].includes(path)){
              try{
                assert.equal(duel.status,'completed')
                assert.equal(url.search,'')
                if(shared?.opened.has(actor)&&path.endsWith('/rival_contacts')){
                  assert.ok(!shared.suspended.has(actor))
                  requireAuth()
                  reads.push('auth')
                }
                assert.equal(reads.at(-1),'auth')
                const base={p_user_id:actor,p_action:'list'}
                if(path.endsWith('/rival_contacts')){
                  assert.deepEqual(req.postDataJSON(),{...base,p_peer_id:null,p_version:null})
                  reads.push('contacts')
                  // An unrelated accepted contact must never enable a rematch.
                  return route.fulfill({json:{ok:true,contacts:[
                    {id:'10000000-0000-4000-8000-000000000003',name:'NorthWing',state:'accepted',
                      version:'30000000-0000-4000-8000-000000000002'},
                    ...accepted?[{id:other,name:names[other],state:'accepted',version}]:
                      actor===host?[{id:other,name:names[other],state:'blocked',version}]:[]
                  ]}})
                }
                assert.ok(accepted && planning)
                assert.deepEqual(req.postDataJSON(),{...base,p_peer_id:other,p_version:version,
                  p_plan_id:null,p_revision:null,p_distance:null,p_slots:null,p_slot:null})
                reads.push('plans')
                return route.fulfill({json:{ok:true,plan:null}})
              }catch(error){
                failures.push(error.message)
                return route.fulfill({status:400,json:{message:'Unexpected rematch request'}})
              }
            }
            if (['/rest/v1/rpc/get_duels_nearby','/rest/v1/rpc/get_top_ghost_runs'].includes(path)) return route.fulfill({json:[]})
            if (path==='/rest/v1/rpc/duel_server_clock'){
              if(clockMissing){
                clockFailures++
                if(lateClock)await lateClock.promise
                return route.fulfill({status:404,json:{code:'PGRST202',message:'Clock RPC unavailable'}})
              }
              clockSamples++
              return route.fulfill({json:Date.now()})
            }
            if (path==='/rest/v1/rpc/get_duel_results' && req.postDataJSON().p_duel_id===duel.id) {
              if(beforeCommit&&!recovery.has('receipt')){
                if(!results.has(actor)){
                  await route.fulfill({json:[]})
                  beforeCommit.resolve()
                  return
                }
                const receipt=await page.evaluate(()=>window.qaDuelReceipt)
                if(receipt==='empty')return route.fulfill({json:[]})
                if(receipt!=='confirm'){
                  // Inspect the stale empty snapshot before a fetch error can
                  // mask a retry button that should never have been offered.
                  await failRead.promise
                  // A gateway array on 404 is not an empty result set.
                  return route.fulfill({status:404,json:[]})
                }
                await confirmTime.promise
              }
              if(resultsOffline)return route.fulfill({status:502,json:{message:'gateway'}})
              // A matched snapshot can race the second commit. Blocking that
              // RPC would prevent the queued refresh from reading completion.
              if(finalRead&&actor===host&&finishStatus==='completed'){
                assert.equal(results.size,2)
                await finalRead.promise
              }
              if (paired && results.size===1 && results.has(actor)) recovery.add('receipt')
              if (paired && results.size===2) recovery.add('pair')
              return route.fulfill({json:[...results.values()]})
            }
            mutations.push(path)
            if (req.postDataJSON().p_duel_id===duel.id) {
              if (path==='/rest/v1/rpc/ready_for_duel' && (paired || distance===60)) {
                if (req.headers()['x-client-info']!=='runnit/sprint-60-v1') failures.push('Missing client capability')
                duel[actor===host?'host_ready':'challenger_ready']=true
                if (duel.host_ready && duel.challenger_ready) duel.start_at ??= new Date(Date.now()+10000).toISOString()
                if(paired60){
                  readyLost=true
                  return route.fulfill({status:502,json:{message:'gateway'}})
                }
                return route.fulfill({json:duel})
              }
              if (paired && path==='/rest/v1/rpc/submit_duel_result' && duel.start_at) {
                const {p_time_ms:time_ms,p_distance_m:distance_m} = req.postDataJSON()
                if (results.has(actor) || !Number.isInteger(time_ms) || time_ms<=0 || Date.now()<Date.parse(duel.start_at))
                  failures.push('Invalid or duplicate finish')
                // The confirming GPS fix can be beyond the target line.
                if (!Number.isFinite(distance_m) || distance_m<distance)
                  failures.push('Missing or short GPS finish')
                if(paired60){
                  const start=await page.evaluate(id=>window.failedLocalStart ??
                    JSON.parse(localStorage.getItem('runnit:pending-finish:v2:'+id))?.startedAt,actor)
                  if(start!==Date.parse(readStart))failures.push('Finish used a different start than the recovered duel')
                }
                // Delay the second confirmation until the first runner has
                // recovered the pending time through the normal status reads.
                if(hiddenStatus && actor===peer)await hiddenStatus.promise
                if(waitingReplay && actor===peer){
                  peerAtFinish.resolve()
                  await waitingReplay.promise
                }
                if(beforeCommit)await beforeCommit.promise
                results.set(actor,{user_id:actor,username:names[actor],time_ms,distance_m})
                if (results.size===2) duel.status='completed'
                // Simulate a lost response after committing the first time.
                // The SDK alone treats this blank 404 as a successful 204.
                if(beforeCommit && results.size===1)return route.fulfill({status:404,body:''})
                return results.size===1 ? route.fulfill({status:502,json:{message:'gateway'}})
                  : route.fulfill({json:results.get(actor)})
              }
              if (path==='/rest/v1/rpc/abort_duel') {
                duel.status='abandoned'
                if(lostAbort){
                  checkingAbort=true
                  return route.fulfill({status:502,json:{message:'gateway'}})
                }
                return route.fulfill({json:duel})
              }
            }
          }
        }
        if (url.origin===origin || url.origin==='https://runnit-preview.invalid') failures.push(path)
        return route.abort()
      })
      page.setDefaultTimeout(9000)
      let lastCapture,rendering=false
      async function capture(name,timeout=9000){
        lastCapture=name
        rendering=true
        await page.screenshot({path:resolve(output,distance+'-'+(actor===peer?'peer-':'')+name+'.png'),
          animations:'disabled',timeout})
        rendering=false
      }
      let studio
      try {
        if(shared){
          await inspectGraphics(async()=>{
            // Create the actual portrait on this device first. Then use a
            // modular kit to check the earlier single-runner replay. Its
            // cache must stay out of the result even when the team look returns.
            await page.goto(origin+'/runner',{waitUntil:'domcontentloaded'})
            const team=actor===host?'Zoe':'Zak'
            await page.locator('.kit-preview canvas.kit-canvas[data-team="'+team+'"]').waitFor({timeout:20000})
            await page.getByRole('button',{name:'Look speichern',exact:true}).click()
            await page.getByText('Auf diesem Gerät gespeichert.',{exact:true}).waitFor()
            await page.evaluate(([key,kit])=>localStorage.setItem(key,JSON.stringify(kit)),[runnerKey(actor),kit])
            // Inspect the unsaved Studio preview without changing the team
            // portrait cache used later by the two-lane comparison.
            await page.reload({waitUntil:'domcontentloaded'})
            studio=await profileUpload(page.locator('.kit-preview canvas.kit-canvas[data-team="'+team+'"]'),kit)
            // The catalogue shares the GPU with the visible athlete. Finish
            // the visible crops before navigating both clients to the lobby.
            await page.waitForFunction(()=>{
              const rail=document.querySelector('.kit-samples[data-section=top]')
              return rail && [...rail.children].every(child=>child.offsetTop>=rail.scrollTop+rail.clientHeight||
                child.offsetTop+child.offsetHeight<=rail.scrollTop||child.querySelector('img')?.naturalWidth>0)
            })
            await capture('modular-creator')
            // Release the live Creator before the other account opens it.
            await page.route(origin+'/qa-idle',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}),{times:1})
            await page.goto(origin+'/qa-idle')
          })
          probes=0
          // Start neither phone's clock sampling while the other phone is
          // still compiling the Creator and reading back the catalogue.
          if(++completedFittings===2)bothFitted.resolve()
          await bothFitted.promise
        }
        // Restore the old server match from a clean entry. A retired
        // sprint URL now leads back to the picker before mounting the map.
        const entry=distance===75?'/map':'/map?distance='+distance
        await page.goto(origin+entry,{waitUntil:'domcontentloaded'})
        await page.locator('.race-arcade-lobby').waitFor({timeout:20000})
        menuOpen=false
        if(checkActivation)assert.equal(probes,1)
        if(paired)assert.equal(await page.locator('#arcade-lobby-title b').textContent(),'1v1 · '+distance+' m')
        if (distance!==75) await page.locator('.race-arcade-lobby').getByText(names[actor===host?peer:host]).first().waitFor()
        if (denyLocation) await page.locator('.race-arcade-primary').filter({hasText:/Standort gesperrt/i}).waitFor()
        const lobby=page.locator('.race-arcade-lobby')
        if(missedReturn){
          await checkMissedReturn(page,lobby,duel,actor)
          assert.deepEqual(mutations,[])
          assert.deepEqual(failures,[])
          console.log('60 m missed start stayed closed after clock rollback and fresh match read')
          return
        }
        const notice=lobby.locator('.race-arcade-help[role=status][data-caution]').filter({hasText:/Ohne Zeitabgleich/})
        if(clockMissing && !lateClock){
          await notice.waitFor()
          assert.ok(clockFailures>=3 && clockSamples===0,JSON.stringify({distance,clockFailures,clockSamples}))
          if(denyLocation)assert.match(await notice.innerText(),/Standort in den Einstellungen erlauben/i)
          else await lobby.locator('.race-arcade-primary').click({trial:true})
          assert.ok(await lobby.locator('.race-arcade-danger-link').isEnabled())
          assert.deepEqual(mutations,[])
        }
        await capture('lobby')
        if(paired60){
          clockMissing=false
          await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
          await notice.waitFor({state:'hidden'})
          assert.ok(clockSamples>=3)
          assert.ok(await lobby.isVisible())
          assert.deepEqual(mutations,[])
          // Both clocks are ready. Let only the host commit first, so we can
          // observe 1/2 without relying on relative browser scheduling.
          if(actor===host)await peerPrimed.promise
          else{
            peerPrimed.resolve()
            await hostConfirmed.promise
          }
        }
        if (distance===75) {
          // A blocking match can be reviewed and ended. Returning to the
          // map must never advertise readiness, even to a screen reader.
          const review=page.getByRole('dialog',{name:/^Duell noch offen$/i})
          const verifyReview=async()=>{
            await review.waitFor()
            assert.equal(await review.locator('.race-arcade-primary').count(),0)
            assert.doesNotMatch(await review.innerText(),/READY|75\s*M|GEGNER GEFUNDEN|Archiv|Bereitschaft|Lobby/i)
            assert.equal(await page.locator('.race-arcade-countdown,.race-arcade-live').count(),0)
            assert.deepEqual(mutations,[])
          }
          await verifyReview()
          await review.getByRole('button',{name:/^Zur Karte$/i}).click()
          await lobby.waitFor({state:'hidden'})
          const reopen=page.getByRole('button',{name:/^Duell öffnen$/i})
          await reopen.waitFor()
          assert.equal(await page.getByRole('button',{name:/Bereitschaft öffnen|Duell gefunden/i}).count(),0)
          await capture('review-map')
          await reopen.click()
          await verifyReview()
          await review.getByRole('button',{name:/^Duell für beide abbrechen$/i}).click()
        } else if (denyLocation) {
          assert.ok(await page.locator('.race-arcade-lobby .race-arcade-primary').isDisabled())
          await page.locator('.race-arcade-lobby .race-arcade-danger-link').click()
        } else {
          await page.locator('.race-arcade-lobby .race-arcade-primary').click()
          const countdown=page.locator('.race-arcade-countdown')
          if(paired60){
            const error=lobby.locator('.race-arcade-error[role=alert]').filter({hasText:/Bereitschaft noch nicht bestätigt/})
            await error.waitFor()
            assert.ok(readyLost)
            assert.ok(await lobby.locator('.race-arcade-primary').isDisabled())
            assert.deepEqual(mutations,['/rest/v1/rpc/ready_for_duel'])
            assert.equal(await countdown.count(),0)
            showReadyError.resolve()
            if(actor===host){
              await lobby.getByText('1 / 2 bereit',{exact:true}).waitFor()
              const confirmed=lobby.locator('.race-arcade-primary').filter({hasText:'DU BIST READY'})
              assert.ok(await confirmed.isDisabled())
              assert.equal(await error.count(),0)
              assert.ok(readyReads>0 && !duel.challenger_ready && duel.start_at===null)
              assert.equal(readyLists,0)
              hostConfirmed.resolve()
            }
          }
          await countdown.waitFor()
          if(paired60){
            console.log(distance,names[actor],'Ready recovery',{readyReads,readyLists})
            assert.equal(readyLists,0)
            assert.ok(readyReads>=(actor===host?2:1))
            assert.equal(readStart,duel.start_at)
            assert.ok(Date.parse(readStart)>Date.now())
            assert.deepEqual(mutations,['/rest/v1/rpc/ready_for_duel'])
          }
          lateClock?.resolve()
          await capture('countdown')
          if(paired){
            await page.setViewportSize({width:320,height:568})
            assert.ok(await countdown.locator('.race-arcade-danger-link').evaluate(button=>{
              const r=button.getBoundingClientRect()
              return r.height>=44 && r.bottom<=innerHeight &&
                button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
            }),'Countdown abort is obscured')
            const warning=countdown.locator('[data-device-clock]')
            if(deviceClock){
              assert.ok(clockFailures>0 && clockSamples===0)
              await warning.waitFor()
              assert.equal(await warning.innerText(),'Gerätezeit · Start kann abweichen')
              assert.ok(await warning.evaluate(el=>{
                const caption=el.closest('.race-arcade-caption[role=status][data-caution]')
                const r=el.getBoundingClientRect()
                return caption && r.width>0 && r.height>0 && r.left>=0 && r.right<=innerWidth &&
                  r.top>=0 && r.bottom<=document.querySelector('.race-arcade-time-ring').getBoundingClientRect().top &&
                  el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
              }),'Device clock warning is obscured')
            }else{
              assert.ok(clockSamples>=3)
              assert.equal(await warning.count(),0)
            }
            await capture('countdown-320')
            await page.setViewportSize({width:390,height:844})
          }
          await page.locator('.race-arcade-live').waitFor({timeout:15000})
          if(beforeCommit)await page.evaluate(id=>{
            const original=Storage.prototype.setItem
            const key='runnit:pending-finish:v2:'+id
            Storage.prototype.setItem=function(field,value){
              if(this===localStorage&&field===key){
                Storage.prototype.setItem=original
                window.failedLocalStart=JSON.parse(value).startedAt
                throw new DOMException('Synthetic storage full','QuotaExceededError')
              }
              return original.call(this,field,value)
            }
          },actor)
          await capture('live')
          if (paired) {
            const finish=page.locator('.race-arcade-finish')
            await finish.waitFor({timeout:30000})
            let checkReplay
            if (actor===host) {
              if(beforeCommit){
                const check=finish.getByRole('button',{name:'Status prüfen',exact:true})
                await finish.getByText(/Speicherung noch nicht bestätigt/i).first().waitFor()
                await check.waitFor()
                assert.ok(await check.isEnabled()&&results.has(actor))
                assert.equal(await finish.getAttribute('data-verdict'),'pending')
                assert.doesNotMatch(await finish.innerText(),/Zielzeit nicht gespeichert|Deine Zeit ist gespeichert/i)
                const retry=finish.getByRole('button',{name:/Zielzeit erneut speichern/i})
                assert.equal(await retry.count(),0)
                assert.doesNotMatch(await finish.innerText(),/Abruf fehlgeschlagen/i)
                const local=finish.getByRole('button',{name:'Lokal erneut sichern',exact:true})
                const key='runnit:pending-finish:v2:'+actor
                await local.waitFor()
                const arrival=finish.locator('.duel-finish-hero')
                assert.equal(await arrival.locator('.duel-arrival-portrait,[data-view],image,img,canvas').count(),0)
                assert.ok(await arrival.evaluate(el=>getComputedStyle(el).backgroundImage.includes('/street/intro-arena.webp')))
                await finish.getByRole('alert').filter({hasText:'Zielzeit nicht lokal gesichert.'}).waitFor()
                assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null)
                assert.equal(await page.evaluate(()=>window.failedLocalStart),Date.parse(readStart))
                for(const [width,height] of [[320,568],[390,844]]){
                  await page.setViewportSize({width,height})
                  await local.scrollIntoViewIfNeeded()
                  assert.ok(await local.evaluate(el=>{
                    const r=el.getBoundingClientRect()
                    return r.height>=44 && r.left>=0 && r.right<=innerWidth &&
                      el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
                  }),'Local save is obscured at '+width)
                  await capture('save-local-'+width)
                }
                await local.click()
                await local.waitFor({state:'detached'})
                const secured=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)
                assert.equal(secured.timeMs,results.get(actor).time_ms)
                assert.equal(secured.startedAt,Date.parse(readStart))
                assert.equal(secured.duelId,duel.id)
                assert.deepEqual(mutations,['/rest/v1/rpc/ready_for_duel','/rest/v1/rpc/submit_duel_result'])
                assert.equal(await retry.count(),0)
                failRead.resolve()
                await finish.getByText(/Abruf fehlgeschlagen/i).waitFor()
                assert.equal(await retry.count(),0)
                const cards=finish.locator('.race-arcade-result-runner')
                assert.deepEqual(await cards.locator('strong').allTextContents(),['Bestätigung offen','Status unbekannt'])
                assert.deepEqual(await cards.locator('strong').evaluateAll(nodes=>nodes.map(el=>el.dataset.timeStatus)),
                  ['unconfirmed','unknown'])
                assert.doesNotMatch(await cards.first().innerText(),/RUNNER|—/i)
                await capture('save-unknown')
                // A clean empty read after the lost acknowledgement permits a
                // manual retry. It must not survive the next app switch.
                await page.evaluate(()=>{window.qaDuelReceipt='empty'})
                await check.click()
                await retry.waitFor()
                await page.evaluate(()=>{
                  window.qaDuelReceipt='confirm'
                  document.dispatchEvent(new Event('pause'))
                })
                await retry.waitFor({state:'detached'})
                await Promise.all([
                  page.waitForRequest('https://runnit-preview.invalid/rest/v1/rpc/get_duel_results'),
                  page.evaluate(()=>document.dispatchEvent(new Event('resume')))
                ])
                assert.equal(await retry.count(),0)
                await check.click()
                await finish.locator('button[aria-busy=true]').filter({hasText:/Prüfe Status/i}).waitFor()
                assert.equal(await retry.count(),0)
                assert.deepEqual(mutations,['/rest/v1/rpc/ready_for_duel','/rest/v1/rpc/submit_duel_result'])
                confirmTime.resolve()
              }
              await finish.getByText('Deine Zeit ist gespeichert',{exact:true}).waitFor()
              assert.equal(await finish.getAttribute('data-verdict'),'pending')
              assert.equal(await finish.locator('.race-arcade-result-runner.winner').count(),0)
              assert.equal(await finish.locator('.st-result').count(),0)
              if(interrupt)assert.equal(await finish.locator('.account-replay').count(),0)
              if(beforeCommit)assert.equal(await finish.locator('strong[data-time-status=waiting]').textContent(),'Zeit steht aus')
              if(blockPlayer){
                // Fail the real JS import, independently of the result RPC.
                // Recover the original paused timeline without another write.
                const panel=finish.locator('.account-replay')
                const reload=panel.getByRole('button',{name:'Replay erneut laden',exact:true})
                await reload.waitFor()
                assert.ok(deniedPlayerRequests>0)
                assert.equal(await panel.getByRole('slider').count(),0)
                const writes=[...mutations]
                await capture('player-offline')
                blockPlayer=false
                await reload.click()
                await panel.getByRole('button',{name:'Replay starten',exact:true}).waitFor()
                assert.deepEqual(mutations,writes)
                const clock=panel.getByRole('slider',{name:'Zeit im Replay',exact:true})
                assert.equal(await clock.inputValue(),'0')
                assert.equal(await clock.getAttribute('max'),String(results.get(actor).time_ms))
                await finish.evaluate(el=>el.scrollTop=0)
              }
              await capture('waiting')
              // The synthetic GPS run must have reached the actual pending
              // store. A 951 restart would prune a 60 m record in v1.
              const readLocal=()=>page.evaluate(id=>[
                localStorage.getItem('runnit:active-duel:v1:'+id),
                localStorage.getItem('runnit:pending-finish:v1:'+id),
                localStorage.getItem('runnit:pending-finish:v2:'+id)
              ],actor)
              const before=await readLocal()
              assert.equal(before[0],duel.id)
              assert.equal(before[paired60?1:2],null)
              const raw=before[paired60?2:1]
              assert.ok(raw && !raw.includes(token) && !/"(?:latitude|longitude|coords|trace|points|access_token|refresh_token)"\s*:/i.test(raw),
                'Pending finish must contain only the measurement summary')
              const pending=JSON.parse(raw)
              assert.equal(pending.userId,actor)
              assert.equal(pending.duelId,duel.id)
              assert.equal(pending.targetDistanceM,distance)
              assert.equal(pending.timeMs,results.get(actor).time_ms)
              assert.equal(pending.startedAt,Date.parse(duel.start_at))
              if(hiddenStatus){
                hideDuel=true
                await page.evaluate(()=>window.dispatchEvent(new Event('online')))
                const minimize=finish.getByRole('button',{name:/Zur Karte .*weiter prüfen/i})
                await minimize.waitFor()
                assert.equal(await finish.locator('.account-replay').count(),0)
                assert.doesNotMatch(await finish.innerText(),/AeroPilot|NeonRush|Zielzeit erneut speichern/i)
                await capture('hidden')
                menuOpen=true
                await minimize.click()
                const resume=page.getByRole('button',{name:/1v1 .*Ergebnis prüfen/i})
                await resume.waitFor()
                for(const [width,height] of [[320,568],[440,956],[844,390],[390,844]]){
                  await page.setViewportSize({width,height})
                  await resume.evaluate(async el=>{
                    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
                    const r=el.getBoundingClientRect()
                    const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
                    if(!el.contains(hit) || r.top<0 || r.bottom>innerHeight || r.height<44)
                      throw Error('Finish recovery button is not reachable')
                    for(const panel of document.querySelectorAll('.runnit-map-alerts, .runnit-arcade-map-list, nav')){
                      const a=panel.getBoundingClientRect()
                      if(a.width && a.height && a.top<r.bottom && a.bottom>r.top && a.left<r.right && a.right>r.left)
                        throw Error('Finish recovery overlaps '+panel.className)
                    }
                  })
                  await capture('minimized-'+width)
                }
                assert.deepEqual(await readLocal(),before)
                hideDuel=false
                await resume.click()
                await finish.getByText('Deine Zeit ist gespeichert',{exact:true}).waitFor()
                menuOpen=false
                assert.deepEqual(await readLocal(),before)
                hiddenStatus.resolve()
              }
              if(waitingReplay){
                // The local replay survives a failed refresh, the temporary
                // empty result snapshot at completion and the final pair.
                const panel=finish.locator('.account-replay')
                const clock=panel.getByRole('slider',{name:'Zeit im Replay'})
                assert.equal(await clock.getAttribute('max'),String(results.get(actor).time_ms))
                await panel.locator('.st-cuts button').nth(2).click()
                const paused=await clock.inputValue()
                assert.ok(Number(paused)>0)
                resultsOffline=true
                await finish.getByRole('button',{name:'Status prüfen',exact:true}).click()
                await finish.getByRole('alert').waitFor()
                // Hold the failed read until both the notice and its capture
                // have been checked. An automatic refresh can race either.
                assert.equal(await finish.getAttribute('data-awaiting'),'opponent')
                assert.equal(await finish.locator('.duel-pair-controls,.st-result').count(),0)
                await clock.focus()
                const input=await clock.elementHandle()
                checkReplay=async()=>{
                  assert.ok(await input.evaluate((el,time)=>el===document.activeElement&&el.value===time,paused))
                  assert.equal(await panel.locator('.st-lane[data-pair]').count(),0)
                }
                await checkReplay()
                assert.equal(await finish.locator('strong[data-time-status=unknown]').textContent(),'Status unbekannt')
                await capture('waiting-replay')
                resultsOffline=false
                await peerAtFinish.promise
                waitingReplay.resolve()
                await finish.getByText(/RENNEN ABGESCHLOSSEN. Die vollständigen Ergebnisse/).waitFor({timeout:15000})
                await checkReplay()
                assert.equal(await finish.locator('.duel-pair-controls,.st-result,.duel-solo-goal').count(),0)
                finalRead.resolve()
              }
            }
            const result=finish.locator('.st-result')
            const title=result.locator('.st-verdict h2#duel-finish-title')
            await title.waitFor({timeout:15000})
            if(checkReplay){
              await checkReplay()
              await page.keyboard.press('Home')
            }
            assert.equal(results.size,2)
            if(paired)assert.deepEqual(recovery,new Set(actor===host
              ? ['matched','receipt','completed','pair'] : ['matched','completed','pair']))
            const mine=results.get(actor).time_ms
            const rival=results.get(actor===host?peer:host).time_ms
            const pair=duelComparison(mine,rival)
            const verdict=mine===rival?'tie':mine<rival?'won':'lost'
            assert.equal(await finish.getAttribute('data-verdict'),verdict)
            assert.equal(await finish.getAttribute('aria-labelledby'),'duel-finish-title')
            assert.equal(await page.locator('#duel-finish-title').count(),1)
            const readout=await title.evaluate(el=>[el.textContent,...Array.from(el.parentElement.querySelectorAll('b'),b=>b.textContent)])
            assert.deepEqual(readout,[{won:'Sieg!',lost:'Niederlage',tie:'Gleichstand'}[verdict],pair.mine])
            assert.deepEqual(await result.locator('.st-split b').allTextContents(),[pair.mine,pair.rival])
            assert.deepEqual(await result.locator('.st-split strong span').allTextContents(),
              ['Du',names[actor===host?peer:host]])
            const gap=result.locator('.st-gap')
            if(pair.gap){
              assert.ok((await gap.textContent()).includes(pair.gap+(mine<rival?' Vorsprung':' Rückstand')))
              assert.ok((await gap.textContent()).includes(mine<rival?'1. Platz':'2. Platz'))
            }else{
              assert.equal(await gap.textContent(),'Auf die Millisekunde gleich')
              assert.equal(await gap.locator('strong').count(),0)
              assert.equal(await result.locator('.st-split strong svg').count(),0)
            }
            assert.equal(await result.locator('.st-metrics').getAttribute('href'),'/dna?distance='+distance)
            assert.doesNotMatch(await result.locator('.st-metrics').textContent(),/km\/h|Schritte/)
            assert.equal(await finish.locator('.race-arcade-result-vs,.race-arcade-primary').count(),0)
            if(!interrupt)await finish.getByRole('button',{name:'Replay starten'}).waitFor()
            const soloGoal=finish.locator('a.duel-solo-goal')
            const soloQuery='?mode=solo&distance='+distance
            const ownGoal=trainingTime(mine)
            assert.equal(await finish.locator('.duel-solo-goal').count(),1)
            assert.equal(await result.locator('.duel-solo-goal').count(),0)
            assert.ok(await soloGoal.isVisible())
            assert.ok(await soloGoal.getAttribute('href')==='/races'+soloQuery,'Solo link must carry only mode and distance')
            assert.equal(await soloGoal.locator('strong').textContent(),ownGoal)
            if(!interrupt)assert.ok(await finish.evaluate(el=>
              el.querySelector('section.account-replay')?.compareDocumentPosition(el.querySelector('.duel-solo-goal')) &
                Node.DOCUMENT_POSITION_FOLLOWING),'Solo goal must follow the replay')
            await checkDuelArt(result,mine<rival)
            if(shared){
              assert.ok(await page.evaluate(id=>!!JSON.parse(localStorage.getItem('runnit:street:v1:'+JSON.stringify([id,'runnerArt'])))?.portrait,actor))
              assert.deepEqual(await page.evaluate(()=>window.qaFinishFrames),[])
              await shared.review(page,'duel-inline-finish-'+(actor===host?'zoe':'zak'))
            }
            const primary=result.locator('.st-duo > button.aero-cta')
            const action=primary.filter({hasText:accepted?/Revanche/i:/Zur Karte/i})
            await action.waitFor()
            if(accepted)assert.equal(await action.getAttribute('aria-label'),'Revanche mit '+names[other]+' über '+distance+' m planen')
            for(const [width,height] of [[390,844],[320,568],[440,956],[844,390]]){
              await page.setViewportSize({width,height})
              await finish.evaluate(async el=>{
                el.scrollTop=0
                await document.fonts.ready
                await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
              })
              await capture(width===390?'result':'result-'+width)
              assert.ok(await finish.evaluate(el=>el.scrollWidth<=el.clientWidth),'Horizontal overflow at '+width)
              // With no speed or steps this tile is still a usable DNA link.
              assert.ok(await result.locator('.st-metrics').evaluate(link=>{
                const card=link.getBoundingClientRect()
                const [runner,name,open,arrow]=['.st-dna em','.st-dna b','.st-dna-open',':scope > svg']
                  .map(selector=>link.querySelector(selector).getBoundingClientRect())
                const contained=r=>r.width>8 && r.height>8 && r.left>=card.left && r.right<=card.right &&
                  r.top>=card.top && r.bottom<=card.bottom
                return [runner,name,open,arrow].every(contained) && open.right<=arrow.left &&
                  (name.bottom<=open.top || name.right<=open.left)
              }),'Runner DNA link clipped or obscured at '+width)
              for(const control of [action,result.getByRole('button',{name:/^Karte teilen$/i})]){
                assert.ok(await control.evaluate(el=>{
                  const r=el.getBoundingClientRect()
                  return !el.disabled && r.width>=40 && r.height>=40 && r.top>=0 && r.left>=0 &&
                    r.bottom<=innerHeight && r.right<=innerWidth &&
                    el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
                }),'Finish action clipped or obscured at '+width)
              }
            }
            await page.setViewportSize({width:390,height:844})
            // Both phones export a 1080 px PNG, even when GPS gaps rule
            // out playback. Share the graphics queue for those exports only.
            await inspectGraphics(()=>inspectDuelCard(page,result,pair.mine,distance,capture))
            if(interrupt){
              assert.equal(await page.evaluate(()=>window.qaInterrupted),actor===host?2:3)
              assert.equal(await finish.locator('section.account-replay').count(),0)
              const note=finish.locator('.duel-result-note')
              await note.waitFor()
              assert.match(await note.innerText(),/Kein vollständiger GPS-Verlauf für das Replay/)
              assert.match(await note.innerText(),/Ortung war unterbrochen/)
              assert.doesNotMatch(await note.innerText(),/Vordergrund|Hintergrund|verweigert/)
              assert.equal(await finish.getByRole('button',{name:'Replay starten'}).count(),0)
              await capture('no-replay')
            }else{
              if(shared)assert.ok(studio,'Expected full Studio draw before the 60 m race')
              const inspectOwnReplay=async()=>{
                await inspectAccountReplay(page,results.get(actor).time_ms,distance,capture,touch,kit,studio,pair.mine)
                if(shared){
                  await checkDuelArt(result,mine<rival)
                  assert.deepEqual(await page.evaluate(()=>window.qaFinishFrames),[])
                }
                if(replayKit)await inspectTeamReplay(page,actor,distance,capture,shared)
              }
              if(shared)await inspectGraphics(inspectOwnReplay)
              else await inspectOwnReplay()
              if(shared)await shared.join(actor,page)
            }
            const report=await download(page,finish.getByRole('button',{name:/Diagnose exportieren/i}))
            assert.equal(report.name,'runnit-duel-run-'+distance+'m.json')
            const diagnostic=JSON.parse(report.bytes.toString('utf8'))
            assert.equal(diagnostic.schema,'runnit-duel-diagnostic-v1')
            assert.equal(diagnostic.raw_location_included,false)
            assert.equal(diagnostic.targetMeters,distance)
            assert.equal(Math.round(diagnostic.durationSeconds*1000),mine)
            assert.doesNotMatch(report.bytes.toString('utf8'),/AeroPilot|NeonRush|latitude|longitude|user_id/i)
            // The host reconnects once more after the failed status poll.
            const contactChecks=shared?(actor===host?3:2):1
            assert.deepEqual(reads,Array.from({length:contactChecks},()=>['auth','contacts']).flat())
            assert.equal(await result.getByRole('button',{name:/Revanche/i}).count(),accepted?1:0)
            assert.equal(await result.getByRole('button',{name:/Zur Karte/i}).count(),accepted?0:1)
            if(accepted){
              await page.evaluate(()=>{
                window.qaNavigation=[]
                for(const name of ['pushState','replaceState']){
                  const original=history[name]
                  history[name]=function(...args){
                    const value=original.apply(this,args)
                    window.qaNavigation.push([location.href,history.state])
                    return value
                  }
                }
              })
              planning=true
            }
            // With the contact revoked, keep the host's map exit and use the
            // second account's own confirmed finish as a private Solo target.
            const toSolo=!accepted && actor===peer
            const phoneSizes=[[320,568],[390,844]]
            const soloTag=distance===50?'50-':''
            if(toSolo){
              for(const [width,height] of phoneSizes){
                await page.setViewportSize({width,height})
                assert.ok(await soloGoal.evaluate(async el=>{
                  await document.fonts.ready
                  el.scrollIntoView({block:'center',behavior:'instant'})
                  await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
                  const box=el.getBoundingClientRect()
                  const time=el.querySelector('strong').getBoundingClientRect()
                  return box.height>=44 && box.top>=0 && box.bottom<=innerHeight && box.left>=0 && box.right<=innerWidth &&
                    time.width>0 && time.height>0 && time.left>=box.left && time.right<=box.right && time.top>=box.top && time.bottom<=box.bottom &&
                    el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
                }),'Solo goal clipped or obscured at '+width)
                await saveDuelView(page,output,'aero-duel-solo-goal-'+soloTag+width)
              }
              await page.evaluate(()=>{
                window.qaSoloGps=0
                for(const method of ['getCurrentPosition','watchPosition']){
                  const geo=navigator.geolocation,original=geo[method]
                  geo[method]=function(...args){
                    window.qaSoloGps++
                    return original.apply(this,args)
                  }
                }
              })
              menuOpen=true
              if(touch)await soloGoal.tap()
              else await soloGoal.click()
            }else{
              if(!accepted)menuOpen=true
              await action.click()
            }
            await finish.waitFor({state:'hidden'})
            if(paired)assert.deepEqual(await page.evaluate(id=>[
              localStorage.getItem('runnit:active-duel:v1:'+id),
              localStorage.getItem('runnit:pending-finish:v1:'+id),
              localStorage.getItem('runnit:pending-finish:v2:'+id)
            ],actor),[null,null,null])
            if(accepted){
              const planner=page.locator('.account-plans')
              await planner.locator('form').waitFor()
              assert.equal(page.url(),origin+'/rivals?tab=calendar&plan=1')
              assert.equal(await planner.locator('.plan-board h2 bdi').textContent(),names[other])
              // Include the icon at the right edge, not just the input centre.
              const bubble=await page.locator('.chat-orb').boundingBox()
              const picker=await planner.locator('.plan-picker').first().boundingBox()
              assert.ok(bubble && picker && bubble.y+bubble.height+4<picker.y,'Bubble overlaps the rematch date picker')
              assert.deepEqual(await planner.locator('.soc-tabs button[aria-pressed="true"]').allTextContents(),[distance+' m'])
              const reference=planner.locator('.plan-duel-time')
              const ownTime=reference.locator('strong')
              assert.equal(await ownTime.textContent(),pair.mine)
              assert.equal(await reference.locator('span').textContent(),'Deine Zeit im Duell')
              if(shared){
                // The draft belongs to this login and only the distance just completed.
                for(const m of [50,100,60]){
                  const option=planner.locator('.soc-tabs').getByRole('button',{name:m+' m',exact:true})
                  await option.click()
                  assert.equal(await option.getAttribute('aria-pressed'),'true')
                  assert.equal(await reference.count(),m===distance?1:0)
                }
                assert.equal(await ownTime.textContent(),pair.mine)
                const viewport=page.viewportSize()
                try{
                  for(const [width,height] of actor===host?[[390,844],[440,956]]:[[320,568]]){
                    await page.setViewportSize({width,height})
                    const gap=await planner.evaluate(async node=>{
                      scrollTo(0,0)
                      await document.fonts.ready
                      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
                      const dock=document.querySelector('.aero-dock').getBoundingClientRect()
                      const note=node.querySelector('.plan-privacy span').getBoundingClientRect()
                      return note.height>0?dock.top-note.bottom:-1
                    })
                    assert.ok(gap>=8,'Check-in hint clears the dock by only '+gap+'px at '+width)
                    assert.ok(await reference.evaluate(async node=>{
                      await document.fonts.ready
                      const box=node.getBoundingClientRect()
                      return box.left>=0&&box.right<=innerWidth&&node.scrollWidth<=node.clientWidth+1&&
                        [...node.children].every(child=>{
                          const r=child.getBoundingClientRect()
                          return r.width>0&&r.left>=box.left-1&&r.right<=box.right+1&&
                            child.scrollWidth<=child.clientWidth+1&&
                            child.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
                        })
                    }),'Unreadable personal time in the rematch planner at '+width)
                    await saveDuelView(page,output,'aero-duel-rematch-'+width)
                    console.log('Rematch 60 m at '+width+'px: check-in hint clears dock by '+gap+'px')
                    if(width===320){
                      const input=planner.getByLabel('Termin 1',{exact:true})
                      const label=planner.locator('.plan-picker > span')
                      const large=await page.addStyleTag({content:'html{font-size:125% !important}'})
                      try{
                        assert.equal(await label.textContent(),'Datum und Uhrzeit wählen')
                        await input.focus()
                        assert.ok(await label.isHidden())
                        const [value,display,instant]=await page.evaluate(()=>{
                          const d=new Date()
                          d.setDate(d.getDate()+2)
                          d.setHours(18,5,0,0)
                          const date=d.toLocaleDateString('de-DE',{year:'numeric',month:'2-digit',day:'2-digit'})
                          return [date.split('.').reverse().join('-')+'T18:05',date+' · 18:05 Uhr',d.toISOString()]
                        })
                        await input.fill(value)
                        await input.blur()
                        await label.waitFor()
                        assert.equal(await label.textContent(),display)
                        assert.equal(await planner.locator('.plan-preview time').getAttribute('datetime'),instant)
                        assert.ok(await planner.evaluate(async node=>{
                          await document.fonts.ready
                          if(document.documentElement.scrollWidth>innerWidth+1)return false
                          for(const text of node.querySelectorAll('.plan-picker > span,.plan-duel-time > *')){
                            if(text.scrollWidth>text.clientWidth+1||text.scrollHeight>text.clientHeight+1)return false
                          }
                          for(const el of node.querySelectorAll('.plan-board :is(button,a,input)')){
                            el.scrollIntoView({block:'center',behavior:'instant'})
                            const r=el.getBoundingClientRect()
                            if(r.width<44||r.height<44||r.left<0||r.right>innerWidth+1||
                              !el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))return false
                          }
                          return true
                        }),'A large-type planner control is clipped or unreachable')
                        await input.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
                        await saveDuelView(page,output,'aero-duel-rematch-320-large')
                        await input.fill('')
                        await input.blur()
                        assert.equal(await planner.locator('.plan-preview').count(),0)
                      }finally{await large.evaluate(style=>style.remove())}
                    }
                  }
                }finally{await page.setViewportSize(viewport)}
              }
              assert.equal(await planner.locator('input[type=datetime-local]').inputValue(),'')
              assert.ok(await planner.getByRole('button',{name:/^Anfrage senden$/i}).isDisabled())
              await capture('rematch')
              const navigation=await page.evaluate(()=>[...window.qaNavigation,[location.href,history.state]])
              assert.doesNotMatch(JSON.stringify(navigation),/[a-f0-9]{8}-[a-f0-9]{4}-|AeroPilot|NeonRush|NorthWing/i)
              assert.ok(!JSON.stringify(navigation).includes(pair.mine),'Private time must stay out of navigation')
              assert.deepEqual(reads.filter(step=>step==='plans'),['plans'])
            }else assert.equal(await page.locator('.account-plans').count(),0)
            if(toSolo){
              const selected=page.locator('#sr-solo-comparison')
              await selected.waitFor()
              assert.ok(page.url()===origin+'/races'+soloQuery,'Unexpected Solo menu URL')
              assert.ok(await page.evaluate(()=>history.state?.usr===null),'Unexpected Solo menu history state')
              assert.equal(await selected.textContent(),'Vergleich · '+ownGoal)
              const prepare=page.locator('.sr-race-setup a.aero-cta')
              assert.ok(await prepare.getAttribute('href')==='/ghost-run'+soloQuery,'Unexpected Solo preparation link')
              if(touch)await prepare.tap()
              else await prepare.click()
              const idle=page.locator('[data-sprint=idle]')
              await idle.getByRole('button',{name:/Sensoren freigeben/i}).waitFor()
              assert.ok(page.url()===origin+'/ghost-run'+soloQuery,'Unexpected Solo preparation URL')
              assert.ok(await page.evaluate(()=>history.state?.usr===null),'Unexpected Solo preparation history state')
              assert.equal(await idle.locator('.st-personal-time strong').textContent(),ownGoal)
              assert.equal(await idle.getByRole('group',{name:'Distanz',exact:true})
                .getByRole('button',{name:new RegExp('^'+distance+' *m$','i'),pressed:true}).count(),1)
              assert.equal(await idle.getByRole('group',{name:'Sprintmodus',exact:true})
                .getByRole('button',{name:'Solo',exact:true,pressed:true}).count(),1)
              for(const [width,height] of phoneSizes){
                await page.setViewportSize({width,height})
                await idle.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
                const distances=idle.getByRole('group',{name:'Distanz',exact:true})
                const modes=idle.getByRole('group',{name:'Sprintmodus',exact:true})
                const left=await distances.boundingBox(),right=await modes.boundingBox()
                await saveDuelView(page,output,'aero-duel-solo-ready-'+soloTag+width)
                if(width===320){
                  const gap=right.x-left.x-left.width
                  console.log('Solo choices',distance,'m at',width,'px, group gap',gap)
                  assert.ok(gap>=12,'Keep distance and mode apart')
                }
                for(const [group,count] of [[distances,3],[modes,2]]){
                  const choices=group.getByRole('button')
                  assert.equal(await choices.count(),count)
                  assert.ok(await choices.evaluateAll(items=>items.every(el=>{
                    const r=el.getBoundingClientRect()
                    return r.width>=44 && r.height>=44 && el.scrollWidth<=el.clientWidth+1 &&
                      el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
                  })),'Sprint choice obscured at '+width)
                }
              }
              assert.equal(await idle.locator('.st-signal').first().textContent(),'Inaktiv')
              assert.equal(await page.evaluate(()=>window.qaSoloGps),0)
            }
            if(paired60 && accepted){
              ranking=true
              await page.goto(origin+'/leaderboard?distance=60&all=1')
              const board=page.locator('.account-rankings')
              const rows=board.locator('.soc-row .soc-line[data-rank]')
              await rows.first().waitFor()
              if(checkActivation)assert.equal(probes,2)
              assert.equal(rankingReads,1)
              assert.equal(await rows.count(),1)
              assert.match(await rows.first().textContent(),/AeroPilot/)
              assert.doesNotMatch(await rows.first().textContent(),/NeonRush/)
              assert.equal(await board.locator('.soc-tabs button[aria-pressed="true"]').filter({hasText:/^60\s*m$/i}).count(),1)
              await capture('rankings')
              if(shared)await shared.profile(actor)
            }
            assert.deepEqual(mutations,['/rest/v1/rpc/ready_for_duel','/rest/v1/rpc/submit_duel_result'])
            assert.deepEqual(failures,[])
            console.log(distance,names[actor],'ok')
            return
          }
          const cancel=page.locator('.race-arcade-live .race-arcade-danger-link')
          if(both && distance===60){
            await page.waitForFunction(()=>typeof window.qaRevokeLocation==='function')
            await page.evaluate(()=>window.qaRevokeLocation())
            const blocked=page.locator('.duel-location-blocked[role=alert]')
            await blocked.waitFor()
            await page.waitForFunction(()=>window.qaRaceWatch===null)
            assert.match(await blocked.innerText(),/keine Zielzeit gesendet/)
            assert.equal(await page.locator('.race-arcade-finish,.st-sprint-time').count(),0)
            for(const [width,height] of [[390,844],[320,568]]){
              await page.setViewportSize({width,height})
              await cancel.click({trial:true})
              assert.ok(await cancel.evaluate(el=>{
                const r=el.getBoundingClientRect()
                return r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=innerWidth
              }))
              await saveDuelView(page,output,'duel-location-blocked-'+width)
            }
            await cancel.click()
            await page.locator('.race-arcade-confirm-actions button').first().click()
            await blocked.waitFor()
            assert.deepEqual(mutations,['/rest/v1/rpc/ready_for_duel'])
            assert.equal(results.size,0)
            console.log('60 m permission revoked during measurement, no finish or automatic abort')
          }
          await cancel.click()
        }
        const confirmAbort=page.locator('.race-arcade-confirm-actions button').last()
        await confirmAbort.click()
        const activeKey='runnit:active-duel:v1:'+actor
        if(lostAbort){
          try{
            const until=Date.now()+5000
            while(!abortReads && Date.now()<until)await new Promise(resolve=>setTimeout(resolve,25))
            assert.equal(abortReads,1)
            assert.equal(abortLists,0)
            assert.ok(await confirmAbort.isDisabled())
            assert.equal(await page.evaluate(k=>localStorage.getItem(k),activeKey),duel.id)
            assert.equal(await page.locator('.race-arcade-confirm [role=alert]').count(),0)
          }finally{
            checkingAbort=false
            abortProof.resolve()
          }
        }
        await page.locator('.race-arcade-screen').waitFor({state:'hidden'})
        assert.deepEqual(mutations,(distance!==60?['abort_duel']:['ready_for_duel','abort_duel']).map(name=>'/rest/v1/rpc/'+name))
        if(lostAbort){
          await page.getByText('Duell abgebrochen. Du kannst ein neues Rennen starten.',{exact:true}).first().waitFor()
          assert.equal(await page.evaluate(k=>localStorage.getItem(k),activeKey),null)
          assert.equal(await page.locator('.race-arcade-live,.race-arcade-finish').count(),0)
          await saveDuelView(page,output,'duel-abort-return')
          // A new server match can occupy the released slot on the same screen.
          Object.assign(duel,{id:'20000000-0000-4000-8000-000000000002',status:'matched',
            host_ready:false,challenger_ready:true,start_at:null})
          await page.evaluate(()=>window.dispatchEvent(new Event('online')))
          await lobby.waitFor()
          assert.equal(await page.evaluate(k=>localStorage.getItem(k),activeKey),duel.id)
          assert.deepEqual(mutations,['/rest/v1/rpc/ready_for_duel','/rest/v1/rpc/abort_duel'])
          await saveDuelView(page,output,'duel-abort-next')
          console.log('60 m lost abort recovered via exact status, new match opened without a second write')
        }
        if(distance===75){
          // A separate 951 match had a measured finish but no reply. A
          // successful empty read must not allow posting it as a new finish.
          await page.route(origin+'/qa-idle',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}),{times:1})
          await page.goto(origin+'/qa-idle')
          const startedAt=Date.now()-30000
          Object.assign(duel,{id:'20000000-0000-4000-8000-000000000002',status:'matched',
            host_ready:true,challenger_ready:true,start_at:new Date(startedAt).toISOString()})
          const key='runnit:pending-finish:v1:'+actor
          const payload=JSON.stringify({userId:actor,duelId:duel.id,targetDistanceM:distance,timeMs:10200,startedAt})
          await page.evaluate(([key,value])=>localStorage.setItem(key,value),[key,payload])
          menuOpen=true
          await page.goto(origin+'/map',{waitUntil:'domcontentloaded'})
          const finish=page.locator('.race-arcade-finish[data-verdict="recovery"]')
          await finish.getByText(/Für dieses Duell kann keine Zeit mehr gesendet werden/).waitFor()
          menuOpen=false
          await finish.getByRole('button',{name:/DUELL ABBRECHEN, STATT ZU WARTEN/i}).waitFor()
          assert.doesNotMatch(await finish.innerText(),/75\s*m|Archiv|erneut speichern|Deine Zeit ist gespeichert/i)
          assert.equal(await finish.locator('.race-arcade-result-retry').count(),0)
          assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),payload)
          await capture('missing-receipt')
          // A delayed receipt is still valid. No write can be necessary.
          results.set(actor,{user_id:actor,username:names[actor],time_ms:10200,distance_m:75.2})
          await finish.getByRole('button',{name:'Status prüfen',exact:true}).click()
          await finish.getByText('Deine Zeit ist gespeichert',{exact:true}).waitFor()
          assert.equal(await finish.locator('.race-arcade-result-retry,.race-arcade-result-runner,.st-result').count(),0)
          assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),payload)
          assert.deepEqual(mutations,['/rest/v1/rpc/abort_duel'])
        }
        assert.deepEqual(failures,[])
        console.log(distance,'ok')
      } catch (error) {
        abortProof?.resolve()
        peerPrimed?.resolve()
        hostConfirmed?.resolve()
        showReadyError?.resolve()
        lateClock?.resolve()
        beforeCommit?.resolve()
        failRead?.resolve()
        confirmTime?.resolve()
        hiddenStatus?.resolve()
        peerAtFinish?.resolve()
        waitingReplay?.resolve()
        finalRead?.resolve()
        await reportDuelFailure(error,{distance,side:actor===host?'host':'peer',lastCapture,rendering,
          finishStatus,finishReads,resultCount:results.size,serverStatus:duel.status,
          failedRequests:failures.length,writeCount:mutations.length},capture)
      }
    }
    await Promise.all((paired?[host,peer]:[host]).map(participant))
    await Promise.all(browser.contexts().map(ctx=>ctx.close()))
  }
}
