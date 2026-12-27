// Count path decodes on an isolated local build. Fixtures contain no location data from a device.
import assert from 'node:assert/strict'
import {join} from 'node:path'
const target=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(target.hostname,'127.0.0.1')
assert.equal(target.protocol,'http:')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
const baseline=process.env.STREET_QA_BASELINE==='1'
const output=process.env.STREET_QA_OUTPUT
const errors=[]
const page=await browser.newPage({baseURL:target.origin,viewport:{width:390,height:844},reducedMotion:'reduce',isMobile:true,hasTouch:true})
page.setDefaultTimeout(18000)
page.on('pageerror',err=>errors.push(err.message))
const courses=Array.from({length:200},(_,i)=>({
  name:'Murrtal '+String(i).padStart(3,'0'),id:'path-'+i,meters:2850,public:1,mine:i%2===0?1:0,
  points:JSON.stringify(Array.from({length:512},(_,n)=>[9.123456+n*.00006,48.67001+.003*Math.sin(n/59+i*.77)]))
}))
try{
  await page.addInitScript(()=>{
    for(const key of ['tour','tip:/routes'])localStorage.setItem('runnit:street:v1:'+JSON.stringify(['qa',key]),'done')
    const parse=JSON.parse
    window.count=0
    JSON.parse=(value,...args)=>{
      if(typeof value==='string'&&value.startsWith('[[9.123456,'))window.count++
      return parse(value,...args)
    }
  })
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin!==target.origin)return r.abort()
    if(url.pathname!=='/api/street')return r.continue()
    const {action}=r.request().postDataJSON()
    return r.fulfill({json:action==='session'?{id:'qa',name:'Luca'}:action==='routes.list'?courses:null})
  })
  await page.goto('/routes')
  const rows=page.locator('.rt-course')
  await rows.nth(199).waitFor({state:'attached'})
  await page.evaluate(()=>document.fonts.ready)
  const snapshot=()=>page.evaluate(()=>({decodes:window.count,letters:[...document.querySelectorAll('.rt-sketch polyline')].reduce((n,p)=>n+p.getAttribute('points').length,0)}))
  const initial=await snapshot()
  if(output)await page.screenshot({path:join(output,'long.jpg'),quality:92})
  const search=page.getByRole('searchbox')
  for(const [text,expected] of [['mu',200],['murrtal 1',100],['099',1],['',200]]){
    await search.fill(text)
    assert.equal(await rows.count(),expected)
  }
  await page.getByRole('button',{name:'Meine Strecken'}).click()
  assert.equal(await rows.count(),100)
  await page.getByRole('button',{name:'Strecken entdecken'}).click()
  assert.equal(await rows.count(),200)
  const final=await snapshot()
  console.log('200 × 512 synthetic',initial,final)
  if(!baseline){
    assert.equal(initial.decodes,200)
    assert.deepEqual(final,initial)
    assert.ok(final.letters>0&&final.letters<512*200*12)
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
