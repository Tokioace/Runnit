// Rebuild the neutral catalogue thumbnails from the same model. Keep the
// expensive multi-product render and readback out of the phone's frame loop.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'
import {collection} from '../src/street/motion/studio/collection.ts'
import { cityLooks } from '../src/street/city/looks.ts'
const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT ?? 'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage()
  // Fulfil everything in-process. No HTTP service, test account or installation needed.
  await page.route('**/*', async route=>{
    const url=new URL(route.request().url())
    const file=url.pathname.slice(1)
    if(url.origin!=='http://127.0.0.1')return route.abort()
    if(!file)return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'})
    if(['street/athlete-track.webp','street/athlete-split.webp'].includes(file)){
      return route.fulfill({contentType:'image/webp',body:readFileSync('public/'+file)})
    }
    if(!['settings','studio/mesh','studio/renderer','studio/garments'].includes(file))return route.abort()
    const source=readFileSync('src/street/motion/'+file+'.ts','utf-8')
    const {outputText}=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext}})
    // Garments uses the explicit TypeScript suffix in Node. Share the
    // gallery's extensionless settings module with the renderer and mesh.
    const body=file==='studio/garments'?outputText.replace('../settings.ts','../settings'):outputText
    return route.fulfill({contentType:'text/javascript',body})
  })
  await page.goto('http://127.0.0.1/')
  const data=await page.evaluate(async ({portraits,cityLooks,sets,heads})=>{
    const {initialLook,choices,switchModel,catalogueKey}=await import('./settings')
    const {preparePortraits}=await import('./studio/garments')
    if(!await preparePortraits())throw Error('Runner portraits unavailable')
    const {renderer}=await import('./studio/renderer')
    const canvas=document.createElement('canvas')
    canvas.width=192
    canvas.height=240
    const art=renderer(canvas)
    if(!art)throw Error('WebGL 2 unavailable')
    const saved={}
    if(!portraits){
      // A product can carry a different palette in the same context.
      // Verify the live colours survive the offscreen draw before export.
      art.fit(initialLook)
      const snapshot=()=>{
        art.draw({x:0,y:162,width:40,height:50,distance:191},-.42,0)
        return canvas.toDataURL()
      }
      const before=snapshot()
      const sample=await art.sample('face',{...initialLook,skin:5,tint:3,fabric:1,accent:3})
      if(!sample||snapshot()!==before)throw Error('Live portrait changed while sampling another palette')
    }
    if(heads){
      // Match the in-app catalogue's close-up cameras and default looks.
      // Face comparisons remove the visor without changing the saved kit.
      for(const model of choices.model.keys()){
        const look=switchModel(initialLook,model)
        for(const field of ['face','hair','accessory'])for(const i of choices[field].keys()){
          const key=catalogueKey(field,i,model)
          const item={...look,[field]:i}
          if(field==='face')item.accessory=1
          const image=await art.sample(field,item)
          if(!image?.startsWith('data:image/webp;base64,'))throw Error('Missing thumbnail '+key)
          saved[key]=image.split(',')[1]
        }
      }
    }
    if (sets&&!heads) {
      for(const {outfit} of sets){
        const image=await art.sample('top',{...initialLook,...outfit})
        if(!image?.startsWith('data:image/webp;base64,'))throw Error('Missing set '+outfit.top)
        saved['set-'+outfit.top]=image.split(',')[1]
      }
    } else if (portraits||heads) {
      // The large profile is 155 CSS px wide. Supersample the actual
      // character, then export at 2x so the hair and visor stay legible.
      const photo=document.createElement('canvas')
      photo.width=photo.height=320
      canvas.width=canvas.height=photo.width*2
      const ctx=photo.getContext('2d')
      ctx.imageSmoothingQuality='high'
      // The portrait sits to the left of the identity plate. Keep eyes
      // close to the same height while allowing headroom for each style.
      const camera={
        // yaw, centre X/Y, span
        JonasM:[ .24,  .12,163.6,42],
        TimK:  [ .22, -.14,161.8,42],
        ElenaR:[ .21, -.91,164.5,47],
        MaiS:  [ .47,  .02,163.6,44],
        LeoB:  [-.51,-2.05,162.4,46],
        NiaK:  [ .21, -.91,164.6,47],
        AlexJ: [ .33, -.23,162.9,45]
      }
      for(const [name,look] of Object.entries(cityLooks)){
        const [yaw,x,y,span]=camera[name]
        art.fit(look)
        art.draw({x,y,width:span,height:span,distance:186},yaw,0)
        ctx.clearRect(0,0,photo.width,photo.height)
        ctx.drawImage(canvas,0,0,photo.width,photo.height)
        const url=photo.toDataURL('image/webp',.9)
        if(!url.startsWith('data:image/webp;base64,'))throw Error('Missing portrait '+name)
        saved['city-'+name]=url.split(',')[1]
      }
    } else for(const [field,[x,y,width,angle]] of Object.entries({
      face:[0,166,35,-.42],hair:[0,167,42,-.61],build:[0,90,158,-.33],
      top:[0,122,67,-.33],legs:[0,60,67,-.36],shoes:[0,9,34,-1.63],accessory:[0,166,39,-.44]
    })){
      for(const model of choices.model.keys())for(let i=0;i<choices[field].length;i++){
        const key=catalogueKey(field,i,model)
        if(saved[key])continue
        const look={...switchModel(initialLook,model),accessory:1,top:field==='build'?1:0,[field]:i}
        if(field==='shoes'){
          // Match the in-app product camera even when Live WebGL isn't
          // available. The athlete's other foot must stay out of frame.
          const image=await art.sample(field,look)
          if(!image?.startsWith('data:image/webp;base64,'))throw Error('Missing shoe '+i)
          saved[key]=image.split(',')[1]
          continue
        }
        if(field==='hair')look.tint=1
        const yaw=field==='hair'&&i===2?-1.27:angle
        art.fit(look)
        art.draw({x,y,width,height:width*1.25,distance:410},yaw,0)
        const url=canvas.toDataURL('image/webp',.94)
        if(!url.startsWith('data:image/webp;base64,'))throw Error('WebP unavailable')
        saved[key]=url.split(',')[1]
      }
    }
    art.dispose()
    return saved
  },{portraits:process.argv.includes('--city'),cityLooks,sets:process.argv.includes('--sets')?collection:null,
    heads:process.argv.includes('--heads')})
  for(const [key,base64] of Object.entries(data))writeFileSync('public/street/kit/'+key+'.webp',Buffer.from(base64,'base64'))
}finally{await browser.close()}
