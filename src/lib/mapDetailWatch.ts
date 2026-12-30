import type {Map as GLMap} from 'maplibre-gl'
import {detailCell,fetchMapDetails} from './mapDetailData.ts'
import {paintDetails} from './mapDetailLayers.ts'

export type DetailStatus='loading'|'unavailable'|'overview'|'ready'|'empty'
let nextRequest=0
// Hold a single cell in RAM. The throttle survives closing and reopening a
// map. Never persist a camera trail or send account IDs to the data service.
export function watchMapDetails(map:GLMap,permitted:()=>boolean,show:(state:DetailStatus)=>void,
                               load=fetchMapDetails,paint=paintDetails){
  let pending:AbortController|undefined
  let timer:number|undefined
  let cell:string|undefined,done=false,paused=false,stopped=false
  const allowed=()=>!stopped&&!paused&&!document.hidden&&permitted()
  const area=()=>{
    if(map.getZoom()<16||!map.getLayer('runnit-skyline'))return
    const {lat,lng}=map.getCenter()
    return detailCell(lat,lng)
  }
  function cancel(){
    window.clearTimeout(timer)
    timer=undefined
    pending?.abort()
    pending=undefined
  }
  function pause(){paused=true;cancel()}
  function schedule(){
    if(!allowed())return
    const target=area()
    if(target!==cell){
      cancel()
      cell=target
      done=false
      paint(map,[])
    }
    if(!cell){show('overview');return}
    if(done||pending||timer!==undefined)return
    show('loading')
    timer=window.setTimeout(update,Math.max(1250,nextRequest-Date.now()))
  }
  function update(){
    timer=undefined
    if(!allowed()||!cell)return
    if(cell!==area()||map.isMoving()||Date.now()<nextRequest){schedule();return}
    if(!navigator.onLine){show('unavailable');return}
    const request=pending=new AbortController()
    const requested=cell
    nextRequest=Date.now()+60_000
    void load(requested,request.signal).then(result=>{
      if(!allowed()||request.signal.aborted||requested!==area())return
      paint(map,result)
      done=true
      show(result.length?'ready':'empty')
    }).catch(()=>{
      if(allowed()&&!request.signal.aborted)show('unavailable')
    }).finally(()=>{if(pending===request)pending=undefined})
  }
  function resume(){paused=false;schedule()}
  function visibility(){if(document.hidden)cancel();else schedule()}
  function reset(){cancel();done=false;cell=undefined;schedule()}
  function offline(){cancel();if(!done)show('unavailable')}
  function stop(){
    if(stopped)return
    stopped=true
    cancel()
    map.off('moveend',schedule);map.off('style.load',reset);map.off('remove',stop)
    document.removeEventListener('visibilitychange',visibility)
    document.removeEventListener('pause',pause);document.removeEventListener('resume',resume)
    window.removeEventListener('online',schedule);window.removeEventListener('offline',offline)
    window.removeEventListener('pagehide',pause);window.removeEventListener('pageshow',resume)
    if(map.getStyle())paint(map,[])
  }
  map.on('moveend',schedule);map.on('style.load',reset);map.on('remove',stop)
  document.addEventListener('visibilitychange',visibility)
  document.addEventListener('pause',pause);document.addEventListener('resume',resume)
  window.addEventListener('online',schedule);window.addEventListener('offline',offline)
  window.addEventListener('pagehide',pause);window.addEventListener('pageshow',resume)
  schedule()
  return stop
}
