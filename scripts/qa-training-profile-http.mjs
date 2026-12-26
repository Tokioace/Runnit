// Read the training half of useRunnerHistory on the same isolated restore.
// Combine with the individual duel reads already checked by checkWithdrawnHistory.
import {accountHistory} from '../src/lib/accountHistory.ts';
import {accountSprintProfile} from '../src/lib/accountSprintProfile.ts';
import {monthCup} from '../src/lib/monthCup.ts';
import {isMissingGhostAccelerationRead} from '../src/lib/profilePerformance.ts';
import {hasUniqueOwnedHistoryRows,hasValidGhostHistoryMeasurements} from '../src/lib/runnerHistory.ts';
import {SPRINT_DISTANCES,isSprintDistance} from '../src/lib/sprintDistance.ts';

const fields='id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted';
const columns=fields.split(',');
const history=(owner,acceleration=false)=>'/ghost_run_sessions?select='+fields+(acceleration?',max_accel_mps2':'')+
  '&user_id=eq.'+owner+'&target_distance_m=in.('+SPRINT_DISTANCES.join(',')+')&order=created_at.desc,id.desc&limit=150';

export async function checkTrainingProfiles({call,check,modern,runner,a,b,stale,stored,personalRaces}){
  const active=stored.filter(row=>isSprintDistance(row.distance));
  check(active.length===4&&active.filter(row=>row.distance===60).length===2,'two independent 60 m training times required');
  for(const [owner,token,expected] of [[runner(71),a,active],[runner(72),b,[]]]){
    // A missing SELECT column is reported differently from a rejected insert.
    const first=await call(history(owner,true),token,modern);
    check(isMissingGhostAccelerationRead(first.status,first.data),'951 missing optional training column, HTTP '+first.status);
    const {status,data}=await call(history(owner),token,modern);
    check(status===200&&Array.isArray(data)&&data.length===expected.length&&
      hasUniqueOwnedHistoryRows(data,'id',owner)&&hasValidGhostHistoryMeasurements(data),
      'filtered training history, HTTP '+status);
    for(const {id,distance,elapsed} of expected){
      const row=data.find(r=>r.id===id);
      check(row?.target_distance_m===distance&&row.elapsed_ms===elapsed&&row.run_state==='finished'&&
        row.interrupted===false&&Object.keys(row).length===columns.length&&columns.every(key=>Object.hasOwn(row,key)),
        distance+' m original training in the private history');
    }

    const now=new Date();
    const races=personalRaces.get(owner);
    const rows=accountHistory(races,data,now.getTime());
    const profile=accountSprintProfile(races,data,now.getTime());
    check(rows.length===expected.length+3&&profile.recent.length===rows.length&&
      !Object.hasOwn(profile.records,75),'current duels and trainings only');
    for(const distance of SPRINT_DISTANCES){
      const atDistance=rows.filter(r=>r.distance===distance);
      check(atDistance.filter(r=>r.mode==='duel').length===1&&
        atDistance.length===1+expected.filter(r=>r.distance===distance).length&&
        profile.records[distance]===Math.min(...atDistance.map(r=>r.ms)),distance+' m combined record');
      // The restore and HTTP insert can straddle local midnight or month end.
      const current=atDistance.filter(r=>{
        const date=new Date(r.created);
        return date.getFullYear()===now.getFullYear()&&date.getMonth()===now.getMonth();
      });
      const dates=new Set(current.map(r=>new Date(r.created).getDate()));
      const cup=monthCup(profile.recent,distance,now.getTime());
      check(cup.days===dates.size&&cup.today===dates.has(now.getDate())&&cup.earned===(dates.size===3)&&
        cup.best===(current.length?Math.min(...current.map(r=>r.ms)):null),
        distance+' m private combined cup');
    }
  }
  for(const token of [b,undefined,stale]){
    const {status,data}=await call(history(runner(71)),token,modern);
    check((status===200&&Array.isArray(data)&&data.length===0)||
      ([401,403].includes(status)&&data?.code==='42501'),'private training history denied, HTTP '+status);
  }
}
