import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { rivalContacts, type RivalContact } from '../db/rivalContacts';
import { subscribeContactRefresh } from '../lib/contactRefresh';
import { isSprintDistance, type SprintDistance } from '../lib/sprintDistance';

export type DuelRematch = Readonly<{
  userId:string; session:AbortSignal; peer:RivalContact; distance:SprintDistance;
  // Attached on tap for the private planner only. Never part of the invitation.
  ownDuelTime?:string;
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
    let checked=false;
    const hide=()=>{
      request?.abort();
      request=undefined;
      checked=false;
      setDraft(undefined);
    };
    const refresh=()=>{
      if (session.aborted || request || checked) return;
      const task=request=new AbortController();
      void rivalContacts(client,{userId,session,signal:task.signal}).then(contacts=>{
        if (request!==task || session.aborted || !observer.available()) return;
        checked=true;
        const peer=contacts.find(row=>row.id===peerId);
        if (peer?.state==='accepted' && peer.version) setDraft({userId,session,peer,distance});
      }).catch(()=>{ /* Optional. A failed contact lookup must not hide a finish. */ })
        .finally(()=>{ if (request===task) request=undefined; });
    };
    // The result and the planner must agree on when this login is usable.
    const observer=subscribeContactRefresh(refresh,hide,window,document);
    session.addEventListener('abort',hide);
    observer.refresh();
    return ()=>{
      observer.dispose();
      request?.abort();
      request=undefined;
      session.removeEventListener('abort',hide);
    };
  },[client,userId,session,peerId,distance]);
  return draft && draft.userId===userId && draft.session===session && !session.aborted &&
    draft.peer.id===peerId && draft.distance===distance ? draft : undefined;
}
