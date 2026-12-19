import type { SupabaseClient } from '@supabase/supabase-js';
import { readCompleteOwnedRows, OwnedHistoryResponseError, validateCompleteOwnedRows } from './readCompleteOwnedRows.ts';
import { getHistoryPairBatch, decodeHistoryPairBatch } from './getHistoryPairBatch.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';
import {
  archivedPersonalTimes,
  hasRequestedDuelMetadata, hasValidGhostHistoryMeasurements, raceHistoryFromServer,
  type StoredArchivedPersonalTime, type StoredDuelResult, type StoredDuel, type StoredGhostSession,
  type PairedResult, type RaceHistoryItem,
} from '../lib/runnerHistory.ts';
import { isSprintDistance } from '../lib/sprintDistance.ts';
import { isMissingGhostAccelerationRead, profilePerformance } from '../lib/profilePerformance.ts';

const DUEL_COLUMNS = 'duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json,step_length_m_avg';
const GHOST_COLUMNS = 'id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted';
const ARCHIVE_COLUMNS = 'id,user_id,occurred_at,target_distance_m,time_ms,steps_count,distance_m';
const PAGE_SIZE = 150;
const MAX_REQUESTS = 100;
const SNAPSHOT_ROW_CAP = 3000;
const SNAPSHOT_BYTE_CAP = 8388608;
type Options = {
  signal: AbortSignal;
  includeArchive: boolean;
  now: Date;
  maxRequests?: number;
  timeoutMs?: number;
};

/** One mapping and aggregation path for both complete-statistics transports. */
function assembleCompleteStatistics(
  owner: string, own: readonly (StoredDuelResult & {step_length_m_avg?: number | null})[],
  ghosts: StoredGhostSession[], duels: readonly StoredDuel[],
  pairs: ReadonlyMap<string, readonly PairedResult[]>, archive: readonly RaceHistoryItem[], asOf: number,
) {
  const mapped = raceHistoryFromServer(owner, own, duels, pairs);
  // A complete response must not silently lose a known completed duel due
  // to a truncated or contradictory pair. The canonical mapper owns outcomes.
  const completedIds = new Set(duels.filter(d => d.status === 'completed').map(d => d.id));
  if (mapped.length !== own.length || mapped.some(r => r.completed !== completedIds.has(r.id)))
    throw new Error('Incomplete or contradictory duel results for statistics');
  // Validate the full historical input first. A retired target cannot hide
  // a truncated pair, contribute to profile peaks or displace current runs.
  const sprintIds = new Set(mapped.filter(r => isSprintDistance(r.distanceM)).map(r => r.id));
  const races = [...mapped, ...archive]
    .filter(r => isSprintDistance(r.distanceM))
    .sort((a,b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || a.id.localeCompare(b.id));
  return {
    ownerId: owner, races, ghostSessions: ghosts.filter(g => isSprintDistance(g.target_distance_m)),
    performance: profilePerformance(own.filter(r => sprintIds.has(r.duel_id)), ghosts.filter(g => g.run_state === 'finished')),
    asOf,
  };
}

/** Staged decoder for the full single-statement SQL experiment, not an RPC
 * invocation or a feature flag. Authentication, request retirement, server
 * byte budget and transport error handling are obligations of a future caller.
 * Only the full SQL mode is supported. A decoder cannot prove server-side
 * completeness from a well-formed truncated response alone.
 */
export function decodeCompleteStatisticsSnapshot(
  data: unknown, owner: string, includeArchive: boolean, now: Date,
  rowCap = SNAPSHOT_ROW_CAP,
) {
  const asOf = now.getTime();
  if (!Number.isFinite(asOf) || typeof includeArchive !== 'boolean' ||
      !Number.isInteger(rowCap) || rowCap < 1 || rowCap > SNAPSHOT_ROW_CAP ||
      !data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('Invalid complete statistics snapshot');
  const snapshot = data as Record<string, unknown>;
  if (snapshot.ownerId !== owner) throw new Error('Statistics account not confirmed');
  const own = validateCompleteOwnedRows(snapshot.duels, 'duels', owner, rowCap).rows as unknown as (StoredDuelResult & {step_length_m_avg?: number | null})[];
  const ghosts = validateCompleteOwnedRows(snapshot.ghosts, 'ghosts', owner, rowCap).rows as unknown as StoredGhostSession[];
  if (!hasValidGhostHistoryMeasurements(ghosts)) throw new Error('Invalid Ghost measurement history');
  const archiveRows = validateCompleteOwnedRows(snapshot.archive, 'archive', owner, includeArchive ? rowCap : 0).rows;
  const archive = archivedPersonalTimes(archiveRows as unknown as StoredArchivedPersonalTime[]);
  if (archive.length !== archiveRows.length) throw new Error('Invalid archive snapshot');
  const ids = own.map(r => r.duel_id);
  if (!Array.isArray(snapshot.metadata) || snapshot.metadata.length !== ids.length ||
      !hasRequestedDuelMetadata(snapshot.metadata, ids, owner))
    throw new Error('Incomplete duel metadata for statistics');
  const duels = snapshot.metadata as StoredDuel[];
  const pairs = decodeHistoryPairBatch(duels.filter(d => d.status === 'completed').map(d => d.id), snapshot.pairs);
  return assembleCompleteStatistics(owner, own, ghosts, duels, pairs, archive, asOf);
}

type ReadGuard = {
  signal: AbortSignal;
  asOf: number;
  maxRequests: number;
  beforeRequest: () => void;
  checkOwner: () => Promise<void>;
  checkLiveSession: () => Promise<void>;
  requestCount: () => number;
};

async function withCompleteStatisticsRead<T>(
  client: SupabaseClient, owner: string, options: Options,
  read: (guard: ReadGuard) => Promise<T>,
): Promise<T> {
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
      // The existing empty batch guard proves the database session is live
      // without querying a real duel or copying its authorization policy.
      const verified = await getHistoryPairBatch(client, [], signal, true);
      if (verified === null) throw new Error('Complete statistics require the paired history batch RPC');
    };
    return read({ signal, asOf, maxRequests, beforeRequest, checkOwner, checkLiveSession,
      requestCount: () => requests });
  }, options.timeoutMs ?? 60000, options.signal);
}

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
  return withCompleteStatisticsRead(client, owner, options, async ({ signal, asOf, maxRequests, beforeRequest, checkOwner, checkLiveSession, requestCount }) => {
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
    return { ...assembleCompleteStatistics(owner, own, ghosts, duels, pairs, archive, asOf), requests: requestCount() };
  });
}

