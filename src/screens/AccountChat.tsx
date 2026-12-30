import {chatDate,chatTime} from '../lib/chatDate';
import {useChatGestures} from '../hooks/useChatGestures';
import {useChatReceipts} from '../hooks/useChatReceipts';
import {receiptState,type Receipt} from '../db/chatReceipts';
import AccountReport from './AccountReport';
import { markRivalSeen, RivalInboxUnavailable } from '../db/rivalInbox';
import { playBubbleSound } from '../street/motion/bubbleSound';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, Clock3, Check, CheckCheck, Flag, LockKeyhole, MessageSquare, Send } from 'lucide-react';
import type { RivalCrew } from '../db/rivalCrews';
import type { RivalContact } from '../db/rivalContacts';
import { rivalMessages, RivalMessageLimit, RivalMessagesDenied, RivalMessagesUnavailable, validRivalText, type RivalMessage } from '../db/rivalMessages';
import { reportRivalMessage, rivalReportingAvailable, type RivalReportReason } from '../db/rivalReporting';
import { supabase } from '../lib/supabaseClient';
import { subscribeContactRefresh } from '../lib/contactRefresh';
import Runner from '../street/motion/Runner';
import RaceCrest from '../street/ui/RaceCrest';
import { Screen } from '../street/social/RankingUI';
import '../styles/accountChat.css';

type Props = {userId:string; session:AbortSignal; peer:RivalContact; fromLobby?:boolean};
type Outbound = Readonly<{clientId:string; text:string}>;
type Page = {messages:RivalMessage[]; more:boolean};
type View = 'loading'|'ready'|'offline'|'uncertain'|'lost'|'missing'|'hidden'|'report'|'sendingReport'|'reported'|'reportUnknown';
type Target=Pick<RivalMessage,'sender_id'|'client_id'>;
type Submission={target:Target; reason:RivalReportReason};
type ReportFormProps={message:RivalMessage; cancel:()=>void; submit:(reason:RivalReportReason)=>void};
export function ReportForm({message,cancel,submit}:ReportFormProps) {
  return <AccountReport text={message.text} cancel={cancel} submit={submit}/>;
}

function DeliveryMark({waiting,counts,group}:{waiting:boolean;counts?:Receipt;group:boolean}){
  const state=waiting?'pending':receiptState(counts);
  const Icon=waiting?Clock3:state==='sent'?Check:CheckCheck;
  const label={pending:'Wird gesendet',sent:'Gesendet',delivered:group?'Allen zugestellt':'Zugestellt',
    read:group?'Von allen gelesen':'Gelesen'}[state];
  return <span className="chat-receipt" data-state={state} role="img" aria-label={label}>
    <Icon aria-hidden size={16} strokeWidth={state==='read'?2.8:2.4}/>
  </span>;
}

type Conversation={messages:readonly RivalMessage[];userId:string;session?:AbortSignal;pending?:Outbound;report?:(message:RivalMessage)=>void}
  & ({peer:RivalContact;crew?:never}|{peer?:never;crew:RivalCrew});
