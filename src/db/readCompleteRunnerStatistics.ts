import type { SupabaseClient } from '@supabase/supabase-js';
import { readCompleteOwnedRows, OwnedHistoryResponseError } from './readCompleteOwnedRows.ts';
import { getHistoryPairBatch } from './getHistoryPairBatch.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';
import {
  archivedPersonalTimes,
  hasRequestedDuelMetadata, hasValidGhostHistoryMeasurements, raceHistoryFromServer,
  type StoredArchivedPersonalTime, type StoredDuelResult, type StoredDuel, type StoredGhostSession,
  type PairedResult, type RaceHistoryItem,
} from '../lib/runnerHistory.ts';
import { isMissingGhostAccelerationRead, profilePerformance } from '../lib/profilePerformance.ts';

const DUEL_COLUMNS = 'duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json,step_length_m_avg';
const GHOST_COLUMNS = 'id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted';
const ARCHIVE_COLUMNS = 'id,user_id,occurred_at,target_distance_m,time_ms,steps_count,distance_m';
const PAGE_SIZE = 150;
const MAX_REQUESTS = 100;
type Options = {
  signal: AbortSignal;
  includeArchive: boolean;
  now: Date;
  maxRequests?: number;
  timeoutMs?: number;
};

/** Complete statistics source, used only by the explicit opt-in mode.
 * Existing reducers own all metric/outcome rules; activity totals, overview
 * and medals are calculated by their actual consumers, not twice here. Complete means every
 * requested source scan reached its end, not a transactional snapshot.
 * Missing metadata, inconsistent completed pairs or unavailable batch RPC
 * fails closed. Live database session checks bracket the scan, including
 * a genuinely empty history. No per-duel
 * RPC fallback, no feature activation and no unbounded retry loop.
 * Caller must retire signal on account/session change.
 */
export async function readCompleteRunnerStatistics(client: SupabaseClient, owner: string, options: Options) {
  const maxRequests = options.maxRequests ?? MAX_REQUESTS;
  const asOf = options.now.getTime();
  if (!Number.isInteger(maxRequests) || maxRequests < 1 || maxRequests > MAX_REQUESTS ||
      !Number.isFinite(asOf) || typeof options.includeArchive !== 'boolean')
    throw new Error('Invalid statistics read options');
  return withRequestDeadline(async signal => {
    let requests = 0;
    const beforeRequest = () => {
      if (signal.aborted) throw new Error('Retired statistics request');
      if (requests >= maxRequests) throw new Error('Statistics request budget exhausted');
      requests++;
    };
    const checkOwner = async () => {
      beforeRequest();
      const response = await withRequestDeadline(() => client.auth.getUser(), 15000, signal);
      if (response.error || response.data.user?.id !== owner)
        throw new Error('Statistics account not confirmed');
    };
    const checkLiveSession = async () => {
      beforeRequest();
      // The existing session-protected RPC checks authorization before
      // inspecting IDs. An empty successful response proves this check ran,
      // without querying a real duel or duplicating the SQL session policy.
      const verified = await getHistoryPairBatch(client, [], signal, true);
      if (verified === null) throw new Error('Complete statistics require the paired history batch RPC');
    };
    const readOptions = { pageSize: PAGE_SIZE, maxRequests, signal, beforeRequest };
    await checkOwner();
    await checkLiveSession();
    const own = await readCompleteOwnedRows(client, 'duels', owner, DUEL_COLUMNS, readOptions) as unknown as (StoredDuelResult & {step_length_m_avg?: number | null})[];
    let ghosts: StoredGhostSession[];
    try {
      ghosts = await readCompleteOwnedRows(client, 'ghosts', owner, GHOST_COLUMNS + ',max_accel_mps2', readOptions) as unknown as StoredGhostSession[];
    } catch (error) {
      if (!(error instanceof OwnedHistoryResponseError) ||
          !isMissingGhostAccelerationRead(error.status, error.responseError)) throw error;
      // Restart the complete Ghost scan using the existing legacy projection
      // contract. The first attempt still consumes the shared request budget.
      ghosts = await readCompleteOwnedRows(client, 'ghosts', owner, GHOST_COLUMNS, readOptions) as unknown as StoredGhostSession[];
    }
    if (!hasValidGhostHistoryMeasurements(ghosts)) throw new Error('Invalid Ghost measurement history');

    const duels: StoredDuel[] = [];
    const pairs = new Map<string, readonly PairedResult[]>();
    for (let offset = 0; offset < own.length; offset += PAGE_SIZE) {
      const ids = own.slice(offset, offset + PAGE_SIZE).map(row => row.duel_id);
      beforeRequest();
      const metadata = await withRequestDeadline(child => client.from('duels')
        .select('id,status,target_distance_m,host_user_id,challenger_user_id,created_at')
        .in('id', ids).abortSignal(child), 15000, signal);
      if (metadata.error) throw metadata.error;
      if (!Array.isArray(metadata.data) || metadata.data.length !== ids.length ||
          !hasRequestedDuelMetadata(metadata.data, ids, owner))
        throw new Error('Incomplete duel metadata for statistics');
      const chunk = metadata.data as StoredDuel[];
      duels.push(...chunk);
      const completed = chunk.filter(d => d.status === 'completed').map(d => d.id);
      if (completed.length) {
        beforeRequest();
        const batch = await getHistoryPairBatch(client, completed, signal);
        if (batch === null) throw new Error('Complete statistics require the paired history batch RPC');
        for (const [id, pair] of batch) pairs.set(id, pair);
      }
    }
    let archive: RaceHistoryItem[] = [];
    if (options.includeArchive) {
      const rows = await readCompleteOwnedRows(client, 'archive', owner, ARCHIVE_COLUMNS, readOptions);
      archive = archivedPersonalTimes(rows as unknown as StoredArchivedPersonalTime[]);
    }
    // Both checks bracket the bounded scan; caller owns session retirement.
    await checkOwner();
    if (signal.aborted) throw new Error('Retired statistics request');
    await checkLiveSession();
    if (signal.aborted) throw new Error('Retired statistics request');
    const mapped = raceHistoryFromServer(owner, own, duels, pairs);
    // Use the canonical mapper's completed/outcome decision, not a second
    // participant or time validator. Legacy bounded history can display a
    // pending result; a complete snapshot must not silently lose a known
    // completed duel due to a truncated or contradictory pair response.
    const completedIds = new Set(duels.filter(d => d.status === 'completed').map(d => d.id));
    if (mapped.length !== own.length || mapped.some(r => r.completed !== completedIds.has(r.id)))
      throw new Error('Incomplete or contradictory duel results for statistics');
    const races = [...mapped, ...archive]
      .sort((a,b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || a.id.localeCompare(b.id));
    return {
      ownerId: owner, races, ghostSessions: ghosts,
      performance: profilePerformance(own, ghosts.filter(g => g.run_state === 'finished')),
      asOf, requests,
    };
  }, options.timeoutMs ?? 60000, options.signal);
}
