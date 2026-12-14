import { routeAward } from './accountRouteHistory.ts';
import { runnerMedals } from './runnerMedals.ts';
import { isRecordedDistance, isSprintDistance } from './sprintDistance.ts';
import { profilePerformance } from './profilePerformance.ts';
import type { RaceHistoryItem, StoredGhostSession } from './runnerHistory.ts';

// Same presentation rules as the Street profile. Derive local progress only
// from loaded, finished races. Never write XP, publish a score, or infer a city.
export function accountSprintProfile(races: readonly RaceHistoryItem[], ghosts: readonly StoredGhostSession[], now: number, session?: AbortSignal) {
  const duels = races.filter(r => r.completed && !r.archivedPersonal && isRecordedDistance(r.distanceM) &&
    r.timeMs > 0 && Number.isFinite(r.timeMs) && Date.parse(r.occurredAt) <= now);
  const solo = ghosts.filter(g => g.run_state === 'finished' && isRecordedDistance(g.target_distance_m) &&
    typeof g.elapsed_ms === 'number' && g.elapsed_ms > 0 && Number.isFinite(g.elapsed_ms) && Date.parse(g.created_at) <= now);
  const recent = [
    ...duels.map(r=>({id:r.id, distance:r.distanceM, ms:r.timeMs, mode:'duel', at:Date.parse(r.occurredAt)})),
    ...solo.map(g=>({id:g.id,distance:g.target_distance_m,ms:g.elapsed_ms!,mode:'ghost',at:Date.parse(g.created_at)})),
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
  const performance = (d:number) => profilePerformance(
    duels.filter(r=>r.distanceM===d).map(r=>({max_speed_mps:r.maxSpeedMps,max_accel_mps2:r.maxAccelMps2})),
    solo.filter(g=>g.target_distance_m===d)
  );
  // The profile opens on the latest active discipline, even if a historical
  // finish was imported later. Preserve the original 100 m empty state.
  const last = recent.find(row=>isSprintDistance(row.distance));
  const distance = isSprintDistance(last?.distance) ? last.distance : 100;
  const metrics = {50:performance(50),60:performance(60),100:performance(100)};
  const {speed,acceleration} = metrics[distance];
  return {city:'',xp,level:Math.floor(xp/100)+1,medals,records,recent,
    distance,speeds:{50:metrics[50].speed,60:metrics[60].speed,100:metrics[100].speed},
    dna:{speed,acceleration,wins:duels.filter(d=>d.outcome==='won').length,duels:duels.length}};
}
