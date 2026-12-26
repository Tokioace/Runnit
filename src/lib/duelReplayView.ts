import {isSprintDistance, type SprintDistance} from './sprintDistance.ts';
import { replayElapsedClock, replayRequestMs, type DuelReplayAction, type DuelReplayResult } from '../db/duelReplay.ts';
import type { Look } from '../street/motion/settings.ts';
import type { SprintGhost } from './sprintGhost.ts';

const pollMs=5000;
const maxUnconfirmedMs=pollMs+replayRequestMs;

type Phase='idle'|'checking'|'available'|'sharing'|'waiting'|'ready'|'revoking'|'uncertain'|'closed'|'paused'|'unavailable'|'error';
export type ReplayView={phase:Phase; peer?:SprintGhost; canRevoke:boolean; canShareLook?:boolean; rivalLook?:Look};
type Call=(op:DuelReplayAction,signal:AbortSignal)=>Promise<DuelReplayResult>;
type Action='status'|'share'|'share_look'|'revoke'|'close';

// A request may commit even after closing the view or losing the reply.
// After the views unmount keep only intent for this login, no trace or token.
type Withdrawal='revoking'|'uncertain'|'closed';
type Hint={distance:SprintDistance;at:number};
type Consent={hint?:Hint;intent?:'shared'|Withdrawal; views:Set<(next:Withdrawal)=>void>};
const intents=new WeakMap<AbortSignal,Map<string,Consent>>();

// Only a short-lived navigation aid when a history read is missing. Never
// base consent or server expiry on the device clock. No trace, identity,
// times of either runner, account token or other profile data are copied.
export function pendingReplayWithdrawals(session:AbortSignal,now=Date.now()){
  const actions:Array<Hint & {duelId:string}>=[];
  if(session.aborted)return actions;
  for(const [duelId,consent] of intents.get(session)??[]){
    if(!consent.hint || !consent.intent || consent.intent==='closed')continue;
    if(now-consent.hint.at>600000){delete consent.hint;continue;}
    actions.push({duelId,...consent.hint});
  }
  return actions;
}

function replayConsent(session:AbortSignal,duelId:string){
  const races=intents.get(session)??new Map<string,Consent>();
  const consent:Consent=races.get(duelId)??{views:new Set()};
  if(!session.aborted){
    intents.set(session,races);
    races.set(duelId,consent);
  }
  function release(){
    if(!consent.views.size&&!consent.intent)races.delete(duelId);
  }
  function broadcast(next:Withdrawal){
    consent.intent=next;
    if(next==='closed')delete consent.hint;
    for(const notify of consent.views)notify(next);
  }
  async function withdraw(visible:()=>boolean,revoke:(signal:AbortSignal)=>Promise<DuelReplayResult>,distance?:number){
    // Remove all local copies before the first network call. The write
    // belongs to the login and can outlive the view that requested it.
    if(session.aborted||consent.intent==='closed'||consent.intent==='revoking')return;
    // A user can withdraw from a reopened result without ever viewing
    // the shared replay in this login. Keep the retry reachable even if
    // refreshing the history now fails. An explicit retry renews the hint.
    if(isSprintDistance(distance))consent.hint={distance,at:Date.now()};
    if(!visible())return broadcast('uncertain');
    broadcast('revoking');
    if(session.aborted)return;
    let next:Withdrawal='uncertain';
    try{
      if((await revoke(session)).state==='closed')next='closed';
    }catch{/* Never automatically repeat an ambiguous mutation. */}
    if(!session.aborted)broadcast(next);
  }
  return {consent,release,withdraw};
}

// History never reads either trace or the other runner's consent. The
// delayed receipt belongs to this login even if its detail page closes.
export function historyWithdrawal(session:AbortSignal,duelId:string,
  revoke:(signal:AbortSignal)=>Promise<DuelReplayResult>,show:(state:Withdrawal)=>void,distance?:number){
  const {consent,release,withdraw}=replayConsent(session,duelId);
  let disposed=session.aborted;
  function dispose(){
    if(disposed)return;
    disposed=true;
    consent.views.delete(show);
    session.removeEventListener('abort',dispose);
    release();
  }
  if(!disposed){
    session.addEventListener('abort',dispose);
    consent.views.add(show);
    if(consent.intent && consent.intent!=='shared')show(consent.intent);
  }
  return {dispose,confirm(){
    if(!disposed)void withdraw(()=>document.visibilityState==='visible' && navigator.onLine!==false,revoke,distance);
  }};
}

