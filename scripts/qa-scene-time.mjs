// Keep token/offer lifetimes and GPS timestamps in sync between Node and
// Chromium. The real clock keeps ticking during each synthetic scene.
export function setSceneTime(offset){
  if(!offset)return
  const NativeDate=Date
  globalThis.Date=class extends NativeDate{
    constructor(...args){if(args.length)super(...args);else super(NativeDate.now()+offset)}
    static now(){return NativeDate.now()+offset}
  }
}
const clocks={day:'20T11:00',night:'03T22:00',dusk:'20T17:40',sunset:'20T17:23',sunrise:'20T05:30',quarter:'25T19:00'}
const time=Object.entries(clocks).find(([name])=>process.argv.includes('--'+name))
export const sceneOffset=time?Date.parse('2026-03-'+time[1]+':00Z')-Date.now():0
setSceneTime(sceneOffset)
