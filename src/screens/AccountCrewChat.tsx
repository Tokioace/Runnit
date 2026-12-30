import { useCallback, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { Flag, LockKeyhole, Send, UsersRound } from 'lucide-react';
import { rivalCrewMessages, reportCrewMessage, RivalMessageLimit, RivalMessagesDenied,
  RivalMessagesUnavailable, validRivalText, type RivalMessage } from '../db/rivalCrewMessages';
import type { RivalCrew } from '../db/rivalCrews';
import type { RivalReportReason } from '../db/rivalReporting';
import { supabase } from '../lib/supabaseClient';
import { Screen } from '../street/social/RankingUI';
import { playBubbleSound } from '../street/motion/bubbleSound';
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
  const automatic=useRef<AbortController>();
  const needsProof=useRef(false);
  const newest=useRef<number>();
  const pending=useRef<Outgoing>();
  const log=useRef<HTMLDivElement>(null);
  const follow=useRef(true);
  const anchored=useRef<number>();
  const previous=useRef<Page>();
  const interruptRead=useCallback(()=>{
    if(!flight.current || flight.current!==automatic.current)return;
    flight.current.abort();
    flight.current=automatic.current=undefined;
    // A latest-page read retires report evidence before the response arrives.
    needsProof.current=true;
  },[]);
  const refresh=useCallback(async(command?:Request,background=false)=>{
    if(!background)interruptRead();
    if(flight.current || session.aborted || document.visibilityState!=='visible')return;
    const task=flight.current=new AbortController();
    const scope={userId,session,signal:task.signal};
    const current=()=>flight.current===task && !task.signal.aborted && !session.aborted &&
      document.visibilityState==='visible';
    if(background)automatic.current=task;
    else {
      working(true);
      warn('');
    }
    try{
      if(command && 'check' in command){
        // Recheck membership, policy and an existing cursor. A cursor
        // read preserves the report receipts and the reader's position.
        await rivalCrewMessages(supabase,scope,crew,{before:command.check});
        return;
      }
      if(command && 'message' in command){
        const rows=previous.current?.messages;
        state('reporting');
        show(undefined);
        previous.current=undefined;
        choose(undefined);
        edit('');
        let message=command.message;
        if(needsProof.current){
          // Use a real adjacent cursor. IDs can have gaps after a member leaves.
          const index=rows?.indexOf(message)??-1;
          if(!rows || index<0)throw new Error();
          const read=await rivalCrewMessages(supabase,scope,crew,index?{before:rows[index-1].id}:undefined);
          if(!current())return;
          const confirmed=read.messages.find(row=>row.id===message.id);
          if(!confirmed || confirmed.sender_id!==message.sender_id || confirmed.client_id!==message.client_id ||
             confirmed.text!==message.text || confirmed.sent_at!==message.sent_at)throw new Error();
          message=confirmed;
        }
        const ok=await reportCrewMessage(supabase,scope,crew,message,command.reason);
        if(!ok)throw new Error();
        if(current())state('reported');
        return;
      }
      if(command && 'clientId' in command){
        pending.current=command;
        follow.current=true;
        const sent=await rivalCrewMessages(supabase,scope,crew,command);
        if(!current())return;
        // Replace the clock with the verified acknowledgement in the same
        // render. The following page read can take another network round trip.
        const confirmed=sent.messages[0],old=previous.current;
        if(old && !old.messages.some(row=>row.id===confirmed.id)){
          const messages=[confirmed,...old.messages].sort((a,b)=>b.id-a.id);
          previous.current={messages,more:old.more};
          show(previous.current);
        }
        pending.current=undefined;
        // The send has completed. Only the reconciliation read is left,
        // so another explicit action can interrupt it like any other poll.
        automatic.current=task;
        working(false);
      }
      const older=command && 'before' in command?command:undefined;
      const result=await rivalCrewMessages(supabase,scope,crew,older);
      if(!current())return;
      const old=previous.current;
      if(automatic.current===task && old && !follow.current){
        // The reader moved up during this latest-page request.
        needsProof.current=true;
        return;
      }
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
        }
      }
      if(!older){
        needsProof.current=false;
        const baseline=newest.current;
        newest.current=Math.max(baseline??0,next.messages[0]?.id??0);
        if(baseline!==undefined && next.messages.some(row=>row.sender_id!==userId && row.id>baseline))
          playBubbleSound('incoming',session);
      }
      if(!old)warn('');
      previous.current=next;
      show(next);
      state('ready');
    }catch(error){
      if(!current())return;
      if(error instanceof RivalMessageLimit && command && 'clientId' in command){
        pending.current=undefined;
        edit(current=>current||command.text);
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
        warn(pending.current?'Versand nicht bestätigt. Der Verlauf wird automatisch geprüft.':
          'Chat konnte nicht geladen werden. Die Verbindung wird erneut geprüft.');
      }
    }finally{
      if(automatic.current===task)automatic.current=undefined;
      if(flight.current===task){flight.current=undefined;if(!background)working(false);}
    }
  },[crew,session,userId,interruptRead]);

  // The parent clears the roster and unmounts this screen on pagehide,
  // backgrounding and session retirement. No drafts in navigation or storage.
  useLayoutEffect(()=>{
    void refresh();
    return ()=>{
      flight.current?.abort();
      flight.current=undefined;
      automatic.current=undefined;
      newest.current=undefined;
      needsProof.current=false;
      previous.current=undefined;
      pending.current=undefined;
    };
  },[refresh]);
  const checkAccess=useCallback(()=>{
    // Never replay a send or report. A lost acknowledgement is reconciled
    // against the latest page using the existing client ID.
    if(busy)return;
    if(view==='retry'){
      if(navigator.onLine!==false)void refresh(undefined,true);
      return;
    }
    if(view!=='ready' || !page)return;
    const cursor=target?.id ?? page.messages[page.messages.length-1]?.id;
    const reading=target || !follow.current;
    void refresh(reading && cursor ? {check:cursor} : undefined,true);
  },[refresh,view,busy,target,page]);
  useImperativeHandle(checkChat,()=>checkAccess,[checkAccess]);
  useLayoutEffect(()=>{
    if((view!=='ready' && view!=='retry') || busy)return;
    const timer=window.setInterval(checkAccess,5000);
    return ()=>window.clearInterval(timer);
  },[checkAccess,view,busy]);
  const uncertain=pending.current;
  useLayoutEffect(()=>{
    const el=log.current;
    if(!el || !page)return;
    if(anchored.current!==undefined){
      el.scrollTop=el.scrollHeight-anchored.current;
      anchored.current=undefined;
    }else if(follow.current)el.scrollTop=el.scrollHeight;
  },[page,target,uncertain]);

  if(session.aborted || crew.role==='invited')return null;
  const text=draft.trim();
  const allowed=validRivalText(text);
  const author=target && crew.members.find(m=>m.id===target.sender_id && m.state!=='invited');
  const count=crew.members.filter(member=>member.state!=='invited').length;
  return <Screen title={fromLobby?crew.title:'Crew-Chat'} team scene="chat" className="account-chat account-crew-chat"
    previous={fromLobby} back={fromLobby?'/rivals?tab=crew&open=inbox':'/rivals'}
    caption={<><LockKeyhole size={15} aria-hidden/>{count} in der Crew</>}>
    <div className="soc-tools crew-chat-tools">
      <button className="aero-button" onClick={back}><UsersRound size={16} aria-hidden/>{fromLobby?'Zur Lobby':'Alle Crews'}</button>
    </div>
    {view==='reported'?<section className="aero-glass soc-locked"><Flag size={30} aria-hidden/>
      <p role="status">Nachricht gemeldet. Der Kontakt ist gesperrt.</p></section>:
      view==='reporting'?<p role="status">Meldung wird übermittelt …</p>:
      view==='loading'?<p role="status">Crew-Chat wird geladen …</p>:
      view==='closed'||view==='retry'?<p role="alert">{notice}</p>:
      target&&author?<AccountReport group={{name:author.name,at:target.sent_at}} busy={busy} text={target.text} cancel={()=>{choose(undefined);void refresh()}}
        submit={reason=>void refresh({message:target,reason})}/>:
      page&&<section className="aero-glass soc-conversation">
        <div ref={log} className="soc-log" role="log" tabIndex={0} aria-keyshortcuts="ArrowLeft" aria-label="Nachrichten" onScroll={e=>{
          const el=e.currentTarget;
          follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<24;
        }}>
          <div className="soc-window">
            {page.more&&!uncertain&&<button className="aero-button" disabled={busy}
              onClick={()=>void refresh({before:page.messages[page.messages.length-1].id})}>Ältere Nachrichten</button>}
            <ChatLog crew={crew} userId={userId} session={session} pending={busy?pending.current:undefined} messages={page.messages}
              report={busy||uncertain?undefined:message=>{
                if(session.aborted || !previous.current?.messages.includes(message))return;
                interruptRead();
                if(!flight.current)choose(message);
              }}/>
          </div>
        </div>
        <small className="crew-chat-info">Neue Mitglieder sehen frühere Beiträge. Beim Austritt werden deine Beiträge gelöscht.</small>
        {notice&&<p role="status">{notice}</p>}
        {uncertain&&!busy&&<div className="ar-retry">
          <p role="status">Noch keine Bestätigung in den letzten Beiträgen.</p>
          <button className="aero-button" onClick={()=>void refresh(uncertain)}>Erneut senden</button>
        </div>}
        <form className="soc-tools soc-compact" onSubmit={event=>{
          event.preventDefault();
          if(!allowed || busy || pending.current || session.aborted || document.visibilityState!=='visible')return;
          interruptRead();
          if(flight.current)return;
          edit('');
          void refresh({clientId:crypto.randomUUID(),text});
        }}>
          <input maxLength={2000} aria-label="Nachricht" placeholder="Nachricht schreiben …"
            autoComplete="off" value={draft}
            onChange={e=>edit([...e.target.value].slice(0,1000).join(''))}/>
          <button type="submit" className="aero-cta" disabled={busy||!!uncertain||!allowed} aria-label="Senden"><Send size={20}/></button>
        </form>
      </section>}
  </Screen>;
}
