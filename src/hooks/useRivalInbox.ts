import { useEffect, useState } from 'react';
import { readPref } from '../street/motion/settings';
import { rivalInbox, RivalInboxDenied, RivalInboxUnavailable, type RivalInbox } from '../db/rivalInbox.ts';
import { subscribeVisibleRefresh } from '../lib/visibleRefresh.ts';
import { supabase } from '../lib/supabaseClient.ts';

type Snapshot={source:unknown;userId:string;session:AbortSignal;mode:'summary'|'list';data:RivalInbox};

// Home defaults to totals only. No preview or counters survive unmount,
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
    let retired=true;
    let unavailable=false;
    let previews=mode==='summary' && readPref(userId,'chatPreview')==='on';
    const hide=()=>{
      retired=true;
      task?.abort();
      task=undefined;
      clearTimeout(timer);
      show(undefined);
    };
    const available=()=>!session.aborted && stop.canPoll() && navigator.onLine!==false;
    const refresh=async()=>{
      if(task || unavailable || !available())return;
      retired=false;
      clearTimeout(timer);
      const controller=task=new AbortController();
      const current=()=>controller===task && available();
      try {
        const scope={userId,session,signal:controller.signal};
        let data:RivalInbox;
        try {
          data=await rivalInbox(supabase,scope,previews?'preview':mode);
        } catch(error) {
          // Existing servers can refuse this optional projection.
          if(!previews || !(error instanceof RivalInboxDenied) || !current()) throw error;
          previews=false;
          data=await rivalInbox(supabase,scope,'summary');
        }
        if(current())show({userId,session,mode,source,data});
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
    // A cached iOS view can still look visible while Auth is replacing
    // the login. Wait for its check before reading this account's counts.
    // Contacts already refresh on ordinary focus, so avoid a second poll.
    const stop=subscribeVisibleRefresh(()=>{
      if(retired)void refresh();
    },window,document,{pageRestore:true,onScenePause:hide});
    const visibility=()=>{if(document.visibilityState!=='visible')hide();};
    session.addEventListener('abort',hide);
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',hide);
    window.addEventListener('offline',hide);
    void refresh();
    return ()=>{
      stop();
      task?.abort();
      task=undefined;
      clearTimeout(timer);
      session.removeEventListener('abort',hide);
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pagehide',hide);
      window.removeEventListener('offline',hide);
    };
  },[userId,session,mode,source]);
  if(snapshot && source && snapshot.source===source && snapshot.userId===userId && snapshot.session===session && !session.aborted &&
     snapshot.mode===mode)return snapshot.data;
}
