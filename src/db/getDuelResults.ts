import type { SupabaseClient } from '@supabase/supabase-js';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

export async function getDuelResults(supabase: SupabaseClient, duelId: string, parentSignal?: AbortSignal) {
  return await withRequestDeadline(signal => supabase.rpc('get_duel_results', { p_duel_id: duelId }).abortSignal(signal), 15000, parentSignal);
}
