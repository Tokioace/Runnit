import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CrewLobby } from './ChatLobby';
import { ChevronLeft, ChevronRight, Crown, Flag, LockKeyhole, MessageCircle, RefreshCw, UserRoundPlus, UsersRound } from 'lucide-react';
import { rivalContacts, type RivalContact } from '../db/rivalContacts';
import { reportRivalCrew, rivalCrews, RivalCrewsDenied, RivalCrewsUnavailable, validCrewTitle,
  type RivalCrew, type RivalCrewCommand } from '../db/rivalCrews';
import { subscribeVisibleRefresh } from '../lib/visibleRefresh';
import { supabase } from '../lib/supabaseClient';
import type { RivalReportReason } from '../db/rivalReporting';
import AccountCrewChat from './AccountCrewChat';
import AccountReport from './AccountReport';
import AccountSocial from './AccountSocial';
import '../styles/accountCrews.css';

type Props={userId:string;session:AbortSignal};
type Decision=Exclude<RivalCrewCommand,{action:'create'}>;
const labels={owner:'Leitung',invited:'Eingeladen',member:'Mitglied'};

function question(choice:Decision) {
  const crew=choice.crew;
  const next='Eine neue Einladung durch dieselbe Leitung ist erst nach 24 Stunden möglich.';
  switch(choice.action){
    case 'invite': return <>Möchtest du <bdi>{choice.peer.name}</bdi> einladen? Die Einladung zeigt deinen Namen. Der Crew-Name ist für Mitglieder nur bei aktiver Moderation sichtbar.</>;
    case 'remove': return <>Möchtest du <bdi>{crew.members.find(m=>m.id===choice.peerId)?.name}</bdi> aus der Crew oder der Einladungsliste entfernen? {next}</>;
    case 'leave': return 'Möchtest du die Crew verlassen? Für die Rückkehr brauchst du eine neue Einladung. '+next;
    case 'disband': return 'Möchtest du die Crew für alle auflösen? Alle Mitgliedschaften und Einladungen enden. '+next;
    case 'accept': return 'Möchtest du beitreten? Die anderen Mitglieder sehen deinen Namen. Du siehst dann die anderen Mitglieder und frühere Chatbeiträge. Auch spätere Mitglieder können deine Beiträge lesen. Crew-Namen erscheinen nur bei aktiver Moderation.';
    case 'decline': return 'Möchtest du diese Einladung ablehnen? '+next;
  }
}

function Directory({crews,open,submit}:{crews:readonly RivalCrew[];open:(crew:RivalCrew)=>void;submit:(command:RivalCrewCommand)=>void}){
  const [title,setTitle]=useState('');
  const name=title.trim();
  const valid=validCrewTitle(name);
  return <>
    <section className="aero-glass">
      <h2><UsersRound size={22} aria-hidden/>Deine Crew gründen</h2>
      {crews.length<8?<>
        <p>Eine private Crew für bis zu zwölf Runner. Alle müssen untereinander Kontakte sein.</p>
        <form className="soc-tools soc-compact" onSubmit={event=>{
          event.preventDefault();
          if(valid)submit({action:'create',title:name});
        }}>
          <input required autoComplete="off" placeholder="Crew-Name" aria-label="Crew-Name" maxLength={96}
            value={title} onChange={e=>setTitle(e.target.value)}/>
          <button className="aero-cta" disabled={!valid}>Erstellen</button>
        </form>
        {title&&!valid&&<p role="alert">Wähle einen Namen mit 1 bis 48 Zeichen ohne Steuerzeichen.</p>}
      </>:<p>Deine acht Plätze für Crews und Einladungen sind belegt.</p>}
    </section>
    {!!crews.length&&<section className="aero-glass">
      <h2><LockKeyhole size={19} aria-hidden/>Deine Crews</h2>
      {crews.map(crew=><button className="soc-line crew-entry" key={crew.id} onClick={()=>open(crew)}>
        <UsersRound size={20} aria-hidden/>
        <span className="soc-grow"><b><bdi>{crew.title}</bdi></b>
          <small>{crew.role==='invited'?'Einladung von '+crew.members[0].name:labels[crew.role]}</small>
        </span>
        <ChevronRight size={19} aria-hidden/>
      </button>)}
    </section>}
  </>;
}

