import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createFinishRefresh } from '../lib/finishRefresh';
import { subscribeVisibleRefresh } from '../lib/visibleRefresh';
import { withRequestDeadline } from '../lib/requestDeadline';
import { supabase } from '../lib/supabaseClient';
import { mapWithConcurrency } from '../lib/mapWithConcurrency';
import { isSprintDistance, SPRINT_DISTANCES } from '../lib/sprintDistance';
import { getHistoryPairBatch } from '../db/getHistoryPairBatch';
import type { readCompleteRunnerStatistics } from '../db/readCompleteRunnerStatistics';
import { isMissingGhostAccelerationRead } from '../lib/profilePerformance';
import {
  calculateActivityTotals, currentLocalWeekStart, raceHistoryFromServer, archivedPersonalTimes, hasUniqueOwnedHistoryRows, hasRequestedDuelMetadata, hasValidGhostHistoryMeasurements,
  type StoredArchivedPersonalTime,
  type PairedResult, type RaceHistoryItem, type StoredDuel,
  type StoredDuelResult, type StoredGhostSession,
} from '../lib/runnerHistory';

type CompleteStatistics = Pick<Awaited<ReturnType<typeof readCompleteRunnerStatistics>>, 'races' | 'ghostSessions' | 'performance'>;
type TrainingFields = 'performance' | 'times';
type HistoryState = {
  // A successful empty result is also a snapshot. Only the same bounded
  // history scope keeps it during refresh, never a new login or a retry.
  hasBoundedHistory?: boolean;
  trainingFields?: TrainingFields;
  completeMode?: boolean;
  sessionScope?: AbortSignal;
  completeStatistics?: CompleteStatistics;
  ownerId: string | null;
  races: RaceHistoryItem[];
  ghostSessions: StoredGhostSession[];
  loading: boolean; error: string | null;
};
const EMPTY: HistoryState = { ownerId: null, races: [], ghostSessions: [], loading: false, error: null };
const LOADING: HistoryState = { ...EMPTY, loading: true };

/** Loads only the authenticated player's persisted data. No demo data.
 * Opponent outcomes come from the authorized get_duel_results RPC.
 * A failed request stays visible as an error instead of becoming false zeroes. */
