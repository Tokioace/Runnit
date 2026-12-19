import { bindDuelAccess, type DuelWriteAccess } from '../lib/duelWriteAccess.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

export async function readyForDuel(supabase: SupabaseClient, duelId: string, access: DuelWriteAccess) {
  return await withRequestDeadline(signal => bindDuelAccess(supabase.rpc('ready_for_duel', { p_duel_id: duelId }), access).abortSignal(signal), undefined, access.signal);
}
