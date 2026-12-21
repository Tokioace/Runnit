import {useCallback, useEffect, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {CalendarClock, Check, Clock, LockKeyhole, RefreshCw, X} from 'lucide-react';
import {Screen} from '../street/social/RankingUI';
import {supabase} from '../lib/supabaseClient';
import {SPRINT_DISTANCES, type SprintDistance} from '../lib/sprintDistance';
import {legacySprint60, recheckSprintContract} from '../lib/legacySprint60';
import type {RivalContact} from '../db/rivalContacts';
import {rivalDuelPlans, RivalPlanDenied, RivalPlansUnavailable,
  type RivalDuelPlan, type RivalPlanCommand} from '../db/rivalDuelPlans';
import AccountDuelCheckIn from './AccountDuelCheckIn';
import '../styles/accountPlans.css';

type Props={userId:string;session:AbortSignal;peer:RivalContact;fromCalendar?:boolean;initialDistance?:SprintDistance};
const format=new Intl.DateTimeFormat('de-DE',{weekday:'short',day:'2-digit',month:'short',year:'numeric',
  hour:'2-digit',minute:'2-digit',timeZoneName:'short'});

// Reject nonexistent local times (including the spring clock change).
export function proposalTimes(values:string[],now:number):number[]|null {
  if(!values.length || values.length>4)return null;
  const times=values.map(value=>{
    const date=new Date(value);
    if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)||!Number.isFinite(date.getTime()))return NaN;
    const local=new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
    return local===value ? date.getTime() : NaN;
  });
  if(new Set(times).size!==times.length || !times.every(time=>time>now && time<=now+366*86400000))return null;
  return times.sort((a,b)=>a-b);
}

// Only a confirmed slot has a check-in window. Each open option expires at
// its own start time, including when the next periodic tick is still far off.
export function watchPlanBoundary(plan:RivalDuelPlan,now:number,tick:(at:number)=>void) {
  const edges=plan.slot===null?plan.slots:[plan.slot-3600000+1,plan.slot+3600000];
  const edge=edges.find(time=>time>now);
  if(edge===undefined || edge-now>15000)return;
  const timer=setTimeout(()=>tick(Date.now()),Math.max(1,edge-Date.now()));
  return ()=>clearTimeout(timer);
}

export function PlanSlots({plan,now,mine,disabled,tick,request}:{
  plan:RivalDuelPlan;now:number;mine:boolean;disabled:boolean;
  tick:(at:number)=>void;request:(command:RivalPlanCommand)=>void;
}) {
  return (plan.slot===null?plan.slots:[plan.slot]).map(time=><div className="plan-slot aero-glass" key={time}>
    <time dateTime={new Date(time).toISOString()}>{format.format(time)}</time>
    {plan.slot!==null?<Check size={22} aria-label="Zugesagt"/>:time<=now?<span>Abgelaufen</span>:!mine &&
      <button className="aero-cta" disabled={disabled} onClick={()=>{
        // A throttled timer may not have redrawn the option before this tap.
        const at=Date.now();
        if(time<=at){tick(at);return;}
        request({action:'accept',plan,slot:time});
      }}>Zusagen</button>}
  </div>);
}

