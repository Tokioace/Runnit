// Rebuild the two synthetic art-review runners without a server or a real account.
// Usage: node scripts/ue5/export.mjs <empty directory outside the web bundle>
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { createRequire, stripTypeScriptTypes } from 'node:module'
import { resolve, join } from 'node:path'
import { coachLooks, initialLook, switchModel } from '../../src/street/motion/settings.ts'
import { creatorGeometry } from './creator.mjs'
import { creatorGLB, replayGLB } from './glb.mjs'
import { replayGeometry } from './replayMesh.mjs'
import { buildRig } from './replayRig.mjs'
import { bindReplay } from './skin.mjs'
import { headModel } from '../../src/street/motion/studio/athleteModel.ts'
import { portraitMask } from './portraitMask.mjs'

const studioHead=process.argv.includes('--studio-head')
  ? (await import('../../src/street/motion/studio/replayHead.ts')).replayHead : undefined
const output=process.argv[2]
assert.ok(output,'Choose a separate output directory')
await mkdir(resolve(output),{recursive:true})
assert.equal((await readdir(output)).length,0,'Choose an empty export directory')
const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const origin='http://127.0.0.1:4173'
const modules=new Map()
for(const path of ['/studio/garments.ts','/studio/legacyPortrait.ts','/settings.ts']){
  const source=await readFile(new URL('../../src/street/motion'+path,import.meta.url),'utf8')
  modules.set(origin+path,stripTypeScriptTypes(source))
}
if(studioHead)modules.set(origin+'/portraitMask.mjs',await readFile(new URL('./portraitMask.mjs',import.meta.url),'utf8'))
const portraits=new Map()
for(const path of ['/street/athlete-track.webp','/street/athlete-split.webp']){
  portraits.set(origin+path,await readFile(new URL('../../public'+path,import.meta.url)))
}
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try {
  const page=await browser.newPage({serviceWorkers:'block'})
  await page.route('**/*',route=>{
    const url=route.request().url()
    if(url===origin+'/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>RUNNIT</title>'})
    if(modules.has(url))return route.fulfill({contentType:'text/javascript',body:modules.get(url)})
    if(portraits.has(url))return route.fulfill({contentType:'image/webp',body:portraits.get(url)})
    return route.abort()
  })
  await page.goto(origin)
  await page.evaluate(async()=>{
    const {preparePortraits}=await import('/studio/garments.ts')
    if(!await preparePortraits())throw Error('Runner portraits unavailable')
  })
  const runners=[['Track',initialLook],['Split',switchModel(initialLook,1)]]
  if(process.argv.includes('--coaches')||studioHead)runners.push(...Object.entries(coachLooks))
  // Export the exact sleeveless look photographed by the account test.
  // Give it a fresh garment atlas without changing the welcome or replay kit.
  if(studioHead)for(const [name,look] of Object.entries(coachLooks)){
    runners.push([name,{...look,top:1},'singlet'])
  }
  const heads=studioHead?await Promise.all(['zak','zoe'].map(async (name,id)=>{
    const path=new URL('../../public/street/athletes/'+name+'-head.bin',import.meta.url)
    const head=headModel(new Uint8Array(await readFile(path)).buffer,id)
    return {head,mask:Buffer.from(portraitMask(head)).toString('base64')}
  })):[]
  for(const [name,look,variant] of runners){
    const {head,mask}=heads[look.model]??{}
    const base64=await page.evaluate(async ({look,mask})=>{
      const {paint,tiles}=await import('/studio/garments.ts')
      const canvas=document.createElement('canvas'),tile=document.createElement('canvas')
      canvas.width=canvas.height=1024
      tile.width=tile.height=512
      const ctx=tile.getContext('2d',{alpha:false}),atlas=canvas.getContext('2d',{alpha:false})
      for(const [name,[x,y]] of Object.entries(tiles)){
        paint(ctx,look,undefined,name)
        if(name==='head'&&mask){
          const pixels=ctx.getImageData(96,160,320,320)
          const skin=ctx.getImageData(0,0,1,1).data
          const {blendPortrait}=await import('/portraitMask.mjs')
          blendPortrait(pixels.data,skin,Uint8Array.from(atob(mask),ch=>ch.charCodeAt(0)))
          ctx.putImageData(pixels,96,160)
        }
        atlas.drawImage(tile,x,y)
      }
      return canvas.toDataURL('image/png').split(',')[1]
    },{look,mask})
    const atlas=Buffer.from(base64,'base64')
    if(variant==='singlet'){
      const glb=creatorGLB(creatorGeometry(look,'idle',head),atlas)
      await writeFile(join(output,'SM_Runnit_'+name+'_Singlet.glb'),glb,{flag:'wx'})
      console.log('Singlet',name,glb.length,'bytes')
      continue
    }
    const coach=Object.hasOwn(coachLooks,name)
    if(coach){
      const glb=creatorGLB(creatorGeometry(look,'welcome',head),atlas)
      await writeFile(join(output,'SM_Runnit_'+name+'_Welcome.glb'),glb,{flag:'wx'})
      console.log('Welcome',name,glb.length,'bytes')
      if(!studioHead)continue
    }
    const model=replayGeometry(look,studioHead?.(look,head))
    const rig=buildRig(model.sourceVertices)
    const stride=replayGLB(model,atlas,rig,bindReplay(model,rig))
    if(coach){
      await writeFile(join(output,'SK_Runnit_'+name+'_Sprint.glb'),stride,{flag:'wx'})
      console.log('Sprint',name,stride.length,'bytes')
      continue
    }
    for(const [prefix,glb] of [['SM',creatorGLB(creatorGeometry(look,'idle',head),atlas)],['SK',stride]]){
      const path=join(output,prefix+'_Runnit_'+name+'.glb')
      await writeFile(path,glb,{flag:'wx'})
      console.log(prefix,name,glb.length,'bytes')
    }
  }
} finally { await browser.close() }
