import { subscribeContactRefresh } from './contactRefresh.ts';
import { createFinishRefresh } from './finishRefresh.ts';
import { withRequestDeadline } from './requestDeadline.ts';
import {
  forgetTrainingReceipt, matchTrainingReceipt, trainingReceipts, type TrainingReceipt,
} from './trainingReceipt.ts';

type Read = (item:TrainingReceipt, signal:AbortSignal) => PromiseLike<{
  status:number; error:unknown; data:unknown;
}>;
type Confirmed = {distance:number; elapsedMs:number};
type State = {checking:boolean; offline:boolean; remaining:number; confirmed:Confirmed[]};

// Start listening before the write. A lost acknowledgement can arrive
// after pagehide while the document still claims to be visible. Only the
// readback is cancellable here, never the original insert.
export function watchTrainingReadback(
  win:Parameters<typeof subscribeContactRefresh>[2],
  doc:Parameters<typeof subscribeContactRefresh>[3],
){
  let reading:AbortController|undefined;
  let changed:(()=>void)|undefined;
  function cancel(){
    reading?.abort();
    reading=undefined;
  }
  const lifecycle=subscribeContactRefresh(()=>changed?.(),()=>{
    cancel();
    changed?.();
  },win,doc);
  return {
    available:lifecycle.available,
    begin(){
      if(!lifecycle.available())return;
      cancel();
      reading=new AbortController();
      return reading.signal;
    },
    listen(notify:()=>void){
      changed=notify;
      return ()=>{
        if(changed!==notify)return;
        changed=undefined;
        cancel();
      };
    },
    close(){
      lifecycle.dispose();
      changed=undefined;
      cancel();
    },
  };
}

// A background response must not consume the only reminder. When the app
// returns, start a new read using the active account and its current receipts.
export function watchTrainingReceipts(
  userId:string, session:AbortSignal, read:Read, publish:(result:State)=>void,
  win:Parameters<typeof subscribeContactRefresh>[2],
  doc:Parameters<typeof subscribeContactRefresh>[3],
){
  if(session.aborted||!trainingReceipts(userId).length)return;
  let batch:AbortController|undefined;
  const report=(remaining:number,checking=false,offline=false,confirmed:Confirmed[]=[])=>{
    if(!session.aborted)publish({checking,offline,remaining,confirmed});
  };
  async function check(item:TrainingReceipt,signal:AbortSignal){
    try{
      const reply=await withRequestDeadline(request=>read(item,request),15000,signal);
      if(signal.aborted||reply.status!==200||reply.error!==null||
        !await matchTrainingReceipt(userId,item,reply.data))return;
      const row=reply.data as {target_distance_m:number;elapsed_ms:number};
      return {item,summary:{distance:row.target_distance_m,elapsedMs:row.elapsed_ms}};
    }catch{ /* Keep the receipt on a transport error or interrupted check. */ }
  }
  async function refresh(){
    if(session.aborted||!observer.available())return;
    const pending=trainingReceipts(userId);
    if(!pending.length){report(0);close();return;}
    const controller=new AbortController();
    batch=controller;
    report(pending.length,true);
    const replies=await Promise.all(pending.map(item=>check(item,controller.signal)));
    if(session.aborted||controller.signal.aborted||!observer.available())return;
    batch=undefined;
    const confirmed:Confirmed[]=[];
    const current=trainingReceipts(userId);
    for(const result of replies){
      if(!result||!current.some(entry=>entry.id===result.item.id&&entry.digest===result.item.digest))continue;
      forgetTrainingReceipt(userId,result.item.id);
      confirmed.push(result.summary);
    }
    report(current.length-confirmed.length,false,false,confirmed);
    if(current.length===confirmed.length)close();
  }
  const queue=createFinishRefresh(refresh,()=>report(trainingReceipts(userId).length));
  const observer=subscribeContactRefresh(()=>void queue.refresh(true),offline=>{
    batch?.abort();
    report(trainingReceipts(userId).length,false,offline);
  },win,doc);
  function close(){
    session.removeEventListener('abort',close);
    observer.dispose();
    queue.close();
    batch?.abort();
  }
  session.addEventListener('abort',close,{once:true});
  observer.refresh();
  return {close,refresh:observer.refresh};
}
