// Private test profile, no posts, no real players or released times.
import assert from 'node:assert/strict'
import {join} from 'node:path'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try{
  const page=await browser.newPage({baseURL:origin,isMobile:true,hasTouch:true,viewport:{width:390,height:844},reducedMotion:'reduce'})
  page.setDefaultTimeout(7500)
  const issues=[]
  let listed=false,populated=false
  page.on('pageerror',err=>issues.push(err.message))
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin!==origin)return r.abort()
    if(url.pathname!=='/api/street')return r.continue()
    const {action}=r.request().postDataJSON()
    if(action==='session')return r.fulfill({json:{id:'qa',name:'QA'}})
    if(action==='social.board')return r.fulfill({json:{listed,scores:populated?[{name:'Probe',id:'other',rank:1,ms:8120}]:[],
      cities:[{label:'Nord',n:2,ms:7210},{label:'Süd',n:3,ms:7210},{label:'West',n:4,ms:7300}],teams:[]}})
    if(action==='social.inbox')return r.fulfill({json:{rooms:[],events:[],invites:[],blocked:[],settings:{listed,city:'',country:''}}})
    issues.push(action)
    return r.abort()
  })
  await page.addInitScript(()=>localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa','tour']),'done'))
  const shot=async label=>{
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(140)
    if(process.env.STREET_QA_OUTPUT)await page.screenshot({path:join(process.env.STREET_QA_OUTPUT,label+'.jpg'),quality:91})
  }
  const link=page.locator('.soc-unclaimed a[href*="/map"]')
  const privacy=page.locator('.soc-results a[href*="privacy"]')
  const baseline=process.env.QA_BASELINE==='1'
  await page.goto('/leaderboard?distance=60')
  await link.waitFor()
  for(const [width,height] of [[320,504],[320,568],[375,667],[390,844],[440,956],[568,320],[844,390]]){
    await page.setViewportSize({width,height})
    await shot('private-'+height)
    if(!baseline){
      const cut=await page.locator('.soc-standings a,.soc-standings button').evaluateAll(nodes=>nodes.filter(el=>{
        const r=el.getBoundingClientRect()
        return r.height<44||r.top<0||r.right>innerWidth+1||r.bottom>document.querySelector('.aero-base').getBoundingClientRect().top+1||
          !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }).map(el=>el.innerText||el.getAttribute('aria-label')))
      const overflow=await page.locator('.soc-results').evaluate(el=>el.scrollHeight-el.clientHeight)
      if(overflow>1)issues.push([width,height,'scroll',overflow])
      if(cut.length)issues.push([width,height,cut])
    }
  }
  if(!baseline){
    await page.setViewportSize({width:390,height:844})
    await page.getByRole('button',{name:'100 m',exact:true}).tap()
    await page.locator('.soc-unclaimed a[href="/map?distance=100"]').waitFor()
    await privacy.tap()
    const publish=page.getByRole('checkbox',{name:/Zeiten veröffentlichen/})
    await publish.waitFor()
    assert.equal(await publish.isChecked(),false)
    listed=true
    await page.goto('/leaderboard?distance=50')
    await link.waitFor()
    assert.equal(await privacy.count(),0)
    await shot('listed')
    populated=true
    await page.goto('/leaderboard?scope=Städte&distance=60')
    await page.locator('.soc-league .soc-rank').first().waitFor()
    assert.deepEqual(await page.locator('.soc-league .soc-rank').allTextContents(),['1','1','3'])
    await shot('tie')
    await page.goto('/leaderboard?distance=60')
    await page.getByText('Probe').waitFor()
    assert.equal(await page.locator('.soc-unclaimed').count(),0)
    assert.deepEqual(issues,[])
    console.log('PASS private and listed accounts, no publication, tie ranks, seven layouts and distance handoff')
  }
}finally{await browser.close()}
