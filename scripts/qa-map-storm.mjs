// Optional silent screencast of a simulated storm over the actual app.
// The traffic layer must run on the browser timeline even between GL draws.
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'

export async function recordStorm(page,out,choose){
  if(process.argv.includes('--film'))return (await import('./qa-map-film.mjs')).filmStorm(page,out,choose)
  const cdp=await page.context().newCDPSession(page)
  const frames=[]
  cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
    void cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
    frames.push({time:metadata.timestamp,data})
  })
  await choose(true)
  await page.locator('.map-weather-sky[data-kind=storm]').waitFor()
  await page.evaluate(()=>{
    window.qaStorm={flashes:0}
    new MutationObserver(records=>{
      if(records.some(r=>r.target.hasAttribute('data-strike')))window.qaStorm.flashes++
    }).observe(document.body,{attributes:true,subtree:true,attributeFilter:['data-strike']})
  })
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:92,maxWidth:780,maxHeight:1688,everyNthFrame:1})
  await page.emulateMedia({reducedMotion:'no-preference'})
  const paths=page.locator('.map-flight-paths')
  await paths.locator('canvas').first().waitFor({state:'attached',timeout:25000})
  const inspect=()=>paths.evaluate(el=>el.getAnimations({subtree:true}).map(a=>{
    const {transform,opacity}=getComputedStyle(a.effect.target)
    return {transform,opacity,playState:a.playState}
  }))
  const initial=await inspect()
  assert.ok(initial.length>1&&initial.every(f=>f.playState==='running'))
  await page.waitForFunction(()=>window.qaStorm.flashes>0,{},{timeout:20000,polling:100})
  await page.waitForTimeout(4300)
  await cdp.send('Page.stopScreencast')
  const after=await inspect()
  assert.notDeepEqual(after,initial)
  assert.ok(after.some(f=>Number(f.opacity)>.5))
  console.log('Flying cars',after.length,'recorded frames',frames.length)
  await page.emulateMedia({reducedMotion:'reduce'})
  await paths.locator('canvas').first().waitFor({state:'detached'})
  await choose(false)
  await page.locator('.map-weather-sky').waitFor({state:'detached'})
  const timeline=[]
  for(let i=0;i<frames.length;i++){
    const {time,data}=frames[i]
    const end=frames[i+1]?.time??time+1/60
    if(end<=time)continue
    const name='scene-'+String(i).padStart(4,'0')+'.jpg'
    await writeFile(join(out,name),Buffer.from(data,'base64'))
    timeline.push('file '+name+'\nduration '+(end-time).toFixed(6))
  }
  await writeFile(join(out,'storm.txt'),timeline.join('\n')+'\n')
  assert.ok(frames.length>4)
}
