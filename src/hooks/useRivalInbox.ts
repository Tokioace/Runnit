import { useEffect, useState } from 'react';
import { rivalInbox, RivalInboxUnavailable, type RivalInbox } from '../db/rivalInbox.ts';
import { supabase } from '../lib/supabaseClient.ts';

type Snapshot={userId:string;session:AbortSignal;mode:'summary'|'list';data:RivalInbox};

// Home asks for totals only. No chat data or counters survive unmount,
// backgrounding or a change of login. Do not block the rest of Home if a
// beta server lacks the inbox contract.
export function useRivalInbox(userId:string|undefined,session:AbortSignal|undefined,
  mode:'summary'|'list',source:unknown) {
  const [snapshot,show]=useState<Snapshot>();
  useEffect(()=>{
    show(undefined);
    if(!source || !userId || !session || session.aborted)return;
    let task:AbortController|undefined;
    let timer:number|undefined;
    let hidden=false;
    let unavailable=false;
    const hide=()=>{
      hidden=true;
      task?.abort();
      task=undefined;
      clearTimeout(timer);
      show(undefined);
    };
    const refresh=async()=>{
      if(session.aborted || task || unavailable || hidden || document.visibilityState!=='visible')return;
      clearTimeout(timer);
      const controller=task=new AbortController();
      const current=()=>controller===task && !session.aborted && !hidden && document.visibilityState==='visible';
      try {
        const data=await rivalInbox(supabase,{userId,session,signal:controller.signal},mode);
        if(current())show({userId,session,mode,data});
      } catch(error) {
        if(current()){
          unavailable=error instanceof RivalInboxUnavailable;
          show(undefined);
        }
      } finally {
        if(task===controller){
          if(current() && !unavailable)timer=window.setTimeout(refresh,30000);
          task=undefined;
        }
      }
    };
    const resume=()=>{
      if(document.visibilityState!=='visible') return hide();
      if(!hidden)return;
      hidden=false;
      void refresh();
    };
    session.addEventListener('abort',hide);
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('pagehide',hide);
    window.addEventListener('pageshow',resume);
    window.addEventListener('online',refresh);
    if(document.visibilityState==='visible')void refresh();
    else hidden=true;
    return ()=>{
      task?.abort();
      task=undefined;
      clearTimeout(timer);
      session.removeEventListener('abort',hide);
      document.removeEventListener('visibilitychange',resume);
      window.removeEventListener('pagehide',hide);
      window.removeEventListener('pageshow',resume);
      window.removeEventListener('online',refresh);
    };
  },[userId,session,mode,source]);
  if(snapshot && source && snapshot.userId===userId && snapshot.session===session && !session.aborted &&
     snapshot.mode===mode)return snapshot.data;
}
