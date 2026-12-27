import { navigationTicket } from './navigationTicket.ts';

// Keep the row identity out of the URL and the browser's persistent history.
// A navigation hint is valid only for this login and its most recent click.
type Hint={ticket:string;mode:string;id:string};
const hints=new WeakMap<AbortSignal,Hint>();

export function historySelection(session:AbortSignal,mode:string,id:string) {
  if(session.aborted || !id || (mode!=='ghost' && mode!=='duel'))return;
  const ticket=navigationTicket();
  if(!ticket){
    hints.delete(session);
    return {historyTicket:null};
  }
  hints.set(session,{ticket,mode,id});
  return {historyTicket:ticket};
}

export function selectedRun(session:AbortSignal,state:unknown){
  if(session.aborted || !state || typeof state!=='object' || !('historyTicket' in state))return;
  const hint=hints.get(session);
  if(hint && hint.ticket===state.historyTicket)return hint;
}

// Returning through the browser's back stack must not reopen a closed
// result. Retire only this ticket, never a newer selection in the same login.
export function closeHistorySelection(session:AbortSignal,state:unknown){
  if(selectedRun(session,state))hints.delete(session);
}

// Only the filter travels with the link. No return URL, course data or
// permission to read the selected version can come from navigation state.
export function courseHistoryReturn(state:unknown) {
  if (!state || typeof state!=='object' || !('trainingHistory' in state)) return;
  if (state.trainingHistory==='routes') return '/stats?routes=1';
  if (state.trainingHistory==='all') return '/stats';
}
