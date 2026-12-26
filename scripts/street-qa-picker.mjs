// Mobile race picker with local fixtures only. No account or sensor access.
import assert from 'node:assert/strict'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const errors=[]
const sizes=[[568,320],[667,375],[844,390],[932,430],[390,844],[320,504]]
const account={id:'015f5119-ae51-46d4-b3bc-b5e6ae8119b0',name:'QA Runner'}
try{
  for(const scope of ['guest','runner','city']){
    const page=await browser.newPage({baseURL:origin,viewport:{width:568,height:320},reducedMotion:'reduce',
      isMobile:true,hasTouch:true,serviceWorkers:'block'})
    page.setDefaultTimeout(7500)
    page.on('pageerror',err=>errors.push(err.message))
    await page.route('**/*',route=>{
      const url=new URL(route.request().url())
      if(url.origin!==origin)return route.abort()
      if(url.pathname!=='/api/street')return route.continue()
      const {action}=route.request().postDataJSON()
      if(scope==='city'||!['session','outfit.load'].includes(action))errors.push(scope+' '+action)
      return route.fulfill({json:action==='session'&&scope==='runner'?account:null})
    })
    await page.addInitScript(id=>localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done'),account.id)
    await page.goto((scope==='city'?'/city':'')+'/races?distance=60&mode=solo')
    const card=page.locator('.sr-race-card')
    await card.waitFor()
    await page.evaluate(()=>document.fonts.ready)
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height})
      let anchor
      for(const [mode,meters] of [['1v1',100],['Ghost',50],['Solo',60]]){
        await card.getByRole('button',{name:mode,exact:true}).tap()
        await card.getByRole('button',{name:meters+' m',exact:true}).tap()
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
        const result=await card.evaluate(el=>{
          const top=document.querySelector('.aero-base').getBoundingClientRect().top
          const blocked=[...document.querySelectorAll('.sr-races header a,.sr-race-tabs a,.sr-race-card a,.sr-race-card button')].filter(n=>{
            const r=n.getBoundingClientRect()
            return r.width<44||r.height<44||r.x<0||r.right>innerWidth||r.y<0||r.bottom>top+1||
              !n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
          }).map(n=>n.textContent)
          const tip=document.querySelector('.run-tip')
          if(tip&&tip.getBoundingClientRect().bottom>el.querySelector('.sr-race-hero h2').getBoundingClientRect().top)
            blocked.push('coach covers title')
          if(tip&&innerWidth<540&&tip.getBoundingClientRect().bottom>document.querySelector('.sr-race-tabs').getBoundingClientRect().top)
            blocked.push('coach covers tabs')
          const main=el.querySelector('.aero-cta')
          return {blocked,scroll:window.scrollY,top:el.querySelector('.sr-race-hero .sr-race-picks').getBoundingClientRect().top,
            href:main.getAttribute('href'),count:el.querySelectorAll('.aero-cta').length}
        })
        if(process.env.STREET_QA_OUTPUT&&(width===568||width===320||width===844))
          await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,scope+'-'+mode+'-'+width+'.jpg'),quality:92})
        if(result.blocked.length||result.scroll)errors.push([scope,width,mode,result])
        if(anchor!==undefined&&Math.abs(anchor-result.top)>1)errors.push([scope,width,mode,'jump',anchor,result.top])
        anchor=result.top
        assert.equal(result.count,1)
        assert.ok(decodeURIComponent(result.href).includes('distance='+meters))
        if(scope==='guest')assert.ok(result.href.includes(mode==='Solo'?'view=stadium':mode==='Ghost'?'duel=1':'/login?next='))
      }
    }
    await page.close()
  }
  assert.deepEqual(errors,[])
  console.log('PASS 54 race selections, fixed dock, touch targets, primary action and stable distance rail')
}finally{await browser.close()}