// Explicit opt-in only. Current screens still use the bounded default.
export function useRunnerHistory(userId: string | null | undefined, completeMode = false, sessionSignal?: AbortSignal, trainingFields:TrainingFields = 'performance') {
  // A fresh login to the same account must also retire bounded reads.
  const sessionScope = sessionSignal;
  const [state, setState] = useState<HistoryState>(() => userId ? { ...LOADING, ownerId: userId, completeMode, sessionScope, trainingFields } : EMPTY);
  const requestRefresh = useRef<(() => void) | null>(null);
  const [clockRevision, tickClock] = useState(0);

  const refresh = useCallback(() => requestRefresh.current?.(), []);

  useEffect(() => {
    if (!userId) {
      setState(EMPTY);
      return;
    }
    let active = true;
    const controller = new AbortController();
    async function read() {
      if (!active) return;
      setState(prev => ({ ...(prev.ownerId === userId && prev.sessionScope === sessionScope && prev.trainingFields === trainingFields && !completeMode && !prev.completeMode ? prev : EMPTY), ownerId: userId!, completeMode, sessionScope, trainingFields, loading: true, error: null }));
      const batch = new AbortController();
      const retireBatch = () => batch.abort();
      controller.signal.addEventListener('abort', retireBatch, { once: true });
      try {
        if (completeMode) {
          if (!sessionScope || sessionScope.aborted) throw new Error('Statistics session not confirmed');
          // Reuse the same lifetime and queue. Never run both read modes.
          const { readCompleteRunnerStatistics } = await import('../db/readCompleteRunnerStatistics');
          if (!active || batch.signal.aborted) return;
          const result = await readCompleteRunnerStatistics(supabase, userId!, {
            signal: batch.signal, now: new Date(),
            includeArchive: import.meta.env.VITE_ACCOUNT_DELETION_REQUESTS_ENABLED === 'true',
          });
          if (!active || batch.signal.aborted) return;
          if (result.ownerId !== userId) throw new Error('Contradictory complete statistics owner');
          setState({
            ownerId: userId!, completeMode, sessionScope, trainingFields,
            races: result.races.slice(0, 150), ghostSessions: result.ghostSessions.slice(0, 150),
            completeStatistics: { races: result.races, ghostSessions: result.ghostSessions, performance: result.performance },
            loading: false, error: null,
          });
          return;
        }
        // Filter before limiting so hidden legacy rows cannot displace current results.
        const readDuels = () => withRequestDeadline(signal => supabase.from('duel_results')
            .select('duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json,duels!inner(target_distance_m)')
            .eq('user_id', userId).in('duels.target_distance_m', SPRINT_DISTANCES).order('created_at', { ascending: false }).order('duel_id', { ascending: false }).limit(150).abortSignal(signal), 15000, batch.signal);
        // Home and personal results do not use Ghost acceleration. Ask
        // directly for the shared 13 columns even on an older schema.
        const readPerformance = () => withRequestDeadline(signal => supabase.from('ghost_run_sessions')
            .select('id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted,max_accel_mps2')
            .eq('user_id', userId).in('target_distance_m', SPRINT_DISTANCES).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(150).abortSignal(signal), 15000, batch.signal);
        const readTimes = () => withRequestDeadline(signal => supabase.from('ghost_run_sessions')
            .select('id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted')
            .eq('user_id', userId).in('target_distance_m', SPRINT_DISTANCES).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(150).abortSignal(signal), 15000, batch.signal);
        const [ownResultResponse, initialGhostResponse] = await Promise.all([
          readDuels(),
          trainingFields==='times' ? readTimes() : readPerformance(),
        ]);
        if (!active) return;
        if (ownResultResponse.error) throw ownResultResponse.error;
        // Only the richer query can fail because acceleration is absent.
        const ghostResponse = trainingFields==='performance' &&
          isMissingGhostAccelerationRead(initialGhostResponse.status, initialGhostResponse.error)
          ? await readTimes() : initialGhostResponse;
        if (!active) return;
        if (ghostResponse.error) throw ghostResponse.error;
        if (!Array.isArray(ownResultResponse.data) || !Array.isArray(ghostResponse.data)) {
          throw new Error('Invalid history response');
        }
        if (!hasUniqueOwnedHistoryRows(ownResultResponse.data, 'duel_id', userId!) ||
            !hasUniqueOwnedHistoryRows(ghostResponse.data, 'id', userId!)) {
          throw new Error('Contradictory personal history response');
        }
        if (!hasValidGhostHistoryMeasurements(ghostResponse.data)) throw new Error('Invalid Ghost Run measurement history');
        const own = ownResultResponse.data as StoredDuelResult[];
        const ids = Array.from(new Set(own.map(row => row.duel_id).filter(Boolean)));
        let duels: StoredDuel[] = [];
        if (ids.length) {
          const response = await withRequestDeadline(signal => supabase.from('duels')
            .select('id,status,target_distance_m,host_user_id,challenger_user_id,created_at')
            .in('id', ids).abortSignal(signal), 15000, batch.signal);
          if (!active) return;
          if (response.error) throw response.error;
          if (!Array.isArray(response.data)) throw new Error('Invalid duel history response');
          if (!hasRequestedDuelMetadata(response.data, ids, userId!)) throw new Error('Contradictory duel history response');
          duels = response.data as StoredDuel[];
        }
        // Validate ownership before filtering. Never fetch the other runner's
        // details for a distance which is no longer shown.
        duels = duels.filter(duel => isSprintDistance(duel.target_distance_m));
        const completed = duels.filter(duel => duel.status === 'completed');
        const batched = import.meta.env.VITE_HISTORY_PAIR_BATCH_ENABLED === 'true'
          ? await getHistoryPairBatch(supabase, completed.map(duel => duel.id), batch.signal)
          : null;
        if (!active) return;
        const pairedResults = batched ?? new Map<string, readonly PairedResult[]>();
        if (batched === null) {
          // Cap simultaneous RPCs to avoid a burst of up to 150 requests on focus/reload.
          const pairResponses = await mapWithConcurrency(completed, 4, async duel => {
            if (!active) throw new Error('Retired history request');
            const response = await withRequestDeadline(signal => supabase.rpc('get_duel_results', { p_duel_id: duel.id }).abortSignal(signal), 15000, batch.signal);
            if (response.error) throw response.error;
            // Fail inside the worker so malformed responses stop queued RPCs.
            if (!Array.isArray(response.data)) throw new Error('Invalid paired history response');
            return response;
          });
          if (!active) return;
          for (let i = 0; i < completed.length; i++) {
            const response = pairResponses[i];
            pairedResults.set(completed[i].id, response.data as PairedResult[]);
          }
        }
        let archive: RaceHistoryItem[] = [];
        if (import.meta.env.VITE_ACCOUNT_DELETION_REQUESTS_ENABLED === 'true') {
          const response = await withRequestDeadline(signal => supabase.from('archived_personal_duel_times')
            .select('id,user_id,occurred_at,target_distance_m,time_ms,steps_count,distance_m')
            .eq('user_id', userId).in('target_distance_m', SPRINT_DISTANCES).order('occurred_at', { ascending:false }).order('id', { ascending: false }).limit(150).abortSignal(signal), 15000, batch.signal);
          if (response.error) throw response.error;
          if (!active) return;
          if (!Array.isArray(response.data)) throw new Error('Invalid archived history response');
          if (!hasUniqueOwnedHistoryRows(response.data, 'id', userId!)) throw new Error('Contradictory archived history response');
          archive = archivedPersonalTimes(response.data as StoredArchivedPersonalTime[]).filter(row => isSprintDistance(row.distanceM));
        }
        if (active) setState({
          ownerId: userId!, completeMode, sessionScope, trainingFields, hasBoundedHistory: true,
          races: [...raceHistoryFromServer(userId!, own, duels, pairedResults), ...archive]
            .sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt)).slice(0,150),
          ghostSessions: (ghostResponse.data as StoredGhostSession[]).filter(row => isSprintDistance(row.target_distance_m)),
          loading: false, error: null,
        });
      } catch {
        // Stop remaining reads in this failed batch without retiring its successor.
        batch.abort();
        if (active) setState({
          ownerId: userId!, completeMode, sessionScope, trainingFields,
          races: [], ghostSessions: [], loading: false,
          error: completeMode ? 'Vollständige Statistik konnte nicht geladen werden. Bitte erneut versuchen.'
            : 'Deine gespeicherten Ergebnisse konnten nicht geladen werden. Bitte erneut versuchen.',
        });
      } finally {
        controller.signal.removeEventListener('abort', retireBatch);
      }
    }
    const queue = createFinishRefresh(read, () => {});
    const request = () => { void queue.refresh(true); };
    requestRefresh.current = request;
    const retireSession = () => {
      active = false;
      queue.close();
      controller.abort();
      setState({ ...EMPTY, ownerId: userId!, completeMode, sessionScope, trainingFields,
        error: 'Deine Sitzung hat sich geändert. Bitte erneut anmelden.' });
    };
    if (sessionScope?.aborted) retireSession();
    else {
      sessionScope?.addEventListener('abort', retireSession, { once: true });
      void queue.refresh();
    }
    const stopVisibleRefresh = subscribeVisibleRefresh(request, window, document, { pageRestore: true });
    return () => {
      active = false;
      queue.close();
      controller.abort();
      if (requestRefresh.current === request) requestRefresh.current = null;
      sessionScope?.removeEventListener('abort', retireSession);
      stopVisibleRefresh();
    };
  }, [userId, refresh, completeMode, sessionScope, trainingFields]);

  // Calendar boundaries and clock corrections must update existing records
  // even when the screen stays open. This clock does not trigger network reads.
  useEffect(() => {
    if (!userId) return;
    const tick = () => {
      if (document.visibilityState === 'visible') tickClock(n => n + 1);
    };
    const timer = window.setInterval(tick, 60_000);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [userId]);

  // Effects run after render. Never expose a previous account's history even
  // for the first render after a switch or while the new account is loading.
  const visibleState = state.ownerId === (userId || null) && Boolean(state.completeMode) === completeMode && state.sessionScope === sessionScope && state.trainingFields === trainingFields ? state : userId ? LOADING : EMPTY;
  const completeStatistics = visibleState.loading || visibleState.error ? undefined : visibleState.completeStatistics;
  const statisticsRaces = completeStatistics?.races ?? visibleState.races;
  const statisticsGhostSessions = completeStatistics?.ghostSessions ?? visibleState.ghostSessions;
  const now = useMemo(() => new Date(), [statisticsRaces, statisticsGhostSessions, clockRevision]);
  const totals = useMemo(() => {
    return calculateActivityTotals(statisticsRaces, statisticsGhostSessions, currentLocalWeekStart(now), now.getTime());
  }, [statisticsRaces, statisticsGhostSessions, now]);

  return { races: visibleState.races, ghostSessions: visibleState.ghostSessions,
    loading: visibleState.loading, error: visibleState.error, totals, refresh, now,
    statisticsRaces, statisticsGhostSessions, completePerformance: completeStatistics?.performance ?? null,
    statisticsComplete: Boolean(completeStatistics),
    hasBoundedHistory: visibleState.hasBoundedHistory === true && !sessionScope?.aborted };
}

