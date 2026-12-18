import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { recheckSprintContract } from '../lib/legacySprint60';
import { supabase } from '../lib/supabaseClient';

// Keep the pending read tied to one location, session and visible page.
// Only pre-race screens may enable the check. Never auto-start a race.
export function useSprintCheck(enabled:boolean, session:AbortSignal|undefined, activate:(ok:boolean)=>void) {
  const [phase,setPhase]=useState<'initial'|'checking'|'offline'|'unconfirmed'>('initial');
  const retry=useRef<()=>void>();
  const {key}=useLocation();
  useEffect(()=>{
    if(!enabled)return;
    const url=window.location.href;
    setPhase('initial');
    let active=true,away=false;
    let request:AbortController|undefined;
    const current=()=>active&&!away&&!session?.aborted&&document.visibilityState==='visible'&&window.location.href===url;
    const cancel=()=>{
      request?.abort();
      request=undefined;
    };
    const offline=()=>{
      cancel();
      setPhase('offline');
    };
    const check=()=>{
      if(request||!current())return;
      if(!navigator.onLine)return offline();
      const task=request=new AbortController();
      setPhase('checking');
      void recheckSprintContract(supabase,task.signal,current).then(ok=>{
        if(request!==task)return;
        request=undefined;
        if(!current())return;
        if(ok)activate(true);
        else setPhase('unconfirmed');
      });
    };
    const hide=()=>{
      cancel();
      setPhase(navigator.onLine?'initial':'offline');
    };
    // Online and visibility can precede pageshow on a cached page.
    // Resume only after an actual leave, never on the initial pageshow.
    const leave=()=>{away=true;hide();};
    const restore=()=>{
      if(!away)return;
      away=false;
      check();
    };
    const visibility=()=>{
      if(document.visibilityState==='visible')check();
      else hide();
    };
    if(!navigator.onLine)offline();
    retry.current=check;
    session?.addEventListener('abort',hide);
    window.addEventListener('online',check);
    window.addEventListener('offline',offline);
    window.addEventListener('pagehide',leave);
    window.addEventListener('pageshow',restore);
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      active=false;
      retry.current=undefined;
      cancel();
      session?.removeEventListener('abort',hide);
      window.removeEventListener('online',check);
      window.removeEventListener('offline',offline);
      window.removeEventListener('pagehide',leave);
      window.removeEventListener('pageshow',restore);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[enabled,session,key,activate]);
  return {phase,check:()=>retry.current?.()};
}
