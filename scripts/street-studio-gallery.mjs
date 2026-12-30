// Use the Creator and replay entry points directly. Vite resolves the real
// GLSL, weight tables and geometry loader. No server, login or saved kit.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { build } from 'vite'
import { assertRunnerBundle } from './bundle-import-report.mjs'
import { collection } from '../src/street/motion/studio/collection.ts'
import { cityLooks } from '../src/street/city/looks.ts'

const entry=process.cwd()+'/scripts/runnit-review-entry.mjs'
const result=await build({
  configFile:false,envFile:false,publicDir:false,logLevel:'error',
  plugins:[{
    name:'offline-review',
    resolveId(id){if(id===entry)return '\0'+entry},
    load(id){
      if(id==='\0'+entry)return [
        "export {choices,teamLook,catalogueKey} from '/src/street/motion/settings.ts'",
        "export {openAthlete} from '/src/street/motion/studio/athleteView.ts'",
        "export {openTeamReplay} from '/src/street/motion/studio/teamReplay.ts'"
      ].join('\n')
    }
  }],
  build:{write:false,minify:false,lib:{entry,formats:['es'],fileName:'review'}}
})
const output=[result].flat().flatMap(build=>build.output)
if(output.length!==1||output[0].type!=='chunk'||output[0].imports.length||output[0].dynamicImports.length)
  throw Error('Expected one self-contained review module')
assertRunnerBundle(output)
if(process.argv.includes('--check-bundle')){
  console.log('Offline Studio and replay bundle ready')
  process.exit(0)
}
const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({serviceWorkers:'block'})
  await page.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url())
    if(origin!=='http://127.0.0.1')return route.abort()
    if(pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'})
    if(pathname==='/review.mjs')return route.fulfill({contentType:'text/javascript',body:output[0].code})
    if(/^\/street\/athletes\/(zak|zoe)-comic\.bin$/.test(pathname)){
      return route.fulfill({contentType:'application/octet-stream',body:readFileSync('public'+pathname)})
    }
    return route.abort()
  })
  await page.goto('http://127.0.0.1/')
  const review=process.argv.indexOf('--replay-sheet')
  const {saved,png}=await page.evaluate(async({portraits,cityLooks,sets,heads,review})=>{
    const {choices,teamLook,catalogueKey,openAthlete,openTeamReplay}=await import('./review.mjs')
    const {signal}=new AbortController()
    const saved={}
    const canvas=document.createElement('canvas'),photo=document.createElement('canvas')
    const surface=document.createElement('canvas'),sheet=document.createElement('canvas')
    // Replay releases a detached lane's WebGL context on close. Keep the
    // reusable review lane mounted between hair styles, just like the app.
    surface.hidden=true
    document.body.append(surface)
    const side=288
    if(review){
      sheet.width=choices.hair.length*side
      sheet.height=choices.model.length*side
    }
    const grid=sheet.getContext('2d')
    grid.fillStyle='#102d4d'
    grid.fillRect(0,0,sheet.width,sheet.height)
    const ctx=photo.getContext('2d')
    function save(key,url){
      if(!url?.startsWith('data:image/webp;base64,'))throw Error('Missing thumbnail '+key)
      saved[key]=url.split(',')[1]
    }
    for(const id of choices.model.keys()){
      const look=teamLook(id,false)
      const art=await openAthlete(canvas,id,signal,true)
      if(!art)throw Error('Creator unavailable')
      function image(item,frame,width,height){
        photo.width=width
        photo.height=height
        if(!art.draw(-.32,false,false,0,0,{frame,look:item,width,height}))throw Error('Missing Creator draw')
        ctx.imageSmoothingQuality='high'
        ctx.drawImage(canvas,0,0,width,height)
        return photo.toDataURL('image/webp',.94)
      }
      try{
        const before=image(look,'head',144,144)
        if(sets&&!heads){
          if(!id)for(const {outfit} of sets)save('set-'+outfit.top,await art.sample('top',{...look,...outfit}))
        }else if(heads||!portraits){
          const fields=['face','hair','accessory','top','legs']
          if(!heads)fields.push('build','shoes')
          for(const field of fields)for(const index of choices[field].keys()){
            if(id&&field==='shoes')continue
            const item={...look,[field]:index}
            if(field==='face')item.accessory=1
            const url=field==='build'?image(item,'body',192,240):await art.sample(field,item)
            save(catalogueKey(field,index,id),url)
          }
        }
        if(portraits||heads)for(const [name,item] of Object.entries(cityLooks)){
          if(item.model===id)save('city-'+name,image(item,'head',320,320))
        }
        if(image(look,'head',144,144)!==before)throw Error('Catalogue changed the active portrait')
      }finally{art.dispose()}
      if(review)for(const hair of choices.hair.keys()){
        surface.width=surface.height=768
        const scene=await openTeamReplay(surface,{...look,hair,accessory:1},id,signal,document.createElementNS('http://www.w3.org/2000/svg','path'))
        if(!scene)throw Error('Replay unavailable')
        try{
          scene.paint(27,60)
          // Frame the head relative to the upper silhouette in this stride.
          const probe=document.createElement('canvas')
          probe.width=probe.height=128
          const pixels=probe.getContext('2d')
          pixels.drawImage(surface,0,0,128,128)
          const alpha=pixels.getImageData(0,0,128,128).data
          const top=alpha.findIndex((a,i)=>i%4===3&&a>128)
          if(top<0)throw Error('Empty replay')
          const y=Math.max(0,Math.floor(top/512)*6-12)
          grid.drawImage(surface,264,y,264,264,hair*side,id*side,side,side)
        }finally{scene.close()}
      }
    }
    surface.remove()
    return {saved,png:review?sheet.toDataURL('image/png').split(',')[1]:null}
  },{portraits:process.argv.includes('--city'),cityLooks,sets:process.argv.includes('--sets')?collection:null,
    heads:process.argv.includes('--heads'),review:review!==-1})
  for(const [key,base64] of Object.entries(saved)){
    if(!/^[a-zA-Z0-9-]+$/.test(key))throw Error('Invalid thumbnail key')
    writeFileSync('public/street/kit/'+key+'.webp',Buffer.from(base64,'base64'))
  }
  if(png)writeFileSync(process.argv[review+1],Buffer.from(png,'base64'),{flag:'wx'})
}finally{await browser.close()}
