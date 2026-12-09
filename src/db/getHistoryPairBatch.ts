import type { SupabaseClient } from '@supabase/supabase-js';
import type { PairedResult } from '../lib/runnerHistory.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

/** Only the exact PostgREST missing-signature response permits legacy reads. */
function isMissingHistoryPairBatch(status: number, error: unknown): boolean {
  if (status !== 404 || !error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; message?: unknown };
  return e.code === 'PGRST202' &&
    e.message === 'Could not find the function public.get_duel_history_pairs(p_duel_ids) in the schema cache';
}

/** The server must return one envelope per requested ID, including empty pairs.
 * Existing raceHistoryFromServer remains the sole participant/outcome validator. */
export function decodeHistoryPairBatch(ids: readonly string[], data: unknown): Map<string, readonly PairedResult[]> {
  const requested = new Set(ids);
  if (!Array.isArray(data) || data.length !== ids.length || requested.size !== ids.length)
    throw new Error('Invalid paired history batch response');
  const result = new Map<string, readonly PairedResult[]>();
  for (const envelope of data) {
    if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope) ||
        typeof envelope.duel_id !== 'string' || !requested.has(envelope.duel_id) ||
        result.has(envelope.duel_id) || !Array.isArray(envelope.results))
      throw new Error('Invalid paired history batch envelope');
    result.set(envelope.duel_id, envelope.results as PairedResult[]);
  }
  return result;
}

/** Null denotes only a missing batch RPC, never a partial or failed result.
 * No global capability cache. Empty input is local-only unless an explicit
 * complete-statistics session check is requested. The existing SQL batch
 * guard runs even for an empty list; it does not enumerate private rows. */
export async function getHistoryPairBatch(
  supabase: SupabaseClient, ids: readonly string[], parentSignal: AbortSignal,
  verifyEmptySession = false,
): Promise<Map<string, readonly PairedResult[]> | null> {
  if (parentSignal.aborted) throw new Error('Retired history request');
  if (ids.length === 0 && !verifyEmptySession) return new Map();
  if (ids.length > 150 || new Set(ids).size !== ids.length ||
      ids.some(id => typeof id !== 'string' || !id.trim()))
    throw new Error('Invalid paired history batch IDs');
  const response = await withRequestDeadline(
    signal => supabase.rpc('get_duel_history_pairs', { p_duel_ids: ids }).abortSignal(signal),
    15000, parentSignal,
  );
  if (parentSignal.aborted) throw new Error('Retired history request');
  if (response.error) {
    if (isMissingHistoryPairBatch(response.status, response.error)) return null;
    throw response.error;
  }
  return decodeHistoryPairBatch(ids, response.data);
}
