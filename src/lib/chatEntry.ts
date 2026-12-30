import type { RivalInbox } from '../db/rivalInbox.ts';
import type { RivalContact } from '../db/rivalContacts.ts';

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
