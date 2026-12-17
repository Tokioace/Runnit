import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { duelReplay } from '../../db/duelReplay';
import { decodeGhost, type SprintGhost } from '../../lib/sprintGhost';
import AccountReplay from './AccountReplay';
import '../../styles/duelPairReplay.css';

type Props = {
  supabase: SupabaseClient;
  session?: AbortSignal;
  duelId: string;
  userId: string;
  distance: number;
  ms: number;
  rivalMs: number;
  run: SprintGhost;
};

const notice = {
  idle: '',
  checking: 'Freigabe wird geprüft …',
  available: 'Du gibst deine Zeit- und Streckenpunkte nur für dieses Duell frei. Erst nach eurer beider Zustimmung könnt ihr die Spuren vergleichen. Die Freigabe endet zehn Minuten nach dem zweiten Zieleintrag. Du kannst sie vorher widerrufen. Bereits gesehene oder kopierte Daten bleiben beim Gegenüber.',
  sharing: 'Deine Spur wird freigegeben …',
  waiting: 'Deine Spur ist freigegeben. Wir warten auf die zweite Zustimmung.',
  ready: 'Beide Spuren sind freigegeben.',
  revoking: 'Widerruf wird geprüft …',
  uncertain: 'Widerruf nicht bestätigt. Versuche erneut, die Freigabe zu widerrufen.',
  closed: 'Das gemeinsame Replay ist nicht verfügbar. Deine eigene Spur bleibt hier.',
  paused: 'Vergleich pausiert. Sobald die Verbindung wieder da ist, prüfen wir die Freigabe.',
  error: 'Freigabe konnte nicht geprüft werden. Deine eigene Spur bleibt hier.',
};
type Phase = keyof typeof notice;
type Action = 'status'|'share'|'revoke'|'close';

export default function DuelPairReplay({supabase,session,duelId,userId,distance,ms,rivalMs,run}:Props) {
  const id=useId();
  const scope=useMemo(()=>{
    const clean=decodeGhost(distance,run);
    if(!session||!clean||clean.timeMs!==ms||clean.points.slice(0,-1).some(p=>p.m===distance))return;
    return {supabase,session,userId,duelId,distance,ms,opponentMs:rivalMs,run:clean};
  },[supabase,session,userId,duelId,distance,ms,rivalMs,run]);
  const [view,show]=useState<{scope:typeof scope;phase:Phase;peer?:SprintGhost}>();
  const issue=useRef<(action:Action)=>void>();

  useLayoutEffect(()=>{
    show(undefined);
    if(!scope||scope.session.aborted)return;
    const {supabase,session,run,...race}=scope;
    let timer:ReturnType<typeof setTimeout>|undefined;
    let pending:AbortController|undefined;
    let phase:Phase='idle',peer:SprintGhost|undefined;
    let revoking=false;
    function present(next:Phase,trace?:SprintGhost){
      phase=next;
      peer=trace;
      show({scope,phase,peer});
    }
    function cancel(){
      clearTimeout(timer);
      pending?.abort();
      pending=undefined;
    }
    function close(){
      cancel();
      present('idle');
    }
    const visible=()=>document.visibilityState==='visible'&&navigator.onLine!==false;
    function pause(){
      if(phase==='idle'||phase==='closed')return;
      cancel();
      present('paused');
    }
    async function request(action:Exclude<Action,'close'>){
      if(session.aborted)return;
      if(!visible())return pause();
      if(pending&&action!=='revoke')return;
      cancel();
      const task=pending=new AbortController();
      const signal=task.signal;
      const active=()=>pending===task&&!session.aborted&&!signal.aborted&&visible();
      if(action==='revoke'){
        revoking=true;
        present('revoking');
      }else if(action==='share')present('sharing');
      else if(phase!=='ready'&&phase!=='waiting')present('checking');
      const call=(op:'status'|'share'|'revoke'|'take')=>duelReplay(supabase,{
        ...race,session,signal,run:op==='share'||op==='take'?run:undefined,
      },op);
      try{
        // A timeout can follow a committed write. Read back the status
        // without ever retrying the upload or restoring a withdrawn lane.
        let result=await call(action).catch(error=>{
          if(action==='status'||!active())throw error;
          return call('status');
        });
        if(!active())return;
        if(revoking&&result.state!=='closed')return present('uncertain');
        if(result.state==='ready'&&!peer)result=await call('take');
        if(!active())return;
        if(result.state==='ready'){
          const trace=result.peer??peer;
          if(!trace)return present('error');
          present('ready',trace);
        }else present(result.state);
        if(result.state==='ready'||result.state==='waiting'){
          timer=setTimeout(()=>void request('status'),5000);
        }
      }catch{
        if(active())present(revoking?'uncertain':'error');
      }finally{
        if(pending===task)pending=undefined;
      }
    }
    function resume(){
      if(!visible())return pause();
      if(phase==='paused')void request('status');
    }
    issue.current=action=>{
      if(action==='close')return close();
      if(action==='share'&&phase!=='available')return;
      if(action==='status'&&phase==='idle'&&!visible())return present('paused');
      void request(action);
    };
    session.addEventListener('abort',close);
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('pagehide',pause);
    window.addEventListener('pageshow',resume);
    window.addEventListener('offline',pause);
    window.addEventListener('online',resume);
    return ()=>{
      cancel();
      peer=undefined;
      issue.current=undefined;
      session.removeEventListener('abort',close);
      document.removeEventListener('visibilitychange',resume);
      window.removeEventListener('pagehide',pause);
      window.removeEventListener('pageshow',resume);
      window.removeEventListener('offline',pause);
      window.removeEventListener('online',resume);
    };
  },[scope]);

  // Never expose a previous account's comparison during a prop change.
  const current=scope&&!scope.session.aborted&&view?.scope===scope?view:undefined;
  const phase=current?.phase??'idle';
  const open=phase!=='idle';
  const shared=phase==='waiting'||phase==='ready';
  return <div className="duel-pair-replay">
    {scope&&!scope.session.aborted&&<div className="duel-pair-controls">
      <button type="button" aria-expanded={open} aria-controls={id}
        onClick={()=>issue.current?.(open?'close':'status')}>
        {open?'Vergleich schließen':'Gemeinsames Replay'}
      </button>
      <div id={id} hidden={!open}>
        <p id={id+'-notice'} role="status">{notice[phase]}</p>
        {phase==='available'&&<button type="button" className="duel-pair-consent"
          aria-describedby={id+'-notice'} onClick={()=>issue.current?.('share')}>Meine Spur freigeben</button>}
        {shared&&<p>Schließen beendet nur die Ansicht. Die Freigabe bleibt bis zum Ablauf oder Widerruf aktiv.</p>}
        {(shared||phase==='uncertain')&&<button type="button" onClick={()=>issue.current?.('revoke')}>Freigabe widerrufen</button>}
        {phase==='error'&&<button type="button" onClick={()=>issue.current?.('status')}>Erneut prüfen</button>}
      </div>
    </div>}
    <AccountReplay key={current?.peer?'pair':'own'} userId={userId} distance={distance} ms={ms}
      mode="duel" run={run} ghost={current?.peer}/>
  </div>;
}
