declare const __RUNNIT_REVIEWED_REPLAY__:boolean;
import {legacySprint60} from '../../lib/legacySprint60';
import { isSprintDistance } from '../../lib/sprintDistance';
import { displayRunnerName } from '../../lib/displayRunnerName';
import { useDuelRematch, type DuelRematch } from '../../hooks/useDuelRematch';
import AccountReplay from './AccountReplay';
import DuelPairReplay from './DuelPairReplay';
import { confirmedDuelReplay, type ReplayIssue, type SprintGhost } from '../../lib/sprintGhost';
import { ArrowLeft, Check, CircleHelp, Clock3, Flag, Info, RefreshCw, ShieldEllipsis, X } from 'lucide-react';
import Result from '../../street/Result';
import { pendingTrace } from '../../street/live/pendingTrace';
import { sessionOwner } from '../../street/api';
import DuelReceipt from '../../street/live/DuelReceipt';
import type { SelectSolo } from '../../hooks/useSoloComparison';
import AccountDuelFinish from './AccountDuelFinish';
import { DuelSoloGoal } from '../../street/ui/FinishBoard';
import { duelComparison, formatRaceSeconds } from '../../lib/raceTimeDisplay';
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createMeasurementLifetime } from '../../lib/measurementLifetime';
import { exportRaceDiagnostic, diagnosticExportMessage } from '../../lib/ghostDiagnosticExport';
import type { DuelReferenceReport } from '../../lib/duelGpsMeasurement';
import type { RhythmDiagnosticReader } from '../../lib/rhythmRaceDiagnostic';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getDuelResults } from '../../db/getDuelResults';
import { playArcadeFinishSfx } from '../../lib/arcadeRaceAudio';

import { determineDuelOutcome, validateDuelResultRows } from '../../lib/duelOutcome';
import type { createDuelStartLatch } from '../../lib/duelStartLatch';
import { createDuelFinishEvidence, finishSnapshot, nextDuelReadFailure } from '../../lib/duelFinishEvidence';
import { createFinishRefresh } from '../../lib/finishRefresh';
import { subscribeVisibleRefresh } from '../../lib/visibleRefresh';
import { raceForeground } from '../../lib/raceForeground';
import { withRequestDeadline } from '../../lib/requestDeadline';

export type DuelResultRow = {
  user_id: string;
  username: string | null;
  time_ms: number;
  distance_m?: number | null;
  steps_count?: number | null;
  max_speed_mps?: number | null;
  max_accel_mps2?: number | null;
  eligible?: 0 | 1;
  trace_complete?: boolean;
};

type Status = 'loading' | 'matched' | 'completed' | 'abandoned' | 'unavailable' | 'unexpected';
// Each uncertain write (including a restored payload) gets a new identity.
// A read started before that attempt cannot authorize a manual retry.
export type FinishSubmissionError = string | { unconfirmed: true } | null;
type Props = {
  supabase: SupabaseClient;
  duelId: string;
  userId: string;
  targetDistanceM: number;
  isDemo: boolean;
  streetRace: boolean;
  audioEnabled: boolean;
  submissionError: FinishSubmissionError;
  onRetryLocal?: () => void;
  startedAt: number;
  replay?: SprintGhost | null;
  replayIssue?: ReplayIssue | null;
  referenceReport?: DuelReferenceReport;
  rhythmDiagnosticReader?: RhythmDiagnosticReader;
  onRetrySubmit: (canWrite: () => boolean) => Promise<void>;
  onAbort: (canWrite: () => boolean) => Promise<void>;
  onClose: () => void;
  matchesStartedRace: ReturnType<typeof createDuelStartLatch>['matchesStartedRace'];
  rematchSession?: AbortSignal;
  selectSolo?: SelectSolo;
  onRematch?: (draft:DuelRematch)=>void;
};

const replayHelp: Record<ReplayIssue, string> = {
  start: 'Die GPS-Position zum Start fehlt. Warte vor dem nächsten Ready-Check auf ein stabiles Signal.',
  interrupted: 'Für ein Replay braucht RUNNIT eine durchgehende Aufzeichnung.',
  background: 'RUNNIT war im Hintergrund. Lass die App beim nächsten Duell geöffnet.',
  location: 'Die Ortung war unterbrochen. Prüfe vor dem nächsten Start das GPS-Signal.',
  permission: 'Standortzugriff verweigert. Prüfe vor dem nächsten Start die Freigabe für RUNNIT.',
  gap: 'Das GPS-Signal ist zu lange ausgefallen. Versuche es unter freiem Himmel erneut.',
  incomplete: 'Die aufgezeichneten Messpunkte reichen für eine zuverlässige Rekonstruktion nicht aus.',
};

function displayTime(ms: number | null | undefined) {
  return Number.isFinite(ms) && (ms ?? 0) > 0 ? formatRaceSeconds(ms as number) + 's' : '—';
}

