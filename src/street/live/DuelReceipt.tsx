import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, CloudUpload, CircleAlert, RotateCcw } from 'lucide-react'
import type { SprintGhost } from '../../lib/sprintGhost'
import { pendingTrace, uploadOnce } from './pendingTrace'
import { api, sessionOwner, sessionSignal } from '../api'

type Props={
  userId:string, duelId:string, distance:number, replay?:SprintGhost,
  stored:boolean, onSaved:(ms:number)=>void, waiting:boolean, check:()=>Promise<void>
}
type State='pending'|'checking'|'retry'|'invalid'

// This component stays mounted when the second runner finishes. Attach only
// metres and elapsed times to a confirmed, matching time. The existing finish
// poll can recover a lost acknowledgement without resubmitting either write.
export default function DuelReceipt({userId,duelId,distance,replay,stored:saved,onSaved,waiting,check}:Props){
  const [attempt,retry]=useState(0)
  const [status,set]=useState<State>('pending')
  const dispatched=useRef(-1)
  const mounted=useRef(true)
  useEffect(()=>{
    mounted.current=true
    return ()=>{mounted.current=false}
  },[])
  useEffect(()=>{
    if(saved||!replay||sessionOwner()!==userId||dispatched.current===attempt)return
    dispatched.current=attempt
    const active=()=>mounted.current&&sessionOwner()===userId&&dispatched.current===attempt
    // A view change may retire the UI. A dispatched write still belongs to
    // the same session and is cancelled if that session ends.
    const save=async()=>{
      try{
        const result=await uploadOnce(replay,attempt>0,()=>api<{complete:boolean}>('run.save',{
          duelId,distance,ms:replay.timeMs,points:replay.points.map(({ms,m})=>({ms,m}))
        },sessionSignal))
        if(result.complete===true)pendingTrace.confirmed(replay)
        if(!active())return
        if(result.complete===true)onSaved(replay.timeMs)
        else set('invalid')
      }catch{
        if(!active())return
        set('checking')
        await check()
        if(active())set('retry')
        return
      }
      if(!waiting)await check()
    }
    void save()
  },[userId,duelId,distance,saved,onSaved,replay,attempt,check,waiting])

  const problem=!saved&&(!replay||status==='retry'||status==='invalid')
  const caption=saved?'Laufspur gespeichert':!replay?'Keine vollständige Laufspur':
    status==='invalid'?'Laufspur nicht bestätigt':status==='checking'?'Bestätigung wird geprüft …':
    status==='retry'?'Übertragung nicht bestätigt':'Laufspur wird gespeichert …'
  const Icon=saved?CheckCircle2:problem?CircleAlert:CloudUpload
  return <section className="st-trace aero-glass" data-saved={saved} data-error={problem}>
    <Icon size={24} aria-hidden/>
    <div role="status"><strong>{caption}</strong>
      <span>{saved?waiting?'Du bist im Ziel. Wir warten auf die zweite Zeit.':'Beide Zeiten liegen vor. Der Vergleich ist noch offen.':
        problem?'Deine Zielzeit ist gespeichert. Noch keine Wertung.':'Deine Zielzeit ist gespeichert. Lass die Seite offen.'}</span>
    </div>
    {!saved&&replay&&status==='retry'&&<button className="aero-button" onClick={()=>{
      set('pending')
      retry(attempt+1)
    }}><RotateCcw size={17}/> Laufspur erneut senden</button>}
  </section>
}
