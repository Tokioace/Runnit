import {profileBody,isRunnerImage,type Look} from '../settings'
import {openAthlete} from './athleteView'
import {hideShield} from './comicModel'

type Cut='head'|'portrait'|'body'
type Stills={portrait:string;head?:string;body?:string}

// A restored account or a look slot may have only the 12 preferences.
// Acquire a short-lived offscreen device, never overwrite the saved art,
// and never mount a second animated studio for a static thumbnail.
async function capture(kit:Look,request:AbortController,portraitOnly:boolean):Promise<Stills|undefined>{
  const stage=document.createElement('canvas')
  const target=document.createElement('canvas')
  const id=profileBody(kit)
  let athlete:Awaited<ReturnType<typeof openAthlete>>
  const {signal}=request
  function take(frame:Cut,width:number,height:number){
    if(!athlete?.draw(-.32,false,hideShield(id,kit.accessory),0,0,{frame,look:kit,width,height}))throw Error('No profile frame')
    function encode(w:number,h:number){
      target.width=w
      target.height=h
      target.getContext('2d')!.drawImage(stage,0,0,w,h)
      return target.toDataURL('image/webp',.94)
    }
    // The full figure can fill the profile podium. Reuse its existing 2x
    // framebuffer without another draw or a larger persistent image.
    if(frame==='body'&&stage.width===2*width&&stage.height===2*height){
      try{
        const full=encode(stage.width,stage.height)
        if(isRunnerImage(full))return full
      }catch{ /* Retry at the original size on constrained devices. */ }
    }
    const image=encode(width,height)
    if(!isRunnerImage(image))throw Error('Invalid profile frame')
    return image
  }
  try{
    athlete=await openAthlete(stage,id,signal)
    if(!athlete||signal.aborted)return
    const stills=portraitOnly?{portrait:take('portrait',160,160)}:
      {body:take('body',176,376),portrait:take('portrait',160,160),head:take('head',144,144)}
    const gl=stage.getContext('webgl2')
    if(gl&&!gl.isContextLost()&&gl.getError()===gl.NO_ERROR)return stills
  }finally{
    athlete?.dispose()
    if(athlete)stage.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
    target.width=stage.width=1
  }
}

// Multiple badges can appear together. Share only concurrent reads of
// the same kit. Nothing survives the last consumer or an account change.
type Task={users:number,request:AbortController,images:Promise<Stills|undefined>}
const pending=new Map<string,Task>()
export function requestStills(owner:string|undefined,kit:Look,portraitOnly=false){
  const key=JSON.stringify([owner,kit,portraitOnly])
  let task=pending.get(key)
  if(!task){
    const request=new AbortController()
    task={users:0,request,images:capture(kit,request,portraitOnly).catch(()=>undefined)}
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
