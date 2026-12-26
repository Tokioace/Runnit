// Compare real PNGs produced by qa-v172-reference, qa-account-street and
// qa-account-studio in the same browser. Requires ImageMagick. No resampling.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

const [reference,street,studio,history]=process.argv.slice(2)
assert.ok(reference&&street&&studio,'Expected reference, account-street and account-studio directories')
const manifest=JSON.parse(readFileSync(resolve(reference,'reference.json'),'utf8'))
assert.equal(manifest.revision,'1a000edaa10e642893cf4a7b80707caffd632c52')
assert.equal(manifest.account,'AeroPilot')
assert.equal(manifest.reducedMotion,true)
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
function read(directory,file,width,height){
  const png=readFileSync(resolve(directory,file))
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.equal(png.readUInt32BE(16),width)
  assert.equal(png.readUInt32BE(20),height)
  const pixels=execFileSync('convert',['png:'+resolve(directory,file),'-depth','8','rgba:-'],{timeout:15000,maxBuffer:width*height*4+1024})
  assert.equal(pixels.length,width*height*4)
  return pixels
}
const frames=[]
for(const [directory,scenes] of [[street,['home','races-solo','races-ghost','races-live']],
  [studio,['intro-title','creator','creator-second','profile','settings','tutorial']],
  ...(history?[[history,['stats-empty','stats-75']]]:[])]){
  for(const scene of scenes)for(const [width,height] of [[390,844],[320,568]]){
    const file=scene+'-'+width+'.png'
    assert.ok(manifest.frames.some(f=>f.file===file && f.width===width && f.height===height),file)
    const before=read(reference,file,width,height),after=read(directory,file,width,height)
    let differentPixels=0
    for(let i=0;i<before.length;i+=4)if(before.readUInt32LE(i)!==after.readUInt32LE(i))differentPixels++
    frames.push({file,width,height,differentPixels,referenceRGBA:hash(before),accountRGBA:hash(after)})
  }
}
console.log(JSON.stringify({revision:manifest.revision,referenceEngine:manifest.engine,
  reducedMotion:true,account:manifest.account,frames},null,2))
