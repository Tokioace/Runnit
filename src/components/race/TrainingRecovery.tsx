import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { withRequestDeadline } from '../../lib/requestDeadline';
import { formatRaceTime } from '../../lib/runnerHistory';
import {
  forgetTrainingReceipt, matchTrainingReceipt, trainingColumns, trainingReceipts, type TrainingReceipt,
} from '../../lib/trainingReceipt';

type Props={userId:string;session:AbortSignal;onConfirmed:()=>void};

export default function TrainingRecovery({userId,session,onConfirmed}:Props){
  const [results,setResults]=useState<string[]>([]);
  const [remaining,setRemaining]=useState(0);
  const [checking,setChecking]=useState(false);
  const [attempt,setAttempt]=useState(0);

  useEffect(()=>{
    if(session.aborted)return;
    const pending=trainingReceipts(userId);
    if(!pending.length){setRemaining(0);setChecking(false);return;}
    const controller=new AbortController();
    const stop=()=>controller.abort();
    session.addEventListener('abort',stop,{once:true});
    const {signal}=controller;
    async function read(item:TrainingReceipt){
      try{
        const reply=await withRequestDeadline(request=>supabase.from('ghost_run_sessions')
          .select(trainingColumns(item.acceleration))
          .eq('user_id',userId).eq('id',item.id).abortSignal(request).maybeSingle(),15000,signal);
        if(signal.aborted||reply.status!==200||reply.error!==null||
          !await matchTrainingReceipt(userId,item,reply.data))return;
        const row=reply.data as unknown as {target_distance_m:number;elapsed_ms:number};
        return {item,label:row.target_distance_m+' m · '+formatRaceTime(row.elapsed_ms)};
      }catch{ /* No receipt is ever a reason to submit a second run. */ }
    }
    setChecking(true);
    void Promise.all(pending.map(read)).then(replies=>{
      if(signal.aborted)return;
      const confirmed:string[]=[];
      const current=trainingReceipts(userId);
      for(const result of replies){
        if(!result||!current.some(entry=>entry.id===result.item.id&&entry.digest===result.item.digest))continue;
        forgetTrainingReceipt(userId,result.item.id);
        confirmed.push(result.label);
      }
      setRemaining(current.length-confirmed.length);
      setChecking(false);
      if(confirmed.length){
        setResults(previous=>previous.concat(confirmed));
        onConfirmed();
      }
    });
    return ()=>{
      session.removeEventListener('abort',stop);
      stop();
    };
  },[userId,session,attempt,onConfirmed]);

  if(session.aborted||(!checking&&!remaining&&!results.length))return null;
  return <section className="aero-glass p-4 text-sm" aria-label="Frühere Trainings">
    <div role="status">
      {results.map((label,i)=><p key={i}>Privat gespeichert · {label}</p>)}
      {checking?<p>Prüfe frühere Trainings …</p>:remaining>0&&
        <p>{remaining===1?'Ein früherer Lauf ist noch nicht bestätigt.':remaining+' frühere Läufe sind noch nicht bestätigt.'} RUNNIT fragt nur den Speicherstatus ab.</p>}
    </div>
    {!checking&&remaining>0&&<button type="button" className="aero-button mt-2 w-full" onClick={()=>setAttempt(value=>value+1)}>
      Frühere Läufe prüfen
    </button>}
  </section>;
}
