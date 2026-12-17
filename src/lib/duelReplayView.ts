import type { DuelReplayAction, DuelReplayResult } from '../db/duelReplay.ts';
import type { Look } from '../street/motion/settings.ts';
import type { SprintGhost } from './sprintGhost.ts';

type Phase='idle'|'checking'|'available'|'sharing'|'waiting'|'ready'|'revoking'|'uncertain'|'closed'|'paused'|'unavailable'|'error';
export type ReplayView={phase:Phase; peer?:SprintGhost; canRevoke:boolean; canShareLook?:boolean; rivalLook?:Look};
type Call=(op:DuelReplayAction,signal:AbortSignal)=>Promise<DuelReplayResult>;
type Action='status'|'share'|'share_look'|'revoke'|'close';

// A request may commit even after closing the view or losing the reply.
// Keep only the duel ID and intent for this login, never a trace or token.
type Intent='shared'|'withdrawing'|'closed';
const intents=new WeakMap<AbortSignal,Map<string,Intent>>();

export function openDuelReplayView(session:AbortSignal,duelId:string,call:Call,show:(view:ReplayView)=>void) {
  const races=intents.get(session)??new Map<string,Intent>();
  intents.set(session,races);
  const intent=()=>races.get(duelId);
  let poll:ReturnType<typeof setTimeout>|undefined;
  let expiry:ReturnType<typeof setTimeout>|undefined;
  let pending:AbortController|undefined;
  let phase:Phase='idle',peer:SprintGhost|undefined;
  let supportsLook:boolean|undefined;
  let disposed=false,away=false;
  const visible=()=>!away&&document.visibilityState==='visible'&&navigator.onLine!==false;
  function present(next:Phase,trace?:SprintGhost,rivalLook?:Look){
    if(disposed)return;
    if(!trace)clearTimeout(expiry);
    phase=next;
    peer=trace;
    const canRevoke=next==='uncertain'||next==='waiting'||next==='ready'||
      ((next==='error'||next==='closed')&&intent()==='shared');
    show({phase,peer,canRevoke,...(phase==='available'&&supportsLook?{canShareLook:true}:{}),
      ...(peer&&rivalLook?{rivalLook}:{})});
  }
  function cancel(){
    clearTimeout(poll);
    pending?.abort();
    pending=undefined;
  }
  function close(){
    supportsLook=undefined;
    cancel();
    present('idle');
  }
  function pause(){
    if(phase==='idle'||phase==='closed')return;
    cancel();
    present('paused');
  }
  async function request(action:Exclude<Action,'close'>){
    if(disposed||session.aborted)return;
    // A tap can beat the offline or visibility event while the browser
    // already reports us away. Remember the withdrawal even if we cannot
    // send it. On return, check status and require an explicit retry.
    if(intent()==='closed')return present('closed');
    if(action==='revoke')races.set(duelId,'withdrawing');
    if(!visible())return pause();
    if(pending&&action!=='revoke')return;
    // A second controller can still display an old consent prompt.
    // Recheck the login-wide intent before either upload can replace it.
    const sharing=action==='share'||action==='share_look';
    if(sharing&&intent()==='withdrawing')return present('uncertain');
    if(sharing&&intent()==='shared')return present('error');
    cancel();
    const task=pending=new AbortController();
    const active=()=>pending===task&&!session.aborted&&!task.signal.aborted&&visible();
    if(action==='revoke'){
      present('revoking');
    }else if(sharing){
      races.set(duelId,'shared');
      present('sharing');
    }else if(phase!=='ready'&&phase!=='waiting')present('checking');
    try{
      // Stop displaying immediately. Let a requested withdrawal finish
      // even on pagehide, close or unmount. The login and RPC timeout
      // still bound it. Never replay a mutation on an ambiguous response.
      let result=await call(action,action==='revoke'?session:task.signal).catch(error=>{
        if(!sharing||!active())throw error;
        return call('status',task.signal);
      });
      if(!active())return;
      // A status read can say 'closed' while consent is active, e.g. a
      // missing 60 m version header. Only a direct withdrawal can end a
      // pending withdrawal. Never reopen this duel after that response.
      if(intent()==='closed')return present('closed');
      if(intent()==='withdrawing'){
        if(action!=='revoke'||result.state!=='closed')return present('uncertain');
        races.set(duelId,'closed');
        return present('closed');
      }
      if(result.state==='unavailable')return present(intent()==='shared'?'error':'unavailable');
      if(result.state==='waiting'||result.state==='ready')races.set(duelId,'shared');
      // An old server rejects unknown actions with 'closed'. This private
      // capability query must never change consent or retire the old replay.
      if(supportsLook===undefined && (result.state==='ready'||result.state==='waiting'||
          (result.state==='available'&&!intent()))){
        const capability=await call('look_support',task.signal).catch(()=>undefined);
        if(!active())return;
        if(intent()==='closed')return present('closed');
        if(intent()==='withdrawing')return present('uncertain');
        supportsLook=capability?.state==='available';
      }
      if(result.state==='ready'&&!peer)result=await call(supportsLook?'take_look':'take',task.signal);
      if(!active())return;
      if(intent()==='closed')return present('closed');
      if(intent()==='withdrawing')return present('uncertain');
      // A read can overtake an upload. Do not invite a duplicate.
      if(result.state==='available'&&intent()==='shared')return present('error');
      if(result.state==='ready'){
        if(!peer){
          const {peer:trace,remainingMs}=result;
          if(!trace||!remainingMs)return present('error');
          // Status polls must never refresh the permission to display.
          expiry=setTimeout(()=>{
            cancel();
            present('closed');
          },remainingMs);
          present('ready',trace,result.rivalLook);
        }
      }else present(result.state);
      if(result.state==='ready'||result.state==='waiting'){
        poll=setTimeout(()=>void request('status'),5000);
      }
    }catch{
      if(active())present(intent()==='withdrawing'?'uncertain':'error');
    }finally{
      if(pending===task)pending=undefined;
    }
  }
  function resume(){
    if(!visible())return pause();
    if(phase==='paused')void request('status');
  }
  function hide(){away=true;pause();}
  function restore(){away=false;resume();}
  function issue(action:Action){
    if(disposed||session.aborted)return;
    if(action==='close')return close();
    if((action==='share'||action==='share_look')&&phase!=='available')return;
    if(action==='share_look'&&!supportsLook)return;
    if(action==='status'&&phase==='idle'&&!visible())return present('paused');
    void request(action);
  }
  session.addEventListener('abort',close);
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('pagehide',hide);
  window.addEventListener('pageshow',restore);
  window.addEventListener('offline',pause);
  window.addEventListener('online',resume);
  function dispose(){
    disposed=true;
    cancel();
    clearTimeout(expiry);
    peer=undefined;
    session.removeEventListener('abort',close);
    document.removeEventListener('visibilitychange',resume);
    window.removeEventListener('pagehide',hide);
    window.removeEventListener('pageshow',restore);
    window.removeEventListener('offline',pause);
    window.removeEventListener('online',resume);
  }
  return {issue,dispose};
}
