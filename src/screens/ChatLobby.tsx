import {useCrewInbox} from '../hooks/useChatReceipts';
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Crown, LockKeyhole, MessageCircleMore, UsersRound } from 'lucide-react';
import type { RivalContact } from '../db/rivalContacts';
import type { RivalInbox } from '../db/rivalInbox';
import type { RivalCrew } from '../db/rivalCrews';
import { chatLobbyRows } from '../lib/chatEntry';
import Runner from '../street/motion/Runner';
import RaceCrest from '../street/ui/RaceCrest';
import '../styles/chatLobby.css';

type Common={userId:string;session?:AbortSignal;error:string;busy:boolean};
type Props=Common & {
  contacts?:readonly RivalContact[];
  inbox?:RivalInbox;
  openChat:(peer:RivalContact)=>void;
};
type CrewProps=Common & {
  crews?:readonly RivalCrew[];
  openChat:(crew:RivalCrew)=>void;
};
const directory='/rivals?tab=contacts';
const management='/rivals?tab=crew';
const badge=(n:number)=>n>99?'99+':n;

function LobbyFrame({userId,error,ready,crew,children,unread}:Common & {
  ready:boolean;unread:number;crew?:boolean;children:ReactNode;
}){
  const navigate=useNavigate();
  const {state}=useLocation();
  // Switching lists replaces just the lobby. No roster or peer in history.
  const source=state?.fromChatOrb?{fromChatOrb:true}:state?.fromRivals?{fromRivals:true}:
    state?.fromHome?{fromHome:true}:undefined;
  const exit=crew?management:directory;
  return <main className="aero-page soc-scene soc-chat chat-lobby" data-inbox-ready={ready||undefined}>
    <div className="aero-wrap">
      <header className="lobby-head">
        <button type="button" className="aero-glass" aria-label="Zurück"
          onClick={()=>source?navigate(-1):navigate(exit,{replace:true})}>
          <ArrowLeft aria-hidden/>
        </button>
        <img src="/street/wordmark.svg" alt="RUNNIT" width="840" height="216"/>
        <span className="lobby-portrait" aria-hidden>
          <Runner userId={userId} portrait preparePortrait/>
        </span>
      </header>
      <section className="aero-glass lobby-panel" aria-labelledby="lobby-title">
        <div className="lobby-title">
          <h1 className="aero-title" id="lobby-title">Chat-Lobby</h1>
        </div>
        <nav className="lobby-tabs" aria-label="Chat-Bereiche">
          <Link replace state={source} to={directory+'&open=inbox'} aria-current={!crew?'page':undefined}>
            <MessageCircleMore size={18} aria-hidden/>Privat</Link>
          <Link replace state={source} to={management+'&open=inbox'} aria-current={crew?'page':undefined}>
            <UsersRound size={19} aria-hidden/>Crews{!!unread && <strong aria-label={unread+' neue Crew-Nachrichten'}>{badge(unread)}</strong>}</Link>
        </nav>
        {error ? <div className="lobby-state">
          <p role="alert">{error}</p>
          <small>Wir prüfen die Verbindung automatisch.</small>
        </div> : children}
        <p className="lobby-privacy"><LockKeyhole size={16} aria-hidden/>
          {crew?'Erst im Crew-Chat werden sichtbare Beiträge als gelesen bestätigt.':
            'Erst wenn du eine Nachricht im Chat ansiehst, erhält der Absender die Lesebestätigung.'}</p>
      </section>
      <Link to={exit} className="aero-glass lobby-contacts"><UsersRound size={20} aria-hidden/>
        {crew?'Crews verwalten':'Kontakte verwalten'} <ChevronRight size={19} aria-hidden/></Link>
    </div>
  </main>;
}

export default function ChatLobby({userId,session,contacts,inbox,error,busy,openChat}:Props){
  const counts=useCrewInbox(userId,session);
  const [unreadOnly,filter]=useState(false);
  const rows=chatLobbyRows(contacts??[],inbox);
  const unread=rows.filter(row=>row.unread>0);
  const visible=unreadOnly?unread:rows;
  const ready=!!error || (!!contacts && !busy && (!!inbox || !rows.length));
  return <LobbyFrame unread={Array.from(counts?.values()??[]).reduce((sum,c)=>sum+c.unread,0)} userId={userId} busy={busy} error={error} ready={ready}>
    <div className="lobby-filters" role="group" aria-label="Chats filtern">
      <button type="button" aria-pressed={!unreadOnly} onClick={()=>filter(false)}>Alle</button>
      <button type="button" aria-pressed={unreadOnly} onClick={()=>filter(true)}>
        Ungelesen{unread.length>0 && <span>{badge(unread.length)}</span>}
      </button>
    </div>
    {!contacts ? <p className="lobby-state" role="status">Kontakte werden geladen …</p> :
      !visible.length ? <div className="lobby-state" role="status">
        <MessageCircleMore size={36} aria-hidden/>
        {!rows.length?'Sobald ihr Kontakte seid, könnt ihr hier schreiben.':
          inbox?'Keine ungelesenen Nachrichten.':'Lesestand noch nicht verfügbar.'}
      </div> :
      <div className="lobby-list" aria-busy={busy}>
        {visible.map(({peer,unread:count})=>
          <button type="button" key={peer.id} className="chat-lobby-row" disabled={busy}
            onClick={()=>openChat(peer)}>
            <RaceCrest name={peer.name}/>
            <bdi>{peer.name}</bdi>
            {count>0 && <strong>{badge(count)} neu</strong>}
            <ChevronRight size={19} aria-hidden/>
          </button>)}
      </div>}
  </LobbyFrame>;
}

export function CrewLobby({userId,session,crews,error,busy,openChat}:CrewProps){
  const counts=useCrewInbox(userId,session);
  const unread=(crew:RivalCrew)=>{
    const row=counts?.get(crew.id);
    return row && row.revision===crew.revision?row.unread:0;
  };
  const active=crews?.filter(crew=>crew.role!=='invited' &&
    crew.members.some(m=>m.id===userId && m.state===crew.role) &&
    crew.members.some(m=>m.id!==userId && m.state!=='invited'));
  return <LobbyFrame crew unread={active?.reduce((sum,c)=>sum+unread(c),0)??0} userId={userId} busy={busy} error={error}
    ready={!!error || (!!crews && !busy)}>
    {!active ? <p className="lobby-state" role="status">Crews werden geladen …</p> :
      !active.length ? <div className="lobby-state" role="status">
        <UsersRound size={36} aria-hidden/>
        Hier erscheinen deine Crew-Chats, sobald ihr zu zweit seid.
      </div> :
      <div className="lobby-list" aria-busy={busy}>
        {active.map(crew=>{
          const members=crew.members.filter(m=>m.state!=='invited');
          const owner=members.find(m=>m.state==='owner');
          return <button type="button" key={crew.id} className="chat-lobby-row chat-lobby-crew"
            disabled={busy} onClick={()=>openChat(crew)}>
            <RaceCrest name={crew.title}/>
            <span className="lobby-crew-title">
              <bdi>{crew.title}</bdi>
              <small>{members.length} Runner{crew.role==='owner'?
                <><Crown size={14} aria-hidden/>Du leitest</>:
                owner && <> · Leitung <bdi>{owner.name}</bdi></>}</small>
            </span>
            {!!unread(crew) && <strong>{badge(unread(crew))} neu</strong>}
            <ChevronRight size={19} aria-hidden/>
          </button>;
        })}
      </div>}
  </LobbyFrame>;
}
