import { useEffect, useState } from 'react';
import { preferenceKey, readPref } from '../street/motion/settings';
import { rivalInbox, RivalInboxDenied, RivalInboxUnavailable, type RivalInbox } from '../db/rivalInbox.ts';
import { subscribeVisibleRefresh } from '../lib/visibleRefresh.ts';
import { supabase } from '../lib/supabaseClient.ts';

type Snapshot={lobby:boolean;source:unknown;userId:string;session:AbortSignal;mode:'summary'|'list';data:RivalInbox};

// Home defaults to totals only. Clear the displayed snapshot on unmount,
// backgrounding or a change of login. Do not block Home on older servers.
export function useRivalInbox(userId:string|undefined,session:AbortSignal|undefined,
  mode:'summary'|'list',source:unknown,lobby=false) {
  const [snapshot,show]=useState<Snapshot>();
  useEffect(()=>{
    if(!lobby || !source)show(undefined);
    if(!source || !userId || !session || session.aborted)return;
    let task:AbortController|undefined;
    let timer:number|undefined;
    let retired=true;
    let unavailable=false;
    let previewDenied=false;
    const previews=()=>mode==='summary' && !previewDenied && readPref(userId,'chatPreview')==='on';
    const hide=()=>{
      retired=true;
      task?.abort();
      task=undefined;
      clearTimeout(timer);
      show(undefined);
    };
    const available=()=>!session.aborted && stop.canPoll() && navigator.onLine!==false;
    const refresh=async()=>{
      if(task || unavailable)return;
      // The WebView can report a lost connection before dispatching offline.
      // Retire the poll so the next online event can restart it.
      if(!available()){hide();return;}
      retired=false;
      clearTimeout(timer);
      const controller=task=new AbortController();
      const current=()=>controller===task && available();
      try {
        const scope={userId,session,signal:controller.signal};
        const request=previews()?'preview':mode;
        let data:RivalInbox;
        try {
          data=await rivalInbox(supabase,scope,request,mode==='summary');
        } catch(error) {
          // Existing servers can refuse this optional projection.
          if(request!=='preview' || !(error instanceof RivalInboxDenied) || !current()) throw error;
          previewDenied=true;
          data=await rivalInbox(supabase,scope,'summary');
        }
        if(data.preview && !previews())data={...data,preview:undefined};
        if(current())show({userId,session,mode,source,data,lobby});
      } catch(error) {
        if(current()){
          unavailable=error instanceof RivalInboxUnavailable;
          show(undefined);
        }
      } finally {
        if(task===controller){
          task=undefined;
          if(!available())hide();
          else if(!unavailable)timer=window.setTimeout(refresh,lobby?10000:30000);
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
    // The Settings menu also shows the bubble. Local writes do not fire
    // a storage event in the same window, so check the committed toggle too.
    let enabled=previews();
    const preference=(event:Event)=>{
      if('key' in event && event.key!==null && event.key!==preferenceKey(userId,'chatPreview'))return;
      const next=previews();
      if(next===enabled)return;
      enabled=next;
      hide();
      void refresh();
    };
    session.addEventListener('abort',hide);
    if(mode==='summary'){
      window.addEventListener('storage',preference);
      window.addEventListener('change',preference);
    }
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
      window.removeEventListener('storage',preference);
      window.removeEventListener('change',preference);
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pagehide',hide);
      window.removeEventListener('offline',hide);
    };
  },[userId,session,mode,source,lobby]);
  if(snapshot && source && snapshot.lobby===lobby && (snapshot.source===source || lobby) && snapshot.userId===userId && snapshot.session===session && !session.aborted &&
     snapshot.mode===mode)return snapshot.data;
}
