import type { SupabaseClient } from '@supabase/supabase-js';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

export async function readyForDuel(supabase: SupabaseClient, duelId: string) {
  return await withRequestDeadline(signal => supabase.rpc('ready_for_duel', { p_duel_id: duelId }).abortSignal(signal));
}
