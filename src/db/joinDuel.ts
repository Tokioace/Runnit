import { bindDuelAccess, type DuelWriteAccess } from '../lib/duelWriteAccess.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

/** A PostgREST RPC resolves with { error } on failure; it does NOT throw. */
export async function joinDuel(supabase: SupabaseClient, duelId: string, access: DuelWriteAccess) {
  const { data, error } = await withRequestDeadline(signal => bindDuelAccess(supabase.rpc('join_duel', { duel_id: duelId }), access).abortSignal(signal), undefined, access.signal);
  if (error) throw error;
  if (!data || data.id !== duelId || data.status !== 'matched') {
    throw new Error('Join was not confirmed by the database');
  }
  return data;
}
