import { useCallback, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { Flag, LockKeyhole, RefreshCw, Send, UsersRound } from 'lucide-react';
import { rivalCrewMessages, reportCrewMessage, RivalMessageLimit, RivalMessagesDenied,
  RivalMessagesUnavailable, validRivalText, type RivalMessage } from '../db/rivalCrewMessages';
import type { RivalCrew } from '../db/rivalCrews';
import type { RivalReportReason } from '../db/rivalReporting';
import { supabase } from '../lib/supabaseClient';
import { Screen } from '../street/social/RankingUI';
import AccountReport from './AccountReport';
import { ChatLog } from './AccountChat';
import '../styles/accountCrewChat.css';

type Props={crew:RivalCrew;session:AbortSignal;userId:string;back:()=>void;checkChat:Ref<()=>void>;fromLobby?:boolean};
type Outgoing={clientId:string;text:string};
type Request={check:number}|{before:number}|Outgoing|{message:RivalMessage;reason:RivalReportReason};
type Page={messages:RivalMessage[];more:boolean};
type View='loading'|'ready'|'retry'|'closed'|'reported'|'reporting';

export default function AccountCrewChat({crew,session,userId,back,checkChat,fromLobby}:Props){
  const [view,state]=useState<View>('loading');
  const [page,show]=useState<Page>();
  const [draft,edit]=useState('');
  const [notice,warn]=useState('');
  const [busy,working]=useState(false);
  const [target,choose]=useState<RivalMessage>();
  const flight=useRef<AbortController>();
  const pending=useRef<Outgoing>();
  const log=useRef<HTMLDivElement>(null);
  const follow=useRef(true);
  const anchored=useRef<number>();
  const previous=useRef<Page>();
  const refresh=useCallback(async(command?:Request)=>{
    if(flight.current || session.aborted || document.visibilityState!=='visible')return;
    const task=flight.current=new AbortController();
    const scope={userId,session,signal:task.signal};
    const current=()=>flight.current===task && !task.signal.aborted && !session.aborted &&
      document.visibilityState==='visible';
    working(true);
    warn('');
    try{
      if(command && 'check' in command){
        // Recheck membership, policy and an existing cursor. A cursor
        // read preserves the report receipts and the reader's position.
        await rivalCrewMessages(supabase,scope,crew,{before:command.check});
        return;
      }
      if(command && 'message' in command){
        state('reporting');
        show(undefined);
        previous.current=undefined;
        choose(undefined);
        edit('');
        const ok=await reportCrewMessage(supabase,scope,crew,command.message,command.reason);
        if(!ok)throw new Error();
        if(current())state('reported');
        return;
      }
      if(command && 'clientId' in command){
        pending.current=command;
        await rivalCrewMessages(supabase,scope,crew,command);
        if(!current())return;
        pending.current=undefined;
        edit('');
        follow.current=true;
      }
      const older=command && 'before' in command?command:undefined;
      const result=await rivalCrewMessages(supabase,scope,crew,older);
      if(!current())return;
      const old=previous.current;
      let next=result;
      if(older && old){
        if(old.messages[old.messages.length-1]?.id!==older.before)throw new Error();
        const el=log.current;
        if(el)anchored.current=el.scrollHeight-el.scrollTop;
        next={messages:[...old.messages,...result.messages],more:result.more};
      }
      const uncertain=pending.current;
      if(uncertain){
        const found=next.messages.find(m=>m.sender_id===userId && m.client_id===uncertain.clientId);
        if(found){
          if(found.text!==uncertain.text)throw new Error();
          pending.current=undefined;
          edit('');
        }
      }
      previous.current=next;
      show(next);
      state('ready');
    }catch(error){
      if(!current())return;
      if(error instanceof RivalMessageLimit && command && 'clientId' in command){
        pending.current=undefined;
        warn(error.message);
        return;
      }
      previous.current=undefined;
      show(undefined);
      choose(undefined);
      if(command && 'message' in command){
        state('closed');
        warn('Meldung und Sperre nicht bestätigt. Prüfe deine Kontakte.');
      }else if(error instanceof RivalMessagesUnavailable || error instanceof RivalMessagesDenied){
        state('closed');
        warn('Crew-Chat nicht verfügbar. Prüfe die aktuelle Mitgliedschaft und die Chat-Freigabe.');
        edit('');
        pending.current=undefined;
      }else{
        state('retry');
        warn(pending.current?'Versand nicht bestätigt. Aktualisiere zuerst den Verlauf.':'Chat konnte nicht geladen werden.');
      }
    }finally{
      if(flight.current===task){flight.current=undefined;working(false);}
    }
  },[crew,session,userId]);

  // The parent clears the roster and unmounts this screen on pagehide,
  // backgrounding and session retirement. No drafts in navigation or storage.
  useLayoutEffect(()=>{
    void refresh();
    return ()=>{
      flight.current?.abort();
      flight.current=undefined;
      previous.current=undefined;
      pending.current=undefined;
    };
  },[refresh]);
  const checkAccess=useCallback(()=>{
    // Never replay a send or report. A lost acknowledgement is reconciled
    // against the latest page using the existing client ID.
    if(busy)return;
    if(view==='retry'){void refresh();return;}
    if(view!=='ready' || !page)return;
    const cursor=target?.id ?? page.messages[page.messages.length-1]?.id;
    const reading=target || !follow.current || page.messages.length>30;
    void refresh(reading && cursor ? {check:cursor} : undefined);
  },[refresh,view,busy,target,page]);
  useImperativeHandle(checkChat,()=>checkAccess,[checkAccess]);
  useLayoutEffect(()=>{
    if(view!=='ready' || busy || !page)return;
    const timer=window.setTimeout(checkAccess,15000);
    return ()=>clearTimeout(timer);
  },[checkAccess,view,busy,page]);
  useLayoutEffect(()=>{
    const el=log.current;
    if(!el || !page)return;
    if(anchored.current!==undefined){
      el.scrollTop=el.scrollHeight-anchored.current;
      anchored.current=undefined;
    }else if(follow.current)el.scrollTop=el.scrollHeight;
  },[page,target]);

  if(session.aborted || crew.role==='invited')return null;
  const text=draft.trim();
  const allowed=validRivalText(text);
  const uncertain=pending.current;
  const author=target && crew.members.find(m=>m.id===target.sender_id && m.state!=='invited');
  const count=crew.members.filter(member=>member.state!=='invited').length;
  return <Screen title={fromLobby?crew.title:'Crew-Chat'} team scene="chat" className="account-chat account-crew-chat"
    previous={fromLobby} back={fromLobby?'/rivals?tab=crew&open=inbox':'/rivals'}
    caption={<><LockKeyhole size={15} aria-hidden/>{count} in der Crew</>}>
    <div className="soc-tools crew-chat-tools">
      <button className="aero-button" onClick={back}><UsersRound size={16} aria-hidden/>{fromLobby?'Zur Lobby':'Alle Crews'}</button>
      {!target && (view==='ready'||view==='retry')&&<button className="aero-button" aria-label="Aktualisieren"
        disabled={busy} onClick={()=>void refresh()}><RefreshCw size={16} aria-hidden/><span>Aktualisieren</span></button>}
    </div>
    {view==='reported'?<section className="aero-glass soc-locked"><Flag size={30} aria-hidden/>
      <p role="status">Nachricht gemeldet. Der Kontakt ist gesperrt.</p></section>:
      view==='reporting'?<p role="status">Meldung wird übermittelt …</p>:
      view==='loading'?<p role="status">Crew-Chat wird geladen …</p>:
      view==='closed'||view==='retry'?<p role="alert">{notice}</p>:
      target&&author?<AccountReport group={{name:author.name,at:target.sent_at}} busy={busy} text={target.text} cancel={()=>{choose(undefined);void refresh()}}
        submit={reason=>void refresh({message:target,reason})}/>:
      page&&<section className="aero-glass soc-conversation">
        <div ref={log} className="soc-log" role="log" aria-label="Nachrichten" onScroll={e=>{
          const el=e.currentTarget;
          follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<24;
        }}>
          <div className="soc-window">
            {page.more&&!uncertain&&<button className="aero-button" disabled={busy}
              onClick={()=>void refresh({before:page.messages[page.messages.length-1].id})}>Ältere Nachrichten</button>}
            <ChatLog crew={crew} userId={userId} messages={page.messages} report={busy||uncertain?undefined:choose}/>
          </div>
        </div>
        <small className="crew-chat-info">Neue Mitglieder sehen frühere Beiträge. Beim Austritt werden deine Beiträge gelöscht.</small>
        {notice&&<p role="status">{notice}</p>}
        {uncertain?<div className="ar-retry">
          <p role="status">{busy?'Versand läuft …':'Noch keine Bestätigung in den letzten Beiträgen.'}</p>
          {!busy&&<button className="aero-button" onClick={()=>void refresh(uncertain)}>Erneut senden</button>}
        </div>:<form className="soc-tools soc-compact" onSubmit={event=>{
          event.preventDefault();
          if(!allowed||busy||flight.current||pending.current)return;
          void refresh({clientId:crypto.randomUUID(),text});
        }}>
          <input maxLength={2000} aria-label="Nachricht" placeholder="Nachricht schreiben …"
            autoComplete="off" value={draft}
            onChange={e=>edit([...e.target.value].slice(0,1000).join(''))}/>
          <button type="submit" className="aero-cta" disabled={busy||!allowed} aria-label="Senden"><Send size={20}/></button>
        </form>}
      </section>}
  </Screen>;
}
