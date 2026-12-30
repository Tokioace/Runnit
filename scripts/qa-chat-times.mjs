import assert from 'node:assert/strict'
import {resolve,sep} from 'node:path'
import {writeFile} from 'node:fs/promises'

// Real Chromium touch input so native panning and implicit capture participate.
export async function checkChatTimes(page,output,kind){
  const area=page.locator('.account-chat .soc-log')
  const last=area.locator('.own .soc-message').last()
  const touch=await page.context().newCDPSession(page)
  const width=page.viewportSize().width
  const send=(type,x,y)=>touch.send('Input.dispatchTouchEvent',{
    type,touchPoints:x===undefined?[]:[{x,y,id:1}]
  })
  const frame=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  await last.scrollIntoViewIfNeeded()
  await frame()
  const check=async open=>{
    const report=await area.evaluate((list,open)=>{
      const rect=list.getBoundingClientRect()
      const errors=[]
      if(list.scrollWidth>list.clientWidth)errors.push('horizontal overflow')
      for(const row of list.querySelectorAll('article')){
        const bubble=row.querySelector('.soc-message').getBoundingClientRect()
        const status=row.querySelector('.chat-receipt')?.getBoundingClientRect()
        if(bubble.left<rect.left-1 || bubble.right>rect.right+1)errors.push('clipped message')
        if(status && (status.right>bubble.right || status.left<bubble.left ||
          status.bottom>bubble.bottom || status.top<bubble.top))
          errors.push('misplaced status')
        const time=row.querySelector('time')
        if(!time || !/^\d{2}:\d{2}$/.test(time.textContent))errors.push('time')
        const bounds=time.getBoundingClientRect()
        const clip=getComputedStyle(time).clipPath
        if(open){
          if(!['inset(0px)','inset(0%)','inset(0px 0px 0px 0%)','inset(0px 0px 0px calc(100% - '+bounds.width+'px))'].includes(clip))
            errors.push('covered '+clip)
          if(bounds.right>rect.right || row.querySelector('.chat-line').getBoundingClientRect().right>bounds.left+1)
            errors.push('overlap')
        }else if(!['inset(0px 0px 0px 100%)','inset(0px 0px 0px calc(100% - 0px))'].includes(clip))errors.push('revealed '+clip)
      }
      return [...new Set(errors)]
    },open)
    assert.deepEqual(report,[])
  }
  try{
    await check(false)
    const box=await last.boundingBox()
    const x=box.x+box.width*.7,y=box.y+box.height/2
    const before=await area.evaluate(el=>el.scrollTop)
    await page.screenshot({path:resolve(output,kind+'-rest-'+width+'.png'),animations:'disabled'})
    if(width===390 && process.argv.includes('--time-film')){
      assert.ok(!resolve(output).startsWith(process.cwd()+sep) && resolve(output)!==process.cwd())
      await page.emulateMedia({reducedMotion:'no-preference'})
      await frame()
      const frames=[]
      touch.on('Page.screencastFrame',({sessionId,data,metadata})=>{
        frames.push({data,at:metadata.timestamp})
        void touch.send('Page.screencastFrameAck',{sessionId})
      })
      await touch.send('Page.startScreencast',{format:'jpeg',quality:98,everyNthFrame:1})
      await page.waitForTimeout(950)
      await send('touchStart',x,y)
      for(let dx=2;dx<=64;dx+=2){
        await send('touchMove',x-dx,y)
        await page.waitForTimeout(9)
      }
      await frame()
      await check(true)
      await page.waitForTimeout(1500)
      await send('touchEnd')
      await page.waitForTimeout(1100)
      await check(false)
      await touch.send('Page.stopScreencast')
      await page.emulateMedia({reducedMotion:'reduce'})
      assert.ok(frames.length>4)
      let manifest='ffconcat version 1.0\n'
      for(const [i,{data,at}] of frames.entries()){
        const file=kind+'-'+i+'.jpg'
        await writeFile(resolve(output,file),Buffer.from(data,'base64'))
        manifest+="file '"+file+"'\nduration "+(frames[i+1]?Math.max(.001,frames[i+1].at-at):.9)+'\n'
      }
      await writeFile(resolve(output,kind+'.ffconcat'),manifest+"file '"+kind+'-'+(frames.length-1)+".jpg'\n")
    }
    for(const action of ['touchEnd','touchCancel']){
      await send('touchStart',x,y)
      for(const dx of [5,14,32,55,80])await send('touchMove',x-dx,y+1)
      await frame()
      await check(true)
      assert.equal(await area.evaluate(el=>el.scrollTop),before)
      if(action==='touchEnd')await page.screenshot({path:resolve(output,kind+'-times-'+width+'.png'),animations:'disabled'})
      await send(action)
      await page.waitForTimeout(300)
      await check(false)
      assert.ok(Math.abs((await last.boundingBox()).x-box.x)<1)
    }
    const log=await area.boundingBox()
    const mid=log.y+log.height/2
    await send('touchStart',x,mid)
    await send('touchMove',x-1,mid+16)
    await send('touchMove',x-2,mid+58)
    // Let the finger settle before release so inertia cannot change the next viewport.
    await page.waitForTimeout(200)
    await send('touchEnd')
    await frame()
    await check(false)
    if(kind==='private' && before>60)assert.ok(await area.evaluate(el=>el.scrollTop)<before)
    console.log(kind,width,'touch reveal, release, cancellation and vertical gesture OK')
  }finally{await touch.detach()}
}

// A normal tap, a cancelled hold and a slow timestamp swipe over the exact
// same incoming text must leave the conversation and composer intact.
export async function holdToReport(page,post){
  const area=page.locator('.account-chat .soc-log')
  const text=post.locator('.soc-message')
  const expected=await text.textContent()
  const touch=await page.context().newCDPSession(page)
  const press=async(type,x,y)=>touch.send('Input.dispatchTouchEvent',{
    type,touchPoints:x===undefined?[]:[{x,y,id:1}]
  })
  try{
    assert.equal(await area.locator('.soc-report,.lucide-flag').count(),0)
    await text.scrollIntoViewIfNeeded()
    await text.tap()
    await page.waitForTimeout(600)
    assert.equal(await area.count(),1)
    const box=await text.boundingBox()
    const x=box.x+box.width*.7,y=box.y+box.height/2
    await press('touchStart',x,y)
    await press('touchCancel')
    await page.waitForTimeout(600)
    assert.equal(await area.count(),1)
    await press('touchStart',x,y)
    await press('touchMove',x-24,y+1)
    await press('touchMove',x-50,y+2)
    await page.waitForTimeout(650)
    assert.equal(await area.count(),1)
    assert.equal(await area.getAttribute('data-peeking'),'')
    await press('touchEnd')
    await page.waitForTimeout(300)
    await press('touchStart',x,y)
    await page.waitForTimeout(320)
    assert.equal(await area.count(),1)
    await page.locator('.account-chat .ar-report').waitFor({timeout:2000})
    await press('touchEnd')
    assert.equal(await page.locator('.account-chat blockquote').textContent(),expected)
    assert.equal(await page.getByRole('button',{name:'Melden und sperren'}).isDisabled(),true)
    console.log('Tap, cancelled hold and slow swipe harmless. Held message quoted in unsubmitted report.')
  }finally{await touch.detach()}
}
