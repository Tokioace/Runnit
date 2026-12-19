import { recheckSprintContract } from './legacySprint60.ts';

export type SprintPhase = 'initial'|'checking'|'offline'|'unconfirmed';

// A host draft and the map beneath it share a URL. Check the draft itself
// before issuing the read and before applying the server's reply.
export function bindSprintCheck(
  client:Parameters<typeof recheckSprintContract>[0], session:AbortSignal|undefined,
  phase:(next:SprintPhase)=>void, activate:(ok:boolean)=>void, draftReady?:()=>boolean,
) {
  const url=window.location.href;
  let active=true,away=false;
  let request:AbortController|undefined;
  const current=()=>active&&!away&&!session?.aborted&&document.visibilityState==='visible'&&
    window.location.href===url && (!draftReady || draftReady());
  const cancel=()=>{
    request?.abort();
    request=undefined;
  };
  const offline=()=>{
    cancel();
    phase('offline');
  };
  const check=async()=>{
    if(request||!current())return;
    if(!navigator.onLine)return offline();
    const task=request=new AbortController();
    phase('checking');
    const ok=await recheckSprintContract(client,task.signal,current);
    if(request!==task)return;
    request=undefined;
    if(!current()){phase('initial');return;}
    if(ok)activate(true);
    else phase('unconfirmed');
  };
  const reset=()=>phase(navigator.onLine?'initial':'offline');
  // Never replace a draft's check button with a publishing action merely
  // because the phone returned to the foreground or reconnected.
  const resume=()=>{
    if(request || away || session?.aborted)return;
    if(draftReady)reset();
    else void check();
  };
  const hide=()=>{cancel();reset();};
  const leave=()=>{away=true;hide();};
  const restore=()=>{
    if(!away)return;
    away=false;
    resume();
  };
  const visibility=()=>{
    if(document.visibilityState==='visible')resume();
    else hide();
  };
  reset();
  session?.addEventListener('abort',hide);
  window.addEventListener('online',resume);
  window.addEventListener('offline',offline);
  window.addEventListener('pagehide',leave);
  window.addEventListener('pageshow',restore);
  document.addEventListener('visibilitychange',visibility);
  return {check,dispose(){
    active=false;
    cancel();
    session?.removeEventListener('abort',hide);
    window.removeEventListener('online',resume);
    window.removeEventListener('offline',offline);
    window.removeEventListener('pagehide',leave);
    window.removeEventListener('pageshow',restore);
    document.removeEventListener('visibilitychange',visibility);
  }};
}
