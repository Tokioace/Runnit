import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { formatRaceTime } from '../../lib/runnerHistory';
import { trainingColumns } from '../../lib/trainingReceipt';
import { watchTrainingReceipts } from '../../lib/trainingRecovery';

type Props={userId:string;session:AbortSignal;onConfirmed:()=>void};

export default function TrainingRecovery({userId,session,onConfirmed}:Props){
  const [results,setResults]=useState<string[]>([]);
  const [status,setStatus]=useState({remaining:0,checking:false,offline:false});
  const retry=useRef<()=>void>();

  useEffect(()=>{
    const watcher=watchTrainingReceipts(userId,session,(item,signal)=>
      supabase.from('ghost_run_sessions')
        .select(trainingColumns(item.acceleration))
        .eq('user_id',userId).eq('id',item.id).abortSignal(signal).maybeSingle(),
    ({remaining,checking,offline,confirmed})=>{
      setStatus({remaining,checking,offline});
      if(confirmed.length){
        const labels=confirmed.map(row=>row.distance+' m · '+formatRaceTime(row.elapsedMs));
        setResults(previous=>previous.concat(labels));
        onConfirmed();
      }
    },window,document);
    retry.current=watcher?.refresh;
    return ()=>{
      retry.current=undefined;
      watcher?.close();
    };
  },[userId,session,onConfirmed]);

  const {remaining,checking,offline}=status;
  if(session.aborted||(!checking&&!remaining&&!results.length))return null;
  return <section className="aero-glass p-4 text-sm" aria-label="Frühere Trainings">
    <div role="status">
      {results.map((label,i)=><p key={i}>Privat gespeichert · {label}</p>)}
      {checking?<p>Prüfe frühere Trainings …</p>:remaining>0&&
        <p>{remaining===1?'Ein früherer Lauf ist noch nicht bestätigt.':remaining+' frühere Läufe sind noch nicht bestätigt.'}{' '}
          {offline?'Sobald du online bist, prüft RUNNIT automatisch weiter.':'RUNNIT fragt nur den Speicherstatus ab.'}</p>}
    </div>
    {!checking&&!offline&&remaining>0&&<button type="button" className="aero-button mt-2 w-full" onClick={()=>retry.current?.()}>
      Frühere Läufe prüfen
    </button>}
  </section>;
}
