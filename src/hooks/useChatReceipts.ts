import {useEffect,useRef,useState, type RefObject} from 'react';
import {chatReceipts,crewInbox,type ChatTarget,type CrewCount,type Receipt} from '../db/chatReceipts.ts';
import type {RivalMessage} from '../db/rivalMessages.ts';
import {supabase} from '../lib/supabaseClient.ts';
import {subscribeContactRefresh} from '../lib/contactRefresh.ts';
import {visibleChatText} from '../lib/chatVisibility.ts';

export function useCrewInbox(userId:string,session?:AbortSignal){
  const [snapshot,show]=useState<{session:AbortSignal;counts:Map<string,CrewCount>}>();
  useEffect(()=>{
    if(!session || session.aborted)return;
    let task:AbortController|undefined;
    let timer:number|undefined;
    const hide=()=>{
      task?.abort();
      task=undefined;
      clearTimeout(timer);
      show(undefined);
    };
    const observer=subscribeContactRefresh(()=>{
      if(task || session.aborted)return;
      clearTimeout(timer);
      const current=task=new AbortController();
      let missing=false;
      void crewInbox(supabase,{userId,session,signal:current.signal}).then(counts=>{
        if(!counts){missing=true;return;}
        if(task===current && observer.available() && !session.aborted)show({session,counts});
      }).catch(()=>{if(task===current)show(undefined);}).finally(()=>{
        if(task!==current)return;
        task=undefined;
        if(!missing && observer.available())timer=window.setTimeout(observer.refresh,12000);
      });
    },hide,window,document);
    session.addEventListener('abort',hide);
    observer.refresh();
    return ()=>{
      session.removeEventListener('abort',hide);
      observer.dispose();
      hide();
    };
  },[userId,session]);
  if(session && !session.aborted && snapshot?.session===session)return snapshot.counts;
}

type Snapshot={session:AbortSignal;target:object;states:Map<number,Receipt>};
export function useChatReceipts(userId:string,session:AbortSignal|undefined,thread:ChatTarget,
    messages:readonly RivalMessage[],root:RefObject<HTMLDivElement>){
  const [snapshot,show]=useState<Snapshot>();
  const {peer,crew}=thread;
  const target=peer??crew;
  // The transport decodes fresh objects on every poll. Keep confirmed IDs
  // only for this exact login, relationship and currently rendered page.
  const seen=useRef<{session:AbortSignal;target:object;ids:Set<number>}>();
  useEffect(()=>{
    const list=root.current;
    if(!session || session.aborted || !list || !messages.length)return;
    const controller=new AbortController();
    const scope={userId,session,signal:controller.signal};
    const incoming=messages.filter(m=>m.sender_id!==userId);
    const previous=seen.current;
    const acknowledged=new Set(previous?.session===session && previous.target===target?
      incoming.filter(m=>previous.ids.has(m.id)).map(m=>m.id):[]);
    seen.current={session,target,ids:acknowledged};
    const observed=new Set(acknowledged);
    const texts=Array.from(list.querySelectorAll<HTMLElement>('.soc-post:not(.own) .chat-body')).reverse();
    let frame=0,stopped=false,sending=false;
    const since=new Map<number,number>();
    const pending=new Set<number>();
    const active=()=>!stopped && !session.aborted && document.visibilityState==='visible' && navigator.onLine!==false;
    const sync=async()=>{
      if(sending || !active())return;
      sending=true;
      const reading=new Set(pending);
      pending.clear();
      try{
        const states=await chatReceipts(supabase,scope,thread,messages,reading);
        if(!active())return;
        if(!states){stop();return;}
        show({session,target,states});
        for(const id of reading)acknowledged.add(id);
      }catch{
        // Optional capability. A network error neither upgrades nor discards
        // a previously confirmed status. The next fresh page will retry.
      }finally{
        sending=false;
        if(pending.size && active())void sync();
      }
    };
    // Match the exact authenticated posts to their elements. Observe while
    // counting dwell time so an overlay or a short scroll restarts the delay.
    const check=()=>{
      frame=0;
      if(!active() || !document.hasFocus() || texts.length!==incoming.length){since.clear();return;}
      const now=performance.now();
      for(let i=0;i<incoming.length;i++){
        const m=incoming[i],el=texts[i];
        if(observed.has(m.id) || !el.isConnected || !list.contains(el))continue;
        if(!visibleChatText(el)){
          since.delete(m.id);
          continue;
        }
        const start=since.get(m.id)??now;
        if(now-start>=1200){
          since.delete(m.id);
          observed.add(m.id);
          pending.add(m.id);
        }else since.set(m.id,start);
      }
      if(pending.size)void sync();
      if(since.size)frame=requestAnimationFrame(check);
    };
    function schedule(){
      if(!frame && active())frame=requestAnimationFrame(check);
    }
    function blur(){since.clear();}
    function visibility(){
      if(document.hidden)blur();
      else schedule();
    }
    function stop(){
      stopped=true;
      controller.abort();
      cancelAnimationFrame(frame);
      pending.clear();
    }
    window.addEventListener('scroll',schedule,true);
    window.addEventListener('focus',schedule);
    window.addEventListener('blur',blur);
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('resize',schedule);
    window.addEventListener('offline',stop);
    window.addEventListener('pagehide',stop);
    session.addEventListener('abort',stop);
    void sync();
    schedule();
    return ()=>{
      stop();
      session.removeEventListener('abort',stop);
      window.removeEventListener('pagehide',stop);
      window.removeEventListener('offline',stop);
      window.removeEventListener('resize',schedule);
      window.removeEventListener('blur',blur);
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('focus',schedule);
      window.removeEventListener('scroll',schedule,true);
    };
  },[userId,session,peer,crew,messages,root]);
  if(session && snapshot?.session===session && snapshot.target===target && !session.aborted)return snapshot.states;
}
