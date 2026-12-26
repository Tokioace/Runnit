import { bindDuelAccess, type DuelWriteAccess } from '../lib/duelWriteAccess.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

type GetNearbyParams = {
  userLocation: { lat: number; lng: number };
  radiusKm: number;
};

export async function getNearbyDuels(supabase: SupabaseClient, { userLocation, radiusKm }: GetNearbyParams, parentSignal: AbortSignal, access: DuelWriteAccess) {
  return await withRequestDeadline(signal => bindDuelAccess(supabase.rpc('get_duels_nearby', {
    lat: userLocation.lat,
    lng: userLocation.lng,
    radius_km: radiusKm,
  }), access).abortSignal(signal), undefined, parentSignal);
}

