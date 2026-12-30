import type {Map as GLMap} from 'maplibre-gl'
import type {Feature} from 'geojson'
import {detailCell,detailCovers,fetchMapDetails} from './mapDetailData.ts'
import {paintDetails} from './mapDetailLayers.ts'

export type DetailStatus='loading'|'unavailable'|'overview'|'ready'|'empty'
let nextRequest=0
type Options={session?:AbortSignal;userId?:string;load?:typeof fetchMapDetails;paint?:typeof paintDetails}
// Reuse a completed survey between the city and the editor only during
// the request cooldown, for one cell and the very same signed-in visit.
let survey:{session:AbortSignal;userId:string;cell:string;features:Feature[];timer:number}|undefined
function forget(){
  if(!survey)return
  window.clearTimeout(survey.timer)
  survey.session.removeEventListener('abort',forget)
  survey=undefined
}
export function forgetMapDetails(session:AbortSignal|undefined){
  if(survey?.session===session)forget()
}
function remember(cell:string,features:Feature[],session?:AbortSignal,userId?:string){
  if(!session||!userId||session.aborted||Date.now()>=nextRequest)return
  forget()
  survey={session,userId,cell,features,timer:window.setTimeout(forget,nextRequest-Date.now())}
  session.addEventListener('abort',forget,{once:true})
}
// Hold a single cell in RAM. The throttle survives closing and reopening a
// map. Never persist a camera trail or send account IDs to the data service.
export function watchMapDetails(map:GLMap,permitted:()=>boolean,show:(state:DetailStatus)=>void,
                               {session,userId,load=fetchMapDetails,paint=paintDetails}:Options={}){
  let pending:AbortController|undefined
  let timer:number|undefined
  let cell:string|undefined,paused=false,stopped=false
  let displayed:{cell:string;state:'empty'|'ready'}|undefined
  const allowed=()=>!stopped&&!paused&&!document.hidden&&!session?.aborted&&permitted()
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
  function display(key:string,features:Feature[]){
    displayed={cell:key,state:features.length?'ready':'empty'}
    paint(map,features)
    show(displayed.state)
  }
  function schedule(){
    if(!allowed())return
    const target=area()
    if(target!==cell){
      cancel()
      cell=target
    }
    // The box extends past its rounding seam. Do not clear the visible
    // street on a small pan or GPS drift while the next request must wait.
    // Check coverage even when moving further within the same target cell.
    if(displayed){
      if(displayed.cell===cell){show(displayed.state);return}
      const {lat,lng}=map.getCenter()
      if(!cell||!detailCovers(displayed.cell,lat,lng)){
        displayed=undefined
        paint(map,[])
      }
    }
    if(!cell){show('overview');return}
    if(pending||timer!==undefined)return
    if(survey&&survey.session===session&&survey.userId===userId&&survey.cell===cell&&Date.now()<nextRequest){
      display(cell,survey.features)
      return
    }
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
    forget()
    nextRequest=Date.now()+60_000
    void load(requested,request.signal).then(result=>{
      if(!allowed()||request.signal.aborted||requested!==area())return
      remember(requested,result,session,userId)
      display(requested,result)
    }).catch(()=>{
      if(allowed()&&!request.signal.aborted)show('unavailable')
    }).finally(()=>{if(pending===request)pending=undefined})
  }
  function resume(){paused=false;schedule()}
  function visibility(){if(document.hidden)cancel();else schedule()}
  function reset(){cancel();displayed=undefined;cell=undefined;paint(map,[]);schedule()}
  function offline(){cancel();if(!displayed||displayed.cell!==cell)show('unavailable')}
  function stop(){
    if(stopped)return
    stopped=true
    cancel()
    session?.removeEventListener('abort',stop)
    if(!permitted())forgetMapDetails(session)
    map.off('moveend',schedule);map.off('style.load',reset);map.off('remove',stop)
    document.removeEventListener('visibilitychange',visibility)
    document.removeEventListener('pause',pause);document.removeEventListener('resume',resume)
    window.removeEventListener('online',schedule);window.removeEventListener('offline',offline)
    window.removeEventListener('pagehide',pause);window.removeEventListener('pageshow',resume)
    if(map.getStyle())paint(map,[])
  }
  if(session?.aborted)return ()=>{}
  session?.addEventListener('abort',stop,{once:true})
  map.on('moveend',schedule);map.on('style.load',reset);map.on('remove',stop)
  document.addEventListener('visibilitychange',visibility)
  document.addEventListener('pause',pause);document.addEventListener('resume',resume)
  window.addEventListener('online',schedule);window.addEventListener('offline',offline)
  window.addEventListener('pagehide',pause);window.addEventListener('pageshow',resume)
  schedule()
  return stop
}
