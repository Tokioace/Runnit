import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarCheck, CalendarClock, CalendarX2, WifiOff, ChevronRight, Clock, Inbox, LockKeyhole, RefreshCw, Send, UsersRound } from 'lucide-react';
import { rivalContacts, RivalContactsUnavailable, type RivalContact } from '../db/rivalContacts';
import { rivalCalendar, RivalCalendarUnavailable, type RivalCalendarEntry } from '../db/rivalCalendar';
import { subscribeContactRefresh } from '../lib/contactRefresh';
import { legacySprint60 } from '../lib/legacySprint60';
import type { SprintDistance } from '../lib/sprintDistance';
import { supabase } from '../lib/supabaseClient';
import AccountSocial from './AccountSocial';
import AccountPlans from './AccountPlans';
import '../styles/accountCalendar.css';

type Props={userId:string;session:AbortSignal};
const hour=3600000;
const groups=[
  {title:'Zugesagt',Icon:CalendarCheck},
  {title:'Anfragen',Icon:Inbox},
  {title:'Gesendet',Icon:Send},
] as const;

function nextTime({plan}:RivalCalendarEntry,now:number){
  if(plan.slot!==null)return plan.slot+hour>now ? plan.slot : undefined;
  return plan.slots.find(time=>time>now);
}

// A confirmed appointment can still be viewed while sprint support is unknown.
// Match the strict one-hour boundary enforced at the actual check-in.
export function confirmedAppointment(distance:SprintDistance,slot:number,now:number) {
  if(legacySprint60(distance))return {active:false,label:'Termin ansehen'};
  const active=Math.abs(slot-now)<hour;
  return {active,label:active?'Zum Check-in':'Privat vereinbart'};
}

export function invitationLabel(distance:SprintDistance,incoming:boolean,options:number) {
  if(incoming && legacySprint60(distance))return 'Termin ansehen';
  return options>1?options+' Vorschläge':incoming?'Zeit wählen':'Antwort offen';
}

export function CalendarActions({failed,loading,offline=false,refresh}:{failed:boolean;loading:boolean;offline?:boolean;refresh:()=>void}) {
  const label=offline?'Offline':failed?'Erneut laden':'Aktualisieren';
  // Keep the tap targets in the same columns across success and failure.
  return <div className="soc-tools">
    <Link to="/rivals?tab=contacts" className={failed?'aero-button':'aero-cta'}>
      <UsersRound size={18} aria-hidden/>1v1 planen</Link>
    <button type="button" className={failed&&!offline?'aero-cta':'aero-button'}
      disabled={loading||offline} onClick={()=>refresh()} aria-label={label}>
      <RefreshCw size={18} aria-hidden/><span>{label}</span></button>
  </div>;
}

