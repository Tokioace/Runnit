import { podiumEnabled, sprintPages, type SprintRegion } from './sprintPages.ts';
import type { Look } from '../street/motion/settings.ts';
import { legacySprint60 } from '../lib/legacySprint60.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { assertLeaderboardRows } from '../lib/leaderboardSnapshot.ts';
import { pendingConsentWrite } from '../lib/rankingPrivacy.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';
import { isSprintDistance, type SprintDistance } from '../lib/sprintDistance.ts';

// The same public ranking as the records screen. Never submit the viewer's
// identity. Only the authenticated presentation may highlight a matching row.
type PublicClient = Pick<SupabaseClient,'rpc'>;
type Score = {id:string;name:string;ms:number;rank:number;look?:Look};
export type PublicStandings = {scores:Score[];mine?:Score;sharedTimeMs?:number;total?:number};

export function createHomeStandingsLoader(supabase: PublicClient) {
  return createStandingsLoader(supabase,3);
}

export function createAccountRankingsLoader(supabase: PublicClient, extended=podiumEnabled) {
  return createStandingsLoader(supabase,100,extended);
}

function createStandingsLoader(supabase: PublicClient, limit:3|100, extended=false) {
  return async (userId:string|undefined, distance:SprintDistance, signal:AbortSignal,
    sessionSignal?:AbortSignal, region?:SprintRegion):Promise<PublicStandings> => {
    if (!isSprintDistance(distance)) throw Error('Ungültige Sprintdistanz.');
    // The guest view can mount before the retired login leaves the router.
    // Its public request belongs only to the new screen.
    const session = userId ? sessionSignal : undefined;
    const pending = userId && pendingConsentWrite(session);
    if (pending) {
      await pending;
      if (session?.aborted) throw Error('Sitzung beendet.');
    }
    if (extended && !legacySprint60(60)) {
      if (session?.aborted) throw Error('Sitzung beendet.');
      const board=await sprintPages(supabase,userId,distance,signal,region,session);
      if (signal.aborted) throw Error('Request aborted');
      if (session?.aborted) throw Error('Sitzung beendet.');
      return board;
    }
    // The limited RPC has no scope parameters. Never relabel its global times.
    if (region && (region.p_scope!=='global' || region.p_country!==null || region.p_city!==null))
      throw Error('Regionale Rangliste nicht verfügbar.');
    // 951 uses historical race totals to break equal times. Read one
    // neighbour so a tie at the edge of the podium cannot award bronze.
    const requested = limit===3 && legacySprint60(60) ? 4 : limit;
    const {data,error} = await withRequestDeadline(request =>
      supabase.rpc('list_beta_runnit_records', {p_metric:'times',p_distance_m:distance,p_limit:requested})
        .abortSignal(request), 15000, signal);
    if (error || !Array.isArray(data)) throw Error('Rangliste nicht verfügbar.');
    assertLeaderboardRows(data,requested);
    const ranked = data.map(row=>{
      if (!Number.isSafeInteger(row.metric_value) || row.metric_value <= 0) throw Error('Ungültige Sprintzeit.');
      return {name:row.username,ms:row.metric_value,id:row.user_id,rank:row.rank_position};
    }).sort((a,b)=>a.rank-b.rank);
    // Never repair a contradictory ranking by assigning our own places.
    if (ranked.some((row,i)=>i>0 && row.ms<ranked[i-1].ms)) throw Error('Ungültige Reihenfolge.');
    // If the group straddles the cut, show its time once. Which runner
    // happened to be third must not select a profile or a rival.
    const boundary = ranked[limit]?.ms;
    const shared = boundary !== undefined && ranked[limit-1].ms === boundary;
    const scores = shared ? ranked.filter(row=>row.ms<boundary) : ranked.slice(0,limit);
    return {scores, ...(shared ? {sharedTimeMs:boundary} : {}), mine:userId ? scores.find(row=>row.id === userId) : undefined};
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
  // An explicit comparison is always allowed above. When several other
  // runners share the nearest time, 951 cannot fairly pick one for us.
  if (nearest && legacySprint60(60) &&
      scores.some(row=>row!==mine && row!==nearest && row.ms===nearest?.ms)) return;
  return nearest;
}
