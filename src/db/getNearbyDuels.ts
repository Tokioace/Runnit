import type { SupabaseClient } from '@supabase/supabase-js';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

type GetNearbyParams = {
  userLocation: { lat: number; lng: number };
  radiusKm: number;
};

export async function getNearbyDuels(supabase: SupabaseClient, { userLocation, radiusKm }: GetNearbyParams, parentSignal?: AbortSignal) {
  return await withRequestDeadline(signal => supabase.rpc('get_duels_nearby', {
    lat: userLocation.lat,
    lng: userLocation.lng,
    radius_km: radiusKm,
  }).abortSignal(signal), undefined, parentSignal);
}

