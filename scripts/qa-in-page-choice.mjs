import assert from 'node:assert/strict'

// A tap alone cannot catch focus being lost on remount. Exercise keyboard
// selection after scrolling, including the delayed frame used by Safari.
export async function checkInPageChoices(page,choices){
  const viewport=page.viewportSize()
  const frame=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  await page.setViewportSize({width:320,height:568})
  const original=await page.evaluate(async()=>{
    const style=document.documentElement.style
    const size=style.fontSize
    style.fontSize='125%'
    await document.fonts.ready
    return size
  })
  try{
    for(const [group,index] of choices){
      const target=page.getByRole('group',{name:group,exact:true}).getByRole('button').nth(index)
      await target.waitFor()
      await target.focus()
      await frame()
      const y=await target.evaluate(el=>{
        const top=el.getBoundingClientRect().top+scrollY
        scrollTo({top:Math.min(64,top-8),behavior:'instant'})
        return scrollY
      })
      assert.ok(y>4,group+' needs a scrolled fixture')
      await page.keyboard.press('Enter')
      await page.waitForFunction(el=>el.getAttribute('aria-pressed')==='true',await target.elementHandle())
      await frame()
      const [position,focused]=await target.evaluate(el=>[scrollY,document.activeElement===el])
      assert.ok(Math.abs(position-y)<2,group+' jumped from '+y+' to '+position)
      assert.ok(focused,group+' lost keyboard focus')
    }
  }finally{
    await page.evaluate(size=>{document.documentElement.style.fontSize=size},original)
    await page.setViewportSize(viewport)
    await frame()
  }
}
