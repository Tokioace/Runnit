import {useEffect,useRef,useState, type RefObject} from 'react';
import {chatReceipts,crewInbox,ReceiptServiceUnavailable,type ChatTarget,type CrewCount,type Receipt} from '../db/chatReceipts.ts';
import type {RivalMessage} from '../db/rivalMessages.ts';
import {supabase} from '../lib/supabaseClient.ts';
import {subscribeContactRefresh} from '../lib/contactRefresh.ts';
import {watchChatText} from '../lib/chatVisibility.ts';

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
        if(task!==current)return;
        // An unavailable endpoint stops polling. Retire the last badge too.
        missing=!counts;
        show(counts && observer.available() && !session.aborted?{session,counts}:undefined);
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
    const pending=new Set<number>();
    const retried=new Set<number>();
    let sending=false;
    const active=()=>!controller.signal.aborted && !session.aborted &&
      document.visibilityState==='visible' && navigator.onLine!==false;
    const sync=async()=>{
      if(sending || !active())return;
      sending=true;
      const reading=new Set(pending);
      pending.clear();
      try{
        const states=await chatReceipts(supabase,scope,thread,messages,reading);
        if(!active())return;
        if(!states){controller.abort();return;}
        show({session,target,states});
        for(const id of reading)acknowledged.add(id);
      }catch(error){
        // While reading older Crew posts the access check keeps this same
        // page mounted. Allow one retry after another full visible interval.
        if(active() && error instanceof ReceiptServiceUnavailable){
          for(const id of reading){
            if(retried.has(id))continue;
            retried.add(id);
            observed.delete(id);
          }
          schedule();
        }
      }finally{
        sending=false;
        if(pending.size && active())void sync();
      }
    };
    const schedule=watchChatText(list,incoming,session,controller,message=>!observed.has(message.id),ready=>{
      for(const {id} of ready){
        observed.add(id);
        pending.add(id);
      }
      void sync();
    });
    void sync();
    return ()=>controller.abort();
  },[userId,session,peer,crew,messages,root]);
  if(session && snapshot?.session===session && snapshot.target===target && !session.aborted)return snapshot.states;
}
