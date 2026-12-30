import type { PublicStandings } from '../db/homeStandings.ts';
import { encodePodiumLook, sprintPodiumLooks, type SprintRegion } from '../db/sprintPages.ts';
import type { SprintDistance } from './sprintDistance.ts';

type Leaders=PublicStandings['scores'];
type Confirmed=Awaited<ReturnType<typeof sprintPodiumLooks>>;

function samePlaces(previous:Leaders,fresh?:Confirmed){
  return fresh?.length===previous.length &&
    fresh.every((row,i)=>row.rank===previous[i].rank && row.id===previous[i].id);
}

// Retain score and Look identities whenever possible. A new Look object
// would make the Creator recapture the same pose on every successful check.
export function confirmedLeaders(previous:Leaders, fresh?:Confirmed):Leaders {
  const match=samePlaces(previous,fresh);
  let changed=false;
  const next=previous.map((score,i)=>{
    const look=match ? fresh[i].look : undefined;
    if (score.look===look) return score;
    if (score.look && look) {
      const slots=encodePodiumLook(look);
      if (encodePodiumLook(score.look).every((n,j)=>n===slots[j])) return score;
    }
    changed=true;
    return {...score,look};
  });
  return changed ? next : previous;
}

// The original multi-page read and each subsequent check have a 15s
// deadline. With a 30s pause even the oldest first-page consent expires
// within 60s. The view retires this watch on suspend, offline or replacement.
export function watchPodiumLooks(
  client:Parameters<typeof sprintPodiumLooks>[0], initial:Leaders, distance:SprintDistance,
  region:SprintRegion|undefined, session:AbortSignal|undefined, publish:(scores:Leaders,verified:boolean)=>void,
  visible:()=>boolean,
) {
  const controller=new AbortController();
  const {signal}=controller;
  let current=initial;
  let timer:ReturnType<typeof setTimeout>;
  function stop(){
    clearTimeout(timer);
    controller.abort();
    session?.removeEventListener('abort',retire);
  }
  function retire(){
    if (signal.aborted) return;
    stop();
    const hidden=confirmedLeaders(current);
    if (hidden!==current) publish(hidden,false);
  }
  function schedule(){
    if (!current.some(row=>row.look)) return stop();
    if (session?.aborted || !visible()) return retire();
    timer=setTimeout(check,30000);
  }
  async function check(){
    if (signal.aborted || !visible()) return retire();
    let fresh:Confirmed;
    try {
      fresh=await sprintPodiumLooks(client,distance,signal,region,session);
    } catch { return retire(); }
    if (signal.aborted || !visible() || !samePlaces(current,fresh)) return retire();
    const next=confirmedLeaders(current,fresh);
    if (next!==current) {
      current=next;
      publish(next,true);
    }
    schedule();
  }
  session?.addEventListener('abort',retire);
  schedule();
  return stop;
}