function Detail({crew,userId,session,back,ask,report,openChat}:Props & {
  crew:RivalCrew;back:()=>void;report:()=>void;openChat:()=>void;ask:(choice:Decision)=>void;
}){
  const owner=crew.role==='owner';
  const [contacts,show]=useState<readonly RivalContact[]|null>();
  useLayoutEffect(()=>{
    if(!owner || session.aborted || document.visibilityState!=='visible')return;
    const task=new AbortController();
    const current=()=>!session.aborted && !task.signal.aborted && document.visibilityState==='visible';
    rivalContacts(supabase,{userId,session,signal:task.signal}).then(
      peers=>{if(current())show(peers.filter(p=>p.state==='accepted'))},
      ()=>{if(current())show(null)});
    return ()=>task.abort();
  },[owner,session,userId]);
  const candidates=contacts?.filter(p=>!crew.members.some(member=>member.id===p.id));
  return <>
    <div className="soc-tools">
      <button type="button" className="aero-button" onClick={back}><ChevronLeft size={18} aria-hidden/>Alle Crews</button>
    </div>
    <section className="aero-glass">
      <h2><UsersRound size={20} aria-hidden/><bdi>{crew.title}</bdi></h2>
      {crew.role!=='invited' && crew.members.filter(m=>m.state!=='invited').length>1 &&
        <button className="aero-cta" onClick={openChat}><MessageCircle size={20} aria-hidden/>Crew-Chat</button>}
      {crew.members.map(m=><div className="soc-line crew-runner" key={m.id}>
        {m.state==='owner'?<Crown size={18} aria-hidden/>:<UsersRound size={18} aria-hidden/>}
        <span className="soc-grow">
          <b><bdi>{m.name}</bdi></b>
          <small>{labels[m.state]}{m.id===userId?' · Du':''}</small>
        </span>
        {owner&&m.id!==userId&&<button className="aero-button"
          onClick={()=>ask({action:'remove',crew,peerId:m.id})}>Entfernen</button>}
      </div>)}
      {crew.role==='member'&&(crew.can_report?
        <button className="aero-button" onClick={report}><Flag size={17} aria-hidden/>Crew-Namen melden</button>:
        <p className="soc-note">Der Crew-Name bleibt verborgen, solange die Moderation nicht erreichbar ist.</p>)}
      {crew.role==='invited'?<>
        <p>Du bist eingeladen. Wenn du beitrittst, sehen die anderen Mitglieder deinen Namen. Neue Mitglieder sehen frühere Chatbeiträge.</p>
        <div className="soc-tools">
          <button className="aero-cta" onClick={()=>ask({action:'accept',crew})}>Annehmen</button>
          <button className="aero-button" onClick={()=>ask({action:'decline',crew})}>Ablehnen</button>
        </div>
      </>:<p className="soc-note">Endet ein Kontakt zur Leitung, verlässt die andere Person die Crew. Endet ein Kontakt zwischen zwei Mitgliedern ohne Leitungsrolle, scheiden beide aus. Bei einer offenen Einladung verfällt nur die Einladung.</p>}
    </section>
    {owner&&<section className="aero-glass">
      <h2><UserRoundPlus size={20} aria-hidden/>Kontakte einladen</h2>
      {contacts===null?<p role="alert">Kontakte konnten nicht bestätigt werden. Öffne die Crew erneut.</p>:
        !candidates?<p role="status">Kontakte laden …</p>:
        crew.members.length>=12?<p>Alle zwölf Plätze sind belegt.</p>:
        candidates.length===0?<p>Keine weiteren bestätigten Kontakte.</p>:<>
          <p className="soc-note">Du kannst nur Personen einladen, die mit allen in der Crew Kontakt haben. Eine erfolgreiche Einladung bestätigt diese Kontakte.</p>
          {candidates.map(peer=><div className="soc-line crew-runner" key={peer.id}>
            <b className="soc-grow"><bdi>{peer.name}</bdi></b>
            <button className="aero-cta" onClick={()=>ask({action:'invite',crew,peer})}>Einladen</button>
          </div>)}
        </>}
    </section>}
    {crew.role!=='invited'&&<button className="aero-button"
      onClick={()=>ask({action:owner?'disband':'leave',crew})}>{owner?'Auflösen':'Verlassen'}</button>}
  </>;
}

