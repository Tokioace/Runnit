// Playwright init script. Only the test page receives synthetic positions.
export function syntheticGPS(){
  window.gpsRequests=0
  window.watches=new Set()
  let start
  const fix=()=>{
    const now=performance.now()
    if(document.querySelector('[data-sprint=running]'))start??=now
    // Synthetic displacement with a smooth acceleration from rest.
    const t=start===undefined?0:(now-start)/1000
    const m=(window.ghostSpeed??9.5)*(t-1.5*(1-Math.exp(-t/1.5)))
    return {timestamp:Date.now(),coords:{latitude:10+m/111195,longitude:0,accuracy:3,
      altitude:null,altitudeAccuracy:null,heading:null,speed:null}}
  }
  Object.defineProperty(navigator,'geolocation',{value:{
    getCurrentPosition(cb){window.gpsRequests++;setTimeout(()=>cb(fix()),0)},
    watchPosition(cb){
      window.gpsRequests++
      const id=setInterval(()=>cb(fix()),500)
      window.watches.add(id)
      return id
    },
    clearWatch(id){
      window.watches.delete(id)
      clearInterval(id)
      if(!window.watches.size)start=undefined
    }
  }})
}