/** Explicit staged transport contract. No installed RPC is assumed.
 * The implementation supplied by a future caller must enforce the same
 * server-side live-session, full-response, row and byte caps before returning.
 * The caller must retire the parent signal on account OR session changes.
 */
type SnapshotTransport = (
  limits: { includeArchive: boolean; rowCap: number; byteCap: number; compact: false },
  signal: AbortSignal,
) => PromiseLike<{ data: unknown; error: unknown }>;

export async function readCompleteStatisticsSnapshot(
  client: SupabaseClient, owner: string, options: Options, fetchSnapshot: SnapshotTransport,
) {
  return withCompleteStatisticsRead(client, owner, options, async ({ signal, asOf, beforeRequest, checkOwner, checkLiveSession, requestCount }) => {
    await checkOwner();
    beforeRequest();
    // The snapshot itself authorizes the live session in the same SQL
    // statement as its reads; a redundant pre-snapshot probe is unnecessary.
    const response = await withRequestDeadline(child => fetchSnapshot({
      includeArchive: options.includeArchive, rowCap: SNAPSHOT_ROW_CAP,
      byteCap: SNAPSHOT_BYTE_CAP, compact: false,
    }, child), 15000, signal);
    if (signal.aborted) throw new Error('Retired statistics request');
    // No implicit paged/legacy fallback, even for an unavailable endpoint
    // or a server row/byte budget error. Never present partial totals.
    if (response.error) throw response.error;
    const result = decodeCompleteStatisticsSnapshot(response.data, owner, options.includeArchive, new Date(asOf));
    await checkOwner();
    await checkLiveSession();
    if (signal.aborted) throw new Error('Retired statistics request');
    return { ...result, requests: requestCount() };
  });
}