export function ChatLog(props:Conversation) {
  const {messages,userId,peer,crew,report,session,pending}=props;
  const portrait=useId();
  const root=useRef<HTMLDivElement>(null);
  const queuedAt=useMemo(()=>new Date(),[pending?.clientId]);
  const statuses=useChatReceipts(userId,session,props,messages,root);
  const queued=pending && !messages.some(m=>m.sender_id===userId&&m.client_id===pending.clientId)?pending:undefined;
  useLayoutEffect(()=>{
    const list=root.current?.closest('.soc-log');
    if(queued && list)list.scrollTop=list.scrollHeight;
  },[queued]);
  useChatGestures(root,!!messages.length || !!queued);
  if(!messages.length && !queued)return <div className="soc-hello">
    <MessageSquare size={34} aria-hidden/><b>Noch keine Nachrichten.</b>
  </div>;
  const posts:(RivalMessage|Outbound)[]=messages.slice().reverse();
  if(queued)posts.push(queued);
  const today=new Date();
  let previousDay:string|undefined;
  let previousSender:string|undefined;
  return <div ref={root} className="chat-posts">
    <svg width="0" height="0" aria-hidden className="soc-symbols">
      <defs><symbol id={portrait} viewBox="0 0 40 40"><Runner userId={userId} head/></symbol></defs>
    </svg>
    {posts.map(message=>{
      const waiting='clientId' in message;
      const mine=waiting || message.sender_id===userId;
      const author=peer ?? (!waiting && crew.members.find(m=>m.id===message.sender_id && m.state!=='invited') || undefined);
      if(!mine && author?.id!==message.sender_id)return null;
      const sent=waiting?queuedAt:new Date(message.sent_at);
      const day=chatDate(sent,today);
      const sender=mine?userId:message.sender_id;
      const startsDay=day!==previousDay;
      const grouped=!startsDay && sender===previousSender;
      previousSender=sender;
      previousDay=day;
      const key=waiting?message.clientId:mine?message.client_id:message.id;
      const openReport=!mine && report?()=>report(message):undefined;
      const name=author?.name ?? 'Runner';
      const crest=!mine && <RaceCrest className="soc-badge" name={name}/>;
      return <article className={mine?'soc-post own':'soc-post'} data-grouped={grouped || undefined} key={key}>
        {startsDay && <div className="chat-day" role="separator" aria-label={day}><span>{day}</span></div>}
        <div className="chat-line">
          {openReport?<button type="button" className="chat-sender chat-avatar"
            aria-label="Nachricht melden" onClick={openReport}>{crest}</button>:crest}
          <div className="soc-text soc-message">
            {crew && !mine && !grouped && <div className="ar-author">{openReport?
              <button type="button" className="chat-sender" aria-label={'Nachricht von '+name+' melden'} onClick={openReport}>
                <bdi>{name}</bdi>
              </button>:<bdi>{name}</bdi>}</div>}
            <span className="chat-body" dir="auto">{message.text}</span>
            <span className="chat-meta">
              <time dateTime={waiting?sent.toISOString():message.sent_at}>{chatTime(sent)}</time>
              {mine && <DeliveryMark group={!!crew} waiting={waiting} counts={waiting?undefined:statuses?.get(message.id)}/>}
            </span>
          </div>
          {mine && <svg className="soc-badge" aria-hidden viewBox="0 0 40 40"><use href={'#'+portrait}/></svg>}
        </div>
      </article>;
    })}
  </div>;
}

