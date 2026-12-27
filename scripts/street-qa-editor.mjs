// Loopback route editor with a real test account and synthetic district.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
const url=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.match(url.origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({baseURL:url.origin, viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(14000)
const output=process.env.STREET_QA_OUTPUT
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
const button=name=>page.getByRole('button',{name,exact:true})
async function shot(name){
  if(output)await page.screenshot({path:join(output,name+'.jpg'),quality:92})
}
let id='guest'
async function call(action,data={}){
  const res=await page.request.post('/api/street',{headers:{'X-Runner':id},data:{action,data}})
  const result=await res.json()
  assert.ok(res.ok(),JSON.stringify(result))
  return result
}
import {createDistrict} from './street-qa-district.mjs'
const district=createDistrict(url.origin,{latitude:48.761,longitude:10.237})
try{
  id=(await call('register',{name:'Track'+randomUUID().slice(0,7),password:randomUUID()})).id
  const parent=await call('routes.save',{name:'Riverside',points:[[10.237,48.76077],[10.237,48.76157],[10.2375,48.76157],[10.2384,48.76157],[10.2384,48.76238]],public:false})
  await page.addInitScript(id=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    navigator.geolocation.getCurrentPosition=()=>{throw new Error('Unrequested GPS')}
  },id)
  await page.route('**/*',async r=>{
    return district.handle(r)??r.continue()
  })
  await page.goto('/routes?edit='+parent.id)
  await button('Strecke speichern').waitFor()
  await page.locator('.rt-map[data-map=mapped]').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(500)
  async function check(group){
    return page.evaluate(group=>{
      const dock=document.querySelector('.aero-base').getBoundingClientRect().top
      return [...document.querySelectorAll(group)].filter(n=>{
        const r=n.getBoundingClientRect()
        return r.height<44||r.width<44||r.y<0||r.bottom>dock||r.left<0||r.right>innerWidth||
          !n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }).map(n=>n.getAttribute('aria-label')||n.textContent)
    },group)
  }
  for(const [width,height] of [[390,844],[320,504],[375,667],[568,320],[844,390],[430,932],[667,375],[360,640]]){
    await page.setViewportSize({width,height})
    await page.evaluate(()=>window.scrollTo(0,0))
    await page.waitForTimeout(520)
    await shot('edit'+width)
    const bad=await check('.rt-jump,.rt-titlebar a,.rt-switch button,.rt-map-tools button')
    const visible=await page.locator('.rt-map').evaluate(map=>{
      const host=map.getBoundingClientRect()
      return [...map.querySelectorAll('.rt-pin.is-start,.rt-pin.is-end')].every(pin=>{
        const box=pin.getBoundingClientRect()
        return box.x>=host.x&&box.y>=host.y&&box.bottom<=host.bottom&&box.right<=host.right
      })
    })
    if(bad.length||!visible)errors.push([width,'map',bad,visible])
    if(width!==320){
      const cut=await check('.rt-commit button')
      if(cut.length)errors.push([width,'initial',cut])
    }
    await page.locator('.rt-jump').tap()
    await page.waitForTimeout(450)
    await shot('jump'+width)
    const cut=await check('.rt-commit button,.rt-storage button,.rt-name input')
    if(cut.length)errors.push([width,'commit',cut])
    if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))errors.push([width,'page width'])
  }
  assert.deepEqual(errors,[])
  console.log('PASS 8 editor sizes, both end pins, map controls, storage and save targets')
}finally{await browser.close()}