export function openDuelReplayView(session:AbortSignal,duelId:string,call:Call,show:(view:ReplayView)=>void,distance?:number) {
  const {consent,release,withdraw}=replayConsent(session,duelId);
  const intent=()=>consent.intent;
  function markShared(){
    consent.intent='shared';
    if(isSprintDistance(distance))consent.hint??={distance,at:Date.now()};
  }
  let poll:ReturnType<typeof setTimeout>|undefined;
  let expiry:ReturnType<typeof setTimeout>|undefined;
  let freshness:ReturnType<typeof setTimeout>|undefined;
  let checkBy=0,expiresBy=0;
  let elapsed:(()=>number)|undefined;
  let pending:AbortController|undefined;
  let phase:Phase='idle',peer:SprintGhost|undefined;
  let manualRetry:'error'|'unavailable'|undefined;
  let supportsLook:boolean|undefined;
  let disposed=session.aborted,away=false,scenePaused=false;
  const visible=()=>!away&&!scenePaused&&document.visibilityState==='visible'&&navigator.onLine!==false;
  function present(next:Phase,trace?:SprintGhost,rivalLook?:Look){
    if(disposed)return;
    if(!trace){
      elapsed=undefined;
      clearTimeout(expiry);
      clearTimeout(freshness);
    }
    // Keep only the retry prompt through overlapping page and network
    // pauses. A lifecycle event is not a request to load the peer again.
    if(next!=='paused')manualRetry=next==='error'||next==='unavailable'?next:undefined;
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
  // A stalled renderer can delay the poll itself and can run a response
  // microtask before overdue timers. Never extend the server's own expiry.
  function endDisplay(phase:'error'|'closed'){
    cancel();
    present(phase);
  }
  function displayElapsed(now=elapsed?.()??0){
    if(!peer)return false;
    if(now<expiresBy && now<checkBy)return false;
    endDisplay(now>=expiresBy?'closed':'error');
    return true;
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
  function onWithdrawal(next:Withdrawal){
    if(disposed||phase==='idle')return;
    manualRetry=undefined;
    cancel();
    present(next==='closed'||visible()?next:'paused');
  }
  async function request(action:Exclude<Action,'close'>){
    if(disposed||session.aborted)return;
    if(intent()==='closed')return present('closed');
    if(intent()==='revoking')return present('revoking');
    if(action==='revoke')return withdraw(visible,signal=>call('revoke',signal),distance);
    if(!visible())return pause();
    if(displayElapsed())return;
    if(pending)return;
    // A second controller can still display an old consent prompt.
    // Recheck the login-wide intent before either upload can replace it.
    const sharing=action==='share'||action==='share_look';
    if(sharing&&intent()==='uncertain')return present('uncertain');
    if(sharing&&intent()==='shared')return present('error');
    cancel();
    const task=pending=new AbortController();
    const active=()=>pending===task&&!session.aborted&&!task.signal.aborted&&visible();
    if(sharing){
      markShared();
      present('sharing');
    }else if(phase!=='ready'&&phase!=='waiting')present('checking');
    try{
      if(!active())return;
      let result=await call(action,task.signal).catch(error=>{
        if(!sharing||!active())throw error;
        return call('status',task.signal);
      });
      if(!active())return;
      // A status read can say 'closed' while consent is active, e.g. a
      // missing 60 m version header. Only a direct withdrawal can end a
      // pending withdrawal. Never reopen this duel after that response.
      if(intent()==='closed')return present('closed');
      if(intent()==='uncertain')return present('uncertain');
      if(result.state==='unavailable')return present(intent()==='shared'?'error':'unavailable');
      if(result.state==='waiting'||result.state==='ready')markShared();
      // An old server rejects unknown actions with 'closed'. This private
      // capability query must never change consent or retire the old replay.
      if(supportsLook===undefined && (result.state==='ready'||result.state==='waiting'||
          (result.state==='available'&&!intent()))){
        const capability=await call('look_support',task.signal).catch(()=>undefined);
        if(!active())return;
        if(intent()==='closed')return present('closed');
        if(intent()==='uncertain')return present('uncertain');
        supportsLook=capability?.state==='available';
      }
      if(result.state==='ready'&&!peer)result=await call(supportsLook?'take_look':'take',task.signal);
      if(!active())return;
      if(intent()==='closed')return present('closed');
      if(intent()==='uncertain')return present('uncertain');
      // A read can overtake an upload. Do not invite a duplicate.
      if(result.state==='available'&&intent()==='shared')return present('error');
      if(result.state==='ready'){
        const now=elapsed?.()??0;
        if(displayElapsed(now))return;
        if(!peer){
          const {peer:trace,remainingMs}=result;
          if(!trace||!remainingMs)return present('error');
          // Status polls must never refresh the permission to display.
          elapsed=replayElapsedClock();
          expiresBy=remainingMs;
          expiry=setTimeout(()=>endDisplay('closed'),remainingMs);
        }
        clearTimeout(freshness);
        checkBy=now+maxUnconfirmedMs;
        if(checkBy<expiresBy)freshness=setTimeout(()=>endDisplay('error'),maxUnconfirmedMs);
        if(!peer && result.peer)present('ready',result.peer,result.rivalLook);
      }else present(result.state);
      if(active()&&(result.state==='ready'||result.state==='waiting')){
        poll=setTimeout(()=>void request('status'),pollMs);
      }
    }catch{
      if(active())present(intent()==='uncertain'?'uncertain':'error');
    }finally{
      if(pending===task){
        pending=undefined;
        // The connectivity flag can flip before the corresponding event.
        // Do not strand a visible peer with no follow-up poll.
        if(!visible())pause();
      }
    }
  }
  function resume(){
    if(!visible())return pause();
    if(phase!=='paused')return;
    if(manualRetry)return present(manualRetry);
    void request('status');
  }
  function hide(){away=true;pause();}
  function restore(){away=false;resume();}
  // Capacitor forwards UIScene transitions to document independently of
  // pagehide/pageshow. Neither return can clear the other's suspension.
  function onScene(event:Event){
    if(event.target!==document)return;
    scenePaused=event.type==='pause';
    if(scenePaused)return pause();
    // A WebView can receive only the return. Invalidate an old pair and
    // any response already in flight before requesting a fresh status.
    if(peer||pending)pause();
    resume();
  }
  function issue(action:Action){
    if(disposed||session.aborted)return;
    if(action==='close')return close();
    if((action==='share'||action==='share_look')&&phase!=='available')return;
    if(action==='share_look'&&!supportsLook)return;
    if(action==='status'&&phase==='idle'&&!visible())return present('paused');
    void request(action);
  }
  if(disposed)return {issue,dispose};
  consent.views.add(onWithdrawal);
  function retire(){
    intents.delete(session);
    try{close();}finally{dispose();}
  }
  session.addEventListener('abort',retire);
  document.addEventListener('pause',onScene);
  document.addEventListener('resume',onScene);
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('pagehide',hide);
  window.addEventListener('pageshow',restore);
  window.addEventListener('offline',pause);
  window.addEventListener('online',resume);
  function dispose(){
    if(disposed)return;
    disposed=true;
    consent.views.delete(onWithdrawal);
    release();
    cancel();
    clearTimeout(expiry);
    clearTimeout(freshness);
    peer=undefined;
    session.removeEventListener('abort',retire);
    document.removeEventListener('pause',onScene);
    document.removeEventListener('resume',onScene);
    document.removeEventListener('visibilitychange',resume);
    window.removeEventListener('pagehide',hide);
    window.removeEventListener('pageshow',restore);
    window.removeEventListener('offline',pause);
    window.removeEventListener('online',resume);
  }
  return {issue,dispose};
}