export default function AccountChat({userId,session,peer,fromLobby}:Props) {
  const contacts = fromLobby?'/rivals?tab=contacts&open=inbox':'/rivals?tab=contacts';
  const [view,show] = useState<View>('loading');
  const [page,display] = useState<Page>();
  const [draft,edit] = useState('');
  const [limit, warn] = useState('');
  const [busy,setBusy] = useState(false);
  const [disconnected,setDisconnected] = useState(false);
  const [unread,mark] = useState(false);
  const pending = useRef<Outbound>();
  const gate = useRef(false);
  const reviewing = useRef(false);
  const submitted = useRef(false);
  const [selected,selectMessage] = useState<RivalMessage>();
  const submission = useRef<Submission>();
  const before = useRef<number>();
  const flight = useRef<AbortController>();
  const lifecycle = useRef<ReturnType<typeof subscribeContactRefresh>>();
  const automatic = useRef<AbortController>();
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const lastSeen = useRef(0);
  const newest = useRef<number>();
  const missingInbox = useRef(false);
  const reload = useCallback(async (outbound?:Outbound, background=false)=>{
    if (session.aborted || !lifecycle.current?.available() || flight.current || submitted.current) return;
    const request = flight.current = new AbortController();
    if (background || reviewing.current) automatic.current = request;
    const scope = {userId,session,signal:request.signal};
    const current = () => flight.current===request && !request.signal.aborted && !session.aborted;
    if (!background && !reviewing.current) setBusy(true);
    try {
      if (!gate.current) {
        const ready=await rivalReportingAvailable(supabase,scope);
        if (!current()) return;
        if (!ready) throw new RivalMessagesUnavailable();
        gate.current=true;
      }
      if (outbound) {
        // The same frozen payload and nonce survive a lost acknowledgement.
        warn('');
        pending.current = outbound;
        const ack=await rivalMessages(supabase,scope,peer,outbound);
        if (!current()) return;
        pending.current = undefined;
        edit('');
        follow.current = true;
        before.current = undefined;
        const confirmed=ack.messages[0];
        display(old=>old && !old.messages.some(m=>m.id===confirmed.id)?
          {messages:[confirmed,...old.messages],more:old.more}:old);
        automatic.current=request;
        setBusy(false);
      }
      const result = await rivalMessages(supabase,scope,peer,before.current ? {before:before.current} : undefined);
      if (!current()) return;
      // Keep checking access while a private message is quoted in the report form.
      // Membership is tied to this exact revision even if new posts shift the page.
      if (reviewing.current) return;
      const uncertain = pending.current;
      if (uncertain && result.messages.some(row=>row.sender_id===userId &&
        row.client_id===uncertain.clientId && row.text===uncertain.text)) {
        pending.current = undefined;
        edit('');
        follow.current = true;
      }
      // Every authenticated page carries a fresh message identity for
      // the private read cursor, even when the text is unchanged.
      if(!before.current){
        const previous=newest.current;
        newest.current=Math.max(previous??0,result.messages[0]?.id??0);
        // A reconnect or focus refresh can receive a new message before
        // the next poll. The first page of this visit only sets a baseline.
        if(previous!==undefined && result.messages.some(row=>row.sender_id===peer.id && row.id>previous)){
          playBubbleSound('incoming',session);
        }
      }
      display(result);
      show('ready');
    } catch(error) {
      if (current()) {
        if (error instanceof RivalMessageLimit && outbound) {
          pending.current = undefined;
          warn(error.message);
          return;
        }
        reviewing.current=false;
        selectMessage(undefined);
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
    const hide = (offline:boolean)=>{
      retire();
      setDisconnected(offline);
      setBusy(false);
      display(undefined);
      gate.current=false;
      selectMessage(undefined);
      if (submission.current) show('reportUnknown');
      else if (!submitted.current) {
        reviewing.current=false;
        show('hidden');
      }
    };
    // A cached page can still report visible. Wait for pageshow and a
    // connection, then recheck access and read only, even after a lost send.
    const observer = lifecycle.current = subscribeContactRefresh(()=>{
      setDisconnected(false);
      void reload(undefined,gate.current);
    },hide,window,document);
    observer.refresh();
    session.addEventListener('abort',retire);
    return ()=>{
      retire();
      session.removeEventListener('abort',retire);
      observer.dispose();
      lifecycle.current=undefined;
    };
  },[reload,session]);
  useEffect(()=>{
    if (!['ready','report','uncertain','offline'].includes(view) || busy) return;
    // The private table is not published. Recheck access on each visible read.
    const timer = window.setInterval(()=>void reload(undefined,true),5000);
    return ()=>window.clearInterval(timer);
  },[view,busy,reload]);
  useLayoutEffect(()=>{
    const el = log.current;
    if (!el || !page) return;
    if (follow.current) {
      el.scrollTop=el.scrollHeight;
      mark(false);
    } else mark(true);
  },[page?.messages[0]?.id,page?.more]);

  // Advance only this account's private counter. Neither sending a message
  // nor opening an older page is evidence that an incoming post was seen.
  useEffect(()=>{
    const list=log.current;
    if(!list || view!=='ready' || !page || busy || pending.current || session.aborted || missingInbox.current)return;
    const messages=page.messages.filter(item=>item.sender_id===peer.id);
    const posts=Array.from(list.querySelectorAll<HTMLElement>('.soc-post:not(.own) .soc-message')).reverse();
    if(!messages.length || messages.length!==posts.length)return;
    const controller=new AbortController();
    let timer:number|undefined;
    let sending=false;
    const visible=()=>{
      if(sending || missingInbox.current || controller.signal.aborted || !lifecycle.current?.available() ||
        !document.hasFocus() || session.aborted || flight.current || reviewing.current || !gate.current)return;
      // The newest incoming message may be above a long outgoing reply or
      // on an older page. Pair the ordered incoming DOM nodes with this
      // authenticated page, without putting IDs in markup or history.
      return messages.find((item,index)=>{
        const text=posts[index];
        if(item.id<=lastSeen.current || !text.isConnected || !list.contains(text))return false;
        const box=text.getBoundingClientRect();
        const x=box.left+box.width/2, y=box.bottom-Math.min(8,box.height/2);
        return box.height>0 && box.width>0 && text.contains(document.elementFromPoint(x,y));
      });
    };
    const schedule=()=>{
      clearTimeout(timer);
      const incoming=visible();
      if(!incoming)return;
      timer=window.setTimeout(()=>{
        if(visible()!==incoming)return;
        sending=true;
        void markRivalSeen(supabase,{userId,session,signal:controller.signal},peer,incoming).then(()=>{
          if(!controller.signal.aborted && !session.aborted)lastSeen.current=Math.max(lastSeen.current,incoming.id);
        }).catch(error=>{
          if(error instanceof RivalInboxUnavailable)missingInbox.current=true;
        }).finally(()=>{sending=false;});
      },1200);
    };
    const retire=()=>{clearTimeout(timer);controller.abort();};
    window.addEventListener('scroll',schedule,true);
    window.addEventListener('focus',schedule);
    window.addEventListener('blur',schedule);
    window.addEventListener('resize',schedule);
    window.addEventListener('pagehide',retire);
    window.addEventListener('offline',retire);
    session.addEventListener('abort',retire);
    document.addEventListener('visibilitychange',schedule);
    schedule();
    return ()=>{
      retire();
      session.removeEventListener('abort',retire);
      window.removeEventListener('pagehide',retire);
      window.removeEventListener('offline',retire);
      window.removeEventListener('scroll',schedule,true);
      window.removeEventListener('focus',schedule);
      window.removeEventListener('blur',schedule);
      window.removeEventListener('resize',schedule);
      document.removeEventListener('visibilitychange',schedule);
    };
  },[page,view,busy,peer,userId,session]);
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

  function chooseReport(message:RivalMessage){
    interruptPoll();
    if(flight.current || reviewing.current || submitted.current || view!=='ready' ||
      !page?.messages.includes(message) || message.sender_id!==peer.id || session.aborted) return;
    reviewing.current=true;
    selectMessage(message);
    display(undefined);
    show('report');
  }
  function cancelReport(){
    interruptPoll();
    reviewing.current=false;
    selectMessage(undefined);
    show('loading');
    void reload();
  }
  async function sendReport(reason?:RivalReportReason){
    interruptPoll();
    if ((!reviewing.current && !submission.current) || flight.current || session.aborted || !lifecycle.current?.available()) return;
    if (reason && selected && view==='report' && reviewing.current) {
      reviewing.current=false;
      submitted.current=true;
      pending.current=undefined;
      // Retain only the identifiers and reason for an explicit, idempotent retry.
      submission.current={target:{sender_id:selected.sender_id,client_id:selected.client_id},reason};
      selectMessage(undefined);
      edit('');
      warn('');
    }
    const data=submission.current;
    if (!data) return;
    const request=flight.current=new AbortController();
    const scope={userId,session,signal:request.signal};
    const current=()=>flight.current===request && !session.aborted && !request.signal.aborted;
    show('sendingReport');
    try {
      if(!gate.current){
        const ready=await rivalReportingAvailable(supabase,scope);
        if(!current()) return;
        if(!ready) throw new Error('Reporting unavailable');
        gate.current=true;
      }
      const confirmed=await reportRivalMessage(supabase,scope,peer,data.target,data.reason);
      if(!current()) return;
      if (confirmed) {
        submission.current=undefined;
        show('reported');
      } else show('reportUnknown');
    } catch {
      if(current()) show('reportUnknown');
    } finally {
      if(current()) flight.current=undefined;
    }
  }

  if (session.aborted || peer.state!=='accepted' || !peer.version || peer.id===userId) return null;
  const text = draft.trim();
  const allowed = validRivalText(text);
  return <Screen title={page?peer.name:'Chat'} scene="chat" className="account-chat" back={contacts} previous={fromLobby}
    caption={<><LockKeyhole size={15} aria-hidden/> Privater Chat</>}>
    {view==='report' && selected && <ReportForm message={selected} cancel={cancelReport} submit={reason=>void sendReport(reason)}/>}
    {view==='sendingReport' && <p role="status">Meldung wird übermittelt …</p>}
    {(view==='reported'||view==='reportUnknown') && <section className="aero-glass soc-locked">
      <Flag size={32} aria-hidden/>
      {view==='reported' ? <p role="status">Meldung eingegangen. Der Kontakt ist gesperrt.</p> : <>
        <p role="alert">Meldung nicht bestätigt. Beim erneuten Prüfen wird dieselbe Meldung mit Sperre nochmals angefordert.</p>
        <button className="aero-button" disabled={disconnected} onClick={()=>void sendReport()}>Erneut prüfen</button>
      </>}
      <Link className="aero-cta" to={contacts}>{fromLobby?'Zurück zur Lobby':'Zurück zu Kontakten'}</Link>
    </section>}
    {view==='reportUnknown' && disconnected && <p role="status">Offline. Prüfe die Meldung nach der Wiederverbindung.</p>}
    {view==='hidden' && disconnected && <p role="status">{pending.current?'Offline. Versand nicht bestätigt. Nach der Wiederverbindung wird der Verlauf geprüft.':'Offline. Der Chat wird nach der Wiederverbindung neu geladen.'}</p>}
    {(view==='loading'||(view==='hidden' && busy)) && <p role="status">Chat wird geladen …</p>}
    {(view==='missing'||view==='lost') && <section className="aero-glass soc-locked">
      <LockKeyhole size={32} aria-hidden/>
      <h2>{view==='lost'?'Chat nicht verfügbar':'Chat noch nicht verfügbar'}</h2>
      <Link className="aero-cta" to={contacts}>{fromLobby?'Zurück zur Lobby':'Zurück zu Kontakten'}</Link>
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
          <ChatLog messages={page.messages} userId={userId} session={session} pending={busy?pending.current:undefined} peer={peer} report={chooseReport}/>
        </div>
      </div>
      {limit && <p role="status">{limit}</p>}
      {before.current ? <button className="aero-button" disabled={busy} onClick={()=>changePage()}>Zum aktuellen Chat</button>
        : pending.current && !busy ? <div className="ar-retry">
          <p role="status">Noch keine Bestätigung in den letzten Nachrichten.</p>
          <button className="aero-button" disabled={busy} onClick={()=>{interruptPoll();void reload();}}>Status neu prüfen</button>
          <button className="aero-cta" disabled={busy} onClick={()=>{interruptPoll();void reload(pending.current);}}>Erneut senden</button>
        </div> : <form className="soc-tools soc-compact" onSubmit={event=>{
          event.preventDefault();
          interruptPoll();
          if (busy || !allowed || pending.current || flight.current) return;
          follow.current=true;
          void reload(Object.freeze({text,clientId:crypto.randomUUID()}));
        }}>
          {unread && <button type="button" className="soc-new" aria-label="Neue Nachrichten" onClick={jump}><ArrowDown size={18}/>Neu</button>}
          <input value={pending.current?'':draft} disabled={busy} onChange={event=>edit([...event.target.value].slice(0,1000).join(''))}
            maxLength={2000} name="message" autoComplete="off" aria-label="Nachricht" placeholder="Nachricht schreiben …"/>
          <button type="submit" className="aero-cta" disabled={busy || !allowed} aria-label="Senden"><Send size={20}/></button>
        </form>}
    </section>}
  </Screen>;
}
