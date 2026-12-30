import assert from 'node:assert/strict'
import {resolve} from 'node:path'

// Check every text line, including wrapped and offscreen messages. Time
// and receipts must remain visible together inside the lower right corner.
export async function checkChatTimes(page,output,kind){
  const area=page.locator('.account-chat .soc-log')
  const width=page.viewportSize().width
  await area.locator('.soc-post').last().scrollIntoViewIfNeeded()
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
  const check=async()=>{
    const report=await area.evaluate(list=>{
      const rect=list.getBoundingClientRect()
      const errors=[]
      if(list.scrollWidth>list.clientWidth)errors.push('horizontal overflow')
      for(const row of list.querySelectorAll('article')){
        const bubble=row.querySelector('.soc-message').getBoundingClientRect()
        const status=row.querySelector('.chat-receipt')?.getBoundingClientRect()
        if(bubble.left<rect.left-1 || bubble.right>rect.right+1)errors.push('clipped message')
        const time=row.querySelector('.soc-message .chat-meta time')
        if(!time || !/^\d{2}:\d{2}$/.test(time.textContent))errors.push('time')
        const bounds=time.getBoundingClientRect()
        if(!time.checkVisibility({opacityProperty:true,visibilityProperty:true}) ||
          !bounds.width || bounds.left<bubble.left || bounds.right>bubble.right ||
          bounds.top<bubble.top || bounds.bottom>bubble.bottom || bubble.bottom-bounds.bottom>11)
          errors.push('misplaced time')
        if(row.classList.contains('own')!==Boolean(status) || (status && (status.right>bubble.right ||
          status.left<bounds.right || status.bottom>bubble.bottom || status.top<bubble.top)))
          errors.push('misplaced status')
        const range=document.createRange()
        range.selectNodeContents(row.querySelector('.chat-body'))
        for(const r of range.getClientRects()){
          if(r.width && r.right>bounds.left-1 && r.bottom>bounds.top+1 && r.top<bounds.bottom-1)
            errors.push('text overlap '+row.querySelector('.chat-body').textContent.slice(0,20))
        }
      }
      return [...new Set(errors)]
    })
    assert.deepEqual(report,[])
  }
  await check()
  await page.screenshot({path:resolve(output,kind+'-times-'+width+'.png'),animations:'disabled'})
  if(kind==='crew' && width===390){
    await page.waitForTimeout(5100)
    await check()
  }
  console.log(kind,width,'inline times after text, outgoing status and wrapping OK')
}

// A normal tap, a cancelled hold and a slow horizontal swipe over the exact
// same incoming text must leave the conversation and composer intact.
export async function holdToReport(page,post){
  const area=page.locator('.account-chat .soc-log')
  const text=post.locator('.soc-message')
  const expected=await text.locator('.chat-body').textContent()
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
    assert.equal((await text.boundingBox()).x,box.x)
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
