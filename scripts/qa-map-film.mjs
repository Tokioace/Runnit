// Optional film export. Step only real Web Animations in the loaded
// Chromium scene. The fixed preview timeline is not a device benchmark.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'

export async function filmStorm(page,out,choose){
  await choose(true)
  await page.locator('.map-weather-sky[data-kind=storm]').waitFor()
  const cdp=await page.context().newCDPSession(page)
  await page.evaluate(()=>{
    const bolt=document.querySelector('.map-weather-bolt')
    const observer=new MutationObserver(()=>{
      if(!bolt.hasAttribute('data-strike'))return
      const traffic=document.querySelector('.map-flight-paths').getAnimations({subtree:true})
      const weather=document.querySelector('.map-weather-sky').getAnimations({subtree:true})
      for(const a of [...traffic,...weather])a.pause()
      window.qaScene={traffic,weather}
      observer.disconnect()
    })
    observer.observe(bolt,{attributes:true,attributeFilter:['data-strike']})
  })
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.waitForFunction(()=>window.qaScene,{},{polling:20,timeout:25000})
  const video=spawn('ffmpeg',['-v','error','-n','-f','image2pipe','-framerate','60','-vcodec','mjpeg','-i','pipe:0',
    '-vf','scale=780:1688:flags=lanczos,format=yuv420p','-an','-c:v','libx264','-preset','veryfast','-threads','3',
    '-crf','16','-movflags','+faststart',join(out,'flights.mp4')],{stdio:['pipe','ignore','inherit']})
  const finished=once(video,'close')
  try{
    await cdp.send('Emulation.setVirtualTimePolicy',{policy:'pause'})
    const scene=await page.evaluateHandle(()=>window.qaScene)
    console.log('Animations',await scene.evaluate(v=>[v.traffic.length,v.weather.map(a=>a.animationName),v.traffic[0]?.effect.target.isConnected,
      v.traffic[0]?.effect.getKeyframes().slice(0,2).map(f=>[f.offset,f.opacity])]))
    const positions=new Set()
    for(let i=0;i<360;i++){
      const state=await scene.evaluate(({traffic,weather},i)=>{
        const ms=i*1000/60
        for(const a of traffic)a.currentTime=ms+400
        for(const a of weather)a.currentTime=a.animationName==='map-weather-discharge'?ms-1650:ms
        const seen=traffic.map(a=>getComputedStyle(a.effect.target)).filter(s=>Number(s.opacity)>.55)
        return {places:seen.map(s=>s.transform).join('|'),bolt:parseFloat(getComputedStyle(document.querySelector('.map-weather-bolt')).opacity)}
      },i)
      assert.ok(state.places.length>0,'Missing cars at '+i)
      positions.add(state.places)
      if(i===104)assert.ok(state.bolt>.7,'No visible flash')
      const frame=await cdp.send('Page.captureScreenshot',{format:'jpeg',quality:94,fromSurface:true})
      if(!video.stdin.write(Buffer.from(frame.data,'base64')))await once(video.stdin,'drain')
      if(i%60===0)console.log(i,'frames rendered')
    }
    assert.equal(positions.size,360)
    console.log('Distinct flight positions',positions.size)
  }finally{
    video.stdin.end()
    await cdp.send('Emulation.setVirtualTimePolicy',{policy:'advance'})
  }
  assert.equal((await finished)[0],0)
}
