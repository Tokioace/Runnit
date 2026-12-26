import { routeAward } from './accountRouteHistory.ts';
import { runnerMedals } from './runnerMedals.ts';
import { isSprintDistance, type SprintDistance } from './sprintDistance.ts';
import { profilePerformance } from './profilePerformance.ts';
import type { RaceHistoryItem, StoredGhostSession } from './runnerHistory.ts';

// Same presentation rules as the Street profile. Derive local progress only
// from loaded, finished races. Never write XP, publish a score, or infer a city.
export function accountSprintProfile(races: readonly RaceHistoryItem[], ghosts: readonly StoredGhostSession[], now: number, session?: AbortSignal, initialDistance: SprintDistance = 100) {
  const duels = races.filter(r => r.completed && !r.archivedPersonal && isSprintDistance(r.distanceM) &&
    r.timeMs > 0 && Number.isFinite(r.timeMs) && Date.parse(r.occurredAt) <= now);
  const solo = ghosts.filter(g => g.run_state === 'finished' && isSprintDistance(g.target_distance_m) &&
    typeof g.elapsed_ms === 'number' && g.elapsed_ms > 0 && Number.isFinite(g.elapsed_ms) && Date.parse(g.created_at) <= now);
  const recent = [
    ...duels.map(r=>({id:r.id, distance:r.distanceM, ms:r.timeMs, mode:'duel', at:Date.parse(r.occurredAt)})),
    // Preserve historical results and XP. A legacy finish can still carry
    // an interruption flag, which disqualifies it from the new milestones.
    ...solo.map(g=>({id:g.id,distance:g.target_distance_m,ms:g.elapsed_ms!,mode:'ghost',at:Date.parse(g.created_at),
      ...(g.interrupted === true ? {interrupted:true} : {})})),
  ].sort((a,b)=>b.at-a.at);
  const records: Record<number, number> = {};
  let improved = false;
  // Keep equal timestamps in the same order as Meine Rennen. Only walk
  // backwards to reconstruct improvements from the oldest result.
  for (let i=recent.length-1; i>=0; i--) {
    const row=recent[i];
    if (row.ms < records[row.distance]) improved = true;
    records[row.distance] = Math.min(row.ms,records[row.distance] ?? Infinity);
  }
  const medals = runnerMedals(duels,solo,now).map(m => ({...m,xp:50}));
  medals.push(
    {id:'record',name:'PERSONAL BEST',description:'Eigene Sprintzeit verbessert',earned:improved,xp:100},
    {id:'steady',name:'RHYTHM',description:'An drei verschiedenen UTC-Tagen aktiv',
      earned:new Set(recent.map(r=>Math.floor(r.at/86400000))).size>=3,xp:75},
    {id:'route',name:'EXPLORER',description:'Erste gemerkte Street Route · nur diese Sitzung',
      earned:routeAward(session).earned,xp:50}
  );
  const xp = medals.reduce((sum,m)=>sum+(m.earned?m.xp:0),0);
  // DNA covers all active sprints in the loaded history.
  // The Home and profile tiles each describe just one active distance.
  const tally = (rows:readonly RaceHistoryItem[]) => ({
    wins:rows.filter(r=>r.outcome==='won').length,duels:rows.length,
  });
  const performance = (d:number) => {
    const matches = duels.filter(r=>r.distanceM===d);
    const metrics = profilePerformance(
      matches.map(r=>({max_speed_mps:r.maxSpeedMps,max_accel_mps2:r.maxAccelMps2})),
      solo.filter(g=>g.target_distance_m===d)
    );
    return {...metrics,balance:tally(matches)};
  };
  // The profile opens on the latest active discipline, even if a historical
  // finish was imported later. Without an active finish, keep the selected sprint.
  const last = recent[0];
  const distance = isSprintDistance(last?.distance) ? last.distance : isSprintDistance(initialDistance) ? initialDistance : 100;
  const metrics = {50:performance(50),60:performance(60),100:performance(100)};
  const {speed,acceleration} = metrics[distance];
  return {city:'',xp,level:Math.floor(xp/100)+1,medals,records,recent,
    distance,speeds:{50:metrics[50].speed,60:metrics[60].speed,100:metrics[100].speed},
    duelsByDistance:{50:metrics[50].balance,60:metrics[60].balance,100:metrics[100].balance},
    dna:{speed,acceleration,...tally(duels)}};
}

// useRunnerHistory already checks ownership, measurement bounds and unique
// IDs. Include stops and pending results in the daily pause, never in XP.
// A tied timestamp cannot establish which measurement came last.
export function homeTraining(races:readonly RaceHistoryItem[], ghosts:readonly StoredGhostSession[], now:number) {
  const midnight=new Date(now).setHours(0,0,0,0);
  const targets:Partial<Record<SprintDistance,number>>={};
  const latest:Partial<Record<SprintDistance,number>>={};
  if(!Number.isFinite(midnight))return targets;
  for(const row of races){
    if(row.archivedPersonal || !isSprintDistance(row.distanceM))continue;
    const at=Date.parse(row.occurredAt);
    if(!Number.isFinite(at) || at>=midnight)return {};
    latest[row.distanceM]=Math.max(latest[row.distanceM]??0,at);
  }
  for(const row of ghosts){
    const d=row.target_distance_m;
    if(!isSprintDistance(d))continue;
    const at=Date.parse(row.created_at);
    if(!Number.isFinite(at) || at>=midnight)return {};
    const previous=latest[d]??0;
    if(at<previous)continue;
    latest[d]=at;
    if(at>previous && row.run_state==='finished' && row.interrupted===false &&
       row.id?.trim() && row.id===row.id.trim() && Number.isSafeInteger(row.elapsed_ms) && row.elapsed_ms>0)
      targets[d]=row.elapsed_ms;
    else delete targets[d];
  }
  return targets;
}
