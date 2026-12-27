import { decodeGhost, type SprintGhost } from '../../lib/sprintGhost.ts'
import { parsePendingFinish, type PendingFinish } from '../../lib/pendingDuelFinish.ts'

type Finish = Pick<PendingFinish, 'userId'|'duelId'|'startedAt'|'targetDistanceM'>
type Transfer = Promise<{complete:boolean}>

// One short-lived handoff between routes in the same document. Never store
// coordinates, sensor samples, diagnostics or replay data on disk.
export function createTraceHandoff(){
  let held: (Finish & {replay:SprintGhost; finish:PendingFinish|null; until:number; clear:()=>void; unguard:()=>void}) | undefined
  function discard(userId:string,duelId:string){
    if(held?.userId===userId&&held.duelId===duelId)held.clear()
  }
  function stage(payload:PendingFinish, raw:SprintGhost|null, signal:AbortSignal){
    const {userId,duelId,startedAt,targetDistanceM,timeMs}=payload
    if(signal.aborted||!userId||!duelId||!Number.isFinite(startedAt))return
    held?.clear()
    const replay=decodeGhost(targetDistanceM,raw)
    if(!replay||replay.timeMs!==timeMs)return
    const ttl=5*60*1000
    // Route changes don't unload the document. Maintain the warning on
    // other screens too, until the upload is confirmed or this handoff ends.
    const warn=(event:BeforeUnloadEvent)=>{
      event.preventDefault()
      event.returnValue=true
    }
    const unguard=()=>globalThis.removeEventListener?.('beforeunload',warn)
    const clear=()=>{
      unguard()
      if(held?.replay===replay)held=undefined
      clearTimeout(timer)
      signal.removeEventListener('abort',clear)
    }
    const timer=setTimeout(clear,ttl)
    const finish=parsePendingFinish(payload,userId,duelId)
    held={userId,duelId,startedAt,targetDistanceM,replay,finish,until:Date.now()+ttl,clear,unguard}
    globalThis.addEventListener?.('beforeunload',warn)
    signal.addEventListener('abort',clear,{once:true})
  }
  function read({userId,duelId,startedAt,targetDistanceM}:Finish){
    if(held&&held.userId===userId&&held.duelId===duelId&&held.startedAt===startedAt&&
      held.targetDistanceM===targetDistanceM&&Date.now()<held.until)return held.replay
  }
  function hint(userId:string){
    if(held?.userId===userId&&Date.now()<held.until)return held.finish
  }
  function confirmed(replay:SprintGhost){
    if(held?.replay===replay)held.unguard()
  }
  return {stage,read,discard,hint,confirmed}
}
export const pendingTrace=createTraceHandoff()

// Reopening the finish panel joins an existing upload. Keep ambiguous
// failures until the runner explicitly retries after a fresh receipt read.
const transfers=new WeakMap<SprintGhost,Transfer>()
export function uploadOnce(replay:SprintGhost,manual:boolean,send:()=>Transfer){
  const previous=transfers.get(replay)
  if(previous&&!manual)return previous
  const transfer=send()
  transfers.set(replay,transfer)
  return transfer
}
