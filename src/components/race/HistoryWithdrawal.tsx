import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { duelReplay } from '../../db/duelReplay';
import { historyWithdrawal } from '../../lib/duelReplayView';

type Props={userId:string;session:AbortSignal;duelId:string;distance:number;date:string};
export default function HistoryWithdrawal({userId,session,duelId,distance,date}:Props){
  const [phase,setPhase]=useState<'idle'|'revoking'|'uncertain'|'closed'>('idle');
  const dialog=useRef<HTMLDialogElement>(null);
  const control=useRef<ReturnType<typeof historyWithdrawal>>();
  const title=useId();
  useLayoutEffect(()=>{
    setPhase('idle');
    const page=dialog.current;
    const active=historyWithdrawal(session,duelId,signal=>duelReplay(supabase,{
      userId,session,duelId,distance,signal
    },'revoke'),next=>{
      page?.close();
      setPhase(next);
    },distance);
    control.current=active;
    return ()=>{control.current=undefined;active.dispose();page?.close();};
  },[userId,session,duelId,distance]);
  const closed=phase==='closed';
  return <section className="aero-glass history-withdraw" aria-label="Replay und Datenschutz">
    <strong>{closed?<ShieldCheck size={18} aria-hidden/>:<ShieldOff size={18} aria-hidden/>}
      1v1 · {distance} m · {date}</strong>
    <p role="status">{closed?'Gemeinsames Replay geschlossen.':
      phase==='revoking'?'Widerruf wird geprüft …':
      phase==='uncertain'?'Widerruf nicht bestätigt. Bitte erneut versuchen.':
      'Eine Freigabe endet spätestens 10 Minuten nach der zweiten Zielzeit. Du kannst sie vorher beenden.'}</p>
    {!closed&&<button type="button" className="aero-button" disabled={phase==='revoking'}
      onClick={event=>{
        if(phase==='uncertain'){control.current?.confirm();return;}
        // A tap need not focus the button. Give the native dialog an opener
        // to restore on both Escape and Abbrechen, even with multiple duels.
        event.currentTarget.focus({preventScroll:true});
        dialog.current?.showModal();
      }}>
      {phase==='uncertain'?'Erneut versuchen':'Replay-Freigabe beenden'}</button>}
    <dialog ref={dialog} aria-labelledby={title} aria-describedby={title+'-effect'} className="aero-glass">
      <h2 id={title}>Replay-Freigabe beenden?</h2>
      <p>1v1 · {distance} m · {date}</p>
      <p id={title+'-effect'}>Damit sperrst du dieses Replay für euch beide, auch wenn du noch nichts geteilt hast. Ergebnis und frühere Kopien bleiben erhalten.</p>
      <button type="button" className="aero-button" onClick={()=>dialog.current?.close()}>Abbrechen</button>
      <button type="button" className="aero-button history-revoke" onClick={()=>control.current?.confirm()}>
        <ShieldOff size={18} aria-hidden/>Für beide beenden
      </button>
    </dialog>
  </section>;
}
