import { isSprintDistance } from '../lib/sprintDistance.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withRequestDeadline } from '../lib/requestDeadline.ts';
import { toGeographyPoint, type GeoCoordinates } from '../lib/duelLocation';

type CreateDuelParams = {
  hostUserId: string;
  location: GeoCoordinates;
  distanceKm: number;
  targetDistanceM?: number;
};

export async function createDuel(
  supabase: SupabaseClient,
  { hostUserId, location, distanceKm, targetDistanceM }: CreateDuelParams
) {
  const target = targetDistanceM ?? distanceKm * 1000;
  if (!isSprintDistance(target)) throw new Error('Unsupported sprint distance');
  const integerDistanceKm = Math.max(1, Math.round(distanceKm));
  return await withRequestDeadline(signal => supabase.from('duels').insert({
    host_user_id: hostUserId,
    location: toGeographyPoint(location),
    max_distance_km: integerDistanceKm,
    target_distance_m: target,
    status: 'open',
  }).select('id, host_user_id, status, target_distance_m, created_at, expires_at').abortSignal(signal).single());
}

