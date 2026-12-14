import {useCallback, useEffect, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {Flag, Timer} from 'lucide-react';
import {supabase} from '../lib/supabaseClient';
import type {RivalContact} from '../db/rivalContacts';
import type {RivalDuelPlan} from '../db/rivalDuelPlans';
import {rivalAttemptId, rivalDuelStart, RivalStartDenied, RivalStartUnavailable,
  type RivalStartCommand, type RivalStartResult} from '../db/rivalDuelStart';
import {readActiveDuelId, rememberActiveDuelId} from '../lib/activeDuelStorage';
import {readPendingDuelId} from '../lib/pendingDuelFinish';

type Props={userId:string; session:AbortSignal; peer:RivalContact; plan:RivalDuelPlan; close:()=>void};
export default function AccountDuelCheckIn({userId,session,peer,plan,close}:Props) {
  const [result,show]=useState<RivalStartResult>();
  const [error,warn]=useState('');
  const [busy,working]=useState(false);
  const [remaining,tick]=useState(0);
  const [occupied,hold]=useState(false);
  const request=useRef<AbortController>();
  const expires=useRef(0);

  const check=useCallback(async(command?:RivalStartCommand)=>{
    if(request.current || session.aborted || document.visibilityState!=='visible')return;
    const controller=new AbortController();
    request.current=controller;
    const live=()=>request.current===controller && !session.aborted && !controller.signal.aborted &&
      document.visibilityState==='visible';
    working(true);warn('');
    try {
      const response=await rivalDuelStart(supabase,{userId,session,signal:controller.signal},peer,plan,command);
      if(!live())return;
      const active=readActiveDuelId(userId);
      const conflict=Boolean(readPendingDuelId(userId) || (active && active!==response.duel_id));
      hold(conflict);
      if(response.state==='matched' && response.duel_id && !active && !conflict){
        // Store only an account-scoped hint. MapScreen requires an exact
        // authenticated participant read before displaying the lobby.
        rememberActiveDuelId(userId,response.duel_id);
      }
      expires.current=performance.now()+response.ttl_ms;
      tick(Math.ceil(response.ttl_ms/1000));
      show(response);
    } catch(reason) {
      if(!live())return;
      show(undefined);
      warn(reason instanceof RivalStartDenied || reason instanceof RivalStartUnavailable ?
        reason.message : 'Rückmeldung fehlt. Prüfe den Status, bevor du erneut eincheckst.');
    } finally {
      if(request.current===controller){
        request.current=undefined;
        if(!controller.signal.aborted && !session.aborted)working(false);
      }
    }
  },[userId,session,peer,plan]);

  useEffect(()=>{
    void check();
    return ()=>{
      request.current?.abort();
      request.current=undefined;
    };
  },[check]);
  useEffect(()=>{
    if(result?.state!=='waiting')return;
    const clock=window.setInterval(()=>tick(Math.max(0,Math.ceil((expires.current-performance.now())/1000))),500);
    // Read-only checks never extend arrival validity or press Ready.
    const poll=window.setTimeout(()=>void check(),Math.min(5000,Math.max(500,result.ttl_ms)));
    return ()=>{clearInterval(clock);clearTimeout(poll);};
  },[result,check]);

  const arrive=()=>{
    if(busy || request.current || result?.state!=='idle' || !plan.slot ||
       Math.abs(plan.slot-Date.now())>=3600000 || !result.generation)return;
    if(readPendingDuelId(userId) || readActiveDuelId(userId)){hold(true);return;}
    if(typeof crypto?.randomUUID!=='function'){warn('Ein sicherer Check-in ist hier nicht verfügbar.');return;}
    void check({action:'arrive',attemptId:attemptId??crypto.randomUUID(),generation:result.generation});
  };
  const attemptId=result && rivalAttemptId(session,peer,plan,result.generation);
  return <div className="plan-check" aria-busy={busy}>
    {error && <p role="alert">{error}</p>}
    {occupied ? <p>Prüfe zuerst dein bestehendes Duell auf der Karte.</p> :
      result?.state==='idle' ? <>
        {attemptId ? <p role="status">Dein Check-in ist noch unbestätigt. Er kann verspätet ankommen. Du kannst ihn zurückziehen oder erneut bestätigen.</p> :
          <p>Seid ihr beide an einem sicheren Startpunkt? Wenn ihr innerhalb von 90 Sekunden eincheckt, öffnet ihr gemeinsam die Lobby.</p>}
        <p>Der Countdown beginnt erst, wenn ihr dort beide Ready drückt.</p>
        <small>Nur ihr könnt beitreten. Für das Ergebnis gelten eure Ranglisten-Einstellungen.</small>
        <button className="aero-cta" disabled={busy} onClick={arrive}>{attemptId?'Erneut einchecken':'Ich bin vor Ort'}</button>
      </> : result?.state==='waiting' ? <>
        <strong role="status">Warte auf <bdi>{peer.name}</bdi></strong>
        <span className="plan-clock"><Timer aria-hidden/>{remaining>0?remaining+' s':'Prüfung läuft …'}</span>
        <p>Dein Check-in läuft von selbst ab. Schließen beendet die Wartezeit nicht.</p>
      </> : result?.state==='matched' ? <strong role="status">Ihr seid beide da. Auf in die Lobby!</strong> :
      busy && <p role="status">Check-in wird geprüft …</p>}
    {attemptId && result && result.state!=='matched' &&
      <button className="aero-button" disabled={busy} onClick={()=>void check({
        action:'leave',attemptId,generation:result.generation
      })}>Check-in zurückziehen</button>}
    {(occupied || result?.state==='matched') &&
      <Link className="aero-cta" to="/map?view=list"><Flag size={18} aria-hidden/>Zum Duell</Link>}
    {error && <button className="aero-cta" disabled={busy} onClick={()=>void check()}>Check-in prüfen</button>}
    {result?.state!=='matched' && <button className="aero-button" disabled={busy} onClick={close}>Zurück zum Termin</button>}
  </div>;
}
