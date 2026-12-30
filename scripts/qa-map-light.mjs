// Isolated daylight regression. Draw the same mesh at four bearings and
// once from the side. The two navy outfits exposed a very dark front at 0°.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {build} from 'vite'
import {teamLook} from '../src/street/motion/settings.ts'
import {mapCanvasSize} from '../src/components/map/mapSun.ts'

const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const out=resolve(process.argv[2])
await mkdir(out,{recursive:true})
const bundle=await build({configFile:false,publicDir:false,envFile:false,logLevel:'error',
  build:{write:false,lib:{entry:'src/components/map/mapAthlete.ts',formats:['iife'],name:'Athlete'}}})
const app=(Array.isArray(bundle)?bundle[0]:bundle).output.find(item=>item.isEntry)
const origin='http://127.0.0.1:4173'
const looks=[
  teamLook(0,false),
  {...teamLook(1,true),face:3,hair:7,tint:1,skin:2,accent:1},
  {...teamLook(0,true),skin:5,fabric:1,accent:2,hair:1,top:4},
]
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:840,height:672},serviceWorkers:'block'})
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin!==origin)return route.abort()
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html>
      <body style="margin:0;display:grid;grid-template-columns:repeat(5,168px);
      background:repeating-linear-gradient(#81cefe,#97eefc 124px,#98de58 184px,#86cf61 224px)">`})
    if(/^\/street\/athletes\/(zak|zoe)-comic\.bin$/.test(url.pathname))
      return route.fulfill({path:resolve('public','.'+url.pathname)})
    return route.abort()
  })
  await page.goto(origin)
  await page.addScriptTag({content:app.code})
  const rows=await page.evaluate(async({looks,size})=>{
    const results=[]
    for(const look of looks){
      const source=document.createElement('canvas')
      source.width=source.height=size
      const model=await window.Athlete.openMapAthlete(source,look,new AbortController().signal)
      const medians=[]
      for(const [bearing,yaw] of [[0,0],[90,0],[180,0],[270,0],[0,Math.PI/2]]){
        model.draw(yaw,.15,0,0,bearing,68)
        const view=document.createElement('canvas')
        view.width=210
        view.height=280
        view.style='width:168px;height:224px'
        const ctx=view.getContext('2d')
        ctx.drawImage(source,(view.width-size)/2,0)
        document.body.append(view)
        // Only opaque model pixels. Exclude projected shade and backdrop.
        const pixels=ctx.getImageData(0,0,view.width,view.height).data
        const samples=[]
        for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]===255)
          samples.push(.213*pixels[i]+.715*pixels[i+1]+.072*pixels[i+2])
        samples.sort((a,b)=>a-b)
        medians.push(Math.round(samples[Math.floor(samples.length/2)]))
      }
      model.close()
      results.push(medians)
    }
    return results
  },{looks,size:mapCanvasSize})
  await page.screenshot({path:resolve(out,'daylight.png')})
  console.log('Opaque runner median luma at 0°, 90°, 180°, 270° and side view',rows)
  for(const [i,row] of rows.entries()){
    assert.ok(row.every(n=>n>=(i===2?140:80) && n<220),'Check exposure for outfit '+i)
    assert.ok(Math.max(...row)-Math.min(...row)<55,'Excessive contrast when turning outfit '+i)
  }
}finally{await browser.close()}