export default function AccountPlans({userId,session,peer,fromCalendar,initialDistance=60}:Props) {
  const [plan,show]=useState<RivalDuelPlan|null>();
  const [busy,working]=useState(false);
  const [probe,markProbe]=useState<'idle'|'checking'|'unconfirmed'|'offline'>('idle');
  const board=useRef<HTMLElement>(null);
  const [error,warn]=useState('');
  const [confirm,ask]=useState(false);
  const [checkIn,enter]=useState(false);
  const [distance,select]=useState<SprintDistance>(initialDistance);
  const [slots,edit]=useState(['']);
  const [now,tick]=useState(Date.now);
  const flight=useRef<AbortController>();
  const request=useCallback(async(action?:RivalPlanCommand|'check60')=>{
    const command=action==='check60'?undefined:action;
    if(flight.current || session.aborted || document.visibilityState!=='visible')return;
    const task=new AbortController();
    flight.current=task;
    const current=()=>flight.current===task && !task.signal.aborted && !session.aborted && document.visibilityState==='visible';
    working(true);
    markProbe(action==='check60'?'checking':'idle');
    ask(false);
    enter(false);
    warn('');
    try {
      if(action==='check60'){
        const url=window.location.href;
        const here=()=>current() && !!board.current?.isConnected && window.location.href===url;
        if(!navigator.onLine){markProbe('offline');return;}
        const accepted=await recheckSprintContract(supabase,task.signal,here);
        if(!here())return;
        if(!accepted){markProbe(navigator.onLine?'unconfirmed':'offline');return;}
        // Confirmation enables the distance, never an old invitation.
        // Re-read the current revision with the original contact and login.
        show(undefined);
        markProbe('idle');
      }
      const next=await rivalDuelPlans(supabase,{userId,session,signal:task.signal},peer,command);
      if(!current())return;
      tick(Date.now());
      if(command || next)edit(['']);
      show(next);
    } catch(e) {
      if(!current())return;
      show(undefined);
      warn(e instanceof RivalPlansUnavailable || e instanceof RivalPlanDenied ? e.message :
        command?'Keine Bestätigung erhalten. Prüfe den Termin, bevor du etwas änderst.':'Termin konnte nicht geladen werden.');
    } finally {
      if(current()){
        flight.current=undefined;
        working(false);
        markProbe(phase=>phase==='checking'?'idle':phase);
      }
    }
  },[userId,session,peer]);

  useEffect(()=>{
    let paused=false;
    const hide=()=>{
      paused=true;
      flight.current?.abort();
      flight.current=undefined;
      show(undefined);ask(false);enter(false);working(false);markProbe('idle');warn('');edit(['']);
    };
    const resume=()=>{
      if(!paused || document.visibilityState!=='visible')return;
      paused=false;
      void request();
    };
    const visibility=()=>document.visibilityState==='visible'?resume():hide();
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',hide);
    window.addEventListener('pageshow',resume);
    session.addEventListener('abort',hide);
    const timer=window.setInterval(()=>tick(Date.now()),15000);
    if(document.visibilityState==='visible')void request();
    else paused=true;
    return ()=>{
      window.clearInterval(timer);
      flight.current?.abort();
      flight.current=undefined;
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pagehide',hide);
      window.removeEventListener('pageshow',resume);
      session.removeEventListener('abort',hide);
    };
  },[request,session]);

  useEffect(()=>{
    if(plan)return watchPlanBoundary(plan,now,tick);
  },[now,plan]);

  const returnToPlan=()=>{
    // A denied check-in can mean cancellation or a temporary conflict.
    // Retire the cached slot until a fresh, read-only list confirms it.
    show(undefined);
    void request();
  };

  if(session.aborted || peer.state!=='accepted' || !peer.version || userId===peer.id)return null;
  const mine=plan?.host_id===userId;
  const blocked=legacySprint60(plan?.distance ?? distance);
  const serverStatus=blocked && !confirm && !checkIn &&
    <div className="plan-status">
      <p id="plan-sprint-status" role="status"><Clock size={17} aria-hidden/>
        {probe==='offline'?'Offline · Verbinde dich und prüfe erneut.':
         probe==='checking'?'60 m werden geprüft …':
         probe==='unconfirmed'?'60 m sind weiterhin nicht bestätigt.':
         plan?.slot?'60-m-Check-in noch nicht freigegeben':'60-m-Duell noch nicht freigegeben'}
      </p>
      {plan===null && slots.some(Boolean) && <small>Beim Distanzwechsel bleiben deine Zeiten erhalten.</small>}
      <button type="button" className="aero-cta" disabled={busy} onClick={()=>void request('check60')}
        aria-describedby="plan-sprint-status">Serverstatus prüfen</button>
    </div>;
  const closing=plan?.slot?'Absagen':mine?'Zurückziehen':'Ablehnen';
  const times=proposalTimes(slots,now);
  const elapsed=plan && (plan.slot ? plan.slot+3600000 : plan.slots[plan.slots.length-1])<=now;
  return <Screen title="1v1 planen" scene="rivals" className="account-plans" back={fromCalendar?"/rivals?tab=calendar":"/rivals?tab=contacts"}
    caption={<span><LockKeyhole size={16} aria-hidden/>Privater Termin</span>}>
    <section ref={board} className="aero-glass plan-board" aria-busy={busy}>
      <header>
        <h2><CalendarClock size={22} aria-hidden/>{plan===undefined?'Termin':<bdi>{peer.name}</bdi>}</h2>
        <button className="aero-button plan-refresh" disabled={busy || (checkIn && !elapsed)} aria-label={error?'Status neu prüfen':'Aktualisieren'}
          hidden={checkIn && !elapsed} onClick={()=>void request()}>
          <RefreshCw size={16} aria-hidden/>{error?'Status neu prüfen':<span>Aktualisieren</span>}
        </button>
      </header>
      {busy && probe!=='checking' && <p role="status">Termin wird geprüft …</p>}
      {error && <p role="alert">{error}</p>}
      {plan===null && <form onSubmit={event=>{
        event.preventDefault();
        if(blocked)return;
        const sorted=proposalTimes(slots,Date.now());
        if(!sorted){tick(Date.now());return;}
        if(typeof crypto?.randomUUID!=='function'){warn('Für eine sichere Anfrage ist ein aktueller Browser erforderlich.');return;}
        void request({action:'propose',id:crypto.randomUUID(),distance,slots:sorted});
      }}>
        <div className="soc-tabs aero-glass" role="group" aria-label="Distanz">
          {SPRINT_DISTANCES.map(m=><button key={m} type="button" disabled={busy}
            aria-pressed={m===distance} onClick={()=>{if(m!==distance){markProbe('idle');select(m);}}}>{m} m</button>)}
        </div>
        {blocked ? serverStatus : <>
        <p>Schlag bis zu vier Startzeiten vor. Ihr seht die Uhrzeiten jeweils in eurer Ortszeit.</p>
        {slots.map((value,i)=><div className="plan-input" key={i}>
          <input type="datetime-local" required disabled={busy} value={value} aria-label={'Termin '+(i+1)}
            onChange={e=>edit(slots.map((old,j)=>i===j?e.target.value:old))}/>
          {slots.length>1 && <button type="button" disabled={busy} className="aero-button"
            aria-label={'Termin '+(i+1)+' entfernen'} onClick={()=>edit(slots.filter((_,j)=>j!==i))}><X size={18}/></button>}
        </div>)}
        {!times && slots.every(Boolean) && <p role="alert">Wähle unterschiedliche Startzeiten innerhalb der nächsten 366 Tage.</p>}
        {times && <small>{times.map(value=>format.format(value)).join(' · ')}</small>}
        <div className="soc-tools">
          {slots.length<4 && <button type="button" className="aero-button" disabled={busy}
            onClick={()=>edit([...slots,''])}>+ Termin</button>}
          <button className="aero-cta" disabled={!times||busy}>Anfrage senden</button>
        </div>
        </>}
      </form>}
      {(plan===null || (elapsed && checkIn)) && <Link className="aero-button" to="/map?view=list">Aktives Duell suchen</Link>}
      {elapsed ? <p role="status">Der Termin ist abgelaufen. Bitte aktualisieren.</p> : plan && <>
        <div className="plan-track"><strong>1v1 · {plan.distance} m</strong>
          <span>{plan.slot?'Zugesagt':mine?'Antwort offen':'Rennanfrage'}</span></div>
        <PlanSlots plan={plan} now={now} mine={mine} disabled={busy||confirm||blocked} tick={tick} request={request}/>
        {serverStatus}
        {checkIn && !blocked ? <AccountDuelCheckIn key={plan.revision} userId={userId} session={session} peer={peer}
          plan={plan} close={returnToPlan}/> : <>
        {plan.slot && !blocked && !confirm && (Math.abs(plan.slot-now)<3600000 ?
          <button className="aero-cta" disabled={busy} onClick={()=>enter(true)}>Zum Check-in</button> :
          <p>Check-in ab {format.format(plan.slot-3600000)}</p>)}
        {confirm ? <div className="soc-tools">
          <button className="aero-button" disabled={busy} onClick={()=>ask(false)}>Abbrechen</button>
          <button className="aero-cta" disabled={busy}
            onClick={()=>void request({action:mine?'cancel':'decline',plan})}>Bestätigen</button>
        </div>:<button className="aero-button" disabled={busy} onClick={()=>ask(true)}>{closing}</button>}
        </>}
      </>}
      {plan!==undefined && !checkIn && <small>Der Termin enthält keinen Standort.
        {!blocked && ' Der Check-in ist von einer Stunde vor bis eine Stunde nach dem Termin möglich.'}</small>}
    </section>
  </Screen>;
}
