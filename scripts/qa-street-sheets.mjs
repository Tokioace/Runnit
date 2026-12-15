// Compact review sheets for the offline fixtures. Only read the named
// synthetic browser outputs. Never include app storage or diagnostic logs.
import {createRequire} from 'node:module'
import {readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const root=resolve(process.argv[2])
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try{
  const page=await browser.newPage({offline:true})
  async function sheet(name,files,width){
    const sources=await Promise.all(files.map(async file=>
      'data:image/png;base64,'+await readFile(resolve(root,file+'.png'),'base64')))
    const result=await page.evaluate(async ({sources,width})=>{
      const images=await Promise.all(sources.map(async src=>{
        const image=new Image()
        image.src=src
        await image.decode()
        return image
      }))
      const canvas=document.createElement('canvas')
      const heights=images.map(image=>Math.round(image.height*width/image.width))
      canvas.width=images.length*(width+4)
      canvas.height=Math.max(...heights)+4
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='#05172c'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.imageSmoothingQuality='high'
      images.forEach((image,i)=>ctx.drawImage(image,i*(width+4)+2,2,width,heights[i]))
      return canvas.toDataURL('image/webp',.86).split(',')[1]
    },{sources,width})
    await writeFile(resolve(root,name+'.webp'),Buffer.from(result,'base64'))
    // A small inline preview for reviewers who can read the CI job but
    // cannot open its archive. Keep the full PNGs in the review artifact.
    if(process.env.STREET_QA_INLINE===name && result.length<175000){
      console.log('::group::Synthetic '+name+' WebP preview')
      for(const part of result.match(/.{1,4000}/g))console.log('preview-'+name+' '+part)
      console.log('::endgroup::')
    }
  }
  await sheet('finish',['training/history-ghost-finish-390','training/route-card-390','training/history-ghost-finish-insets-390','training/route-card-320'],222)
  await sheet('account',['account/account-profile','account/account-creator'],240)
}finally{await browser.close()}
