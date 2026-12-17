import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { rivalContacts, type RivalContact } from '../db/rivalContacts';
import { isSprintDistance, type SprintDistance } from '../lib/sprintDistance';

export type DuelRematch = Readonly<{
  userId:string; session:AbortSignal; peer:RivalContact; distance:SprintDistance;
}>;

// The result supplies the participant ID, never a display-name lookup.
// Resolving an accepted contact is read-only. A missing RPC, a revocation
// or an interrupted refresh simply leaves the normal return to the map.
export function useDuelRematch(client:SupabaseClient,userId:string,session:AbortSignal|undefined,
  peerId:string|undefined,distance:number) {
  const [draft,setDraft]=useState<DuelRematch>();
  useEffect(()=>{
    setDraft(undefined);
    if (!session || session.aborted || !peerId || peerId===userId || !isSprintDistance(distance)) return;
    let request:AbortController|undefined;
    // A cached page can receive online before pageshow, even while visible.
    let away=false, checked=false;
    const active=()=>!away && document.visibilityState==='visible' && navigator.onLine!==false;
    const hide=()=>{
      request?.abort();
      request=undefined;
      checked=false;
      setDraft(undefined);
    };
    const refresh=()=>{
      if (!active()) return hide();
      if (session.aborted || request || checked) return;
      const task=request=new AbortController();
      void rivalContacts(client,{userId,session,signal:task.signal}).then(contacts=>{
        if (request!==task || session.aborted || !active()) return;
        checked=true;
        const peer=contacts.find(row=>row.id===peerId);
        if (peer?.state==='accepted' && peer.version) setDraft({userId,session,peer,distance});
      }).catch(()=>{ /* Optional. A failed contact lookup must not hide a finish. */ })
        .finally(()=>{ if (request===task) request=undefined; });
    };
    const leave=()=>{ away=true; hide(); };
    const restore=()=>{ away=false; refresh(); };
    session.addEventListener('abort',hide);
    window.addEventListener('pagehide',leave);
    window.addEventListener('pageshow',restore);
    window.addEventListener('offline',hide);
    window.addEventListener('online',refresh);
    document.addEventListener('visibilitychange',refresh);
    refresh();
    return ()=>{
      request?.abort();
      request=undefined;
      session.removeEventListener('abort',hide);
      window.removeEventListener('pagehide',leave);
      window.removeEventListener('pageshow',restore);
      window.removeEventListener('offline',hide);
      window.removeEventListener('online',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[client,userId,session,peerId,distance]);
  return draft && draft.userId===userId && draft.session===session && !session.aborted &&
    draft.peer.id===peerId && draft.distance===distance ? draft : undefined;
}
