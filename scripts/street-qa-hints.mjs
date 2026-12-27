// Exercise the one-time coach bubble above the live local UI. No external API.
import assert from 'node:assert/strict'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const failures=[]
try{
  const page=await browser.newPage({baseURL:origin,isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
  page.setDefaultTimeout(7500)
  page.on('pageerror',err=>failures.push(err.message))
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin!==origin)return r.abort()
    if(url.pathname!=='/api/street')return r.continue()
    const {action}=r.request().postDataJSON()
    const replies={session:{id:'local',name:'Avery'},'social.inbox':{events:[],rooms:[],invites:[],notices:[]},
      'social.board':{listed:true,scores:[],cities:[],teams:[]}}
    assert.ok(Object.hasOwn(replies,action),action)
    return r.fulfill({json:replies[action]})
  })
  await page.addInitScript(()=>{
    const key=k=>'runnit:street:v1:'+JSON.stringify(['local',k])
    localStorage.setItem(key('tour'),'done')
    localStorage.removeItem(key('tip:'+location.pathname))
    localStorage.setItem(key('coach'),innerWidth%2?'Zak':'Zoe')
  })
  for(const name of ['rivals','leaderboard']){
    for(const [width,height] of [[320,504],[375,667],[390,844],[393,852],[430,932],[568,320],[844,390]]){
      await page.setViewportSize({width,height})
      await page.goto('/'+name)
      await page.locator('.soc-tabs').first().waitFor()
      const close=page.getByRole('button',{name:'Hinweis schließen'})
      await close.waitFor()
      await page.evaluate(()=>document.fonts.ready)
      const result=await page.evaluate(()=>{
        const rect=s=>document.querySelector(s).getBoundingClientRect()
        const mascot=rect('.run-tip-coach'),tip=rect('.run-tip')
        const overlap=(a,b)=>a.top<b.bottom&&a.bottom>b.top&&a.left<b.right&&a.right>b.left
        const hits=[...document.querySelectorAll('.soc-head :is(a,button,h1),.soc-tabs')].filter(el=>getComputedStyle(el).opacity!=='0'&&overlap(tip,el.getBoundingClientRect()))
        const back=rect('.soc-head>a')
        return [mascot.top>=0,mascot.left>=back.right-1,hits.map(el=>el.tagName+' '+el.textContent),tip.right<=innerWidth,rect('.soc-tabs').top]
      })
      if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,name+'-'+width+'.jpg'),quality:94})
      await close.tap()
      await close.waitFor({state:'detached'})
      const tabs=await page.locator('.soc-tabs').first().boundingBox()
      if(!result[0]||!result[1]||result[2].length||!result[3]||Math.abs(tabs.y-result[4])>1)
        failures.push([name,width,result,tabs.y])
    }
  }
  assert.deepEqual(failures,[])
  console.log('PASS 14 coach placements, safe back button, visible controls and stable tab positions')
}finally{await browser.close()}
