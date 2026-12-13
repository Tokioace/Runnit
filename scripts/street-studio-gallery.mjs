// Rebuild the neutral catalogue thumbnails from the same model. Keep the
// expensive multi-product render and readback out of the phone's frame loop.
import { readFileSync, writeFileSync } from 'node:fs'
import ts from 'typescript'
const { chromium } = await import(process.env.STREET_QA_PLAYWRIGHT ?? 'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage()
  // Fulfil everything in-process. No HTTP service, test account or installation needed.
  await page.route('**/*', async route=>{
    const url=new URL(route.request().url())
    const file=url.pathname.slice(1)
    if(url.origin!=='http://127.0.0.1')return route.abort()
    if(!file)return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'})
    if(!['settings','studio/mesh','studio/renderer','studio/garments'].includes(file))return route.abort()
    const source=readFileSync('src/street/motion/'+file+'.ts','utf-8')
    const {outputText}=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext}})
    return route.fulfill({contentType:'text/javascript',body:outputText})
  })
  await page.goto('http://127.0.0.1/')
  const data=await page.evaluate(async ()=>{
    const {initialLook,choices}=await import('./settings')
    const {renderer}=await import('./studio/renderer')
    const canvas=document.createElement('canvas')
    canvas.width=192
    canvas.height=240
    const art=renderer(canvas)
    if(!art)throw Error('WebGL 2 unavailable')
    const saved={}
    for(const [field,[x,y,width,angle]] of Object.entries({
      face:[0,166,35,-.42],hair:[0,167,42,-.61],build:[0,90,158,-.33],
      top:[0,122,67,-.33],legs:[0,60,67,-.36],shoes:[0,9,34,-1.63],accessory:[0,166,39,-.44]
    })){
      for(let i=0;i<choices[field].length;i++){
        const look={...initialLook,accessory:1,top:field==='build'?1:0,[field]:i}
        if(field==='hair')look.tint=1
        const yaw=field==='hair'&&i===2?-1.27:angle
        art.fit(look)
        const center=field==='shoes'?Math.cos(yaw)*20-Math.sin(yaw)*4:x
        art.draw({x:center,y,width,height:width*1.25,distance:field==='shoes'?299:410},yaw,0)
        const url=canvas.toDataURL('image/webp',.94)
        if(!url.startsWith('data:image/webp;base64,'))throw Error('WebP unavailable')
        saved[field+'-'+i]=url.split(',')[1]
      }
    }
    art.dispose()
    return saved
  })
  for(const [key,base64] of Object.entries(data))writeFileSync('public/street/kit/'+key+'.webp',Buffer.from(base64,'base64'))
}finally{await browser.close()}