function Directory({userId,session,open}:Props & {open:(peer:RivalContact)=>void}) {
  const [entries,show]=useState<readonly RivalCalendarEntry[]>();
  const [error,warn]=useState('');
  const [loading,setLoading]=useState(true);
  const [offline,setOffline]=useState(false);
  const [now,tick]=useState(Date.now);
  const pending=useRef<AbortController>();
  const lifecycle=useRef<ReturnType<typeof subscribeContactRefresh>>();
  const refresh=useCallback(async()=>{
    if(session.aborted || !lifecycle.current?.available() || pending.current)return;
    const request=pending.current=new AbortController();
    const scope={userId,session,signal:request.signal};
    const current=()=>pending.current===request && !request.signal.aborted &&
      !session.aborted && document.visibilityState==='visible';
    show(undefined);
    // Keep the retry button under the user's finger until the read settles.
    setOffline(false);
    setLoading(true);
    try {
      const contacts=await rivalContacts(supabase,scope);
      if(!current())return;
      const result=await rivalCalendar(supabase,scope,contacts);
      if(current()){tick(Date.now());show(result);warn('');}
    } catch(reason) {
      if(current())warn(reason instanceof RivalCalendarUnavailable || reason instanceof RivalContactsUnavailable
        ?reason.message:'Termine konnten nicht bestätigt werden.');
    } finally {
      if(current())setLoading(false);
      if(pending.current===request)pending.current=undefined;
    }
  },[userId,session]);
  useLayoutEffect(()=>{
    // The calendar exposes the same private contacts as the list, plus
    // agreed start times. Retire both until pageshow and connectivity return.
    const hide=(offline:boolean)=>{
      pending.current?.abort();
      pending.current=undefined;
      show(undefined);
      setOffline(offline);
      setLoading(!offline);
      warn(offline?'Sobald du wieder online bist, laden wir deine Termine automatisch.':'');
    };
    const retire=()=>hide(false);
    const observer=subscribeContactRefresh(()=>void refresh(),hide,window,document);
    lifecycle.current=observer;
    session.addEventListener('abort',retire);
    observer.refresh();
    return ()=>{
      pending.current?.abort();
      pending.current=undefined;
      observer.dispose();
      lifecycle.current=undefined;
      session.removeEventListener('abort',retire);
    };
  },[refresh,session]);

  // Schedule one local redraw at the next option or check-in boundary.
  // The calendar itself never admits a runner or extends an arrival.
  useLayoutEffect(()=>{
    if(!entries)return;
    let next=Infinity;
    for(const {plan} of entries){
      const times=plan.slot===null?plan.slots:[plan.slot-hour+1,plan.slot+hour];
      for(const time of times)if(time>now)next=Math.min(next,time);
    }
    if(!Number.isFinite(next))return;
    const id=window.setTimeout(()=>tick(Date.now()),Math.min(2147483647,Math.max(1,next-Date.now())));
    return ()=>window.clearTimeout(id);
  },[entries,now]);
  if(session.aborted)return null;
  // A foreground refresh can follow a device time-zone change. Share one
  // set of current local formatters across the entire visible calendar.
  const date=new Intl.DateTimeFormat('de-DE',{day:'2-digit',month:'2-digit'});
  const clock=new Intl.DateTimeFormat('de-DE',{hour:'2-digit',minute:'2-digit'});
  const longDate=new Intl.DateTimeFormat('de-DE',{dateStyle:'long',timeStyle:'long'});
  const schedule=(entries??[]).flatMap(entry=>{
    const time=nextTime(entry,now);
    if(time===undefined)return [];
    const {plan}=entry;
    const group=plan.slot!==null?0:plan.host_id===userId?2:1;
    const options=plan.slots.filter(t=>t>now).length;
    const {active,label}=plan.slot!==null ? confirmedAppointment(plan.distance,plan.slot,now) :
      {active:false,label:invitationLabel(plan.distance,group===1,options)};
    return [{entry,time,group,active,label}];
  }).sort((a,b)=>a.time-b.time);
  const NoticeIcon=loading?CalendarClock:offline?WifiOff:CalendarX2;
  return <AccountSocial tab="calendar">
    <CalendarActions failed={!!error} loading={loading} offline={offline} refresh={()=>lifecycle.current?.refresh()}/>
    {loading||error?<section className="calendar-notice aero-glass" role={loading?'status':'alert'}>
      <NoticeIcon size={28} aria-hidden/>
      <div>
        <h2>{loading?'Termine laden …':offline?'Offline':'Kalender pausiert'}</h2>
        <p>{loading?'Wir prüfen deine Anfragen und Zusagen.':error}</p>
      </div>
    </section>:
      !schedule.length?<section className="aero-glass">
        <h2><CalendarCheck size={21} aria-hidden/>Noch keine Termine</h2>
        <p>Wähle einen Kontakt und schlage bis zu vier Zeiten für euer 1v1 vor.</p>
      </section>:<>
        {groups.map(({title,Icon},group)=>{
          const rows=schedule.filter(item=>item.group===group);
          if(!rows.length)return null;
          return <section className="aero-glass" key={title}>
            <h2><Icon size={20} aria-hidden/>{title}</h2>
            {rows.map(({entry,time,active,label})=>
              <button type="button" className="soc-line soc-appointment calendar-event" key={entry.peer.id}
                data-choice={active?'window':group===0?'agreed':'open'} onClick={()=>{
                  if(pending.current || session.aborted || !lifecycle.current?.available())return;
                  if(nextTime(entry,Date.now())!==time){tick(Date.now());return;}
                  open(entry.peer);
                }}>
                <time dateTime={new Date(time).toISOString()} aria-label={longDate.format(time)}>
                  <small>{date.format(time)}</small><strong>{clock.format(time)}</strong>
                </time>
                <span className="soc-grow">
                  <b><bdi>{entry.peer.name}</bdi></b>
                  <small>1v1 · {entry.plan.distance} m</small>
                  <small><LockKeyhole size={13} aria-hidden/>{label}</small>
                </span>
                <ChevronRight size={19} aria-hidden/>
              </button>)}
          </section>;
        })}
        <p className="calendar-note"><Clock size={16} aria-hidden/>Ortszeit auf deinem Gerät · ohne Standort</p>
      </>}
  </AccountSocial>;
}

export default function AccountCalendar({userId,session}:Props){
  const [query,navigate]=useSearchParams();
  const [selection,select]=useState<{peer:RivalContact;owner:AbortSignal}>();
  const detail=query.get('plan')==='1';
  useLayoutEffect(()=>{if(!detail)select(undefined)},[detail]);
  if(session.aborted)return null;
  // The selected identity never enters a URL or history state. The detail
  // screen re-reads the exact relationship and plan before any action.
  if(detail && selection?.owner===session)return <AccountPlans peer={selection.peer} session={session}
    userId={userId} key={selection.peer.version} fromCalendar/>;
  return <Directory userId={userId} session={session} open={peer=>{
    select({peer,owner:session});
    navigate({tab:'calendar',plan:'1'});
  }}/>;
}
