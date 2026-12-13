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
  const data=await page.evaluate(async portraits=>{
    const {initialLook,choices}=await import('./settings')
    const {renderer}=await import('./studio/renderer')
    const canvas=document.createElement('canvas')
    canvas.width=192
    canvas.height=240
    const art=renderer(canvas)
    if(!art)throw Error('WebGL 2 unavailable')
    const saved={}
    if (portraits) {
      // The large profile is 155 CSS px wide. Supersample the actual
      // character, then export at 2x so the hair and visor stay legible.
      const photo=document.createElement('canvas')
      photo.width=photo.height=320
      canvas.width=canvas.height=photo.width*2
      const ctx=photo.getContext('2d')
      ctx.imageSmoothingQuality='high'
      // The portrait sits to the left of the identity plate. Keep eyes
      // close to the same height while allowing headroom for each style.
      const cast=[
        // name, model, skin, hair, tint, accessory, fabric, accent, top, yaw, centre X/Y, span
        ['JonasM',0,2,6,0,0,1,1,3, .24, .12,163.6,42],
        ['TimK',  0,4,4,1,5,3,2,0, .22,-.14,161.8,42],
        ['ElenaR',1,3,5,1,4,3,3,4, .21, -.91,164.5,47],
        ['MaiS',  1,1,2,0,0,2,5,0, .47, .02,163.6,44],
        ['LeoB',  0,0,1,3,2,0,4,5,-.51,-2.05,162.4,46],
        ['NiaK',  1,5,0,1,5,1,1,4, .21, -.91,164.6,47],
        ['AlexJ', 0,3,3,0,1,4,0,3, .33, -.23,162.9,45]
      ]
      for(const [name,model,skin,hair,tint,accessory,fabric,accent,top,yaw,x,y,span] of cast){
        const look={...initialLook,model,skin,hair,tint,accessory,fabric,accent,top,face:skin%3}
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
      for(let i=0;i<choices[field].length;i++){
        const look={...initialLook,accessory:1,top:field==='build'?1:0,[field]:i}
        if(field==='shoes'){
          // Match the in-app product camera even when Live WebGL isn't
          // available. The athlete's other foot must stay out of frame.
          const image=await art.sample(field,look)
          if(!image?.startsWith('data:image/webp;base64,'))throw Error('Missing shoe '+i)
          saved[field+'-'+i]=image.split(',')[1]
          continue
        }
        if(field==='hair')look.tint=1
        const yaw=field==='hair'&&i===2?-1.27:angle
        art.fit(look)
        art.draw({x,y,width,height:width*1.25,distance:410},yaw,0)
        const url=canvas.toDataURL('image/webp',.94)
        if(!url.startsWith('data:image/webp;base64,'))throw Error('WebP unavailable')
        saved[field+'-'+i]=url.split(',')[1]
      }
    }
    art.dispose()
    return saved
  },process.argv.includes('--city'))
  for(const [key,base64] of Object.entries(data))writeFileSync('public/street/kit/'+key+'.webp',Buffer.from(base64,'base64'))
}finally{await browser.close()}
