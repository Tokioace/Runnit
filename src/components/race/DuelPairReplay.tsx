import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { RefreshCw, Shield, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { duelReplay } from '../../db/duelReplay';
import { decodeGhost, type SprintGhost } from '../../lib/sprintGhost';
import { openDuelReplayView, type ReplayView } from '../../lib/duelReplayView';
import { profileLook } from '../../street/motion/settings';
import AccountReplay from './AccountReplay';
import '../../styles/duelPairReplay.css';

type Props = {
  supabase: SupabaseClient;
  session?: AbortSignal;
  duelId: string;
  userId: string;
  distance: number;
  ms: number;
  rivalMs?: number;
  run: SprintGhost;
};

const notice = {
  idle: '',
  checking: 'Freigabe wird geprüft …',
  available: 'Ihr seht beide Laufspuren mit Zeit und Strecke, sobald ihr beide zustimmt. Die Freigabe endet spätestens 10 Minuten nach Eingang der zweiten Zielzeit beim Server. Du kannst sie vorher widerrufen. Bereits erstellte Kopien bleiben erhalten.',
  sharing: 'Deine Spur wird freigegeben …',
  waiting: 'Deine Spur ist freigegeben. Wir warten auf die zweite Zustimmung.',
  ready: 'Beide Spuren sind freigegeben.',
  revoking: 'Widerruf wird geprüft …',
  uncertain: 'Widerruf nicht bestätigt. Versuche es hier oder unter „Meine Rennen“ beim Duellergebnis erneut.',
  closed: 'Das gemeinsame Replay ist nicht verfügbar. Deine eigene Spur bleibt hier.',
  paused: 'Vergleich pausiert. Die Gegenspur ist ausgeblendet.',
  unavailable: 'Dieser Server bietet noch kein gemeinsames Replay an. Dein eigener Lauf ist hier abspielbar.',
  error: 'Freigabe konnte nicht geprüft werden. Deine eigene Spur bleibt hier.',
};

export default function DuelPairReplay({supabase,session,duelId,userId,distance,ms,rivalMs,run}:Props) {
  const id=useId();
  const root=useRef<HTMLDivElement>(null);
  const toggle=useRef<HTMLButtonElement>(null);
  const restoreFocus=useRef(false);
  const scope=useMemo(()=>{
    // Keep the same player mounted while waiting. The comparison only
    // exists once both results and the final verdict are confirmed.
    if(rivalMs===undefined)return;
    const clean=decodeGhost(distance,run);
    if(!session||!clean||clean.timeMs!==ms||clean.points.slice(0,-1).some(p=>p.m===distance))return;
    return {supabase,session,userId,duelId,distance,ms,opponentMs:rivalMs,run:clean};
  },[supabase,session,userId,duelId,distance,ms,rivalMs,run]);
  const [view,show]=useState<ReplayView & {scope:typeof scope; ownTime?:{current:number}}>();
  const issue=useRef<ReturnType<typeof openDuelReplayView>['issue']>();

  useLayoutEffect(()=>{
    show(undefined);
    if(!scope||scope.session.aborted)return;
    const {supabase,session,run,...race}=scope;
    // Remount the player to retire both GPU lanes on loss of permission.
    // Only the owner's displayed time survives a pause or failed check.
    // ReplayTimeline already clamps it to this runner's own finish.
    let ownTime:{current:number}|undefined;
    const controller=openDuelReplayView(session,race.duelId,(op,signal)=>duelReplay(supabase,{
      ...race,session,signal,run:op==='share'||op==='take'||op==='share_look'||op==='take_look'?run:undefined,
      look:op==='share_look'?profileLook(race.userId):undefined,
    },op),next=>{
      if(!next.peer&&root.current?.querySelector('dialog[open] .st-lane[data-pair=duel]'))
        restoreFocus.current=true;
      if(next.peer)ownTime??={current:0};
      else if(next.phase!=='error'&&next.phase!=='checking'&&next.phase!=='paused')ownTime=undefined;
      const update={...next,scope,ownTime};
      // The app may freeze before React commits a queued render. Detach
      // the shared lanes during the event, even on a rapid hide/show.
      if(next.phase==='paused'&&root.current?.querySelector('.st-lane[data-pair=duel]'))
        flushSync(()=>show(update));
      else show(update);
    },race.distance);
    issue.current=controller.issue;
    return ()=>{
      restoreFocus.current=false;
      issue.current=undefined;
      controller.dispose();
    };
  },[scope]);

  // Never expose a previous account's comparison during a prop change.
  const current=scope&&!scope.session.aborted&&view?.scope===scope?view:undefined;
  const phase=current?.phase??'idle';
  const open=phase!=='idle';
  const shared=phase==='waiting'||phase==='ready';
  useLayoutEffect(()=>{
    // Withdrawal, expiry or suspension removes the modal and its opener.
    // Hand focus back to the persistent control with the new explanation.
    if(restoreFocus.current&&open&&!current?.peer)toggle.current?.focus();
    restoreFocus.current=false;
  },[current,open]);
  const attention=phase==='error'||phase==='unavailable'||phase==='uncertain';
  const StatusIcon=attention?ShieldAlert:phase==='ready'?ShieldCheck:Shield;
  return <div ref={root} className="duel-pair-replay">
    {scope&&!scope.session.aborted&&<div className="duel-pair-controls" data-alert={attention||undefined}>
      <button ref={toggle} type="button" aria-expanded={open} aria-controls={id}
        aria-label={open?'Vergleich schließen':undefined} title={open?'Vergleich schließen':undefined}
        aria-describedby={open?id+'-notice':undefined}
        onClick={()=>issue.current?.(open?'close':'status')}>
        {open?<X size={21} aria-hidden/>:<><Shield size={19} aria-hidden/>Gemeinsames Replay</>}
      </button>
      <div id={id} hidden={!open}>
        <p id={id+'-notice'} role="status"><StatusIcon size={22} aria-hidden/>{phase==='available'?'Gemeinsames Replay':notice[phase]}</p>
        {phase==='available'&&<>
          <p id={id+'-terms'}>{notice.available}</p>
          <button type="button" className="duel-pair-consent"
            aria-describedby={id+'-terms'} onClick={()=>issue.current?.('share')}>Meine Spur freigeben</button>
          {current?.canShareLook&&profileLook(userId)&&<>
            <p id={id+'-look'}>Mit Look teilst du auch die 12 Creator-Einstellungen für Körper, Gesicht und Outfit
              deines Runners auf diesem Gerät. Spätere Änderungen bleiben bei dir. Dein Profilfoto bleibt privat.</p>
            <button type="button" aria-describedby={id+'-terms '+id+'-look'}
              onClick={()=>issue.current?.('share_look')}>Spur mit Look freigeben</button>
          </>}
        </>}
        <div className="duel-pair-actions">
          {shared&&<p>Die Freigabe bleibt nach dem Schließen aktiv. Zum Widerrufen unter „Meine Rennen“ das Duell öffnen.</p>}
          {current?.canRevoke&&<button type="button" aria-label="Freigabe widerrufen"
            onClick={()=>issue.current?.('revoke')}>Widerrufen</button>}
          {(phase==='error'||phase==='unavailable')&&<button type="button" className="duel-pair-retry"
            onClick={()=>issue.current?.('status')}><RefreshCw size={15} aria-hidden/>Erneut prüfen</button>}
        </div>
      </div>
    </div>}
    <AccountReplay key={current?.peer?'pair':'own'} userId={userId} distance={distance} ms={ms}
      mode="duel" run={run} rivalMs={rivalMs} ghost={current?.peer} rivalLook={current?.rivalLook} ownTime={current?.ownTime}/>
  </div>;
}