export default function AccountCrews({userId,session,lobby=false}:Props & {lobby?:boolean}){
  const navigate=useNavigate();
  const [query]=useSearchParams();
  const inThread=query.get('chat')==='1';
  const threadWasOpen=useRef(false);
  const [crews,show]=useState<readonly RivalCrew[]>();
  const [selected,select]=useState<RivalCrew>();
  const [choice,ask]=useState<Decision>();
  const [chat,openChat]=useState(false);
  const [reporting,report]=useState(false);
  const [reported,done]=useState(false);
  const [error,warn]=useState('');
  const flight=useRef<AbortController>();
  const checkChat=useRef<(()=>void)|null>(null);
  const review=useRef<HTMLElement>(null);
  useLayoutEffect(()=>{
    if(!choice || !review.current)return;
    review.current.focus({preventScroll:true});
    review.current.scrollIntoView({block:'center'});
  },[choice]);
  const submit=useCallback(async(command?:RivalCrewCommand|{action:'report';crew:RivalCrew;reason:RivalReportReason})=>{
    if(session.aborted || flight.current || document.visibilityState!=='visible')return;
    const task=flight.current=new AbortController();
    const current=()=>!session.aborted && flight.current===task && !task.signal.aborted && document.visibilityState==='visible';
    warn('');
    openChat(false);
    report(false);
    done(false);
    ask(undefined);
    if(!lobby || command)show(undefined);
    select(undefined);
    try{
      const scope={userId,session,signal:task.signal};
      if(command?.action==='report'){
        const receipt=await reportRivalCrew(supabase,scope,command.crew,command.reason);
        if(!receipt)throw new Error();
        if(current())done(true);
        return;
      }
      const next=await rivalCrews(supabase,scope,command);
      if(!current())return;
      show(next);
      if(command && command.action!=='create')select(next.find(c=>c.id===command.crew.id));
    }catch(reason){
      if(current())show(undefined);
      if(current())warn(command?.action==='report'?'Meldung und Sperre nicht bestätigt. Prüfe die aktuelle Liste.':
        reason instanceof RivalCrewsUnavailable || reason instanceof RivalCrewsDenied
        ?reason.message:command?'Änderung nicht bestätigt. Lade zuerst die aktuelle Liste.':'Crews konnten nicht geladen werden.');
    }finally{
      if(flight.current===task)flight.current=undefined;
    }
  },[session,userId,lobby]);
  useLayoutEffect(()=>{
    let away=false;
    const clear=()=>{
      flight.current?.abort();
      flight.current=undefined;
      checkChat.current=null;
      show(undefined);
      select(undefined);
      ask(undefined);
      openChat(false);
      report(false);
      done(false);
      warn('');
    };
    const visibility=()=>{if(document.visibilityState!=='visible')clear()};
    const hide=()=>{away=true;clear()};
    const restore=(event:PageTransitionEvent)=>{
      if(!away && !event.persisted)return;
      away=false;
      void submit();
    };
    const off=subscribeVisibleRefresh(()=>{
      if(away)return;
      // Focus and reconnect alone do not retire a visible conversation.
      // Its own authenticated read checks this exact crew revision.
      if(checkChat.current)checkChat.current();
      else void submit();
    },window,document,{onScenePause:clear});
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',hide);
    window.addEventListener('pageshow',restore);
    session.addEventListener('abort',clear);
    void submit();
    const timer=lobby?window.setInterval(()=>{
      if(!away && !checkChat.current && off.canPoll() && navigator.onLine!==false)void submit();
    },30000):undefined;
    return ()=>{
      clearInterval(timer);
      off();
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pagehide',hide);
      window.removeEventListener('pageshow',restore);
      session.removeEventListener('abort',clear);
      flight.current?.abort();
      flight.current=undefined;
    };
  },[session,submit,lobby]);
  useLayoutEffect(()=>{
    if(!lobby || !error || session.aborted || navigator.onLine===false)return;
    const retry=window.setTimeout(()=>void submit(),4000);
    return ()=>clearTimeout(retry);
  },[error,lobby,session,submit]);
  // Going back consumes the in-memory selection. A history entry alone
  // cannot open a crew conversation, even after a subsequent Forward.
  useLayoutEffect(()=>{
    // React Router may commit the selected row before the new URL.
    // Only the departure from an actual thread invalidates that row.
    const exited=threadWasOpen.current && !inThread;
    threadWasOpen.current=lobby && chat && inThread;
    if(exited)void submit();
  },[lobby,chat,inThread,submit]);
  if(session.aborted)return null;
  if(chat && selected && selected.role!=='invited' && (!lobby || inThread))
    return <AccountCrewChat crew={selected} userId={userId} fromLobby={lobby}
      session={session} checkChat={checkChat} back={()=>lobby?navigate(-1):void submit()}/>;
  if(lobby)return <CrewLobby session={session} userId={userId} crews={crews} error={error} busy={!crews && !error}
    openChat={crew=>{
      if(session.aborted || flight.current || !crews?.includes(crew) || crew.role==='invited' ||
        document.visibilityState!=='visible' || !crew.members.some(m=>m.id!==userId && m.state!=='invited'))return;
      select(crew);
      openChat(true);
      navigate('/rivals?tab=crew&open=inbox&chat=1');
    }}/>;
  return <AccountSocial tab="crew">
    {error?<section className="aero-glass">
      <p role="alert">{error}</p>
      <button className="aero-button" onClick={()=>void submit()}><RefreshCw size={18} aria-hidden/>Neu laden</button>
    </section>:reported?<section className="aero-glass">
      <p role="status">Crew-Name gemeldet. Die Leitung ist gesperrt.</p>
      <button className="aero-button" onClick={()=>void submit()}>Alle Crews</button>
    </section>:!crews?<p role="status">Crews laden …</p>:choice?<section className="aero-glass" tabIndex={-1} ref={review} aria-label="Entscheidung prüfen">
      <h2><LockKeyhole size={18} aria-hidden/><bdi>{choice.crew.title}</bdi></h2>
      <p>{question(choice)}</p>
      <div className="soc-tools">
        <button className="aero-cta" onClick={()=>void submit(choice)}>Bestätigen</button>
        <button className="aero-button" onClick={()=>ask(undefined)}>Abbrechen</button>
      </div>
    </section>:reporting && selected?.can_report?
      <AccountReport crew text={selected.title} cancel={()=>report(false)}
        submit={reason=>void submit({action:'report',crew:selected,reason})}/>:
      selected?<Detail openChat={()=>openChat(true)} report={()=>report(true)} crew={selected} userId={userId} session={session} back={()=>select(undefined)} ask={ask}/>:
      <Directory crews={crews} open={select} submit={submit}/>}
  </AccountSocial>;
}
