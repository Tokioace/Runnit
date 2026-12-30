import type { RivalInbox } from '../db/rivalInbox.ts';
import type { RivalContact } from '../db/rivalContacts.ts';

// Route changes and temporary loss of visibility can remount the bubble.
// Compare the newest incoming server time within this login only. A read
// on another device can offset an arrival between polls. Retain neither
// a preview nor a peer, and never move the watermark back on reads.
const lastUnread=new WeakMap<AbortSignal,{count:number;latestUs?:number}>();
const dismissed=new WeakSet<AbortSignal>();
export function isChatDismissed(session:AbortSignal){
  return !session.aborted && dismissed.has(session);
}
export function dismissChat(session:AbortSignal) {
  if(session.aborted)return;
  dismissed.add(session);
  // Keep the last confirmed baseline. A slow first reply can contain old mail.
}
export function newChatPreview(session:AbortSignal,inbox?:RivalInbox,arrival?:()=>void) {
  if(!inbox || session.aborted)return false;
  const previous=lastUnread.get(session);
  if(previous===undefined)session.addEventListener('abort',()=>lastUnread.delete(session),{once:true});
  const latestUs=inbox.latestUs===undefined?previous?.latestUs:Math.max(previous?.latestUs??0,inbox.latestUs);
  lastUnread.set(session,{count:inbox.unread,latestUs});
  const incoming=!!previous && inbox.unread>0 && (previous.latestUs!==undefined && inbox.latestUs!==undefined
    ? inbox.latestUs>previous.latestUs : inbox.unread>previous.count);
  // The initial count is a baseline. Never ring for old unread mail on login.
  if(incoming){
    dismissed.delete(session);
    arrival?.();
  }
  return !!inbox.preview && (incoming || (!previous && inbox.unread>0));
}

// The lobby is a directory, not consent to load or acknowledge a thread.
// Counts are valid only for the current accepted contact relationship.
export function chatLobbyRows(contacts:readonly RivalContact[],inbox?:RivalInbox) {
  const threads=new Map(inbox?.threads.map(t=>[t.peer_id,t]));
  return contacts.filter(peer=>peer.state==='accepted' && peer.version).map(peer=>{
    const thread=threads.get(peer.id);
    return {peer,unread:thread && thread.version===peer.version ? thread.unread : 0};
  }).sort((a,b)=>Number(b.unread>0)-Number(a.unread>0));
}

// Crew notifications have their own watermark. An old private preview must
// never surface alongside the sound for a new group post.
const lastCrew=new WeakMap<AbortSignal,number>();
export function newCrewArrival(session:AbortSignal,latest:number|undefined) {
  if(session.aborted || latest===undefined)return false;
  const previous=lastCrew.get(session);
  lastCrew.set(session,Math.max(latest,previous??0));
  if(previous===undefined || latest<=previous)return false;
  dismissed.delete(session);
  return true;
}
