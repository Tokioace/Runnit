import type { RivalInbox } from '../db/rivalInbox.ts';
import type { RivalContact } from '../db/rivalContacts.ts';

// Route changes and temporary loss of visibility can remount the bubble.
// Compare counts within this login only. Never cache a preview or a peer.
const lastUnread=new WeakMap<AbortSignal,number>();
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
  lastUnread.set(session,inbox.unread);
  // The initial count is a baseline. Never ring for old unread mail on login.
  if(previous!==undefined && inbox.unread>previous){
    dismissed.delete(session);
    arrival?.();
  }
  return !!inbox.preview && inbox.unread>(previous??0);
}

// A URL alone (e.g. a shared or restored link) must never open or
// acknowledge a conversation. Keep only the user's tap in memory.
const taps = new WeakMap<AbortSignal, number>();
export function requestChat(session:AbortSignal) {
  if(!session.aborted)taps.set(session,performance.now());
}
export function takeChat(session:AbortSignal,contacts:readonly RivalContact[],inbox:RivalInbox) {
  const started=taps.get(session);
  taps.delete(session);
  if(session.aborted || started===undefined || performance.now()-started>15000)return;
  const unread=inbox.threads.filter(t=>t.unread>0);
  if(unread.length!==1)return;
  const thread=unread[0];
  return contacts.find(c=>c.id===thread.peer_id && c.version===thread.version && c.state==='accepted');
}
export function cancelChatEntry(session:AbortSignal){ taps.delete(session); }
