import { isSprintDistance } from '../lib/sprintDistance.ts';
import type { SprintPlan } from '../street/privatePlan';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withRequestDeadline } from '../lib/requestDeadline.ts';
import { toGeographyPoint, type GeoCoordinates } from '../lib/duelLocation';

type CreateDuelParams = {
  hostUserId: string;
  location: GeoCoordinates;
  distanceKm: number;
  targetDistanceM?: number;
  plan?: SprintPlan;
};

export async function createDuel(
  supabase: SupabaseClient,
  { hostUserId, location, distanceKm, targetDistanceM, plan }: CreateDuelParams
) {
  const target = targetDistanceM ?? distanceKm * 1000;
  if (!isSprintDistance(target)) throw new Error('Unsupported sprint distance');
  // Only the Street adapter supplies a plan. Never retry a failed
  // invitation against the public table, including on an older backend.
  if (plan !== undefined) {
    if (!plan || plan.distance !== target || plan.host !== hostUserId) throw new Error('Ungültiger Termin.');
    return await withRequestDeadline(signal => supabase.rpc('street_private_duel', {
      host_user_id: hostUserId, location: toGeographyPoint(location), target_distance_m: target,
      plan: {room: plan.room, post: plan.post, slot: plan.slot, peer: plan.peer},
    }).abortSignal(signal));
  }
  const integerDistanceKm = Math.max(1, Math.round(distanceKm));
  return await withRequestDeadline(signal => supabase.from('duels').insert({
    host_user_id: hostUserId,
    location: toGeographyPoint(location),
    max_distance_km: integerDistanceKm,
    target_distance_m: target,
    status: 'open',
  }).select('id, host_user_id, status, target_distance_m, created_at, expires_at').abortSignal(signal).single());
}

