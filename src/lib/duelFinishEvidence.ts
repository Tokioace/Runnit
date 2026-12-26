import { isRecordedDistance } from './sprintDistance.ts';

type Race = {host_user_id:unknown; challenger_user_id:unknown; target_distance_m:unknown};
type Time = {user_id:string; time_ms:number};

type ReadFailure = {message:string; repeated:boolean} | null;

// Every poll still runs the identity, evidence and access checks. Only reuse
// an identical display snapshot so React can skip updating the replay tree.
export function finishSnapshot<T extends Time>(previous:T[], next:T[]):T[] {
  if(previous.length!==next.length)return next;
  for(const [i,row] of next.entries()){
    const prior=previous[i];
    const keys=Object.keys(row) as (keyof T)[];
    if(keys.length!==Object.keys(prior).length ||
       keys.some(k=>!Object.prototype.hasOwnProperty.call(prior,k)||!Object.is(prior[k],row[k])))return next;
  }
  return previous;
}

// Count completed reads, not timer ticks or concurrent requests for a refresh.
export function nextDuelReadFailure(previous:ReadFailure, message:string|null):ReadFailure {
  return message === null ? null : {message, repeated:previous !== null};
}

// One instance per mounted duel and authenticated runner. A later read may
// add a finisher, but it must include every time already confirmed. Never
// manufacture a two-player result by joining separate partial reads.
export function createDuelFinishEvidence(distance:number) {
  let host:string|undefined, rival:string|undefined;
  let times:Time[]=[];
  return {
    acceptsRace(duel:Race) {
      const {host_user_id:a, challenger_user_id:b, target_distance_m:target}=duel;
      if(!isRecordedDistance(target) || target!==distance ||
         typeof a!=='string' || !a.trim() || typeof b!=='string' || !b.trim() || a===b)return false;
      if(host!==undefined)return host===a && rival===b;
      host=a;
      rival=b;
      return true;
    },
    // Called only after validateDuelResultRows has checked this whole response.
    acceptsTimes(rows:readonly Time[]) {
      if(!host || !rival || !times.every(previous=>rows.some(row=>
        row.user_id===previous.user_id && row.time_ms===previous.time_ms)))return false;
      times=rows.map(({user_id,time_ms})=>({user_id,time_ms}));
      return true;
    }
  };
}
