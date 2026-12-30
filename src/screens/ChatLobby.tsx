import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Crown, LockKeyhole, MessageCircleMore, RefreshCw, UsersRound } from 'lucide-react';
import type { RivalContact } from '../db/rivalContacts';
import type { RivalInbox } from '../db/rivalInbox';
import type { RivalCrew } from '../db/rivalCrews';
import { chatLobbyRows } from '../lib/chatEntry';
import Runner from '../street/motion/Runner';
import RaceCrest from '../street/ui/RaceCrest';
import '../styles/chatLobby.css';

type Common={userId:string;error:string;busy:boolean;refresh:()=>void};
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

function LobbyFrame({userId,error,busy,refresh,ready,crew,children}:Common & {
  ready:boolean;crew?:boolean;children:ReactNode;
}){
  const navigate=useNavigate();
  const {state}=useLocation();
  // Switching lists replaces just the lobby. No roster or peer in history.
  const source=state?.fromChatOrb?{fromChatOrb:true}:undefined;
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
          <Runner userId={userId} portrait imageOnly/>
        </span>
      </header>
      <section className="aero-glass lobby-panel" aria-labelledby="lobby-title">
        <div className="lobby-title">
          <h1 className="aero-title" id="lobby-title">Chat-Lobby</h1>
          <button type="button" aria-label="Aktualisieren" disabled={busy} onClick={refresh}>
            <RefreshCw size={19} aria-hidden/>
          </button>
        </div>
        <nav className="lobby-tabs" aria-label="Chat-Bereiche">
          <Link replace state={source} to={directory+'&open=inbox'} aria-current={!crew?'page':undefined}>
            <MessageCircleMore size={18} aria-hidden/>Privat</Link>
          <Link replace state={source} to={management+'&open=inbox'} aria-current={crew?'page':undefined}>
            <UsersRound size={19} aria-hidden/>Crews</Link>
        </nav>
        {error ? <div className="lobby-state">
          <p role="alert">{error}</p>
          <button type="button" className="aero-button" disabled={busy} onClick={refresh}>Neu laden</button>
        </div> : children}
        <p className="lobby-privacy"><LockKeyhole size={16} aria-hidden/>
          {crew?'Erst beim Öffnen eines Crew-Chats werden Beiträge geladen.':
            'Nachrichten bleiben ungelesen, bis du sie im Chat ansiehst.'}</p>
      </section>
      <Link to={exit} className="aero-glass lobby-contacts"><UsersRound size={20} aria-hidden/>
        {crew?'Crews verwalten':'Kontakte'} <ChevronRight size={19} aria-hidden/></Link>
    </div>
  </main>;
}

export default function ChatLobby({userId,contacts,inbox,error,busy,refresh,openChat}:Props){
  const [unreadOnly,filter]=useState(false);
  const rows=chatLobbyRows(contacts??[],inbox);
  const unread=rows.filter(row=>row.unread>0);
  const visible=unreadOnly?unread:rows;
  const ready=!!error || (!!contacts && !busy && (!!inbox || !rows.length));
  return <LobbyFrame userId={userId} busy={busy} error={error} refresh={refresh} ready={ready}>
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

export function CrewLobby({userId,crews,error,busy,refresh,openChat}:CrewProps){
  const active=crews?.filter(crew=>crew.role!=='invited' &&
    crew.members.some(m=>m.id===userId && m.state===crew.role) &&
    crew.members.some(m=>m.id!==userId && m.state!=='invited'));
  return <LobbyFrame crew userId={userId} busy={busy} error={error} refresh={refresh}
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
            <ChevronRight size={19} aria-hidden/>
          </button>;
        })}
      </div>}
  </LobbyFrame>;
}
