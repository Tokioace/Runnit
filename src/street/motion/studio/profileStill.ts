import {hasVisor,isRunnerImage,teamModel,type Look} from '../settings'
import {openAthlete} from './athleteView'
import {prepareHeads} from './athleteModel'
import {preparePortrait} from './garments'
import {renderer} from './renderer'

type Cut='head'|'portrait'|'body'
type Stills=Record<Cut,string>

// A restored account or a look slot may have only the 12 preferences.
// Acquire a short-lived offscreen device, never overwrite the saved art,
// and never mount a second animated studio for a static thumbnail.
async function capture(kit:Look,request:AbortController):Promise<Stills|undefined>{
  const stage=document.createElement('canvas')
  const target=document.createElement('canvas')
  const team=teamModel(kit)
  const id=kit.model
  let device:ReturnType<typeof renderer>|undefined
  let athlete:Awaited<ReturnType<typeof openAthlete>>
  const {signal}=request
  function take(frame:Cut,width:number,height:number){
    target.width=width
    target.height=height
    if(athlete){
      if(!athlete.draw(-.32,false,!hasVisor(kit.accessory),0,0,{frame,look:kit,width,height}))throw Error('No profile frame')
      target.getContext('2d')!.drawImage(stage,0,0,width,height)
    }else device!.copy(target,frame,-.44)
    const image=target.toDataURL('image/webp',.94)
    if(!isRunnerImage(image))throw Error('Invalid profile frame')
    return image
  }
  try{
    if(team!==undefined){
      athlete=await openAthlete(stage,team,signal)
      if(!athlete||signal.aborted)return
    }else{
      const [ready,heads]=await Promise.all([preparePortrait(id),prepareHeads(request,id)])
      if(signal.aborted||!ready||!heads[id])return
      stage.width=176
      stage.height=376
      device=renderer(stage,true,false,undefined,heads)
      if(!device?.hasFittedHead(id))return
      device.fit(kit)
    }
    const stills={body:take('body',176,376),portrait:take('portrait',160,160),head:take('head',144,144)}
    const gl=stage.getContext('webgl2')
    if(gl&&!gl.isContextLost()&&gl.getError()===gl.NO_ERROR)return stills
  }finally{
    athlete?.dispose()
    device?.dispose()
    if(athlete||device)stage.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
    target.width=stage.width=1
  }
}

// Multiple badges can appear together. Share only concurrent reads of
// the same kit. Nothing survives the last consumer or an account change.
type Task={users:number,request:AbortController,images:Promise<Stills|undefined>}
const pending=new Map<string,Task>()
export function requestStills(owner:string|undefined,kit:Look){
  const key=JSON.stringify([owner,kit])
  let task=pending.get(key)
  if(!task){
    const request=new AbortController()
    task={users:0,request,images:capture(kit,request).catch(()=>undefined)}
    pending.set(key,task)
  }
  const active=task
  active.users++
  return {images:active.images,release(){
    if(!--active.users){
      pending.delete(key)
      active.request.abort()
    }
  }}
}
