import { createFinishRefresh } from './finishRefresh.ts';

/** One active recovery request plus one coalesced follow-up. No stale
 * response may update the UI after a newer confirmed race transition. */
export function createDuelRecoveryQueue(task:()=>Promise<void>){
 // Keep the fire-and-forget API used by map discovery and match recovery.
 // Transport failure is not a race outcome; retain silent error handling.
 const queue = createFinishRefresh(task, () => {});
 return {
  request:()=>{void queue.refresh(true);},
  requestAndWait:queue.refreshAndWait,
  poll:()=>{void queue.refresh();},
  close:queue.close,
 };
}
export function isCurrentRecovery(
 active:boolean, account:string|null, expectedAccount:string,
 revision:number, expectedRevision:number
):boolean{
 return active&&account===expectedAccount&&revision===expectedRevision;
}
