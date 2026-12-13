import { assertLeaderboardRows } from '../lib/leaderboardSnapshot';
import { withRequestDeadline } from '../lib/requestDeadline';
import type { SprintDistance } from '../lib/sprintDistance';
import { supabase } from '../lib/supabaseClient';

export async function accountStandings(userId:string|undefined, distance:SprintDistance, signal:AbortSignal) {
  if (!userId) throw Error('Bitte anmelden.');
  const {data,error} = await withRequestDeadline(request =>
    supabase.rpc('list_beta_runnit_records', {p_metric:'times',p_distance_m:distance,p_limit:3})
      .abortSignal(request), 15000, signal);
  if (error || !Array.isArray(data)) throw Error('Rangliste nicht verfügbar.');
  assertLeaderboardRows(data,3);
  const scores = data.map(row=>{
    if (!Number.isSafeInteger(row.metric_value) || row.metric_value <= 0) throw Error('Ungültige Sprintzeit.');
    return {name:row.username,ms:row.metric_value,id:row.user_id,rank:row.rank_position};
  }).sort((a,b)=>a.rank-b.rank);
  return {scores, mine:scores.find(row=>row.id === userId)};
}
