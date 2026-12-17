import { bindDuelAccess, type DuelWriteAccess } from '../lib/duelWriteAccess.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

/**
 * Cancels a matched race for BOTH participants. Unlike closing the local
 * race overlay, this RPC releases the server's active-duel lock.
 * Must only be called for a confirmed UUID and with an authenticated session.
 */
export async function abortMatchedDuel(supabase: SupabaseClient, duelId: string, access: DuelWriteAccess): Promise<{ id: string; status: 'abandoned' }> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(duelId)) {
    throw new Error('Ungültige Renn-ID');
  }
  const { data, error } = await withRequestDeadline(signal => bindDuelAccess(supabase.rpc('abort_duel', { p_duel_id: duelId }), access).abortSignal(signal), undefined, access.signal);
  if (error) throw error;
  if (!data || data.id !== duelId || data.status !== 'abandoned') {
    throw new Error('Rennabbruch wurde nicht vom Server bestätigt');
  }
  return { id: data.id, status: 'abandoned' };
}
