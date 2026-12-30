import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, LockKeyhole, MessageCircleMore, RefreshCw, UsersRound } from 'lucide-react';
import type { RivalContact } from '../db/rivalContacts';
import type { RivalInbox } from '../db/rivalInbox';
import { chatLobbyRows } from '../lib/chatEntry';
import Runner from '../street/motion/Runner';
import RaceCrest from '../street/ui/RaceCrest';
import '../styles/chatLobby.css';

type Props={
  userId:string;
  contacts?:readonly RivalContact[];
  inbox?:RivalInbox;
  error:string;
  busy:boolean;
  refresh:()=>void;
  openChat:(peer:RivalContact)=>void;
};

const directory='/rivals?tab=contacts';
const badge=(n:number)=>n>99?'99+':n;

export default function ChatLobby({userId,contacts,inbox,error,busy,refresh,openChat}:Props){
  const navigate=useNavigate();
  const {state}=useLocation();
  const [unreadOnly,filter]=useState(false);
  const rows=chatLobbyRows(contacts??[],inbox);
  const unread=rows.filter(row=>row.unread>0);
  const visible=unreadOnly?unread:rows;
  const ready=!!error || (!!contacts && !busy && (!!inbox || !rows.length));
  return <main className="aero-page soc-scene soc-chat chat-lobby" data-inbox-ready={ready||undefined}>
    <div className="aero-wrap">
      <header className="lobby-head">
        <button type="button" className="aero-glass" aria-label="Zurück"
          onClick={()=>state?.fromChatOrb?navigate(-1):navigate(directory,{replace:true})}>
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
        <div className="lobby-tabs" role="group" aria-label="Chats filtern">
          <button type="button" aria-pressed={!unreadOnly} onClick={()=>filter(false)}>Alle</button>
          <button type="button" aria-pressed={unreadOnly} onClick={()=>filter(true)}>
            Ungelesen{unread.length>0 && <span>{badge(unread.length)}</span>}
          </button>
        </div>
        {error ? <div className="lobby-state">
          <p role="alert">{error}</p>
          <button type="button" className="aero-button" disabled={busy} onClick={refresh}>Neu laden</button>
        </div> : !contacts ? <p className="lobby-state" role="status">Kontakte werden geladen …</p> :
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
        <p className="lobby-privacy"><LockKeyhole size={16} aria-hidden/>
          Nachrichten bleiben ungelesen, bis du sie im Chat ansiehst.</p>
      </section>
      <Link to={directory} className="aero-glass lobby-contacts"><UsersRound size={20} aria-hidden/>
        Kontakte <ChevronRight size={19} aria-hidden/></Link>
    </div>
  </main>;
}
