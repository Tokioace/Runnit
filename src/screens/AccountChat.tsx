import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, LockKeyhole, MessageSquare, Send } from 'lucide-react';
import type { RivalContact } from '../db/rivalContacts';
import { rivalMessages, RivalMessageLimit, RivalMessagesDenied, RivalMessagesUnavailable, validRivalText, type RivalMessage } from '../db/rivalMessages';
import { supabase } from '../lib/supabaseClient';
import { subscribeVisibleRefresh } from '../lib/visibleRefresh';
import Runner from '../street/motion/Runner';
import RaceCrest from '../street/ui/RaceCrest';
import { Screen } from '../street/social/RankingUI';
import '../styles/accountChat.css';

type Props = {userId:string; session:AbortSignal; peer:RivalContact};
type Outbound = Readonly<{clientId:string; text:string}>;
type Page = {messages:RivalMessage[]; more:boolean};
type View = 'loading'|'ready'|'offline'|'uncertain'|'lost'|'missing'|'hidden';
const stamp = new Intl.DateTimeFormat('de-DE',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const contacts = '/rivals?tab=contacts';

export function ChatLog({messages,userId,peer}:{messages:RivalMessage[];userId:string;peer:RivalContact}) {
  const portrait = useId();
  if (!messages.length) return <div className="soc-hello">
    <MessageSquare size={34} aria-hidden/><b>Noch keine Nachrichten.</b>
  </div>;
  return <>
    <svg width="0" height="0" aria-hidden className="soc-symbols">
      <defs><symbol id={portrait} viewBox="0 0 40 40"><Runner userId={userId} head/></symbol></defs>
    </svg>
    {messages.slice().reverse().map(message=>{
      const mine = message.sender_id===userId;
      return <article className={mine?'soc-post own':'soc-post'} key={message.id}>
        <div className="ar-author">
          {mine?<svg className="soc-badge" aria-hidden viewBox="0 0 40 40"><use href={'#'+portrait}/></svg>:
            <RaceCrest className="soc-badge" name={peer.name}/>}
          <bdi>{mine?'Du':peer.name}</bdi>
          <time dateTime={message.sent_at}>{stamp.format(new Date(message.sent_at))}</time>
        </div>
        <div className="soc-text soc-message" dir="auto">{message.text}</div>
      </article>;
    })}
  </>;
}

export default function AccountChat({userId,session,peer}:Props) {
  const [view,show] = useState<View>('loading');
  const [page,display] = useState<Page>();
  const [draft,edit] = useState('');
  const [limit, warn] = useState('');
  const [busy,setBusy] = useState(false);
  const [unread,mark] = useState(false);
  const pending = useRef<Outbound>();
  const before = useRef<number>();
  const flight = useRef<AbortController>();
  const automatic = useRef<AbortController>();
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const reload = useCallback(async (outbound?:Outbound, background=false)=>{
    if (session.aborted || document.visibilityState!=='visible' || flight.current) return;
    const request = flight.current = new AbortController();
    if (background) automatic.current = request;
    const scope = {userId,session,signal:request.signal};
    const current = () => flight.current===request && !request.signal.aborted && !session.aborted;
    if (!background) setBusy(true);
    try {
      if (outbound) {
        // The same frozen payload and nonce survive a lost acknowledgement.
        warn('');
        pending.current = outbound;
        await rivalMessages(supabase,scope,peer,outbound);
        if (!current()) return;
        pending.current = undefined;
        edit('');
        follow.current = true;
        before.current = undefined;
      }
      const result = await rivalMessages(supabase,scope,peer,before.current ? {before:before.current} : undefined);
      if (!current()) return;
      const uncertain = pending.current;
      if (uncertain && result.messages.some(row=>row.sender_id===userId &&
        row.client_id===uncertain.clientId && row.text===uncertain.text)) {
        pending.current = undefined;
        edit('');
        follow.current = true;
      }
      display(previous=>previous && previous.more===result.more &&
        previous.messages.length===result.messages.length &&
        previous.messages.every((row,i)=>row.id===result.messages[i].id &&
          row.client_id===result.messages[i].client_id && row.sender_id===result.messages[i].sender_id &&
          row.text===result.messages[i].text && row.sent_at===result.messages[i].sent_at) ? previous : result);
      show('ready');
    } catch(error) {
      if (current()) {
        if (error instanceof RivalMessageLimit && outbound) {
          pending.current = undefined;
          warn(error.message);
          return;
        }
        display(undefined);
        const missing = error instanceof RivalMessagesUnavailable;
        if (missing || error instanceof RivalMessagesDenied) {
          pending.current = undefined;
          edit('');
          show(missing?'missing':'lost');
        } else show(pending.current?'uncertain':'offline');
      }
    } finally {
      if (current()) {
        flight.current = undefined;
        setBusy(false);
      }
    }
  },[userId,session,peer]);

  useEffect(()=>{
    const retire = ()=>{
      flight.current?.abort();
      flight.current = undefined;
    };
    const hide = ()=>{
      retire();
      setBusy(false);
      display(undefined);
      show('hidden');
    };
    const visibility = ()=>{ if(document.visibilityState!=='visible') hide(); };
    const restore = (event:PageTransitionEvent)=>{ if(event.persisted) void reload(); };
    const unsubscribe = subscribeVisibleRefresh(()=>void reload(),window,document);
    window.addEventListener('pagehide',hide);
    window.addEventListener('pageshow',restore);
    document.addEventListener('visibilitychange',visibility);
    void reload();
    return ()=>{
      retire();
      unsubscribe();
      window.removeEventListener('pagehide',hide);
      window.removeEventListener('pageshow',restore);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[reload]);
  useEffect(()=>{
    if (view!=='ready' || busy) return;
    // The private table is not published. Recheck access on each visible read.
    const timer = window.setInterval(()=>void reload(undefined,true),10000);
    return ()=>window.clearInterval(timer);
  },[view,busy,reload]);
  useLayoutEffect(()=>{
    const el = log.current;
    if (!el || !page) return;
    if (follow.current) {
      el.scrollTop=el.scrollHeight;
      mark(false);
    } else mark(true);
  },[page]);
  const jump = ()=>{
    follow.current = true;
    if (log.current) log.current.scrollTop=log.current.scrollHeight;
    mark(false);
  };
  function interruptPoll(){
    // A foreground action takes precedence over an automatic read.
    if (flight.current && flight.current===automatic.current) {
      flight.current.abort();
      flight.current=undefined;
    }
  }
  const changePage = (cursor?:number)=>{
    interruptPoll();
    if (flight.current || pending.current) return;
    before.current = cursor;
    jump();
    display(undefined);
    show('loading');
    void reload();
  };

  if (session.aborted || peer.state!=='accepted' || !peer.version || peer.id===userId) return null;
  const text = draft.trim();
  const allowed = validRivalText(text);
  return <Screen title={page?peer.name:'Chat'} scene="chat" className="account-chat" back={contacts}
    caption={<><LockKeyhole size={15} aria-hidden/> Privater Chat</>}>
    {view==='loading' && <p role="status">Chat wird geladen …</p>}
    {(view==='missing'||view==='lost') && <section className="aero-glass soc-locked">
      <LockKeyhole size={32} aria-hidden/>
      <h2>{view==='lost'?'Chat nicht verfügbar':'Chat noch nicht verfügbar'}</h2>
      <Link className="aero-cta" to={contacts}>Zurück zu Kontakten</Link>
    </section>}
    {(view==='offline'||view==='uncertain') && <section className="aero-glass soc-locked">
      <p role="alert">{view==='uncertain'?'Versand nicht bestätigt. Prüfe zuerst, ob deine Nachricht angekommen ist.':'Chat konnte nicht geladen werden.'}</p>
      <button className="aero-button" disabled={busy} onClick={()=>void reload()}>{view==='uncertain'?'Status neu prüfen':'Neu laden'}</button>
    </section>}
    {view==='ready' && page && <section className="aero-glass soc-conversation">
      <div ref={log} className="soc-log" role="log" aria-label="Nachrichten" onScroll={event=>{
        const el=event.currentTarget;
        follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<24;
        if(follow.current) mark(false);
      }}>
        <div className="soc-window">
          {page.more && !pending.current && <button className="aero-button" disabled={busy}
            onClick={()=>changePage(page.messages[page.messages.length-1]?.id)}>Frühere Nachrichten</button>}
          <ChatLog messages={page.messages} userId={userId} peer={peer}/>
        </div>
      </div>
      {limit && <p role="status">{limit}</p>}
      {before.current ? <button className="aero-button" disabled={busy} onClick={()=>changePage()}>Zum aktuellen Chat</button>
        : pending.current ? <div className="ar-retry">
          <p role="status">Noch keine Bestätigung in den letzten Nachrichten.</p>
          <button className="aero-button" disabled={busy} onClick={()=>{interruptPoll();void reload();}}>Status neu prüfen</button>
          <button className="aero-cta" disabled={busy} onClick={()=>{interruptPoll();void reload(pending.current);}}>Erneut senden</button>
        </div> : <form className="soc-tools soc-compact" onSubmit={event=>{
          event.preventDefault();
          interruptPoll();
          if (busy || !allowed || pending.current || flight.current) return;
          void reload(Object.freeze({text,clientId:crypto.randomUUID()}));
        }}>
          {unread && <button type="button" className="soc-new" aria-label="Neue Nachrichten" onClick={jump}><ArrowDown size={18}/>Neu</button>}
          <input value={draft} disabled={busy} onChange={event=>edit([...event.target.value].slice(0,1000).join(''))}
            maxLength={2000} name="message" autoComplete="off" aria-label="Nachricht" placeholder="Nachricht schreiben …"/>
          <button type="submit" className="aero-cta" disabled={busy || !allowed} aria-label="Senden"><Send size={20}/></button>
        </form>}
    </section>}
  </Screen>;
}
