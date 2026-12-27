// Real Street route editor with synthetic GPS and map responses. No API,
// style or tile request reaches a remote service.
import assert from 'node:assert/strict'
import {streetAuthPulse} from '../src/street/sessionPulse.ts'

const target=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(target.protocol,'http:')
assert.equal(target.hostname,'127.0.0.1')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const context=await browser.newContext({baseURL:target.origin,viewport:{width:375,height:812},isMobile:true,hasTouch:true})
const page=await context.newPage()
page.setDefaultTimeout(7500)
const runner={id:'015f5119-ae51-46d4-b3bc-b5e6ae8119b0',name:'QA Runner'}
const errors=[],tiles=[]
// Local vector tile. Two perpendicular transportation lines crossing the
// center of a 4096-unit square, without names, coordinates or third-party data.
const junction=Buffer.from('Gi54AgoOdHJhbnNwb3J0YXRpb24ogCASFxIAGAIiEQkAgCAKgEAACf8f/x8KAIBA','base64')
let roads=false,delayTile=false,releaseTile
page.on('pageerror',error=>errors.push(error.message))
const style={version:8,sources:{openmaptiles:{type:'vector',tiles:['https://tiles.openfreemap.org/mock/{z}/{x}/{y}.pbf'],maxzoom:18}},
  layers:[{id:'roads',type:'line',source:'openmaptiles','source-layer':'transportation'}]}
const locate=page.getByRole('button',{name:'Standort zentrieren'})
const add=page.getByRole('button',{name:/Standort als/})
const visible=value=>page.evaluate(value=>{
  Object.defineProperty(document,'visibilityState',{get:()=>value?'visible':'hidden',configurable:true})
  Object.defineProperty(document,'hidden',{get:()=>!value,configurable:true})
  document.dispatchEvent(new Event('visibilitychange'))
},value)
const storage=()=>page.evaluate(key=>window.dispatchEvent(new StorageEvent('storage',{key})),streetAuthPulse)
const transition=type=>page.evaluate(type=>window.dispatchEvent(new PageTransitionEvent(type,{persisted:true})),type)
const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
const fix=async(latitude,{offset=0,index=-1}={})=>{
  await page.evaluate(({latitude,offset,index})=>pending.at(index)({
    timestamp:Date.now()+offset,coords:{latitude,longitude:10,accuracy:3}
  }),{latitude,offset,index})
  await settle()
}
const cleared=async()=>{
  await settle()
  assert.ok(await locate.isEnabled(),'the GPS button must be usable again')
  assert.equal(await add.count(),0,'no pending or expired GPS point may become a waypoint')
  assert.equal(await page.locator('.rt-position').count(),0)
}
try{
  await page.addInitScript(id=>{
    localStorage.setItem('runnit:street:v1:'+JSON.stringify([id,'tour']),'done')
    window.pending=[]
    window.nativePosition=navigator.geolocation.getCurrentPosition.bind(navigator.geolocation)
    navigator.geolocation.getCurrentPosition=ok=>pending.push(ok)
  },runner.id)
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===target.origin){
      if(url.pathname!=='/api/street')return route.continue()
      return route.fulfill({json:route.request().postDataJSON().action==='session'?runner:{}})
    }
    if(url.origin==='https://tiles.openfreemap.org'){
      if(url.pathname==='/styles/liberty')return route.fulfill({json:style})
      if(url.pathname.startsWith('/mock/')){
        tiles.push(url.pathname)
        const body=roads?junction:''
        if(delayTile){
          delayTile=false
          return new Promise(resolve=>{releaseTile=()=>resolve(route.fulfill({body,contentType:'application/octet-stream'}))})
        }
        return route.fulfill({body,contentType:'application/octet-stream'})
      }
    }
    return route.abort()
  })
  await page.goto('/routes?create')
  await page.getByRole('button',{name:'Manuell',exact:true}).click()
  const status=state=>page.locator('.rt-map[data-map="'+state+'"]')
  await status('empty').waitFor()
  assert.ok(tiles.length,'the synthetic tile source must be active')
  const initial=tiles.length
  await locate.click()
  await visible(false)
  await fix(20)
  await cleared()
  await visible(true)
  await cleared()
  assert.equal(await page.evaluate(()=>pending.length),1,'returning does not request GPS automatically')
  for(const offset of [-4000,1000]){
    await locate.click()
    await fix(20,{offset})
    await cleared()
  }
  await locate.click()
  await storage()
  await fix(20)
  await cleared()
  await locate.click()
  await transition('pagehide')
  await transition('pageshow')
  await cleared()
  await locate.click()
  await fix(20,{index:-2})
  assert.ok(await locate.isDisabled(),'a retired response cannot complete a newer request')
  assert.equal(tiles.length,initial,'retired and stale callbacks must not request tiles at the GPS point')

  const moved=page.waitForRequest(req=>new URL(req.url()).pathname.startsWith('/mock/17/'))
  await fix(20)
  await moved
  await add.click()
  await page.getByRole('heading',{name:'Ziel B setzen'}).waitFor()
  await visible(false)
  await visible(true)
  await cleared()
  assert.equal(await page.getByLabel('Wegpunkt A',{exact:true}).count(),1)

  // Exercise the browser's own position timestamp with synthetic device input.
  await context.grantPermissions(['geolocation'],{origin:target.origin})
  await context.setGeolocation({latitude:20.001,longitude:10,accuracy:3})
  await page.evaluate(()=>{navigator.geolocation.getCurrentPosition=nativePosition})
  await locate.click()
  await add.click()
  const pair=page.getByRole('heading',{name:/111 m.*2 Punkte/})
  await pair.waitFor()
  await storage()
  await cleared()
  await pair.waitFor()
  assert.equal(await page.locator('.rt-pin').count(),2)
  // A slow tile cannot destroy a useful style, nor may a previously
  // loaded neighborhood vouch for a blank location after a GPS jump.
  roads=true
  delayTile=true
  await page.reload()
  await status('partial').waitFor({timeout:18000})
  await page.waitForTimeout(300)
  assert.ok(await status('partial').isVisible(),'showing the retry must not hide it on resize')
  await releaseTile()
  await status('mapped').waitFor()
  roads=false
  await locate.click()
  await fix(22)
  await status('empty').waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS route editor GPS privacy, synthetic tile boundary, stale fixes, page restore and preserved A/B')
}finally{
  await browser.close()
}