export default function DuelFinishScreen({
  supabase, duelId, userId, targetDistanceM, isDemo, streetRace, audioEnabled, submissionError, referenceReport, rhythmDiagnosticReader,
  onRetryLocal, onRetrySubmit, onAbort, onClose, matchesStartedRace, rematchSession, onRematch, selectSolo, startedAt, replay: liveReplay, replayIssue,
}: Props) {
  const [status, setStatus] = useState<Status>(isDemo ? 'completed' : 'loading');
  const [confirmedTarget, setConfirmedTarget] = useState<number>();
  const [rows, setRows] = useReducer(finishSnapshot<DuelResultRow>, []);
  const [hostId, setHostId] = useState<string | null>(null);
  const [challengerId, setChallengerId] = useState<string | null>(null);
  const [readFailure, setFetchError] = useReducer(nextDuelReadFailure, null);
  const fetchError = readFailure?.message;
  const [retryBusy, setRetryBusy] = useState(false);
  const [localRetried, setLocalRetried] = useState(false);
  const [abortBusy, setAbortBusy] = useState(false);
  const activeSprint = isSprintDistance(targetDistanceM);
  const streetFinish = import.meta.env.MODE === 'street' && !isDemo && activeSprint;
  // Retain this view's copy for the result player after acknowledgement.
  const restored = useMemo(() => streetFinish && sessionOwner() === userId
    ? pendingTrace.read({userId, duelId, startedAt, targetDistanceM}) : undefined,
    [streetFinish, userId, duelId, startedAt, targetDistanceM]);
  const replay = restored ?? liveReplay;
  const [minimized, minimize] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [savedMs, setSavedMs] = useState<number>();
  const [confirmAbort, setConfirmAbort] = useState(false);
  const [abortError, setAbortError] = useState<string | null>(null);
  const [exportPending, setExportPending] = useState(false);
  const [exportError, setExportError] = useState('');
  const exportPendingRef = useRef(false);
  const exportLifetime = useRef(createMeasurementLifetime());
  useLayoutEffect(() => {
    const lifetime = exportLifetime.current;
    lifetime.open();
    exportPendingRef.current = false;
    setExportPending(false);
    setExportError('');
    return () => lifetime.close();
  }, [duelId, userId, referenceReport, rhythmDiagnosticReader]);
  const refreshResults = useRef<(reason?: 'lost-abort') => Promise<void>>(async () => {});
  const uncertain = typeof submissionError === 'object' ? submissionError : null;
  const uncertainRef = useRef(uncertain);
  const [verifiedAttempt, setVerifiedAttempt] = useState<{ attempt: typeof uncertain; signal: AbortSignal } | null>(null);
  useLayoutEffect(() => { uncertainRef.current = uncertain; }, [uncertain]);
  const playedRef = useRef(false);
  const pendingActionRef = useRef<'retry' | 'abort' | null>(null);

  useEffect(() => {
    if (playedRef.current) return;
    playedRef.current = true;
    if (activeSprint && audioEnabled && !document.hidden) playArcadeFinishSfx();
  }, [audioEnabled, activeSprint]);

  useEffect(() => {
    if (uncertain && !isDemo) void refreshResults.current();
  }, [uncertain, isDemo]);

  useEffect(() => {
    if (isDemo) return;
    let active = true;
    const foreground = raceForeground();
    let terminalConfirmed = '';
    const evidence = createDuelFinishEvidence(targetDistanceM);
    let recoveryController = new AbortController();
    const request = createFinishRefresh(async () => {
      if (!foreground.visible() || !stopVisibleRefresh.canPoll()) return;
      if (recoveryController.signal.aborted) recoveryController = new AbortController();
      const attemptAtReadStart = uncertainRef.current;
      const duelResponse = await withRequestDeadline(signal => supabase.from('duels')
        .select('id, status, host_user_id, challenger_user_id, target_distance_m, start_at')
        .abortSignal(signal).eq('id', duelId).maybeSingle(), 15000, recoveryController.signal);
      if (!active || recoveryController.signal.aborted) return;
      if (duelResponse.error) {
        setFetchError('Rennstatus konnte nicht geladen werden.');
        return;
      }
      const duel = duelResponse.data;
      // A mismatched response is a read failure, not confirmed access loss
      // or a terminal transition for the requested duel.
      if (duel && duel.id !== duelId) {
        setFetchError('Rennstatus konnte nicht eindeutig bestätigt werden.');
        return;
      }
      if (!duel || (duel.host_user_id !== userId && duel.challenger_user_id !== userId)) {
        // A hidden row invalidates the display, never the pending finish.
        // Keep the last terminal state and evidence across temporary RLS gaps.
        setConfirmedTarget(undefined);
        setRows([]);
        setHostId(null);
        setChallengerId(null);
        setStatus('unavailable');
        setFetchError(duel ? 'Du bist kein Teilnehmer dieses Rennens.' : 'Der Rennstatus fehlt gerade. Wir prüfen ihn erneut.');
        return;
      }
      // Terminal server states are mutually exclusive. Retain the exact first
      // confirmed state on any contradictory read, including the other terminal state.
      if (terminalConfirmed && duel.status !== terminalConfirmed) {
        setFetchError('Der Rennstatus ist widersprüchlich.');
        return;
      }
      if (duel.status !== 'matched' && duel.status !== 'completed' && duel.status !== 'abandoned') {
        setFetchError('Rennstatus konnte nicht bestätigt werden.');
        return;
      }
      if (!matchesStartedRace(duel) || !evidence.acceptsRace(duel)) {
        setConfirmedTarget(undefined);
        setRows([]);
        setHostId(null);
        setChallengerId(null);
        setStatus('unavailable');
        setFetchError('Start, Distanz oder Teilnehmer sind widersprüchlich. Wir prüfen erneut.');
        return;
      }
      // A confirmed cancellation is terminal even if the results RPC is unavailable.
      if (duel.status === 'abandoned') {
        terminalConfirmed = 'abandoned';
        setRows([]);
        setHostId(duel.host_user_id);
        setChallengerId(duel.challenger_user_id);
        setStatus('abandoned');
        setFetchError(null);
        return;
      }
      // Completion is authoritative even if the results request fails or hangs.
      // Allow a local exit while continuing to poll for the two stored times.
      if (duel.status === 'completed') {
        // A matched RPC can race the server transition and return two times.
        // Clear that display before announcing completion, retaining the
        // observed times in evidence for the next consistency check.
        if (!terminalConfirmed) setRows([]);
        terminalConfirmed = 'completed';
        setHostId(duel.host_user_id);
        setChallengerId(duel.challenger_user_id);
        setStatus('completed');
      }
      const resultsResponse = await getDuelResults(supabase, duelId, recoveryController.signal);
      if (!active || recoveryController.signal.aborted) return;
      if (resultsResponse.error) {
        setFetchError('Rennstatus konnte nicht geladen werden.');
        return;
      }
      if (!Array.isArray(resultsResponse.data)) {
        setFetchError('Rennergebnisse konnten nicht eindeutig geladen werden.');
        return;
      }
      // Do not replace a confirmed snapshot with contradictory participant rows.
      if (validateDuelResultRows(resultsResponse.data as DuelResultRow[], duel.host_user_id, duel.challenger_user_id) === null) {
        setFetchError('Widersprüchliche Rennergebnisse.');
        return;
      }
      if (!evidence.acceptsTimes(resultsResponse.data)) {
        setFetchError('Bereits bestätigte Zeiten fehlen oder weichen ab.');
        return;
      }
      setHostId(duel.host_user_id);
      setChallengerId(duel.challenger_user_id);
      setStatus(duel.status === 'completed' ? 'completed'
        : duel.status === 'matched' ? 'matched' : 'unexpected');
      // A reported distance_m is the observed fix beyond the line. Only the
      // duel itself defines the target at the interpolated finish time.
      setConfirmedTarget(duel.status === 'completed' ? duel.target_distance_m : undefined);
      setRows(resultsResponse.data as DuelResultRow[]);
      setVerifiedAttempt({ attempt: attemptAtReadStart, signal: recoveryController.signal });
      setFetchError(null);
    }, () => {
      if (active && !recoveryController.signal.aborted) setFetchError('Rennstatus konnte nicht geladen werden.');
    });
    const refresh = request.refresh;
    refreshResults.current = reason => {
      if (reason === 'lost-abort' && active) {
        // Even a read started just before a lost reply can still say matched.
        recoveryController.abort();
        setVerifiedAttempt(null);
      }
      return request.refreshAndWait();
    };
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(true); };
    const stopVisibleRefresh = subscribeVisibleRefresh(onVisible, window, document, {
      pageRestore: true,
      onSuspend() {
        // A missing receipt is only evidence from this foreground session.
        // Keep confirmed times, the pending payload and any in-flight write.
        recoveryController.abort();
        setVerifiedAttempt(null);
        setConfirmAbort(false);
      },
    });
    void refresh();
    const timer = window.setInterval(() => {
      if (stopVisibleRefresh.canPoll()) void refresh();
    }, 3000);
    return () => {
      active = false;
      request.close();
      recoveryController.abort();
      window.clearInterval(timer);
      stopVisibleRefresh();
    };
  }, [supabase, duelId, userId, isDemo, targetDistanceM, matchesStartedRace]);

  const validatedResults = validateDuelResultRows(rows, hostId, challengerId);
  const uniqueResults = validatedResults ?? [];
  const resultDataError = (status === 'matched' || status === 'completed') && !isDemo && validatedResults === null
    ? 'Widersprüchliche Rennergebnisse. Die Anzeige versucht es erneut.' : null;
  const outcome = determineDuelOutcome(uniqueResults, userId, status);
  const completed = isDemo || outcome !== 'pending';
  const terminalWithoutResult = status === 'abandoned' || status === 'unavailable' ||
    (status === 'completed' && !completed);
  const mine = uniqueResults.find(row => row.user_id === userId);
  const other = uniqueResults.find(row => row.user_id !== userId);
  // A validated server result takes precedence over a lost write response.
  // Only offer another write while the player's stored time is unconfirmed.
  const ownTimeConfirmed = status === 'matched' && mine !== undefined;
  const confirmed = import.meta.env.MODE === 'street' && !isDemo && activeSprint && status === 'completed' && completed && mine && other;
  const consistent = replay && replay.timeMs === mine?.time_ms && replay.points[replay.points.length - 1]?.m === targetDistanceM;
  const waiting = streetFinish && status === 'matched' && mine !== undefined;
  const hasReceipt = mine?.trace_complete === true || (savedMs !== undefined && savedMs === mine?.time_ms);
  const showReceipt = streetFinish && mine?.distance_m === targetDistanceM &&
    (status === 'matched' || status === 'completed');
  const comparable = mine?.eligible === 1 && other?.eligible === 1;
  const traceAtRisk = streetFinish && status === 'completed' && replay && !hasReceipt && !comparable;
  useEffect(() => {
    if (streetFinish && (hasReceipt || comparable || status === 'abandoned')) {
      pendingTrace.discard(userId, duelId);
    }
  }, [status, hasReceipt, comparable, streetFinish, userId, duelId]);
  const showFinishStage = streetFinish && !comparable && (
    status === 'loading' || status === 'matched' || (status === 'completed' && (!completed || !!traceAtRisk))
  );
  const podium = !!confirmed && !traceAtRisk;
  const resultTitle = isDemo ? 'TESTLAUF!' : outcome === 'won' ? 'DU GEWINNST!'
    : outcome === 'lost' ? 'DU VERLIERST!' : outcome === 'tie' ? 'UNENTSCHIEDEN!'
      : status === 'abandoned' ? 'DUELL ABGEBROCHEN!'
        : status === 'unavailable' ? 'STATUS OFFEN' : 'ZIEL ERREICHT!';
  // Only the validated two-row snapshot can award a podium. Keep the
  // preview receipt and its test-service calls entirely separate.
  const regular = streetRace && !isDemo && !streetFinish;
  // Let a runner use the map during a prolonged outage without dismissing
  // the race or exposing an unsafe cancellation. Keep unsaved local data in view.
  const canMinimize = status === 'unavailable' || (regular && !onRetryLocal && !!readFailure?.repeated &&
    (status === 'loading' || status === 'matched') && !abortBusy && !retryBusy);
  useEffect(() => {
    if (!canMinimize) minimize(false);
  }, [canMinimize]);
  const verifySave = !!uncertain && !ownTimeConfirmed && !completed && !terminalWithoutResult;
  // An empty read can authorize a resend for current sprints only. On 951
  // a retry for an older target could otherwise create a brand-new result.
  const receiptSignal = verifiedAttempt?.signal;
  const currentReceipt = !!verifiedAttempt && !verifiedAttempt.signal.aborted &&
    (!uncertain || verifiedAttempt.attempt === uncertain || ownTimeConfirmed);
  const mayRetry = activeSprint && currentReceipt;
  const awaitingResult = regular && ownTimeConfirmed;
  const showStatus = awaitingResult || verifySave;
  // Only a successful read with our stored time can show the other time
  // as outstanding. A failed refresh says nothing about the rival's run.
  const pendingCards = regular && (status === 'loading' || status === 'matched');
  const missingMine = pendingCards && !mine;
  const missingOther = pendingCards && !other;
  const awaitingOther = missingOther && awaitingResult && currentReceipt && !readFailure && !resultDataError;
  // A results read can already contain both times while the preceding
  // duel read still says matched. Never offer cancellation in this gap.
  const awaitingVerdict = awaitingResult && other !== undefined;
  const mayAbort = status === 'matched' && currentReceipt && !fetchError && !resultDataError && !(mine && other);
  const retryAllowed = mayAbort && mayRetry && !ownTimeConfirmed && !!submissionError;
  // Keep the permission stable over identical polls. Revoke it permanently
  // for a pending auth check if the screen, foreground or available actions change.
  const actions = useRef<{ abort: boolean; retry: boolean } | null>(null);
  useLayoutEffect(() => {
    actions.current = { abort: mayAbort, retry: retryAllowed };
    if (!mayAbort) setConfirmAbort(false);
    if (currentReceipt) setAbortError(null);
    return () => { actions.current = null; };
  }, [mayAbort, retryAllowed, currentReceipt, receiptSignal]);
  const capturePermission = (action: 'abort' | 'retry') => {
    const allowed = actions.current;
    return () => !!allowed?.[action] && actions.current === allowed &&
      !!receiptSignal && !receiptSignal.aborted && raceForeground().visible();
  };
  // A saved finish is distinct from a completed duel. Recovery never awards
  // a podium or exposes the retired distance, including between the two reads.
  const recoveryTitle = completed ? 'Duell abgeschlossen'
    : status === 'abandoned' ? 'Duell abgebrochen'
    : status === 'unavailable' ? 'Status offen'
    : status === 'completed' || awaitingVerdict ? 'Ergebnis ausstehend'
    : ownTimeConfirmed ? 'Im Ziel' : 'Duell prüfen';
  const RecoveryIcon = completed ? Flag : status === 'abandoned' ? X : ownTimeConfirmed ? Check : Clock3;
  // Match the final pair's precision while leaving placement to the completed duel.
  const pendingTimes = awaitingVerdict && mine && other ? duelComparison(mine.time_ms, other.time_ms) : null;
  const [checking, setChecking] = useState(false);
  const statusButton = useRef<HTMLButtonElement>(null);
  const abortActions = useRef<HTMLDivElement | null>(null);
  const returnFocus = useRef(false);
  // React detaches the ref before removing the focused button or its dialog.
  const trackAbortActions = useCallback((node: HTMLDivElement | null) => {
    returnFocus.current = !node && !!abortActions.current?.contains(document.activeElement);
    abortActions.current = node;
  }, []);
  useLayoutEffect(() => {
    if (!awaitingVerdict || checking) return;
    setConfirmAbort(false);
    if (returnFocus.current && document.activeElement === document.body) statusButton.current?.focus({preventScroll:true});
    returnFocus.current = false;
  }, [awaitingVerdict, checking]);
  const checkStatus = async () => {
    if (checking || !showStatus || pendingActionRef.current !== null) return;
    setChecking(true);
    try { await refreshResults.current(); }
    finally { setChecking(false); }
  };
  const pair = activeSprint && regular && status === 'completed' && confirmedTarget === targetDistanceM &&
    outcome !== 'pending' && mine && other;
  const [lastReplay, rememberReplay] = useState<SprintGhost>();
  const ownReplay = activeSprint && regular && !replayIssue
    ? confirmedDuelReplay(status, targetDistanceM, mine?.time_ms, liveReplay, lastReplay) : undefined;
  useLayoutEffect(() => { rememberReplay(ownReplay); }, [ownReplay]);
  const measurementNotice = 'GPS und Zeitmessung experimentell · Keine offizielle Wertung';
  const rematch=useDuelRematch(supabase,userId,rematchSession,
    pair && onRematch ? other.user_id : undefined,targetDistanceM);
  const canExportDiagnostic = activeSprint && !isDemo && status !== 'unavailable' && referenceReport?.targetMeters === targetDistanceM;
  const exportJson = async () => {
    if (!canExportDiagnostic || !referenceReport || exportPendingRef.current || !exportLifetime.current.isActive()) return;
    const isLive = exportLifetime.current.capture();
    setExportError('');
    exportPendingRef.current = true;
    setExportPending(true);
    try {
      const report = rhythmDiagnosticReader ? { ...referenceReport, rhythm_diagnostic: rhythmDiagnosticReader() } : referenceReport;
      await exportRaceDiagnostic(window, JSON.stringify(report), targetDistanceM, 'duel');
    } catch (error) {
      if (isLive()) setExportError(diagnosticExportMessage(error));
    } finally {
      if (isLive()) {
        exportPendingRef.current = false;
        setExportPending(false);
      }
    }
  };
  const retrySubmission = async () => {
    if (retryBusy || completed || terminalWithoutResult || ownTimeConfirmed) return;
    if (status !== 'matched' || fetchError || resultDataError || !mayRetry || checking) return;
    // A previous render's handler may run before React commits the pause.
    const canWrite = capturePermission('retry');
    if (!canWrite()) return;
    if (pendingActionRef.current !== null) return;
    pendingActionRef.current = 'retry';
    setRetryBusy(true);
    try { await onRetrySubmit(canWrite); }
    finally {
      pendingActionRef.current = null;
      setRetryBusy(false);
    }
  };
  const abort = async () => {
    if (abortBusy || completed || terminalWithoutResult) return;
    if (awaitingVerdict || checking) return;
    const canWrite = capturePermission('abort');
    if (!canWrite()) return;
    if (pendingActionRef.current !== null) return;
    pendingActionRef.current = 'abort';
    setAbortBusy(true);
    setAbortError(null);
    try { await onAbort(canWrite); }
    catch {
      setAbortError('Abbruch noch offen. Wir prüfen den Rennstatus, sobald du wieder verbunden bist.');
      void refreshResults.current('lost-abort');
    } finally {
      pendingActionRef.current = null;
      setConfirmAbort(false);
      setAbortBusy(false);
    }
  };

  // Stay mounted on the map so a reconnect can restore the same result
  // without retiring the active duel, pending time or in-memory replay.
  if (canMinimize && minimized) return (
    <button type="button" className="race-arcade-resume" onClick={()=>{
      minimize(false);
      void refreshResults.current();
    }}>1v1 · Ergebnis prüfen</button>
  );

  return (
    <div className="race-arcade-screen race-arcade-finish"
      onClickCapture={event => {
        if (exportPendingRef.current) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      data-awaiting={verifySave ? 'save' : awaitingResult ? (awaitingVerdict ? 'verdict' : 'opponent') : undefined}
      data-verdict={!activeSprint ? 'recovery' : regular ? outcome : undefined}
      data-podium={podium || (pair ? true : undefined)} data-waiting={showFinishStage || undefined} role="dialog" aria-modal="true" aria-labelledby="duel-finish-title">
      <div className="race-arcade-light race-arcade-light-a" aria-hidden="true" />
      <div className="race-arcade-light race-arcade-light-b" aria-hidden="true" />
      <div className="race-arcade-shell">
        {!activeSprint ? <>
          <div className="duel-finish-brand"><img alt="RUNNIT" src="/street/wordmark.svg"/><span>Konto</span></div>
          <div className="duel-finish-hero" aria-live="polite">
            <RecoveryIcon className="duel-recovery-icon" aria-hidden strokeWidth={2.5}/>
            <h2 id="duel-finish-title">{recoveryTitle}</h2>
            {!terminalWithoutResult && <p>{awaitingVerdict ? 'Beide Zeiten gespeichert' : completed || ownTimeConfirmed ? 'Deine Zeit ist gespeichert' : 'Bestätigung offen'}</p>}
          </div>
        </> : <>
        {regular && !pair ? <div className="duel-finish-brand">
          <img alt="RUNNIT" src="/street/wordmark.svg" />
          <span>1V1 · {targetDistanceM} m</span>
        </div> : podium || pair ? <div className="st-finish-nav">
          <button type="button" className="aero-glass" onClick={onClose} aria-label="Ergebnis schließen und zur Karte">
            <ArrowLeft size={24} aria-hidden/>
          </button>
          <img alt="RUNNIT" src="/street/wordmark.svg"/>
        </div> : <div className="race-arcade-topline"><span>RUNNIT // RACE RESULTS</span><span>{showFinishStage ? '1V1 · '+targetDistanceM+' M' : '1V1'}</span></div>}
        {showFinishStage && <div className="st-wait-hero">
          <div className="st-verdict">
            <h2 id="duel-finish-title">Im Ziel</h2>
            <b>{mine ? displayTime(mine.time_ms).replace('.', ',') : targetDistanceM+' m'}</b>
          </div>
        </div>}
        {showReceipt && !comparable && <DuelReceipt key={JSON.stringify([userId,duelId,mine.time_ms])}
          userId={userId} duelId={duelId} distance={targetDistanceM} replay={consistent && (liveReplay || mine.trace_complete === false) ? replay : undefined}
          stored={hasReceipt} onSaved={setSavedMs} waiting={waiting} check={refreshResults.current}/>}
        {pair && mine && other ? <AccountDuelFinish key={JSON.stringify([userId,duelId])}
          userId={userId} distance={targetDistanceM} ms={mine.time_ms} opponentMs={other.time_ms}
          opponent={displayRunnerName(rematch?.peer.name ?? other.username)} peakMps={mine.max_speed_mps} steps={mine.steps_count}
          onRematch={rematch && onRematch ? ()=>onRematch({
            ...rematch, ownDuelTime:duelComparison(mine.time_ms,other.time_ms).mine
          }) : undefined}
          sound={audioEnabled} onClose={onClose}/>
        : regular ? <div className="duel-finish-hero" aria-live="polite">
          <h2 id="duel-finish-title">{resultTitle}</h2>
          {!terminalWithoutResult && <p>{awaitingVerdict ? 'Beide Zeiten gespeichert' : ownTimeConfirmed ? 'Deine Zeit ist gespeichert' : 'Zeit wird geprüft'}</p>}
        </div> : showFinishStage ? null : confirmed ? <>
          <h2 id="duel-finish-title" className="sr-only">Duellergebnis</h2>
          <Result onExitDuel={podium ? onClose : undefined} userId={userId} duelId={duelId} mode="duel" distance={targetDistanceM}
            ms={mine.time_ms} points={consistent ? replay.points : undefined}
            speed={mine.max_speed_mps} accel={mine.max_accel_mps2} steps={mine.steps_count}
            opponentMs={comparable ? other.time_ms : undefined} />
          {!comparable && <p className="race-arcade-finish-note" role="status">
            Vergleich offen. Für die Testwertung müssen beide Laufspuren vorliegen.
          </p>}
          {!consistent && !hasReceipt && <p className="race-arcade-finish-note">Auf diesem Gerät ist kein vollständiger GPS-Verlauf für das Replay verfügbar.
            {replayIssue && <> {replayHelp[replayIssue]}</>}
          </p>}
        </> : <>
        <div className="race-arcade-finish-flag" aria-hidden="true">🏁</div>
        <h2 id="duel-finish-title" className="race-arcade-finish-title">{resultTitle}</h2>
        <p className="race-arcade-sound-caption">
          {completed ? 'RESULTS // RACE COMPLETE' : status === 'unavailable' ? 'STATUS OFFEN' : terminalWithoutResult ? 'RESULTS // CLOSED' : 'FINISH // WAITING FOR RIVAL'}
        </p>

        <div className="race-arcade-finish-result">
          <p className="race-arcade-finish-label">1V1 DUELL · {targetDistanceM} M</p>
          {completed && !isDemo ? (
            <p className="race-arcade-finish-time">{displayTime(mine?.time_ms)}</p>
          ) : (
            <p className="race-arcade-finish-time">{isDemo ? 'DEMO' : terminalWithoutResult ? '—' : 'FINISH'}</p>
          )}
          <p className="race-arcade-finish-label">
            {isDemo ? 'NICHT GEWERTETER TESTLAUF' : completed ? 'DEINE ZEIT' : terminalWithoutResult ? 'KEIN BESTÄTIGTES ERGEBNIS' : 'ERGEBNIS WIRD ERMITTELT'}
          </p>
        </div>

        </>}
        {!isDemo && !confirmed && !pair && !showFinishStage && (
          <div className="race-arcade-result-versus" aria-live="polite">
            <div className={'race-arcade-result-runner ' + (outcome === 'won' ? 'winner' : '')}>
              <span>{missingMine ? 'DU' : <>DU · {displayRunnerName(mine?.username)}</>}</span>
              {missingMine
                ? <strong data-time-status="unconfirmed"><ShieldEllipsis size={20} aria-hidden/>Bestätigung offen</strong>
                : <strong>{pendingTimes?.mine ?? (regular ? displayTime(mine?.time_ms).replace('.', ',') : displayTime(mine?.time_ms))}</strong>}
              <small>{outcome === 'won' ? '1. PLATZ' : outcome === 'tie' ? 'GLEICHSTAND' : 'DEINE ZEIT'}</small>
            </div>
            <div className="race-arcade-result-vs">VS</div>
            <div className={'race-arcade-result-runner ' + (outcome === 'lost' ? 'winner' : '')}>
              <span>{missingOther || (verifySave && !other) ? 'GEGNER' :
                <>GEGNER · {regular && !other ? 'OFFEN' : displayRunnerName(other?.username)}</>}</span>
              {awaitingOther
                ? <strong data-time-status="waiting"><Clock3 size={20} aria-hidden/>Zeit steht aus</strong>
                : missingOther
                  ? <strong data-time-status="unknown"><CircleHelp size={20} aria-hidden/>Status unbekannt</strong>
                  : <strong>{pendingTimes?.rival ?? (regular ? displayTime(other?.time_ms).replace('.', ',') : displayTime(other?.time_ms))}</strong>}
              <small>{outcome === 'lost' ? '1. PLATZ' : outcome === 'tie' ? 'GLEICHSTAND' : 'GEGNERZEIT'}</small>
            </div>
          </div>
        )}

        </>}
        {activeSprint && onRetryLocal && !ownTimeConfirmed && !terminalWithoutResult && status !== 'completed' && (
          <div className="duel-status duel-local-save">
            <p role="alert">
              <strong>{localRetried ? 'Lokale Sicherung erneut fehlgeschlagen.' : 'Zielzeit nicht lokal gesichert.'}</strong>
              {' '}Bleib bis zur Bestätigung hier. Beim Schließen oder Abmelden kann deine Zeit verloren gehen.
            </p>
            <button type="button" disabled={abortBusy || retryBusy}
              onClick={() => { setLocalRetried(true); onRetryLocal(); }}>Lokal erneut sichern</button>
          </div>
        )}
        {showStatus && (
          <div className="duel-status">
            {verifySave ? <p role="status">
              Speicherung noch nicht bestätigt.{' '}
              {fetchError ? 'Abruf fehlgeschlagen. Wir prüfen erneut.' :
                !activeSprint && mayAbort ? 'Für dieses Duell kann keine Zeit mehr gesendet werden. Du kannst den Status prüfen oder das Duell abbrechen.' :
                mayRetry ? 'Deine Zeit fehlt beim letzten Abruf.' : 'Wir prüfen deine Zeit automatisch.'}
            </p> : readFailure ? <p role="alert">
              Letzter bestätigter Stand. {readFailure.message}{' '}
              {readFailure.repeated ? 'Tippe auf „Status prüfen“.' : 'Wir prüfen automatisch erneut.'}
            </p> : <p role="status">
              {awaitingVerdict ? 'Wir warten auf das Endergebnis.' : awaitingOther ? 'Die Zielzeit deines Gegners steht noch aus.' : 'Wir prüfen den aktuellen Rennstand.'}
              {' '}Die Anzeige aktualisiert sich automatisch.
            </p>}
            <button ref={statusButton} type="button" disabled={checking || abortBusy || retryBusy} aria-busy={checking} onClick={checkStatus}>
              <RefreshCw size={17} aria-hidden/>{checking ? 'Prüfe Status …' : 'Status prüfen'}
            </button>
          </div>
        )}
        {!showStatus && !waiting && !completed && !terminalWithoutResult && (
          <p className="race-arcade-finish-note" role="status">
            {status === 'matched'
              ? mine ? 'DEINE ZEIT GESPEICHERT. WIR WARTEN AUF DEN ZIELLAUF DEINES GEGNERS.'
                : 'DEINE ZIELZEIT WIRD ÜBERPRÜFT.'
              : 'WIR LADEN DIE BESTÄTIGTEN ERGEBNISSE BEIDER SPIELER.'}
            {' '}Der Ergebnisbildschirm bleibt offen, bis das gemeinsame Rennen abgeschlossen ist.
          </p>
        )}
        {status === 'completed' && !completed && (
          <p className="race-arcade-finish-note" role="status">
            {streetFinish ? 'Duell beendet. Wir laden beide Zeiten. ' : 'RENNEN ABGESCHLOSSEN. Die vollständigen Ergebnisse werden noch geladen. '}
            {traceAtRisk ? 'Warte auf die Bestätigung deiner Laufspur.' : 'Du kannst zur Karte zurückkehren, ohne das Rennen abzubrechen.'}
          </p>
        )}
        {!showStatus && (fetchError || resultDataError) && <p className="race-arcade-error" role="alert">
          {fetchError || resultDataError}{fetchError && status !== 'unavailable' && ' Die Anzeige versucht es erneut.'}
        </p>}
        {submissionError && !completed && !terminalWithoutResult && !ownTimeConfirmed &&
          status === 'matched' && !fetchError && !resultDataError && mayRetry && (
          <div className="race-arcade-result-retry">
            {typeof submissionError === 'string' && <p className="race-arcade-error" role="alert">{submissionError}</p>}
            <button type="button" onClick={() => { void retrySubmission(); }} disabled={retryBusy || abortBusy || checking}
              className="race-arcade-danger-link">
              {retryBusy ? 'ERNEUTER VERSUCH …' : 'ZIELZEIT ERNEUT SPEICHERN'}
            </button>
          </div>
        )}
        {activeSprint && (pair && !ownReplay ? <div className="duel-result-note" role="note">
          <Info size={18} aria-hidden/>
          <p>{measurementNotice}</p>
          <p>Kein vollständiger GPS-Verlauf für das Replay. {replayIssue && replayHelp[replayIssue]}</p>
        </div> : <p className="race-arcade-finish-note">
          {podium || regular ? measurementNotice :
            'GPS- und Zeitmessung sind experimentell. Ergebnisse gelten nicht als verifizierte Ranglistenwertung.'}
        </p>)}
        {/* The individual replay remains available independently of sharing. */}
        {ownReplay && (
          ((import.meta.env.VITE_IOS_PREVIEW_SMOKE === 'true' &&
            import.meta.env.VITE_SUPABASE_URL === 'https://runnit-preview.invalid') ||
           (typeof __RUNNIT_REVIEWED_REPLAY__ !== 'undefined' && __RUNNIT_REVIEWED_REPLAY__ && !legacySprint60(60))) &&
          rematchSession && !rematchSession.aborted ?
            <DuelPairReplay key={duelId} supabase={supabase} session={rematchSession} duelId={duelId}
              userId={userId} distance={targetDistanceM} ms={ownReplay.timeMs} rivalMs={pair ? other.time_ms : undefined} run={ownReplay}/> :
            <AccountReplay userId={userId} distance={targetDistanceM} ms={ownReplay.timeMs} mode="duel" run={ownReplay}
              rivalMs={pair ? other.time_ms : undefined}/>
        )}
        {pair && mine && !legacySprint60(targetDistanceM) && (
          <DuelSoloGoal replace distance={targetDistanceM} ms={mine.time_ms} selectSolo={selectSolo}/>
        )}
        {canExportDiagnostic && (
          <button type="button" className="race-arcade-link" disabled={exportPending} aria-busy={exportPending} onClick={exportJson}>
            {exportPending ? 'DIAGNOSE WIRD EXPORTIERT …' : 'DIAGNOSE EXPORTIEREN »'}
          </button>
        )}
        {canExportDiagnostic && exportError && <p className="race-arcade-error" role="alert">{exportError}</p>}
        {traceAtRisk ? (
          confirmLeave ? <div className="race-arcade-confirm" role="alertdialog" aria-label="Ohne bestätigte Laufspur schließen">
            <p>Deine Laufspur ist noch nicht bestätigt. Wenn du jetzt gehst, kann der Vergleich für beide verloren gehen.</p>
            <div className="race-arcade-confirm-actions">
              <button type="button" onClick={() => setConfirmLeave(false)}>Warten</button>
              <button type="button" onClick={onClose}>Trotzdem gehen</button>
            </div>
          </div> : <button type="button" className="race-arcade-link" onClick={() => setConfirmLeave(true)}>
            Zur Karte ohne Bestätigung
          </button>
        ) : podium || pair ? null : completed ? (
          <button type="button" className="race-arcade-primary" onClick={onClose}>
            {regular ? 'ZUR KARTE »' : 'ERGEBNIS SCHLIESSEN · ZUR KARTE »'}
          </button>
        ) : canMinimize ? (
          <>
            {abortError && <p className="race-arcade-error" role="alert">{abortError}</p>}
            <button type="button" className="race-arcade-primary" onClick={() => minimize(true)}>
              ZUR KARTE · WEITER PRÜFEN »
            </button>
          </>
        ) : terminalWithoutResult ? (
          <button type="button" className="race-arcade-primary" onClick={onClose}>
            {status === 'abandoned' ? 'ABGEBROCHEN · ZUR KARTE »' : 'ZUR KARTE »'}
          </button>
        ) : awaitingVerdict ? null : (
          <div ref={trackAbortActions} className="race-arcade-finish-actions">
            {confirmAbort && mayAbort ? (
              <div className="race-arcade-confirm" role="alertdialog" aria-label="Warten auf Gegner abbrechen">
                <p>DUELL FÜR BEIDE ABBRECHEN? Bisherige Zeiten werden nicht gewertet.</p>
                <div className="race-arcade-confirm-actions">
                  <button type="button" disabled={abortBusy} onClick={() => setConfirmAbort(false)}>NEIN</button>
                  <button type="button" disabled={abortBusy || retryBusy || checking} onClick={() => { void abort(); }}>
                    {abortBusy ? 'WIRD ABGEBROCHEN…' : 'JA, ABBRECHEN'}
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="race-arcade-danger-link" disabled={!mayAbort || retryBusy || abortBusy || checking} onClick={() => setConfirmAbort(true)}>
                DUELL ABBRECHEN, STATT ZU WARTEN
              </button>
            )}
            {abortError && <p className="race-arcade-error" role="alert">{abortError}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
