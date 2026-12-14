import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarCheck, ChevronRight, Clock, Inbox, LockKeyhole, RefreshCw, Send, UsersRound } from 'lucide-react';
import { rivalContacts, RivalContactsUnavailable, type RivalContact } from '../db/rivalContacts';
import { rivalCalendar, RivalCalendarUnavailable, type RivalCalendarEntry } from '../db/rivalCalendar';
import { subscribeVisibleRefresh } from '../lib/visibleRefresh';
import { supabase } from '../lib/supabaseClient';
import { Screen } from '../street/social/RankingUI';
import AccountPlans from './AccountPlans';
import '../styles/accountCalendar.css';

type Props={userId:string;session:AbortSignal};
const date=new Intl.DateTimeFormat('de-DE',{day:'2-digit',month:'2-digit'});
const clock=new Intl.DateTimeFormat('de-DE',{hour:'2-digit',minute:'2-digit'});
const longDate=new Intl.DateTimeFormat('de-DE',{dateStyle:'long',timeStyle:'long'});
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

function Directory({userId,session,open}:Props & {open:(peer:RivalContact)=>void}) {
  const [entries,show]=useState<readonly RivalCalendarEntry[]>();
  const [error,warn]=useState('');
  const [now,tick]=useState(Date.now);
  const pending=useRef<AbortController>();
  const refresh=useCallback(async()=>{
    if(session.aborted || document.visibilityState!=='visible' || pending.current)return;
    const request=pending.current=new AbortController();
    const scope={userId,session,signal:request.signal};
    const current=()=>pending.current===request && !request.signal.aborted &&
      !session.aborted && document.visibilityState==='visible';
    show(undefined);
    warn('');
    try {
      const contacts=await rivalContacts(supabase,scope);
      if(!current())return;
      const result=await rivalCalendar(supabase,scope,contacts);
      if(current()){tick(Date.now());show(result);}
    } catch(reason) {
      if(current())warn(reason instanceof RivalCalendarUnavailable || reason instanceof RivalContactsUnavailable
        ?reason.message:'Termine konnten nicht bestätigt werden. Bitte aktualisieren.');
    } finally {
      if(pending.current===request)pending.current=undefined;
    }
  },[userId,session]);
  useLayoutEffect(()=>{
    const hide=()=>{
      pending.current?.abort();
      pending.current=undefined;
      show(undefined);
      warn('');
    };
    const visibility=()=>{if(document.visibilityState!=='visible')hide()};
    const restore=(event:PageTransitionEvent)=>{if(event.persisted)void refresh()};
    const off=subscribeVisibleRefresh(()=>void refresh(),window,document);
    session.addEventListener('abort',hide);
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',hide);
    window.addEventListener('pageshow',restore);
    void refresh();
    return ()=>{
      pending.current?.abort();
      pending.current=undefined;
      off();
      session.removeEventListener('abort',hide);
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pagehide',hide);
      window.removeEventListener('pageshow',restore);
    };
  },[refresh,session]);

  // Schedule one local redraw at the next option or check-in boundary.
  // The calendar itself never admits a runner or extends an arrival.
  useLayoutEffect(()=>{
    if(!entries)return;
    let next=Infinity;
    for(const {plan} of entries){
      const times=plan.slot===null?plan.slots:[plan.slot-hour,plan.slot+hour];
      for(const time of times)if(time>now)next=Math.min(next,time);
    }
    if(!Number.isFinite(next))return;
    const id=window.setTimeout(()=>tick(Date.now()),Math.min(2147483647,Math.max(1,next-Date.now())));
    return ()=>window.clearTimeout(id);
  },[entries,now]);
  if(session.aborted)return null;
  const schedule=(entries??[]).flatMap(entry=>{
    const time=nextTime(entry,now);
    if(time===undefined)return [];
    const {plan}=entry;
    const group=plan.slot!==null?0:plan.host_id===userId?2:1;
    const active=group===0 && time-hour<=now;
    const options=plan.slots.filter(t=>t>now).length;
    return [{entry,time,group,active,options}];
  }).sort((a,b)=>a.time-b.time);
  return <Screen title="Termine" scene="rivals" className="account-calendar" back="/rivals?tab=contacts"
    caption={<span><LockKeyhole size={16} aria-hidden/> Private Duelle</span>}>
    <div className="soc-tools">
      <Link to="/rivals?tab=contacts" className="aero-cta"><UsersRound size={18} aria-hidden/>1v1 planen</Link>
      <button className="aero-button" disabled={!entries&&!error} onClick={()=>void refresh()} aria-label="Aktualisieren">
        <RefreshCw size={18} aria-hidden/><span>Aktualisieren</span></button>
    </div>
    {error?<p role="alert">{error}</p>:!entries?<p role="status">Termine laden …</p>:
      !schedule.length?<section className="aero-glass">
        <h2><CalendarCheck size={21} aria-hidden/>Noch keine Termine</h2>
        <p>Wähle einen Kontakt und schlage bis zu vier Zeiten für euer 1v1 vor.</p>
      </section>:<>
        {groups.map(({title,Icon},group)=>{
          const rows=schedule.filter(item=>item.group===group);
          if(!rows.length)return null;
          return <section className="aero-glass" key={title}>
            <h2><Icon size={20} aria-hidden/>{title}</h2>
            {rows.map(({entry,time,active,options})=>
              <button type="button" className="soc-line soc-appointment calendar-event" key={entry.peer.id}
                data-choice={active?'window':group===0?'agreed':'open'} onClick={()=>{
                  if(pending.current || session.aborted || document.visibilityState!=='visible')return;
                  if(nextTime(entry,Date.now())!==time){tick(Date.now());return;}
                  open(entry.peer);
                }}>
                <time dateTime={new Date(time).toISOString()} aria-label={longDate.format(time)}>
                  <small>{date.format(time)}</small><strong>{clock.format(time)}</strong>
                </time>
                <span className="soc-grow">
                  <b><bdi>{entry.peer.name}</bdi></b>
                  <small>1v1 · {entry.plan.distance} m</small>
                  <small><LockKeyhole size={13} aria-hidden/>{active?'Zum Check-in':group===0?'Privat vereinbart':
                    options>1?options+' Vorschläge':group===1?'Zeit wählen':'Antwort offen'}</small>
                </span>
                <ChevronRight size={19} aria-hidden/>
              </button>)}
          </section>;
        })}
        <p className="calendar-note"><Clock size={16} aria-hidden/>Ortszeit auf deinem Gerät · ohne Standort</p>
      </>}
  </Screen>;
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
