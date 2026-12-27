/** Loopback City mode only. No account, GPS or server-backed data. */
import assert from 'node:assert/strict'
const origin=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({baseURL:origin,isMobile:true,hasTouch:true,viewport:{width:320,height:504},serviceWorkers:'block',reducedMotion:'reduce'})
page.setDefaultTimeout(18000)
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
await page.route('**/*',route=>{
  const url=new URL(route.request().url())
  if(url.origin!==origin)return route.abort()
  if(url.pathname.startsWith('/api/')){ errors.push(url.pathname); return route.abort() }
  return route.continue()
})
const sizes=[[320,504],[320,568],[375,667],[375,812],[390,844],[393,852],[402,874],[414,896],[430,932],[440,956]]
const el=s=>page.locator(s)
async function layout() {
  const {overflow,pins,anchors,dock,actions,map,caption}=await page.evaluate(()=>{
    const box=e=>e.getBoundingClientRect().toJSON()
    const get=s=>box(document.querySelector(s))
    return {
      overflow:document.documentElement.scrollWidth-innerWidth,
      anchors:[...document.querySelectorAll('.ct-tether circle')].map(dot=>{
        const line=dot.previousElementSibling
        const tip=line.getPointAtLength(line.getTotalLength()).matrixTransform(line.getScreenCTM())
        return {dot:box(dot),x:tip.x,y:tip.y}
      }),
      pins:[...document.querySelectorAll('.ct-pin')].map(box),dock:get('.aero-base'),actions:get('.ct-actions'),
      map:get('.ct-air'),caption:get('.ct-air>b'),
    }
  })
  assert.equal(overflow,0)
  assert.ok(actions.bottom<=dock.top,'Action under dock')
  assert.equal(pins.length,5)
  assert.equal(anchors.length,pins.length)
  for(const [i,p] of pins.entries()){
    const {dot,x,y}=anchors[i]
    assert.ok(dot.left>map.left&&dot.top>caption.bottom&&dot.right<map.right&&dot.bottom<map.bottom,'Anchor cropped')
    assert.ok(Math.hypot(x-p.left-p.width/2,y-p.top-p.height/2)<1,'Detached label')
    for(const q of pins)assert.ok(dot.right<q.left||q.right<dot.left||dot.bottom<q.top||q.bottom<dot.top,'Anchor hidden behind a label')
    assert.ok(p.height>=44&&p.left>=map.left&&p.right<=map.right&&p.top>=caption.bottom&&p.bottom<map.bottom,'Pin clipped or too small')
    for(const q of pins.slice(i+1)){
      assert.ok(p.right<=q.left||q.right<=p.left||p.bottom+7<=q.top||q.bottom+7<=p.top,'Overlapping pins')
    }
  }
  return map.height
}
try{
  await page.goto('/city/map?distance=100')
  await el('.ct-leader img').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  const markers=el('.ct-pin')
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height})
    const before=await layout()
    for(const i of [3,4,0]){
      await markers.nth(i).tap()
      await el(i===0?'.ct-time':'.ct-actions button').waitFor()
      await page.waitForFunction(index=>document.querySelectorAll('.ct-pin')[index]?.getAttribute('aria-pressed')==='true',i)
      const current=await layout()
      assert.ok(Math.abs(current-before)<=1,`Map shifted ${current-before}px at ${width}×${height}`)
    }
  }
  await page.setViewportSize({width:320,height:504})
  for(const [i,[pin,distance,id]] of [['dash',100,'jonas'],['bank',60,'elena'],['jet',50,'tim']].entries()){
    await markers.nth(i).tap()
    await page.waitForURL(u=>u.searchParams.get('pin')===pin)
    await el('.ct-tabs a').nth(1).tap()
    await page.waitForURL(u=>u.searchParams.get('filter')==='times')
    await el('.ct-tabs a').first().tap()
    await page.waitForURL(u=>!u.searchParams.has('filter'))
    assert.equal(await markers.nth(i).getAttribute('aria-pressed'),'true')
    await el('.ct-leader').tap()
    await el('.soc-radar').waitFor()
    const url=new URL(page.url())
    assert.equal(url.pathname,'/city/community-profile/'+id)
    assert.equal(url.searchParams.get('distance'),String(distance))
    assert.deepEqual(await page.evaluate(()=>history.state.usr),{cityPin:pin})
    assert.equal(await el('.soc-lens button[aria-pressed=true]').innerText(),distance+' m')
    await page.goBack()
    await el('.ct-leader').tap()
    await el('.soc-radar').waitFor()
    await page.getByRole('link',{name:'Zurück',exact:true}).tap()
    await el('.ct-time').waitFor()
    assert.equal(await markers.nth(i).getAttribute('aria-pressed'),'true')
  }
  await el('.ct-tabs a').last().tap()
  await el('.ct-route').waitFor()
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height})
    for(const [index,name] of ['Bleichwiese Loop','Murrtal Rush','Altstadt Mile'].entries()){
      await el('.ct-choices button').nth(index).tap()
      await page.getByRole('heading',{name,exact:true}).waitFor()
      const {frame,atlas,marks,line,labels,ends,clear}=await page.evaluate(()=>{
        const box=e=>e.getBoundingClientRect().toJSON()
        const get=s=>box(document.querySelector(s))
        const path=document.querySelector('.ct-route path')
        const ends=[0,path.getTotalLength()].map(length=>{
          const {x,y}=path.getPointAtLength(length).matrixTransform(path.getScreenCTM())
          return {x,y}
        })
        return {frame:get('.ct-air'),atlas:get('.ct-atlas'),line:box(path),ends,
          marks:[...document.querySelectorAll('.ct-waypoint')].map(box),
          labels:[...document.querySelectorAll('.ct-waypoint span')].map(box),
          clear:get('.ct-actions').bottom<=get('.aero-base').top&&document.documentElement.scrollWidth===innerWidth}
      })
      const label=name+' at '+width+'×'+height
      assert.ok(clear,label+' controls clipped')
      assert.ok(Math.abs(atlas.width/atlas.height-850/424)<.001,label+' image stretched')
      assert.equal(marks.length,index===0?1:2)
      for(const area of [line,...marks,...labels]){
        assert.ok(area.top>frame.top&&area.bottom<frame.bottom&&area.left>frame.left&&area.right<frame.right,label+' outside frame')
      }
      for(const [i,{x,y}] of ends.entries()){
        const point=marks[i]??marks[0]
        assert.ok(Math.hypot(x-point.left-point.width/2,y-point.top-point.height/2)<1,label+' detached start or finish pin')
      }
    }
  }
  assert.deepEqual(errors,[])
  console.log('PASS City. Five anchored markers and three complete routes, ten mobile sizes, event and record switches, three record holders with distance and marker handoff.')
}finally{await browser.close()}
