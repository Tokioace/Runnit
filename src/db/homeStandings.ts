import type { SupabaseClient } from '@supabase/supabase-js';
import { assertLeaderboardRows } from '../lib/leaderboardSnapshot.ts';
import { pendingConsentWrite } from '../lib/rankingPrivacy.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';
import { isSprintDistance, type SprintDistance } from '../lib/sprintDistance.ts';

// The same public ranking as the records screen. Never submit the viewer's
// identity. Only the authenticated presentation may highlight a matching row.
type PublicClient = Pick<SupabaseClient,'rpc'>;
type Score = {id:string;name:string;ms:number;rank:number};
export type PublicStandings = {scores:Score[];mine?:Score};

export function createHomeStandingsLoader(supabase: PublicClient) {
  return createStandingsLoader(supabase,3);
}

export function createAccountRankingsLoader(supabase: PublicClient) {
  return createStandingsLoader(supabase,100);
}

function createStandingsLoader(supabase: PublicClient, limit:3|100) {
  return async (userId:string|undefined, distance:SprintDistance, signal:AbortSignal, session?:AbortSignal):Promise<PublicStandings> => {
    if (!isSprintDistance(distance)) throw Error('Ungültige Sprintdistanz.');
    const pending = userId && pendingConsentWrite(session);
    if (pending) {
      await pending;
      if (session?.aborted) throw Error('Sitzung beendet.');
    }
    const {data,error} = await withRequestDeadline(request =>
      supabase.rpc('list_beta_runnit_records', {p_metric:'times',p_distance_m:distance,p_limit:limit})
        .abortSignal(request), 15000, signal);
    if (error || !Array.isArray(data)) throw Error('Rangliste nicht verfügbar.');
    assertLeaderboardRows(data,limit);
    const scores = data.map(row=>{
      if (!Number.isSafeInteger(row.metric_value) || row.metric_value <= 0) throw Error('Ungültige Sprintzeit.');
      return {name:row.username,ms:row.metric_value,id:row.user_id,rank:row.rank_position};
    }).sort((a,b)=>a.rank-b.rank);
    // Never repair a contradictory ranking by assigning our own places.
    if (scores.some((row,i)=>i>0 && row.ms<scores[i-1].ms)) throw Error('Ungültige Reihenfolge.');
    return {scores, mine:userId ? scores.find(row=>row.id === userId) : undefined};
  };
}

// Only compare two public rows from the same response. Never replace a
// selected runner who has since left the list with a different competitor.
export function rankedOpponent({scores,mine}:PublicStandings, chosen?:string) {
  if (!mine || !scores.includes(mine)) return;
  if (chosen!==undefined) return scores.find(row=>row.id===chosen && row!==mine);
  let nearest:Score|undefined;
  for (const row of scores) {
    if (row!==mine && (!nearest || Math.abs(row.ms-mine.ms)<Math.abs(nearest.ms-mine.ms))) nearest=row;
  }
  return nearest;
}
