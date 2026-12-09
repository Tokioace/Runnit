import type { SupabaseClient } from '@supabase/supabase-js';
import { withRequestDeadline } from '../lib/requestDeadline';

// Uses security-definer RPC that returns username and optional coordinates
export async function getTopGhostRuns(supabase: SupabaseClient, city: string, limitCount: number = 100, parentSignal?: AbortSignal) {
  return await withRequestDeadline(signal => supabase.rpc('get_top_ghost_runs', { city_name: city, limit_count: limitCount }).abortSignal(signal), 15000, parentSignal);
}

