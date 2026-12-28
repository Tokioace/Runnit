import { raceForeground } from '../lib/raceForeground';
import TrainingRecovery from '../components/race/TrainingRecovery';
import { watchTrainingReadback } from '../lib/trainingRecovery';
import { forgetTrainingReceipt, rememberTrainingReceipt, trainingColumns } from '../lib/trainingReceipt';
import { locationPermission } from '../lib/locationPermission';
import { legacySprint60 } from '../lib/legacySprint60';
import { inspectPendingFinish } from '../lib/pendingDuelFinish';
import AccountSprintFinish, { CompareTraining } from '../components/race/AccountSprintFinish';
import AccountReplay from '../components/race/AccountReplay';
import { useLocalGhost } from '../hooks/useLocalGhost';
import { type SprintGhost, type SprintOpponent, keepSprintGhost, recordedSprint, replayOpponent, sprintDeltaSeconds } from '../lib/sprintGhost';
import { readPosition } from '../street/position';
import LiveSprint from '../street/ui/LiveSprint';
import { useRaceCoach } from '../street/motion/useRaceCoach';
import Result from '../street/Result';
import { sessionSignal as streetSession } from '../street/api';
import { isSprintDistance, MIN_RUNOUT_M, requestedSprint, SPRINT_DISTANCES, sprintHomePath, sprintLoginChoice, type SprintDistance } from '../lib/sprintDistance.ts';
import { comparisonClock, formatRaceSeconds, preciseTrainingTime, trainingTime } from '../lib/raceTimeDisplay';
import type { SelectSolo, SoloComparison } from '../hooks/useSoloComparison';
import { raceMonotonicElapsedMs } from '../lib/raceClockIntegrity';
import { hasUniqueOwnedHistoryRows, hasValidGhostHistoryMeasurements } from '../lib/runnerHistory';
import { exportGhostDiagnostic, diagnosticExportMessage } from '../lib/ghostDiagnosticExport';
import { ghostNativeDiagnostic } from '../lib/ghostNativeDiagnostic';
import { createGhostNativePreparation, type NativeTerminalResult } from '../lib/ghostNativePreparation';
import { nativeProbeForWindow } from '../lib/nativeSensorProbe';
import { canStartGhostCountdown, canRecoverGhostCountdownGpsError } from '../lib/ghostCountdown';
import { createFinishRefresh } from '../lib/finishRefresh';
import { isGhostAccelerationColumnMissing, isUncertainGhostSave, isGhostSaveConflict, matchesGhostSave, ownsGhostSaveReport } from '../lib/ghostSaveResponse';
import { createLatestRead } from '../lib/latestRead';
import { withRequestDeadline } from '../lib/requestDeadline';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Activity, LocateFixed, Volume2, VolumeX, ArrowLeft, CheckCircle2, Download, Flag, Footprints, Gauge, PauseCircle, CircleStop, Play, ShieldCheck, Timer, WifiOff } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import type { UseSupabaseUserReturn } from '../hooks/useSupabaseUser';
import { createMeasurementLifetime, measurementAccountCurrent } from '../lib/measurementLifetime';
import { observedGpsAcceleration, gpsAccelerationForStorage, createGpsSprint, advanceLiveGpsSprint, type GpsSprintState, type GpsSample } from '../lib/sprintGps';
import { ghostSummary, ghostFinishMotion, ghostRelativeGpsFix, ghostTraceDiagnostics, safeNumber, type DiagnosticSummary, type MotionPermission } from '../lib/ghostRunSummary';
import { estimateGhostStartAnchor } from '../lib/ghostStartAnchor';
import { isFreshStartFix, primeGpsSprint, gpsFieldDurationReached, gpsFieldClockChanged } from '../lib/gpsField';
import { inspectGhostGpsFix, ghostGpsFixNotice, ghostFixOrder, type GhostGpsFixIssue } from '../lib/ghostGpsReadiness';
import { LiveStepPeakCounter } from '../lib/liveStepPeaks';
import { motionEventSample, requestRaceMotionPermission } from '../lib/duelMotionEvidence';
import { ghostRhythmDiagnostic } from '../lib/rhythmRaceDiagnostic';
import { MAX_RACE_MOTION_SAMPLES } from '../lib/motionGap';
import { useScreenWakeLock } from '../hooks/useScreenWakeLock';
import { useRaceMusic } from '../hooks/useRaceMusic';
import { screenWakeLockMessage } from '../lib/screenWakeLock';
import { unlockRaceAudio, playArcadeFinishSfx, setRaceAudioMuted } from '../lib/arcadeRaceAudio';
import RaceCountdown, { ARCADE_COUNTDOWN_SECONDS } from '../components/race/RaceCountdown';

type Phase = 'idle' | 'checking' | 'confirm-gps' | 'acquiring' | 'ready' | 'countdown' | 'running' | 'finished' | 'stopped' | 'error';

type GpsTrace = { t_ms: number | null; east_m: number | null; north_m: number | null; accuracy_m: number | null; distance_m: number; decision: string };
type MotionTrace = { t_ms: number; ax: number; ay: number; az: number; magnitude: number; steps: number };
type SavedRun = {
  id: string; created_at: string; target_distance_m: number; run_state: 'finished' | 'stopped';
  elapsed_ms: number | null; steps_count: number; observed_distance_m: number;
};
import '../street/ui/timing.css';
import '../styles/accountSprint.css';

const preview = import.meta.env.MODE === 'street';
const GPS_OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 };
const MAX_GPS_SAMPLES = 3000;

function SprintRunout({ target }: { target: SprintDistance }) {
  const total = target + MIN_RUNOUT_M;
  return <span className="st-course">
    <span className="sr-only">Mindestens {total} m freie Bahn einplanen. </span>
    <span>{target} m Sprint</span>
    <span>Mind. {MIN_RUNOUT_M} m Auslauf</span>
    <span className="st-course-track" aria-hidden="true" style={{gridTemplateColumns:target+'fr '+MIN_RUNOUT_M+'fr'}}>
      <span/>
    </span>
  </span>;
}

// The account boundary decides whether this prompt is mounted. Route data
// can only select one of the public labels and its matching training link.
function SprintSignIn({allowChoice}: {allowChoice: boolean}) {
  const {pathname, search, hash} = useLocation();
  const choice = allowChoice ? sprintLoginChoice(pathname + search + hash) : null;
  const target = choice ? '/ghost-run?mode=' + choice.mode + '&distance=' + choice.distance : '/ghost-run';
  return (
    <section className="runnit-ghost-card">
      <h2>ANMELDUNG ERFORDERLICH</h2>
      <p>{choice
        ? `Für dein ${choice.mode === 'solo' ? 'Solo' : 'Ghost-Rennen'} über ${choice.distance} m brauchst du ein Konto.`
        : 'Für dein Training brauchst du ein Konto.'}</p>
      <Link className="race-arcade-primary" to={'/login?next=' + encodeURIComponent(target)}>ANMELDEN »</Link>
    </section>
  );
}

export default function GhostRunScreen({ auth, shared, comparison, selectSolo }: {
  auth: UseSupabaseUserReturn, shared?:SprintGhost & {name:string,distance:number},
  comparison?:SoloComparison, selectSolo?:SelectSolo
}) {
  const { user, loading, beginAccountMutation } = auth;
  // Only presentation and the local training trace are shared with the web preview.
  // Never switch providers or replace a measurement while its URL is changing.
  const [street] = useState(() => preview || new URLSearchParams(window.location.search).get('classic') !== '1');
  const scope = preview ? 'street' : 'account';
  const [phase, setPhase] = useState<Phase>('idle');
  const [recovery, setRecovery] = useState<'session' | 'duel' | 'clock' | 'storage' | null>(null);
  const [target, setTarget] = useState<SprintDistance>(() => requestedSprint(window.location.search));
  const [mode, setMode] = useState<'solo' | 'ghost'>(() =>
    street && new URLSearchParams(window.location.search).get('mode') === 'ghost' ? 'ghost' : 'solo');
  // Follow the selected account's best trace until the countdown. From
  // then on even a new personal best must not replace its own opponent.
  const pinned = phase === 'countdown' || phase === 'running' || phase === 'finished' || phase === 'stopped';
  const [opponent, setOpponent] = useState<SprintOpponent | null>(null);
  const localOwner = street && mode === 'ghost' && !shared && !pinned ? user?.id : undefined;
  const local = useLocalGhost(localOwner, target, scope, user?.sessionSignal);
  const prior = opponent && opponent.owner === user?.id && opponent.distance === target ? opponent.run : null;
  const rival = street && user && mode === 'ghost' ? shared ?? (pinned ? prior : local.run) : null;
  const needsGhost = mode === 'ghost' && !rival;
  const localOnly = !preview && legacySprint60(target);
  const solo=!preview && !shared && street && !localOnly && mode==='solo' && comparison?.distance===target
    ? comparison : undefined;
  const [keepLocal, setKeepLocal] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [notice, setNotice] = useState(!street ? 'Ghost Run: allein laufen und echte Sensordaten sammeln.'
    : preview ? 'Bitte wähle eine freie Strecke mit Platz zum Auslaufen.' : '');
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const [fixTimestampMs, setFixTimestampMs] = useState<number | null>(null);
  const [fixIssue, setFixIssue] = useState<GhostGpsFixIssue>('missing');
  const [motionPermission, setMotionPermission] = useState<MotionPermission>('unavailable');
  const [soundEnabled, setSoundEnabled] = useState(() => !street || window.history.state?.sprintMuted !== true);
  const soundEnabledRef = useRef(soundEnabled);
  const toggleSound = () => {
    const enabled = !soundEnabledRef.current;
    soundEnabledRef.current = enabled;
    setRaceAudioMuted(!enabled);
    setSoundEnabled(enabled);
    if (street) rememberOptions();
  };
  // AudioContext is shared with 1v1, but the controls are screen-local.
  // Apply this screen's preference before its countdown effects can run.
  useLayoutEffect(() => { setRaceAudioMuted(!soundEnabled); }, [soundEnabled]);
  // The next page may start the announcer before the first passive effect.
  // Leave the sprint opt-out on its history entry, not on the shared bus.
  useLayoutEffect(() => () => setRaceAudioMuted(false), []);
  const [countdownAt, setCountdownAt] = useState<number | null>(null);
  const countdownAtRef = useRef<number | null>(null);
  const countdownClockRef = useRef<{wall:number; mono:number; deadline:number} | null>(null);
  const [live, setLive] = useState<GpsSprintState | null>(null);
  const [stepCount, setStepCount] = useState(0);
  const [now, setNow] = useState(Date.now());
  const speedPeak = useRef<number | null>(null);
  const [liveElapsedMs, setLiveElapsedMs] = useState(0);
  const [summary, setSummary] = useState<DiagnosticSummary | null>(null);
  const exportPendingRef = useRef(false);
  const [exportPending, setExportPending] = useState(false);
  const [exportError, setExportError] = useState('');
  const terminalReportRef = useRef<{ summary: DiagnosticSummary; recordedAt: string } | null>(null);
  const [interrupted, setInterrupted] = useState(false);
  const [saveToAccount, setSaveToAccount] = useState(() => !street || window.history.state?.sprintNoSave !== true);
  const saveEnabledRef = useRef(saveToAccount);
  const [saveStatus, setSaveStatus] = useState<'idle'|'saving'|'saved'|'error'|'unknown'>('idle');
  const [storedRuns, setSavedRuns] = useState<SavedRun[]>([]);
  const savedRuns = storedRuns.filter(run => isSprintDistance(run.target_distance_m));
  const savedRunsRead = useRef(createLatestRead<SavedRun[]>());
  const savedRunsControllerRef = useRef<AbortController | null>(null);
  const [savedMessage, setSavedMessage] = useState('');
  const verifySaveRef = useRef<(() => Promise<void>) | null>(null);
  const readbackRef = useRef<ReturnType<typeof watchTrainingReadback>>();
  const [saveOffline, setSaveOffline] = useState(false);
  const [saveCheck, setSaveCheck] = useState<'idle'|'checking'|'retrying'|'confirmed'>('idle');
  const checkingSave = saveCheck === 'checking';
  const [motionGaps, setMotionGaps] = useState(0);
  const phaseRef = useRef<Phase>('idle');
  const nativeTerminal = useRef<NativeTerminalResult | null>(null);
  const nativePreparation = useRef<ReturnType<typeof createGhostNativePreparation> | null>(null);
  const watchRef = useRef<number | null>(null);
  const activeRef = useRef<GpsSprintState | null>(null);
  const readyRef = useRef<GpsSample | null>(null);
  const startFixesRef = useRef<GpsSample[]>([]);
  const latestPreparationFixMs = useRef<number | null>(null);
  const manualGpsRequestRef = useRef<symbol | null>(null);
  const startedRef = useRef<number | null>(null);
  const monotonicStartRef = useRef<number | null>(null);
  const stepRef = useRef(new LiveStepPeakCounter(0, 'sprint'));
  const gpsTraceRef = useRef<GpsTrace[]>([]);
  const motionTraceRef = useRef<MotionTrace[]>([]);
  const gpsTraceOmittedRef = useRef(0);
  const firstMotionOmittedMsRef = useRef<number | null>(null);
  const lastMotionAt = useRef<number | null>(null);
  const gapCountRef = useRef(0);
  const interruptedRef = useRef(false);
  const motionPermissionRef = useRef<MotionPermission>('unavailable');
  const savedRef = useRef(false);
  const saveIdRef = useRef<string | null>(null);
  const uncertainSaveRef = useRef<(DiagnosticSummary & { id: string; user_id: string; source: string; max_accel_mps2?: number }) | null>(null);
  const savePendingRef = useRef(false);
  const lifetime = useRef(createMeasurementLifetime());
  const gpsLifetime = useRef(createMeasurementLifetime());
  const preparingRef = useRef(false);
  const confirmGpsRef = useRef<(() => void) | null>(null);
  const retryWatchRef = useRef<((after: number) => void) | null>(null);
  const gpsSearchStart = useRef(0);
  const [watchRevision, setWatchRevision] = useState(0);
  const preparationRequestRef = useRef<AbortController | null>(null);
  const preparationLifetime = useRef(createMeasurementLifetime());
  const unmountedRef = useRef(false);
  const audioPlayedRef = useRef(false);
  const wakeStatus = useScreenWakeLock(phase === 'running' || phase === 'countdown');
  useRaceMusic(phase === 'running' || phase === 'countdown' ? phase : 'menu');

  const setCurrentPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    if (!unmountedRef.current) setPhase(p);
  }, []);
  const stopGps = useCallback(() => {
    const request = preparationRequestRef.current;
    preparationRequestRef.current = null;
    request?.abort();
    nativePreparation.current?.close();
    gpsLifetime.current.close(); // retire queued watch and one-shot callbacks first
    latestPreparationFixMs.current = null;
    startFixesRef.current = [];
    const id = watchRef.current;
    watchRef.current = null;
    manualGpsRequestRef.current = null;
    if (id !== null && navigator.geolocation) {
      try { navigator.geolocation.clearWatch(id); } catch { /* already retired */ }
    }
  }, []);

  const refreshSaved = useCallback(async () => {
    const controller = savedRunsControllerRef.current;
    if (!user?.id || !lifetime.current.isActive() || !controller || controller.signal.aborted) return;
    const isScreenLive = lifetime.current.capture();
    let assertAccount: () => void;
    try { assertAccount = beginAccountMutation(); } catch { return; }
    const isLive = () => !controller.signal.aborted && measurementAccountCurrent(isScreenLive, assertAccount);
    await savedRunsRead.current.run(isLive, async () => {
      const { data, error } = await withRequestDeadline(signal => supabase.from('ghost_run_sessions')
        .select('id,user_id,created_at,target_distance_m,run_state,elapsed_ms,steps_count,observed_distance_m')
        .eq('user_id', user.id).in('target_distance_m', SPRINT_DISTANCES).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(6).abortSignal(signal), 15000, controller.signal);
      if (error || !Array.isArray(data)) return null;
      // Do not replace the last valid history with a contradictory snapshot.
      if (!hasUniqueOwnedHistoryRows(data, 'id', user.id) || !hasValidGhostHistoryMeasurements(data)) return null;
      return data as SavedRun[];
    }, setSavedRuns);
  }, [user?.id, beginAccountMutation]);
  useEffect(() => {
    if (!user?.id) return;
    const controller = new AbortController();
    savedRunsControllerRef.current = controller;
    const request = createFinishRefresh(refreshSaved, () => {});
    void request.refresh();
    const whenHistoryVisible = () => {
      if (document.visibilityState === 'visible') void request.refresh(true);
    };
    window.addEventListener('online', whenHistoryVisible);
    document.addEventListener('visibilitychange', whenHistoryVisible);
    return () => {
      request.close();
      if (savedRunsControllerRef.current === controller) savedRunsControllerRef.current = null;
      controller.abort();
      window.removeEventListener('online', whenHistoryVisible);
      document.removeEventListener('visibilitychange', whenHistoryVisible);
    };
  }, [user?.id, refreshSaved]);
  const changeSavePreference = (enabled: boolean) => {
    // Apply the user's selection before any queued GPS completion callback.
    saveEnabledRef.current = enabled;
    setSaveToAccount(enabled);
    if (street) rememberOptions();
  };

  const saveSummary = useCallback(async (item: DiagnosticSummary, retry = false) => {
    if (!preview && legacySprint60(item.target_distance_m)) return;
    if (!saveEnabledRef.current || !user?.id || savedRef.current || !lifetime.current.isActive()) return;
    if (!ownsGhostSaveReport(terminalReportRef.current, item, phaseRef.current)) return;
    const isLive = lifetime.current.capture();
    let assertAccount: () => void;
    try { assertAccount = beginAccountMutation(); } catch { return; }
    if (!measurementAccountCurrent(isLive, assertAccount)) return;
    try {
      saveIdRef.current ??= crypto.randomUUID();
    } catch {
      setSaveStatus('error');
      setSavedMessage('Sichere Lauf-ID nicht verfügbar. Bitte JSON exportieren oder erneut versuchen.');
      return;
    }
    const legacyPayload = { id: saveIdRef.current, user_id: user.id, ...item, source: 'ios-web-beta' };
    const state = activeRef.current;
    const acceleration = gpsAccelerationForStorage(state ? observedGpsAcceleration(state) : null);
    let payload: typeof legacyPayload & { max_accel_mps2?: number } = acceleration !== null
      ? { ...legacyPayload, max_accel_mps2: acceleration } : legacyPayload;
    savedRef.current = true; // suppress duplicate callbacks for this run
    savePendingRef.current = true;
    setSaveCheck(retry ? 'retrying' : 'idle');
    setSaveStatus('saving');
    setSavedMessage('');
    const current = () => measurementAccountCurrent(isLive, assertAccount);
    if (!preview) {
      await rememberTrainingReceipt(payload, current);
      if (!current()) return;
    }
    let error: unknown = null;
    let uncertain = false;
    try {
      let response = await withRequestDeadline(signal => supabase.from('ghost_run_sessions').insert(payload).abortSignal(signal));
      // Only a definitive missing-column rejection permits a legacy insert.
      // Keep the same run ID and never retry an ambiguous network response.
      if ('max_accel_mps2' in payload && isGhostAccelerationColumnMissing(response.status, response.error)) {
        if (!measurementAccountCurrent(isLive, assertAccount)) return;
        payload = legacyPayload;
        if (!preview) {
          forgetTrainingReceipt(user.id, payload.id);
          await rememberTrainingReceipt(payload, current);
          if (!current()) return;
        }
        response = await withRequestDeadline(signal => supabase.from('ghost_run_sessions').insert(payload).abortSignal(signal));
      }
      error = response.error;
      // A transport or gateway failure may arrive after the insert committed.
      uncertain = isUncertainGhostSave(response.status, response.error, response.data);
      if (isGhostSaveConflict(response.error)) uncertain = true;
    } catch {
      uncertain = true;
    }
    // The primary key identifies this measurement, not a similar recent run.
    // A failed or empty read cannot authorize another blind insert.
    const readback = readbackRef.current;
    const request = uncertain && current() ? readback?.begin() : undefined;
    if (request) {
      try {
        const { data, error: readError, status } = await withRequestDeadline(signal => supabase.from('ghost_run_sessions')
          .select(trainingColumns('max_accel_mps2' in payload))
          .eq('user_id', user.id).eq('id', payload.id).abortSignal(signal).maybeSingle(), 15000, request);
        if (!request.aborted && readback?.available() &&
            status === 200 && readError === null && matchesGhostSave(payload, data)) {
          uncertain = false;
          error = null;
        }
      } catch { /* keep ambiguous status */ }
    }
    if (!measurementAccountCurrent(isLive, assertAccount)) return;
    savePendingRef.current = false;
    if (!preview && !uncertain) forgetTrainingReceipt(user.id, payload.id);
    if (uncertain) {
      uncertainSaveRef.current = payload;
      setSaveStatus('unknown');
      setSavedMessage('Speicherstatus unklar. Wir prüfen automatisch weiter. Diagnose bei Bedarf sichern.');
      if (readback?.available()) void refreshSaved().catch(() => {});
    } else if (error) {
      savedRef.current = false;
      setSaveStatus('error');
      setSavedMessage('Privates Speichern fehlgeschlagen. Du kannst erneut speichern oder JSON exportieren.');
    } else {
      setSaveStatus('saved');
      if (retry) setSaveCheck('confirmed');
      setSavedMessage('Messzusammenfassung privat im Konto gespeichert. Keine Ranglistenwertung.');
      void refreshSaved().catch(() => {});
    }
  }, [user?.id, refreshSaved, beginAccountMutation]);

  const stopRun = useCallback((reason: 'finished'|'stopped', message: string) => {
    if (!lifetime.current.isActive() || phaseRef.current !== 'running') return;
    const state = activeRef.current;
    if (!state) return;
    setCurrentPhase(reason);
    const isNativeResultLive = lifetime.current.capture();
    const owner = nativePreparation.current;
    const nativeResult: NativeTerminalResult | null = owner?.finish(
      () => nativeTerminal.current === nativeResult && isNativeResultLive(),
    ) ?? null;
    nativeTerminal.current = nativeResult;
    stopGps();
    let finalSteps = stepRef.current.count;
    if (reason === 'finished' && state.finishTimestampMs !== null) {
      const motion = ghostFinishMotion(motionTraceRef.current, stepRef.current.timestampsMs,
        state.startedAtMs, state.finishTimestampMs, firstMotionOmittedMsRef.current);
      motionTraceRef.current = motion.trace;
      finalSteps = motion.steps;
      gapCountRef.current = motion.gaps;
      setStepCount(finalSteps);
      setMotionGaps(motion.gaps);
    }
    const summaryRow = ghostSummary(state, finalSteps,
      motionTraceRef.current.length, gapCountRef.current,
      motionPermissionRef.current, interruptedRef.current,
      reason === 'finished');
    terminalReportRef.current = { summary: summaryRow, recordedAt: new Date().toISOString() };
    setSummary(summaryRow);
    setLive(state);
    setNotice(message);
    if (reason === 'finished' && !audioPlayedRef.current) {
      audioPlayedRef.current = true;
      if (soundEnabledRef.current) playArcadeFinishSfx();
    }
    void saveSummary(summaryRow);
  }, [setCurrentPhase, stopGps, saveSummary]);

  const stopAtDurationLimit = useCallback((nowMs = Date.now(), monoNow = performance.now()): boolean => {
    const state = activeRef.current;
    if (phaseRef.current !== 'running' || !state) return false;
    const monoStart = monotonicStartRef.current;
    if (document.visibilityState !== 'visible' || monoStart === null ||
        gpsFieldClockChanged(state.startedAtMs, monoStart, nowMs, monoNow)) {
      interruptedRef.current = true;
      setInterrupted(true);
      stopRun('stopped', 'Messung durch Hintergrundwechsel oder veränderte Systemuhr unterbrochen. Keine bestätigte Zielzeit.');
      return true;
    }
    if (!gpsFieldDurationReached(monoStart, monoNow)) return false;
    stopRun('stopped', 'Maximale Messdauer erreicht. Unvollständiger Testlauf.');
    return true;
  }, [stopRun]);

  const failGpsPreparation = useCallback((message: string) => {
    preparationLifetime.current.close();
    preparingRef.current = false;
    stopGps();
    countdownAtRef.current = null;
    countdownClockRef.current = null;
    readyRef.current = null;
    setCountdownAt(null);
    setFixTimestampMs(null);
    setFixIssue('missing');
    setAccuracyM(null);
    setCurrentPhase('error');
    setNotice(message);
  }, [stopGps, setCurrentPhase]);

  // Losing the selected reference must not leave a hidden GPS watch
  // running behind the fallback to Solo.
  useLayoutEffect(() => {
    if (!needsGhost || !lifetime.current.isActive()) return;
    const current = phaseRef.current;
    if (current === 'checking' || current === 'confirm-gps' || current === 'acquiring' || current === 'ready') {
      failGpsPreparation('Ghost nicht mehr verfügbar. Vorbereitung beendet.');
    }
  }, [needsGhost, phase, failGpsPreparation]);

  // A permission prompt or the duel check can outlive the current mode
  // and distance. The watch must use the most recently committed choice.
  const watchReference = useRef<(() => boolean) | undefined>(undefined);
  useLayoutEffect(() => {
    watchReference.current = localOwner ? local.verify : undefined;
  }, [localOwner, local.verify]);

  function referenceCurrent() {
    if (!localOwner || local.verify()) return true;
    setNotice('Ghost hat sich geändert. Prüfe deine Auswahl und tippe erneut.');
    return false;
  }

  const onGps = useCallback((pos: GeolocationPosition) => {
    if (unmountedRef.current) return;
    const sample: GpsSample = {
      latitude: pos.coords.latitude, longitude: pos.coords.longitude,
      accuracyM: pos.coords.accuracy, timestampMs: pos.timestamp,
    };
    const current = phaseRef.current;
    // A queued pre-GO callback can arrive before the background handler.
    // Running callbacks retain the interruption check in stopAtDurationLimit.
    if (current !== 'running' && document.visibilityState !== 'visible') return;
    const observedNow = Date.now();
    // Validate successful countdown fixes as well as errors and timer ticks.
    // A transient wall-clock correction must not become a new start anchor.
    if (current === 'countdown') {
      const clock = countdownClockRef.current;
      if (!clock || gpsFieldClockChanged(clock.wall, clock.mono, observedNow, performance.now())) {
        failGpsPreparation('Systemuhr während Countdown verändert. Bitte Sensoren erneut freigeben.');
        return;
      }
    }
    if (current === 'acquiring' || current === 'ready' || current === 'countdown') {
      // An older callback cannot restore readiness after a newer poor fix.
      const order = ghostFixOrder(latestPreparationFixMs.current, sample, observedNow);
      if (order.ignore) return;
      latestPreparationFixMs.current = order.timestampMs;
      setNow(observedNow);
      const info = inspectGhostGpsFix(sample, observedNow);
      setAccuracyM(info.accuracyM);
      setFixTimestampMs(Number.isFinite(sample.timestampMs) ? sample.timestampMs : null);
      setFixIssue(info.issue);
      if (info.issue === 'ready' && isFreshStartFix(sample, observedNow)) {
        readyRef.current = estimateGhostStartAnchor(startFixesRef.current, sample, observedNow);
        startFixesRef.current = [...startFixesRef.current.filter(fix => isFreshStartFix(fix, observedNow)), sample].slice(-8);
        if (current === 'acquiring') {
          retryWatchRef.current = null;
          setCurrentPhase('ready');
          setNotice(street ? 'GPS bereit. Stell dich an die Startlinie.' : 'GPS bereit. An die Startlinie stellen und Ghost Run starten.');
        }
      } else {
        startFixesRef.current = [];
        // Even during countdown, the last observed poor fix invalidates
        // the old anchor. GO requires a subsequent valid fresh fix.
        readyRef.current = null;
        if (current !== 'countdown') {
          setCurrentPhase('acquiring');
          setNotice(ghostGpsFixNotice(info));
        }
      }
      return;
    }
    if (current !== 'running' || !activeRef.current) return;
    if (stopAtDurationLimit(observedNow)) return;
    const prior = activeRef.current;
    const next = advanceLiveGpsSprint(prior, sample, observedNow);
    activeRef.current = next;
    // Preserve a measured zero over later gaps. An anchor alone gives no speed.
    if (next.previousSpeedMps !== null) speedPeak.current = next.maxSpeedMps;
    setLive(next);
    if (gpsTraceRef.current.length < MAX_GPS_SAMPLES) {
      const fix = ghostRelativeGpsFix(sample, next.origin, next.startedAtMs);
      gpsTraceRef.current.push({
        t_ms: fix.t_ms,
        east_m: fix.east_m,
        north_m: fix.north_m,
        accuracy_m: fix.accuracy_m,
        // Rounding 59.999 m to 60 before replay validation invents an
        // earlier crossing if a second fix arrives at the same spot.
        distance_m: next.distanceM,
        decision: next.lastDecision ?? 'unknown',
      });
    } else {
      gpsTraceOmittedRef.current += 1;
    }
    if (next.finishTimestampMs !== null) {
      stopRun('finished', 'ZIEL ERREICHT! Ghost Run abgeschlossen.');
    }
  }, [setCurrentPhase, stopRun, stopAtDurationLimit, failGpsPreparation]);

  const onGpsError = useCallback((err: GeolocationPositionError) => {
    if (unmountedRef.current) return;
    // Do not change preparation state from an already hidden page.
    if (phaseRef.current !== 'running' && document.visibilityState !== 'visible') return;
    const text = err.code === 1 ? 'Standort gesperrt. ' + locationPermission().detail
      : err.code === 2 ? 'GPS nicht verfügbar. Prüfe die Ortungsdienste und versuche es im Freien erneut.'
        : 'GPS-Zeitüberschreitung. Bitte im Freien erneut versuchen.';
    // Replacing a location provider can briefly report POSITION_UNAVAILABLE.
    // Retry once during initial acquisition only. Never reuse an earlier fix.
    if (phaseRef.current === 'acquiring' && err.code === 2 && retryWatchRef.current) {
      const retry = retryWatchRef.current;
      retryWatchRef.current = null;
      retry(Date.now());
      return;
    }
    if (canRecoverGhostCountdownGpsError(phaseRef.current, err.code)) {
      const errorAtMs = Date.now();
      const clock = countdownClockRef.current;
      if (!clock || gpsFieldClockChanged(clock.wall, clock.mono, errorAtMs, performance.now())) {
        failGpsPreparation('Systemuhr während Countdown verändert. Bitte Sensoren erneut freigeben.');
        return;
      }
      // Require acquisition after the outage, not just a later callback.
      latestPreparationFixMs.current = Math.max(latestPreparationFixMs.current ?? -Infinity, errorAtMs);
      readyRef.current = null;
      startFixesRef.current = [];
      setFixIssue('missing');
      setFixTimestampMs(null);
      setAccuracyM(null);
      setNotice(text + ' Warte auf einen neuen GPS-Fix vor GO.');
      return;
    }
    if (phaseRef.current === 'running') {
      interruptedRef.current = true;
      setInterrupted(true);
      stopRun('stopped', text + ' Der Lauf wurde nicht als Zielankunft gewertet.');
    } else if (phaseRef.current === 'acquiring' || phaseRef.current === 'ready' || phaseRef.current === 'countdown') {
      failGpsPreparation(text);
    }
  }, [stopRun, failGpsPreparation]);

  // The current device may still hold the only copy of a duel finish.
  // Guard both sides of asynchronous preparation and the hand-off at GO.
  const pendingDuel = () => {
    if (preview || !user) return false;
    const state = inspectPendingFinish(user.id);
    if (state === 'free') return false;
    if (state === 'unavailable') {
      setRecovery('storage');
      failGpsPreparation('Lokale Zielzeiten konnten nicht geprüft werden. Prüfe den Gerätespeicher und versuche es erneut.');
    } else if (state === 'clock') {
      setRecovery('clock');
      failGpsPreparation('Zielzeit lokal gesichert. Prüfe die automatische Uhrzeit am Gerät und öffne die Karte.');
    } else {
      setRecovery('duel');
      failGpsPreparation('Eine Zielzeit wartet auf Bestätigung. Prüfe dein Duell vor dem nächsten Sprint.');
    }
    return true;
  };

  const prepare = async () => {
    if (!user) { setNotice('Zum Speichern und Laufen bitte zuerst anmelden.'); return; }
    setRecovery(null);
    if (!window.isSecureContext || !navigator.geolocation) {
      setCurrentPhase('error'); setNotice(locationPermission().unavailable); return;
    }
    if (preparingRef.current || !lifetime.current.isActive()) return;
    if (!raceForeground().visible() ||
        (phaseRef.current !== 'idle' && phaseRef.current !== 'error')) return;
    if (pendingDuel()) return;
    if (!referenceCurrent()) return;
    const isScreenLive = lifetime.current.capture();
    let assertAccount: () => void;
    try { assertAccount = beginAccountMutation(); } catch {
      setRecovery('session');
      setCurrentPhase('error');
      setNotice('Deine Anmeldung hat sich geändert. Bitte lade die Seite neu.');
      return;
    }
    preparationLifetime.current.open();
    const isPreparing = preparationLifetime.current.capture();
    const isLive = () => isScreenLive() && isPreparing() && document.visibilityState === 'visible';
    preparingRef.current = true;
    setCurrentPhase('checking');
    setNotice('Bitte beantworte die Anfrage zum Bewegungssensor. GPS funktioniert auch ohne Schrittzählung.');
    try {
    // iOS gesture: request motion permission before any await or timers.
    const motion = await requestRaceMotionPermission();
    if (!measurementAccountCurrent(isLive, assertAccount)) return;
    motionPermissionRef.current = motion;
    setMotionPermission(motion);
    setNotice('Prüfe, ob noch ein Duell aktiv ist …');
    const request = new AbortController();
    preparationRequestRef.current = request;
    const { data: activeDuels, error: duelsError } = await withRequestDeadline(signal => supabase.from('duels')
      .select('id').or(`host_user_id.eq.${user.id},challenger_user_id.eq.${user.id}`)
      .in('status', ['open', 'matched']).limit(1).abortSignal(signal), 15000, request.signal).finally(() => {
      if (preparationRequestRef.current === request) preparationRequestRef.current = null;
    });
    if (!measurementAccountCurrent(isLive, assertAccount)) return;
    if (pendingDuel()) return;
    // Only a successful list response can confirm that no duel is active.
    if (duelsError?.code === '401') setRecovery('session');
    else if (!duelsError && Array.isArray(activeDuels) && activeDuels.length) setRecovery('duel');
    if (duelsError || !Array.isArray(activeDuels)) {
      setCurrentPhase('error');
      setNotice(duelsError?.code === '401'
        ? 'Deine Anmeldung ist nicht mehr gültig. Lade die Seite neu und melde dich wieder an.'
        : 'Duellprüfung fehlgeschlagen. Prüfe deine Verbindung und versuche es erneut.');
      return;
    }
    if (activeDuels.length) {
      setCurrentPhase('error');
      setNotice('Du hast noch ein aktives 1v1-Duell. Beende es oder sage es vor dem Sprint ab.');
      return;
    }
    readyRef.current = null;
    const startWatch = (after: number | null = null) => {
      if (!measurementAccountCurrent(isLive, assertAccount)) return;
      confirmGpsRef.current = null;
      if (pendingDuel()) return;
      if (watchReference.current && !watchReference.current()) {
        failGpsPreparation('Ghost hat sich geändert. Bitte Sensoren erneut freigeben.');
        return;
      }
      stopGps();
      latestPreparationFixMs.current = after;
      gpsSearchStart.current = Date.now();
      setWatchRevision(revision => revision + 1);
      setFixTimestampMs(null);
      setFixIssue('missing');
      setAccuracyM(null);
      setCurrentPhase('acquiring');
      setNotice(after === null
        ? 'GPS wird gesucht. Erlaube den genauen Standort und warte im Freien auf das Signal.'
        : 'GPS kurz unterbrochen. Suche ein neues Signal …');
      gpsLifetime.current.open();
      const isGpsLive = gpsLifetime.current.capture();
      try {
        const id = navigator.geolocation.watchPosition(
          pos => { if (isGpsLive()) onGps(pos); },
          err => { if (isGpsLive()) onGpsError(err); },
          GPS_OPTIONS,
        );
        if (isGpsLive()) watchRef.current = id;
        else {
          try { navigator.geolocation.clearWatch(id); } catch { /* Already retired. */ }
        }
      } catch {
        failGpsPreparation('GPS konnte nicht gestartet werden.');
      }
    };
    retryWatchRef.current = startWatch;
    // A motion dialog or a slow account check may consume the original tap.
    // In that case invoke the watch synchronously from a new gesture.
    if (navigator.userActivation?.isActive === false || (preview && !navigator.userActivation)) {
      const checkedAt = performance.now();
      confirmGpsRef.current = () => {
        if (phaseRef.current !== 'confirm-gps' || !isLive()) return;
        if (performance.now() - checkedAt > 15000) {
          failGpsPreparation('Vorprüfung abgelaufen. Bitte Sensoren erneut freigeben.');
          return;
        }
        startWatch();
      };
      setCurrentPhase('confirm-gps');
      setNotice('Tippe auf „GPS aktivieren“ und erlaube den genauen Standort.');
    } else startWatch();
    } catch {
      if (measurementAccountCurrent(isLive, assertAccount)) {
        setCurrentPhase('error');
        setNotice('Vorbereitung fehlgeschlagen. Bitte erneut versuchen.');
      }
    } finally { if (isLive()) preparingRef.current = false; }
  };

  // A denial invalidates the whole GPS attempt, even if a watch fix
  // already advanced the phase or the one-shot UI deadline has elapsed.
  // An explicit countdown abort keeps the watch but retires its reads.
  const readGeneration = useRef(0);
  const captureDenial = useCallback((isGpsLive: () => boolean) => {
    const generation = readGeneration.current;
    return (error?: GeolocationPositionError) => {
      if (error?.code === 1 && generation === readGeneration.current && isGpsLive()) onGpsError(error);
    };
  }, [onGpsError]);

  // iOS may keep reporting an accurate *old* fix when the runner is standing
  // still. Request independent fresh fixes while acquiring, without bypassing
  // isFreshStartFix or changing GPS timestamps.
  useEffect(() => {
    if (phase !== 'acquiring' || !navigator.geolocation) return;
    let cancelled = false;
    let pending = false;
    const isGpsLive = gpsLifetime.current.capture();
    const denied = captureDenial(isGpsLive);
    const requestFreshFix = () => {
      if (cancelled || pending || !isGpsLive() || phaseRef.current !== 'acquiring' || document.visibilityState !== 'visible') return;
      pending = true;
      try {
        readPosition(
          pos => { pending = false; if (!cancelled && isGpsLive() && phaseRef.current === 'acquiring') onGps(pos); },
          err => { pending = false; denied(err); },
          { enableHighAccuracy: true, maximumAge: 0, timeout: 7000 }, undefined, denied,
        );
      } catch { pending = false; }
    };
    requestFreshFix();
    const interval = window.setInterval(requestFreshFix, 5000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, [phase, watchRevision, onGps, captureDenial]);

  const expireReadyFix = useCallback((atMs: number): boolean => {
    if (phaseRef.current !== 'ready' || !gpsLifetime.current.isActive()) return false;
    const anchor = readyRef.current;
    if (isFreshStartFix(anchor, atMs)) return false;
    const info = inspectGhostGpsFix(anchor, atMs);
    readyRef.current = null;
    setFixIssue(info.issue);
    setNow(atMs);
    setCurrentPhase('acquiring');
    setNotice(ghostGpsFixNotice(info));
    return true;
  }, [setCurrentPhase]);

  useEffect(() => {
    if (phase !== 'acquiring' && phase !== 'ready' && phase !== 'countdown') return;
    const isGpsLive = gpsLifetime.current.capture();
    const tick = () => {
      if (!isGpsLive() || document.visibilityState !== 'visible' ||
          (phaseRef.current !== 'acquiring' && phaseRef.current !== 'ready' && phaseRef.current !== 'countdown')) return;
      const atMs = Date.now();
      if (phaseRef.current === 'countdown') {
        const clock = countdownClockRef.current;
        if (!clock || gpsFieldClockChanged(clock.wall, clock.mono, atMs, performance.now())) {
          failGpsPreparation('Systemuhr während Countdown verändert. Bitte Sensoren erneut freigeben.');
          return;
        }
      }
      if (!expireReadyFix(atMs)) setNow(atMs);
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [phase, watchRevision, expireReadyFix, failGpsPreparation]);

  // A watch that never calls back must not leave the preflight running
  // indefinitely. A real, even imprecise, fix keeps the watch open as before.
  useEffect(() => {
    if (!street || phase !== 'acquiring' || fixIssue !== 'missing') return;
    const isGpsLive = gpsLifetime.current.capture();
    const timeout = window.setTimeout(() => {
      if (isGpsLive() && phaseRef.current === 'acquiring' && !document.hidden) {
        failGpsPreparation('Kein GPS-Signal. Prüfe die Standortfreigabe und aktiviere „Genauer Standort“. Dann erneut versuchen.');
      }
    }, 22000);
    return () => window.clearTimeout(timeout);
  }, [phase, fixIssue, watchRevision, failGpsPreparation]);

  const requestGpsRefresh = () => {
    if (!navigator.geolocation || !gpsLifetime.current.isActive() ||
        phaseRef.current !== 'acquiring' || document.visibilityState !== 'visible' ||
        manualGpsRequestRef.current !== null) return;
    const isGpsLive = gpsLifetime.current.capture();
    const token = Symbol('manual GPS refresh');
    manualGpsRequestRef.current = token;
    const stillPreparing = () => isGpsLive() &&
      (phaseRef.current === 'acquiring' || phaseRef.current === 'ready') &&
      manualGpsRequestRef.current === token && document.visibilityState === 'visible';
    const release = () => {
      if (manualGpsRequestRef.current === token) manualGpsRequestRef.current = null;
    };
    const denied = captureDenial(isGpsLive);
    const failed = (err?: GeolocationPositionError) => {
      denied(err);
      if (stillPreparing() && phaseRef.current === 'acquiring') {
        setNotice('Noch kein frischer GPS-Fix. Bitte möglichst draußen erneut versuchen.');
      }
      release();
    };
    setNotice('Suche eine aktuelle GPS-Position …');
    try {
      readPosition(
        pos => {
          const current = stillPreparing();
          release();
          if (current) onGps(pos);
        },
        failed,
        { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }, undefined, denied,
      );
    } catch { failed(); }
  };

  const beginCountdown = () => {
    if (needsGhost) return;
    if (!lifetime.current.isActive() || phaseRef.current !== 'ready') return;
    if (!gpsLifetime.current.isActive() || document.visibilityState !== 'visible') return;
    if (pendingDuel()) return;
    if (expireReadyFix(Date.now())) return;
    if (!referenceCurrent()) return;
    setOpponent(localOwner && rival ? {owner:localOwner, distance:target, run:rival, session:preview ? streetSession : user?.sessionSignal} : null);
    if (soundEnabledRef.current) unlockRaceAudio(); // User gesture; do not require sound permission later.
    // Optional native diagnostic preparation; never delay the existing GO clock.
    if (!nativePreparation.current) {
      const probe = nativeProbeForWindow();
      if (probe) nativePreparation.current = createGhostNativePreparation({...probe, start: () => probe.start('passive', true)});
    }
    void nativePreparation.current?.prepare();
    const wall = Date.now();
    const mono = performance.now();
    countdownClockRef.current = {wall, mono, deadline: mono + ARCADE_COUNTDOWN_SECONDS * 1000};
    const start = wall + ARCADE_COUNTDOWN_SECONDS * 1000;
    manualGpsRequestRef.current = null;
    countdownAtRef.current = start;
    setCountdownAt(start);
    setCurrentPhase('countdown');
  };

  // While stationary iOS may throttle watchPosition. Request genuinely
  // current GPS fixes throughout the countdown; never fabricate a newer timestamp.
  useEffect(() => {
    if (phase !== 'countdown' || countdownAt === null || !navigator.geolocation) return;
    let cancelled = false;
    const isGpsLive = gpsLifetime.current.capture();
    const denied = captureDenial(isGpsLive);
    const stillCounting = () => !cancelled && isGpsLive() && phaseRef.current === 'countdown' &&
      countdownAtRef.current === countdownAt && document.visibilityState === 'visible';
    let pending = false;
    const requestFix = () => {
      if (!stillCounting() || pending) return;
      pending = true;
      try {
        navigator.geolocation.getCurrentPosition(
          pos => { pending = false; if (stillCounting()) onGps(pos); },
          err => { pending = false; denied(err); },
          { enableHighAccuracy: true, maximumAge: 0, timeout: 2000 },
        );
      } catch { pending = false; }
    };
    requestFix();
    const timer = window.setInterval(requestFix, 750);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [phase, countdownAt, onGps, captureDenial]);

  const beginRun = (): boolean => {
    if (!lifetime.current.isActive() || phaseRef.current !== 'countdown') return false;
    if (countdownAt === null || countdownAtRef.current !== countdownAt) return false;
    if (pendingDuel()) return false;
    if (!gpsLifetime.current.isActive()) {
      failGpsPreparation('GPS-Aufzeichnung beendet. Bitte Sensoren erneut freigeben.');
      return false;
    }
    const startMs = Date.now();
    const startMono = performance.now();
    const clock = countdownClockRef.current;
    countdownClockRef.current = null;
    countdownAtRef.current = null;
    if (!clock || gpsFieldClockChanged(clock.wall, clock.mono, startMs, startMono)) {
      failGpsPreparation('Systemuhr während Countdown verändert. Bitte Sensoren erneut freigeben.');
      return false;
    }
    if (!canStartGhostCountdown(clock.deadline, startMono, document.visibilityState === 'visible')) {
      nativePreparation.current?.close();
      readyRef.current = null;
      setFixIssue('missing');
      setFixTimestampMs(null);
      setAccuracyM(null);
      setNow(startMs);
      setCountdownAt(null);
      setCurrentPhase('acquiring');
      setNotice('Countdown unterbrochen oder zu spät beendet. Bitte GPS erneut bestätigen und neu starten.');
      return false;
    }
    const anchor = readyRef.current;
    // Countdown could have suspended in Safari. Do not silently start from stale GPS.
    if (!isFreshStartFix(anchor, startMs)) {
      nativePreparation.current?.close();
      readyRef.current = null;
      setFixIssue(inspectGhostGpsFix(anchor, startMs).issue);
      setNow(startMs);
      setCountdownAt(null);
      setCurrentPhase('acquiring');
      setNotice('Startposition nach Countdown nicht mehr frisch. Bitte neuen GPS-Fix abwarten.');
      return false;
    }
    let first: GpsSprintState;
    try {
      first = primeGpsSprint(createGpsSprint(target, startMs), anchor);
    } catch {
      nativePreparation.current?.close();
      readyRef.current = null;
      setFixIssue('missing');
      setFixTimestampMs(null);
      setAccuracyM(null);
      setNow(startMs);
      setCountdownAt(null);
      setCurrentPhase('acquiring'); setNotice('GPS-Start fehlgeschlagen. Neu vorbereiten.'); return false;
    }
    setCountdownAt(null);
    activeRef.current = first;
    nativeTerminal.current?.retireOrientation();
    nativeTerminal.current = null;
    terminalReportRef.current = null;
    startedRef.current = startMs;
    monotonicStartRef.current = startMono;
    setLiveElapsedMs(0);
    speedPeak.current = null;
    gpsTraceRef.current = [];
    motionTraceRef.current = [];
    gpsTraceOmittedRef.current = 0;
    firstMotionOmittedMsRef.current = null;
    gapCountRef.current = 0;
    lastMotionAt.current = null;
    stepRef.current.reset();
    savedRef.current = false;
    saveIdRef.current = null;
    uncertainSaveRef.current = null;
    interruptedRef.current = false;
    audioPlayedRef.current = false;
    setMotionGaps(0); setStepCount(0); setSummary(null); setInterrupted(false); setSaveStatus('idle');
    setSavedMessage(''); setLive(first); setCurrentPhase('running');
    void nativePreparation.current?.arm(target, startMono);
    setNotice('RUN! Distanz über GPS, Schritte über Bewegungssensoren. Display eingeschaltet lassen.');
    return true;
  };

  // Shadow measurement only: native snapshots never drive the web finish.
  useEffect(() => {
    if (phase !== 'running') return;
    const owner = nativePreparation.current;
    if (!owner) return;
    const isGpsLive = gpsLifetime.current.capture();
    let active = true;
    const timer = window.setInterval(() => {
      if (!active || !isGpsLive() || nativePreparation.current !== owner) return;
      if (phaseRef.current === 'running' && document.visibilityState === 'visible') void owner.read();
    }, 200);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'running') return;
    const isGpsLive = gpsLifetime.current.capture();
    const handler = (event: DeviceMotionEvent) => {
      if (!lifetime.current.isActive() || phaseRef.current !== 'running' || !isGpsLive()) return;
      if (stopAtDurationLimit()) return;
      const start = startedRef.current;
      const monoStart = monotonicStartRef.current;
      if (start === null || monoStart === null) return;
      // Use the same fixed epoch as the GPS race start, not page navigation.
      const sample = motionEventSample(event, start - monoStart, performance.now());
      if (!sample || sample.timestampMs < start) return;
      const stamp = sample.timestampMs;
      const last = lastMotionAt.current;
      if (last !== null && stamp <= last) return;
      // Match the duel capture: only retained observations feed the counter.
      // Keep the earliest omitted acquisition time, including late arrivals.
      if (motionTraceRef.current.length >= MAX_RACE_MOTION_SAMPLES) {
        if (firstMotionOmittedMsRef.current === null) {
          gapCountRef.current += 1;
          setMotionGaps(gapCountRef.current);
        }
        firstMotionOmittedMsRef.current = Math.min(firstMotionOmittedMsRef.current ?? Infinity, stamp - start);
        return;
      }
      if (last !== null && stamp - last > 250) {
        gapCountRef.current += 1;
        setMotionGaps(gapCountRef.current);
      }
      lastMotionAt.current = stamp;
      const magnitude = sample.accelerationMagnitudeMps2;
      const updated = stepRef.current.push(sample);
      if (updated !== null) setStepCount(updated);
      motionTraceRef.current.push({
        t_ms: stamp - start,
        ax: safeNumber(sample.ax), ay: safeNumber(sample.ay), az: safeNumber(sample.az),
        magnitude: safeNumber(magnitude), steps: stepRef.current.count,
      });
    };
    window.addEventListener('devicemotion', handler, { passive: true });
    return () => window.removeEventListener('devicemotion', handler);
  }, [phase, stopAtDurationLimit]);

  useEffect(() => {
    if (phase !== 'running') return;
    const isGpsLive = gpsLifetime.current.capture();
    const timer = window.setInterval(() => {
      if (!isGpsLive() || phaseRef.current !== 'running') return;
      const moment = Date.now();
      const monoNow = performance.now();
      const monoStart = monotonicStartRef.current;
      if (!stopAtDurationLimit(moment, monoNow) && monoStart !== null) {
        setLiveElapsedMs(raceMonotonicElapsedMs(monoStart, monoNow));
      }
    }, 75);
    return () => window.clearInterval(timer);
  }, [phase, stopAtDurationLimit]);

  useLayoutEffect(() => {
    let active = true;
    const retirePreparation = (message: string) => {
      preparationLifetime.current.close();
      preparingRef.current = false;
      stopGps();
      readyRef.current = null;
      setFixTimestampMs(null);
      setFixIssue('missing');
      setAccuracyM(null);
      setCurrentPhase('idle');
      setNotice(message);
    };
    const foreground = raceForeground();
    const hidden = () => {
      if (!active || !lifetime.current.isActive() || foreground.visible()) return;
      if (phaseRef.current === 'running') {
        interruptedRef.current = true;
        setInterrupted(true);
        stopRun('stopped', 'App im Hintergrund. Lauf nicht als beendet gewertet.');
      } else if (phaseRef.current === 'countdown') {
        countdownAtRef.current = null;
        countdownClockRef.current = null;
        readyRef.current = null;
        setCountdownAt(null);
        retirePreparation('Countdown nach Hintergrundwechsel gestoppt. Bitte Sensoren erneut freigeben.');
      } else if (phaseRef.current === 'confirm-gps') {
        retirePreparation('Standortanfrage unterbrochen. Bitte Sensoren erneut freigeben.');
      } else if (preparingRef.current || phaseRef.current === 'acquiring' || phaseRef.current === 'ready') {
        retirePreparation('GPS bei Hintergrundwechsel beendet. Bitte Sensoren erneut freigeben.');
      }
    };
    const unsubscribe = foreground.subscribe(hidden);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [stopRun, setCurrentPhase, stopGps]);
  useLayoutEffect(() => {
    lifetime.current.open();
    unmountedRef.current = false;
    preparingRef.current = false;
    exportPendingRef.current = false;
    setExportPending(false);
    setExportError('');
    const session = user?.sessionSignal;
    const readback = readbackRef.current = watchTrainingReadback(window, document);
    const retire = () => {
      if (unmountedRef.current) return;
      lifetime.current.close();
      unmountedRef.current = true;
      phaseRef.current = 'idle';
      stopGps();
      readback.close();
      readbackRef.current = undefined;
      countdownAtRef.current = null;
      countdownClockRef.current = null;
      preparationLifetime.current.close();
      preparingRef.current = false;
      readyRef.current = null;
      activeRef.current = null;
      nativeTerminal.current?.retireOrientation();
      nativeTerminal.current = null;
      terminalReportRef.current = null;
      startedRef.current = null;
      monotonicStartRef.current = null;
      stepRef.current.reset();
      lastMotionAt.current = null;
      gapCountRef.current = 0;
      gpsTraceRef.current = [];
      motionTraceRef.current = [];
      gpsTraceOmittedRef.current = 0;
      firstMotionOmittedMsRef.current = null;
      uncertainSaveRef.current = null;
    };
    if (session?.aborted) retire();
    else session?.addEventListener('abort', retire, {once:true});
    return () => {
      session?.removeEventListener('abort', retire);
      retire();
    };
  }, [stopGps, user?.sessionSignal]);

  // A lost response can also prevent the initial readback. Recheck only the
  // exact unresolved payload on reconnect or foreground, without new writes.
  useEffect(() => {
    const payload = uncertainSaveRef.current;
    if (saveStatus !== 'unknown' || !payload || payload.user_id !== user?.id ||
        !lifetime.current.isActive()) return;
    const isLive = lifetime.current.capture();
    let assertAccount: () => void;
    try { assertAccount = beginAccountMutation(); } catch { return; }
    let active = true;
    const readback = readbackRef.current;
    if (!readback) return;
    const current = () => active && uncertainSaveRef.current === payload &&
      measurementAccountCurrent(isLive, assertAccount);
    const refresh = createFinishRefresh(async () => {
      if (!current()) return;
      const request = readback.begin();
      if (!request) return;
      const { data, error, status } = await withRequestDeadline(signal => supabase.from('ghost_run_sessions')
        .select(trainingColumns('max_accel_mps2' in payload))
        .eq('user_id', payload.user_id).eq('id', payload.id).abortSignal(signal).maybeSingle(), 15000, request);
      if (request.aborted || !readback.available()) return;
      if (!current() || status !== 200 || error !== null || !matchesGhostSave(payload, data)) return;
      uncertainSaveRef.current = null;
      setSaveStatus('saved');
      setSaveCheck('confirmed');
      if (!preview) forgetTrainingReceipt(payload.user_id, payload.id);
      setSavedMessage('Messzusammenfassung privat im Konto gespeichert. Keine Ranglistenwertung.');
      void refreshSaved().catch(() => {});
    }, () => { /* retain unknown status */ });
    // The manual action shares the existing reader. A tap during an older
    // poll waits for a fresh read, never a second write.
    let manual = false;
    const verify = async () => {
      if (manual || !current() || !readback.available()) return;
      manual = true;
      setSaveCheck('checking');
      try {
        await refresh.refreshAndWait();
        if (current()) setSavedMessage('Speicherstatus unklar. Noch keine Bestätigung. Wir prüfen weiter.');
      } finally {
        manual = false;
        if (current()) setSaveCheck('idle');
      }
    };
    verifySaveRef.current = verify;
    const connectionChanged = () => {
      if (!current()) return;
      setSaveOffline(window.navigator.onLine === false);
      if (readback.available()) void refresh.refresh(true);
    };
    const stopListening = readback.listen(connectionChanged);
    // Explicit recovery queues one follow-up; routine polling drops overlap.
    // The reader rechecks visibility and exact payload before any queued read.
    const timer = window.setInterval(() => {
      if (readback.available() && current()) void refresh.refresh();
    }, 15_000);
    connectionChanged();
    return () => {
      active = false;
      refresh.close();
      window.clearInterval(timer);
      stopListening();
      if (verifySaveRef.current === verify) verifySaveRef.current = null;
    };
  }, [saveStatus, user?.id, beginAccountMutation, refreshSaved]);

  const exportJson = async () => {
    if (!summary || exportPendingRef.current || !lifetime.current.isActive()) return;
    const terminal = terminalReportRef.current;
    if (!terminal || terminal.summary !== summary) return;
    const state = activeRef.current;
    if (!state || (phaseRef.current !== 'finished' && phaseRef.current !== 'stopped')) return;
    const isLive = lifetime.current.capture();
    setExportError('');
    exportPendingRef.current = true;
    setExportPending(true);
    try {
      // Export has no absolute GPS positions, user ID, email, or device identifier.
      // The native run ID is an ephemeral bridge selector only, never JSON content.
      const nativeReport = nativeTerminal.current?.pending === false ? nativeTerminal.current.report : null;
      const nativeRunId = nativeReport && nativeReport.sprint?.targetM === summary.target_distance_m &&
        (nativeReport.status === 'completed' || nativeReport.status === 'stopped') ? nativeReport.runId : undefined;
      const report = {
        schema: 'runnit-ghost-diagnostic-v1',
        note: 'Experimentelle Messung, weder offizieller Rekord noch Anti-Cheat-Nachweis.',
        raw_location_included: false,
        ...summary,
        recorded_at: terminal.recordedAt,
        diagnostics: ghostTraceDiagnostics(state, gpsTraceOmittedRef.current, firstMotionOmittedMsRef.current, motionTraceRef.current),
        rhythm_diagnostic: ghostRhythmDiagnostic(motionTraceRef.current,
          summary.run_state === 'finished' && state.finishTimestampMs !== null ? state.finishTimestampMs - state.startedAtMs : null,
          firstMotionOmittedMsRef.current, summary.interrupted, summary.motion_gaps),
        native_diagnostic_pending: nativeTerminal.current?.pending === true,
        native_orientation_trace: null,
        native_diagnostic: ghostNativeDiagnostic(nativeTerminal.current?.report, summary.target_distance_m, phaseRef.current === 'finished', summary.elapsed_ms, nativeTerminal.current?.armTiming),
        gps: gpsTraceRef.current.map(fix => ({ ...fix, distance_m: safeNumber(fix.distance_m) })),
        motion: motionTraceRef.current,
      };
      await exportGhostDiagnostic(window, JSON.stringify(report), summary.target_distance_m, 'ghost', nativeRunId);
    } catch (error) {
      if (isLive() && terminalReportRef.current === terminal) {
        setExportError(diagnosticExportMessage(error));
      }
    } finally {
      // Like the duel export lifetime, only the owning result may release its lock.
      if (isLive() && terminalReportRef.current === terminal) {
        exportPendingRef.current = false;
        setExportPending(false);
      }
    }
  };

  const reset = () => {
    if (savePendingRef.current || phaseRef.current === 'running' || phaseRef.current === 'countdown') return;
    if (exportPendingRef.current) return;
    if ((uncertainSaveRef.current !== null || saveStatus === 'error') && !window.confirm('Die Speicherung ist nicht bestätigt. Möchtest du wirklich einen neuen Lauf beginnen? Exportiere bei Bedarf zuerst die Diagnose.')) return;
    comparison?.clear();
    uncertainSaveRef.current = null;
    stopGps(); readyRef.current = null; activeRef.current = null;
    nativeTerminal.current?.retireOrientation();
    nativeTerminal.current = null;
    terminalReportRef.current = null;
    startedRef.current = null;
    monotonicStartRef.current = null;
    setLiveElapsedMs(0);
    saveIdRef.current = null;
    savedRef.current = false;
    gpsTraceRef.current = [];
    motionTraceRef.current = [];
    gpsTraceOmittedRef.current = 0;
    firstMotionOmittedMsRef.current = null;
    stepRef.current.reset();
    lastMotionAt.current = null;
    gapCountRef.current = 0;
    setCountdownAt(null); setLive(null); setSummary(null); setStepCount(0);
    setFixTimestampMs(null); setFixIssue('missing');
    setAccuracyM(null); setSavedMessage(''); setSaveStatus('idle'); setMotionGaps(0);
    exportPendingRef.current = false;
    setExportPending(false);
    setExportError('');
    if (street) window.scrollTo(0, 0);
    setOpponent(null);
    setStorageFailed(false);
    setKeepLocal(false);
    setCurrentPhase('idle');
    setNotice(!street ? 'Bereit für deinen nächsten Ghost Run.' : preview ? 'Bereit für deinen nächsten Sprint.' : '');
  };
  // Keep the terminal screen alive until the pending write has settled.
  // An uncertain/failed write can still be discarded explicitly by the runner.
  const guardFinishExit = (event: React.MouseEvent) => {
    if (savePendingRef.current) {
      event.preventDefault();
      return;
    }
    if (uncertainSaveRef.current !== null || saveStatus === 'error') {
      if (!window.confirm('Die Speicherung ist nicht bestätigt. Möchtest du die Messung wirklich verlassen? Exportiere bei Bedarf zuerst die Diagnose.')) event.preventDefault();
    }
  };
  const elapsedMs = summary?.elapsed_ms ?? (phase === 'running' ? liveElapsedMs : null);
  const searching = phase === 'acquiring' && fixIssue === 'missing';
  const searchSeconds = Math.max(0, Math.floor((now - gpsSearchStart.current) / 1000));
  const phaseLabel = phase === 'finished' ? 'ZIEL ERREICHT!' : phase === 'stopped'
    ? 'LAUF ABGEBROCHEN' : phase === 'running' ? 'FULL SPEED!' : 'GHOST RUN';
  const isActive = phase === 'running' || phase === 'countdown';
  const showSummary = (phase === 'finished' || phase === 'stopped') && summary;
  const gpsState = live;
  const distance = gpsState?.distanceM ?? 0;
  const progress = Math.min(100, Math.max(0, distance / target * 100));
  const finished = phase === 'finished' && summary?.run_state === 'finished';
  const recorded = useMemo(() =>
    street && finished && live && !summary?.interrupted && !gpsTraceOmittedRef.current
      ? recordedSprint(live, gpsTraceRef.current) : null, [finished, live, summary]);
  useEffect(() => {
    if (!recorded || !user?.id || terminalReportRef.current?.summary !== summary) return;
    if (localOnly ? !keepLocal : (saveStatus !== 'saved' || !saveIdRef.current)) return;
    try {
      const assertAccount = beginAccountMutation();
      if (measurementAccountCurrent(lifetime.current.capture(), assertAccount)) {
        const retained = keepSprintGhost(user.id, target, recorded, scope);
        setStorageFailed(!retained);
        if (localOnly && retained) setSavedMessage('Dein bester 60-m-Ghost liegt nur auf diesem Gerät. Kein Kontoeintrag.');
      }
    } catch { /* account retired */ }
  }, [recorded, saveStatus, user?.id, summary, target, beginAccountMutation, localOnly, keepLocal, scope]);
  const deltaSeconds = rival && live && phase === 'running'
    ? sprintDeltaSeconds(rival, live, liveElapsedMs) : null;
  useRaceCoach({ userId: user?.id, active: street && phase === 'running',
    remainingM: live?.observationGapCount ? null : Math.max(0, target - distance),
    deltaSeconds, finished: street && finished, audioEnabled: soundEnabled });
  useLayoutEffect(() => {
    if (street && (phase === 'running' || phase === 'stopped' || phase === 'finished')) window.scrollTo(0, 0);
  }, [phase]);
  // Keep the opt-outs on this history entry only. No account identifiers,
  // GPS values, permissions or readiness are restored after navigation.
  function rememberOptions(here?: URL) {
    try {
      window.history.replaceState({
        ...window.history.state, sprintNoSave: !saveEnabledRef.current, sprintMuted: !soundEnabledRef.current,
      }, '', here ?? window.location.href);
      return true;
    } catch {
      setNotice(here ? 'Vorschau nicht geöffnet. Deine Auswahl konnte für den Rückweg nicht gesichert werden.'
        : 'Diese Auswahl gilt nur bis zum Verlassen der Seite.');
      return false;
    }
  }
  function rememberSprint(event: React.MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // The street router remounts this screen for every query change.
    // Update the distance and mode only on departure for the preview.
    const here = new URL(window.location.href);
    here.searchParams.set('mode', mode);
    here.searchParams.set('distance', String(target));
    if (!rememberOptions(here)) event.preventDefault();
  }
  const saveOption = localOnly ? (
    <div data-legacy-sprint>
      <p role="status">60 m · Dieser Lauf bleibt auf deinem Gerät. Er wird nicht im Konto gespeichert.</p>
      {street && <label className="runnit-ghost-optin">
        <input type="checkbox" checked={keepLocal} onChange={event => setKeepLocal(event.target.checked)} />
        <span>Besten 60-m-Ghost nur auf diesem Gerät behalten.</span>
      </label>}
    </div>
  ) : street && !preview ? (
    <label className="runnit-ghost-optin">
      <input type="checkbox" checked={saveToAccount} aria-labelledby="sprint-save" aria-describedby="sprint-save-effect"
        onChange={event => changeSavePreference(event.target.checked)} />
      <span>
        <strong id="sprint-save">Privat im Konto speichern</strong>
        <span id="sprint-save-effect">{saveToAccount ? 'Bester Ghost nur auf diesem Gerät.' : 'Kein Eintrag und kein neuer Ghost.'}</span>
      </span>
    </label>
  ) : (
    <label className="runnit-ghost-optin">
      <input type="checkbox" checked={saveToAccount} onChange={event => changeSavePreference(event.target.checked)} />
      <span>{street ? 'Privat im Konto speichern und besten Ghost auf diesem Gerät behalten.' : 'Private Messzusammenfassung nach Laufende in meinem Konto speichern.'}</span>
    </label>
  );
  const label = mode === 'ghost' ? 'GHOST' : 'SOLO';
  const preparation = street && !preview && !shared && phase === 'idle';
  const streetResult = preview && finished && summary?.elapsed_ms !== null;
  const accountResult = !preview && street && finished && summary?.elapsed_ms !== null;
  const savedToAccount = saveStatus === 'saved' && !localOnly;
  const soloReceipt = accountResult && savedToAccount && mode === 'solo' && !interrupted && !summary?.interrupted;
  const preciseSolo=soloReceipt && preciseTrainingTime(summary.elapsed_ms,solo?.ms);
  const privateGhost=accountResult && savedToAccount && mode==='ghost' && !shared && !interrupted && !summary?.interrupted;
  const completeTrace = !!recorded && recorded.timeMs === summary?.elapsed_ms && !interrupted && !summary?.interrupted;
  const stoppedReport = street && phase === 'stopped';
  const exportAction = (
    <>
      <button type="button" className={stoppedReport ? 'runnit-ghost-secondary' : 'race-arcade-primary'}
        aria-label="DIAGNOSE EXPORTIEREN" disabled={exportPending} aria-busy={exportPending} onClick={exportJson}>
        <Download size={18} className="inline mr-2" />{stoppedReport ? 'DIAGNOSE' : 'DIAGNOSE EXPORTIEREN'}
      </button>
      {exportError && <p className="runnit-ghost-alert" role="alert">{exportError}</p>}
    </>
  );

  return (
    <main onClickCapture={event => {
        if (exportPendingRef.current) {
          event.preventDefault();
          event.stopPropagation();
        }
      }} data-sprint={street ? phase : undefined} className={`runnit-ghost-page${showSummary ? ' runnit-ghost-result' : ''}`}>
      <div className="runnit-ghost-wrap">
        <header className="runnit-ghost-top">
          {isActive
            ? <span className="runnit-ghost-back" aria-label="Lauf aktiv, Zurück erst nach Abbruch"><Flag size={19} /></span>
            : saveStatus === 'saving' ? <span className="runnit-ghost-back" aria-label="Speicherung läuft"><Flag size={19} /></span>
            : <Link to={preparation ? sprintHomePath(target, mode) : '/home'} className="runnit-ghost-back" aria-label="Zur Startseite" onClick={guardFinishExit}><ArrowLeft size={20} /></Link>}
          <span>{street ? 'RUNNIT // SPRINT' : 'RUNNIT // SOLO LAB'}</span>
          <span className="runnit-ghost-beta">{street ? phase === 'running' ? 'LIVE' : label : 'GHOST BETA'}</span>
        </header>
        <div className="runnit-ghost-hero">
          {street && !showSummary ? <>
            <p>{mode === 'ghost' ? 'GHOST RUN' : 'SOLO SPRINT'}</p>
            <h1>{target} <small>m</small></h1>
          </> : <>
            <p>{street ? target + ' M · ' + label : 'TRAIN SOLO / BEAT YOURSELF'}</p>
            <h1>{phaseLabel}</h1>
            {stoppedReport ? <p className="st-stop-reason" role="status">{notice}</p>
              : <span>{street ? 'GPS + BEWEGUNGSSENSOR' : 'Y2K ARCADE · GPS + LIVE IMU'}</span>}
          </>}
        </div>

        {loading ? <p role="status">Anmeldung wird geprüft …</p> : !user ? (
          <SprintSignIn allowChoice={!preview && !shared} />
        ) : (
          <>
            {!isActive && !showSummary && (
              <>
                {solo && <p className="st-reference st-personal-time" role="status">
                  <span><Flag size={16} aria-hidden/>Deine Vergleichszeit</span>
                  <span className="sr-only"> · </span>
                  <strong>{trainingTime(solo.ms)}</strong>
                </p>}
                {street && mode === 'ghost' && (rival
                  ? <p className="st-reference st-personal-time" role="status">
                      <span><Flag size={16} aria-hidden/>{shared?'Ghost von '+shared.name:'Dein schnellster Ghost auf diesem Gerät'}</span>
                      <span className="sr-only"> · </span>
                      <strong>{trainingTime(rival.timeMs)}</strong>
                    </p>
                  : <p className="st-reference" role="status">Noch kein Ghost für {target} m. Laufe die Strecke zuerst solo.</p>)}
                <section className="runnit-ghost-card">
                  {!street && <p className="runnit-ghost-kicker">01 // WÄHLE DEINE DISTANZ</p>}
                  <div className="runnit-ghost-targets" role="group" aria-label="Distanz">
                    {SPRINT_DISTANCES.map(meters => (
                      <button type="button" key={meters} onClick={() => {
                        if(meters!==target)comparison?.clear();
                        setTarget(meters);
                      }}
                        className={target === meters ? 'selected' : ''}
                        disabled={phase === 'acquiring'||Boolean(shared&&shared.distance!==meters)} aria-pressed={target === meters}>
                        {meters}<small>M</small>
                      </button>
                    ))}
                  </div>
                  {street && <div className="sprint-mode" role="group" aria-label="Sprintmodus">
                    <button className="runnit-ghost-secondary" aria-pressed={mode === 'solo'} onClick={() => setMode('solo')}>Solo</button>
                    <button className="runnit-ghost-secondary" aria-pressed={mode === 'ghost'} onClick={() => {comparison?.clear();setMode('ghost');}}>Ghost</button>
                  </div>}
                  {localOnly && saveOption}
                  {street ? <dl className="st-reception" aria-label="Sensor-Check">
                    <div><dt><LocateFixed aria-hidden />GPS</dt><dd className="st-signal">{accuracyM !== null && accuracyM >= 0
                      ? '± ' + safeNumber(accuracyM,1) + ' m'
                      : searching ? 'Suche …' : phase === 'error' && !recovery ? 'Kein Fix' : 'Inaktiv'}</dd></div>
                    <div><dt><Timer aria-hidden />{searching ? 'Wartezeit' : 'Letzter Fix'}</dt><dd className="st-signal">{searching
                      ? searchSeconds + ' s'
                      : fixTimestampMs === null || fixTimestampMs > now ? '—' : ((now - fixTimestampMs) / 1000).toFixed(1) + ' s'}</dd></div>
                    <div><dt><Activity aria-hidden />Bewegung</dt><dd>{phase === 'idle' || phase === 'checking' || recovery ? '—'
                      : motionPermission === 'granted' ? 'Erlaubt' : motionPermission === 'denied' ? 'Gesperrt' : 'Ohne'}</dd></div>
                  </dl> : <>
                  <p className="runnit-ghost-kicker">02 // SENSOR-CHECK</p>
                  <div className="runnit-ghost-metric"><span>GPS GENAUIGKEIT</span><strong>{accuracyM === null ? '—' : safeNumber(accuracyM,1) + ' m'}</strong></div>
                  <div className="runnit-ghost-metric">
                    <span>LETZTER GPS-FIX</span>
                    <strong>{fixTimestampMs === null ? '—' : Math.max(0, (now - fixTimestampMs) / 1000).toFixed(1) + ' s alt'}</strong>
                  </div>
                  {fixIssue !== 'ready' && fixIssue !== 'missing' && (
                    <p className="runnit-ghost-small" role="status">{ghostGpsFixNotice({ issue: fixIssue,
                      ageMs: fixTimestampMs === null ? null : now - fixTimestampMs, accuracyM })}</p>
                  )}
                  <div className="runnit-ghost-metric"><span>BEWEGUNGSSENSOR</span><strong>{motionPermission.toUpperCase()}</strong></div>
                  </>}
                  {street && <p className="runnit-ghost-status" role="status">{!preview && phase === 'idle' && !notice && !recovery
                    ? <SprintRunout target={target}/>
                    : searching && searchSeconds >= 7
                      ? 'Noch kein GPS-Signal. Geh ins Freie und prüfe „Genauer Standort“ in den Ortungsdiensten.' : notice}</p>}
                  {street && needsGhost && !recovery && phase !== 'checking' ? (
                    <button className="race-arcade-primary" type="button" onClick={() => setMode('solo')}>
                      ZUM SOLO-LAUF »
                    </button>
                  ) : phase === 'confirm-gps' ? (
                    <button className="race-arcade-primary" type="button" disabled={needsGhost}
                      onClick={() => { if (referenceCurrent()) confirmGpsRef.current?.(); }}>GPS AKTIVIEREN »</button>
                  ) : phase === 'checking' ? (
                    <button className="race-arcade-primary" type="button" disabled aria-busy="true">VORBEREITUNG …</button>
                  ) : phase === 'error' && recovery === 'duel' ? (
                    <Link className="race-arcade-primary text-center" to="/map?view=list">ZUM AKTIVEN DUELL »</Link>
                  ) : phase === 'error' && recovery === 'clock' ? (
                    <Link className="race-arcade-primary text-center" to="/map?view=list">ZIELZEIT PRÜFEN »</Link>
                  ) : phase === 'error' && recovery === 'storage' ? (
                    <button className="race-arcade-primary" type="button" onClick={() => {
                      if (pendingDuel()) return;
                      setRecovery(null);
                      setCurrentPhase('idle');
                      setNotice('Keine offene Zielzeit. Gib die Sensoren frei, wenn du bereit bist.');
                    }}>ERNEUT PRÜFEN »</button>
                  ) : phase === 'error' && recovery === 'session' ? (
                    <button className="race-arcade-primary" type="button" onClick={() => window.location.reload()}>ANMELDUNG NEU LADEN »</button>
                  ) : phase !== 'ready' ? (
                    <button className="race-arcade-primary" type="button"
                      disabled={needsGhost} onClick={() => { if (phase !== 'acquiring') void prepare(); else if (referenceCurrent()) requestGpsRefresh(); }}>
                      {phase === 'acquiring' ? street ? 'GPS ERNEUT PRÜFEN »' : 'FRISCHEN GPS-FIX ANFORDERN »' : 'SENSOREN FREIGEBEN »'}
                    </button>
                  ) : (
                    <button className="race-arcade-primary" type="button" disabled={needsGhost} onClick={beginCountdown}>
                      <Play size={20} className="inline mr-2" /> {street ? label + ' STARTEN »' : 'GHOST RUN STARTEN »'}
                    </button>
                  )}
                  {phase === 'error' && !recovery && window.self !== window.top && (
                    <a className="runnit-ghost-secondary" target="_blank" rel="noopener noreferrer" href={window.location.href}>DIREKT IM BROWSER ÖFFNEN</a>
                  )}
                  {preview && <Link className="sr-demo-link" onClick={rememberSprint} to={'/demo?distance='+target+'&view=stadium'} state={{fromPicker:true}}>
                    <Play size={16} aria-hidden /> Rennvorschau ohne GPS
                  </Link>}
                  <button type="button" className="runnit-ghost-secondary"
                    onClick={toggleSound}>
                    {street && (soundEnabled ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />)}
                    START- UND ZIELTON: {soundEnabled ? 'AN' : 'AUS'}
                  </button>
                  {!street && !localOnly && saveOption}
                  {!street && <p className="runnit-ghost-small">Keine Ranglistenwertung. Keine Roh-GPS-Koordinaten oder IMU-Rohdaten auf dem Server. Den vollständigen Messverlauf kannst du anschließend als JSON herunterladen.</p>}
                </section>
                {street && !localOnly && saveOption}
              </>
            )}

            {phase === 'running' && (
              <section className="runnit-ghost-card runnit-ghost-running">
                {street ? <LiveSprint mode={label} elapsedMs={liveElapsedMs} target={target} comparisonMs={solo?.ms}
                  gps={gpsState} speedPeak={speedPeak.current} steps={motionTraceRef.current.length ? stepCount : null}
                  imuGaps={motionGaps} rival={rival} deltaSeconds={deltaSeconds} /> : <>
                  <p className="runnit-ghost-kicker">LIVE // TRAINING</p>
                  <div className="runnit-ghost-timer">{formatRaceSeconds(Math.max(0,elapsedMs ?? 0))}<small>s</small></div>
                  <div className="runnit-ghost-distance">{distance.toFixed(1)} <span>/ {target} M</span></div>
                  <div className="runnit-ghost-progress" role="progressbar" aria-label="Distanz" aria-valuemin={0} aria-valuemax={target} aria-valuenow={Math.min(target,Math.round(distance))}>
                    <span style={{width: progress + '%'}} />
                  </div>
                  <div className="runnit-ghost-grid">
                    <div><Footprints size={19} /><strong>{stepCount}</strong><small>LIVE STEPS</small></div>
                    <div><Gauge size={19} /><strong>{(gpsState?.maxSpeedMps ?? 0).toFixed(1)}</strong><small>MAX M/S</small></div>
                    <div><Flag size={19} /><strong>{gpsState?.acceptedSamples ?? 0}</strong><small>GPS FIXES</small></div>
                    <div><WifiOff size={19} /><strong>{motionGaps}</strong><small>IMU GAPS</small></div>
                  </div>
                </>}
                <p className="runnit-ghost-small">{wakeStatus === 'idle' ? 'Bildschirm bitte eingeschaltet lassen.' : screenWakeLockMessage(wakeStatus)}</p>
                <button className="race-arcade-danger-link" type="button" onClick={() => stopRun('stopped','Manuell beendet. Kein bestätigter Zieleinlauf.')}>
                  {street ? <CircleStop size={18} className="inline mr-2" aria-hidden /> : <PauseCircle size={17} className="inline mr-2" />} {street ? 'LAUF ABBRECHEN' : 'TESTLAUF ABBRECHEN'}
                </button>
              </section>
            )}

            {streetResult && summary && summary.elapsed_ms !== null && (
              <div onClickCapture={event => {
                if (event.target instanceof Element && event.target.closest('a')) guardFinishExit(event);
              }}>
              <Result userId={user.id} distance={target} ms={summary.elapsed_ms} mode={mode}
                id={saveStatus === 'saved' ? saveIdRef.current ?? '' : ''}
                points={recorded?.points} opponentMs={recorded ? rival?.timeMs : undefined}
                localGhost={mode==='ghost' && !shared && completeTrace
                  ? replayOpponent(user.id, target, streetSession, opponent) : undefined}
                speed={summary.max_speed_mps} accel={live ? observedGpsAcceleration(live) : null}
                steps={summary.motion_samples ? summary.steps_count : null} />
              </div>
            )}
            {accountResult && summary?.elapsed_ms != null && (
              <AccountSprintFinish userId={user.id} mode={mode} distance={target} ms={summary.elapsed_ms}
                comparisonMs={solo?.ms} comparisonPending={saveStatus==='unknown'} withoutSave={!saveToAccount && saveStatus==='idle'}
                ghostMs={rival?.timeMs} privateGhost={privateGhost} completeTrace={completeTrace} interrupted={interrupted || !!summary.interrupted}
                peakMps={speedPeak.current === null ? null : summary.max_speed_mps}
                steps={summary.motion_samples ? summary.steps_count : null} motionGaps={summary.motion_gaps}
                savedToAccount={savedToAccount} saving={saveStatus==='saving'} sound={soundEnabled} guardExit={guardFinishExit} reset={reset} exporting={exportPending}/>
            )}
            {showSummary && (
              <section className="runnit-ghost-card runnit-ghost-finish">
                {streetResult && !recorded && <p role="status">GPS-Verlauf unvollständig oder uneindeutig. Kein Ghost-Vergleich oder Replay.</p>}
                {storageFailed && <p role="alert">Ghost konnte nicht auf diesem Gerät gespeichert werden.</p>}
                {accountResult && <details className="account-fixes">
                  <summary>GPS und Bewegung{showSummary.motion_gaps > 0 ? ' · Schrittzählung unvollständig' : showSummary.motion_samples > 0 ? ' · Schritte geschätzt' : ''}</summary>
                  <p>{showSummary.gps_accepted} GPS-Messpunkte akzeptiert · {showSummary.gps_rejected} verworfen</p>
                  <p>{showSummary.motion_samples ? <>
                    {showSummary.steps_count} {showSummary.steps_count === 1 ? 'Schritt' : 'Schritte'} geschätzt ·{' '}
                    {showSummary.motion_gaps} {showSummary.motion_gaps === 1 ? 'Messlücke' : 'Messlücken'}
                  </> : 'Keine Schrittwerte verfügbar'}</p>
                </details>}
                {accountResult && !completeTrace && <p role="status">{solo && !saveToAccount
                  ? 'GPS-Verlauf unvollständig. Kein Vergleich mit deiner gewählten Zeit und kein Replay.'
                  : 'Kein vollständiger GPS-Verlauf für einen Ghost-Vergleich oder Replay.'}</p>}
                {!streetResult && !accountResult && <>
                  {street ? <div className="st-stop-distance">
                    <span>Erfasste Distanz</span>
                    <strong>{showSummary.gps_accepted >= 2 ? showSummary.observed_distance_m.toFixed(1).replace('.', ',') : '—'} <small>/ {target} m</small></strong>
                  </div> : <>
                    <p className="runnit-ghost-kicker">{showSummary.run_state === 'finished' ? 'RUN COMPLETED' : 'INCOMPLETE TEST'}</p>
                    <div className="runnit-ghost-timer">{showSummary.elapsed_ms === null ? '—' : formatRaceSeconds(showSummary.elapsed_ms)}<small>s</small></div>
                    <div className="runnit-ghost-distance">{showSummary.observed_distance_m.toFixed(1)} <span>/ {target} M</span></div>
                  </>}
                  <div className="runnit-ghost-grid">
                    <div><Footprints size={19}/><strong>{street && !showSummary.motion_samples ? '—' : showSummary.steps_count}</strong><small>{street ? 'Schritte' : 'SCHRITTE'}</small></div>
                    <div><Gauge size={19}/><strong>{street && speedPeak.current === null ? '—' : street ? (showSummary.max_speed_mps * 3.6).toFixed(1).replace('.', ',') : showSummary.max_speed_mps.toFixed(1)}</strong><small>{street ? 'Max. km/h' : 'MAX M/S'}</small></div>
                    <div><CheckCircle2 size={19}/><strong>{showSummary.gps_accepted}</strong><small>GPS OK</small></div>
                    <div><WifiOff size={19}/><strong>{showSummary.gps_rejected}</strong><small>{street ? 'GPS verworfen' : 'GPS VERWORFEN'}</small></div>
                  </div>
                </>}
                <p className={soloReceipt ? 'runnit-ghost-small st-save-pass' : 'runnit-ghost-small'} role="status">
                  {soloReceipt && <CheckCircle2 size={20} aria-hidden/>}
                  {saveStatus === 'unknown' && saveOffline
                    ? 'Offline. RUNNIT prüft die Speicherung automatisch, sobald du wieder online bist.'
                    : savedMessage || (localOnly ? 'Ohne Kontoeintrag. Kein neuer Ghost.' : saveStatus === 'saving' ? 'Speichere private Zusammenfassung …' : street && !saveToAccount ? ((streetResult || accountResult) ? 'Keine Speicherung im Konto. Kein neuer Ghost.' : 'Keine Speicherung im Konto.') : 'Messung abgeschlossen.')}
                </p>
                {interrupted && <p className="runnit-ghost-alert">Unterbrechung erkannt. Sensorwerte können fehlen.</p>}
                {saveStatus === 'unknown' &&
                  <button type="button" className="aero-button" aria-busy={checkingSave} disabled={checkingSave || saveOffline}
                    onClick={() => { void verifySaveRef.current?.(); }}>
                    {saveOffline ? <><WifiOff size={18} aria-hidden/>Warte auf Verbindung …</> : checkingSave ? 'Prüfe Speicherstatus …' : 'Speicherstatus prüfen'}
                  </button>}
                {/* A second tap must land on a passive receipt, never on the next run. */}
                {saveStatus === 'saving' && saveCheck === 'retrying' &&
                  <button type="button" className="race-arcade-danger-link" disabled>WIRD GESPEICHERT …</button>}
                {saveStatus === 'saved' && saveCheck === 'confirmed' &&
                  <div className="account-save-receipt">
                    <CheckCircle2 size={20} aria-hidden/>
                    {target} m · {showSummary.elapsed_ms === null ? 'Abgebrochen' : preciseSolo
                      ? comparisonClock(true)(showSummary.elapsed_ms) : trainingTime(showSummary.elapsed_ms)}
                    {soloReceipt && solo && solo.ms!==showSummary.elapsed_ms && <small aria-hidden="true">Nächstes Solo</small>}
                  </div>}
                {saveStatus === 'error' && <button type="button" className="race-arcade-danger-link" onClick={() => { void saveSummary(showSummary, true); }}>SPEICHERN ERNEUT VERSUCHEN</button>}
                {accountResult && savedToAccount && !shared && !interrupted && !showSummary.interrupted &&
                  user.sessionSignal && !user.sessionSignal.aborted && showSummary.elapsed_ms !== null &&
                  <CompareTraining distance={target} ms={showSummary.elapsed_ms} comparisonMs={solo?.ms} selectSolo={selectSolo}
                    guardExit={event=>{
                      if(!lifetime.current.isActive() || user.sessionSignal?.aborted)event.preventDefault();
                      else guardFinishExit(event);
                    }}/>}
                {accountResult && user && recorded && !interrupted && (localOnly || saveStatus === 'saved') && showSummary.elapsed_ms !== null &&
                  <AccountReplay userId={user.id} distance={target} ms={showSummary.elapsed_ms} mode={mode} run={recorded}
                    preciseSolo={preciseSolo} privateGhost={privateGhost}
                    ghost={mode === 'ghost' && !shared && completeTrace
                      ? replayOpponent(user.id, target, user.sessionSignal, opponent) : undefined}/>}
                {!stoppedReport && exportAction}
                {!accountResult && <button type="button" className={stoppedReport ? 'race-arcade-primary' : 'runnit-ghost-secondary'}
                  onClick={reset} disabled={exportPending || saveStatus === 'saving'}>{street ? 'NEUER SPRINT' : 'NEUER GHOST RUN'}</button>}
                {stoppedReport && exportAction}
                {accountResult && saveStatus !== 'saving' &&
                  <Link to="/profile" className="runnit-ghost-secondary" onClick={guardFinishExit}>MEIN PROFIL</Link>}
                {saveStatus === 'saving' ? <button type="button" className="runnit-ghost-secondary" disabled>SPEICHERUNG LÄUFT …</button>
                  : <Link to="/map" className="runnit-ghost-secondary" onClick={guardFinishExit}>ZUR KARTE</Link>}
              </section>
            )}

            {!preview && phase === 'idle' && user.sessionSignal &&
              <TrainingRecovery userId={user.id} session={user.sessionSignal} onConfirmed={refreshSaved}/>}
            {!isActive && !showSummary && savedRuns.length > 0 && (
              <section className="runnit-ghost-card">
                <h2>DEINE LETZTEN MESSUNGEN</h2>
                {savedRuns.map(run => (
                  <div key={run.id} className="runnit-ghost-metric">
                    <span><Timer size={15} className="inline mr-1" /> {run.target_distance_m} M · {run.run_state === 'finished' ? 'ZIEL' : 'ABGEBROCHEN'}</span>
                    <strong>{run.elapsed_ms ? trainingTime(run.elapsed_ms) : '—'}</strong>
                  </div>
                ))}
              </section>
            )}
            {(!street || showSummary && !streetResult && !accountResult && phase !== 'stopped') && <p className="runnit-ghost-status" role="status">{notice}</p>}
            <details className="runnit-ghost-safety"><summary>Sicherheit &amp; Messhinweise</summary>{street && <p className="runnit-ghost-small">Keine Ranglistenwertung. Keine Roh-GPS-Koordinaten oder IMU-Rohdaten auf dem Server. Den vollständigen Messverlauf kannst du anschließend als JSON herunterladen.</p>}<p className="runnit-ghost-disclaimer"><ShieldCheck size={17} className="shrink-0" /> Nicht verifiziert. Schrittzahlen sind experimentell; fehlende Schritte beweisen keinen Stillstand. iOS kann die Messung bei gesperrtem Bildschirm unterbrechen. Bitte nur auf einer sicheren, freien Strecke laufen, nicht beim Rennen aufs Display schauen.</p></details>
          </>
        )}
      </div>
      {phase === 'countdown' && countdownAt !== null && (
        <RaceCountdown key={countdownAt} startsAt={countdownAt} monotonicDeadline={countdownClockRef.current?.deadline} targetDistanceM={target} wakeStatus={wakeStatus} mode="ghost" runnerId={street ? user?.id : undefined} sprintMode={street ? mode : undefined}
          rivalName={rival ? shared?.name : undefined} ghostTimeMs={rival?.timeMs} comparisonMs={solo?.ms}
          soundEnabled={soundEnabled} onDone={beginRun} onAbort={async () => {
            if (phaseRef.current !== 'countdown' || countdownAtRef.current !== countdownAt) return;
            const atMs = Date.now();
            const clock = countdownClockRef.current;
            if (!clock || gpsFieldClockChanged(clock.wall, clock.mono, atMs, performance.now())) {
              failGpsPreparation('Systemuhr während Countdown verändert. Bitte Sensoren erneut freigeben.');
              return;
            }
            nativePreparation.current?.close();
            countdownAtRef.current = null;
            countdownClockRef.current = null;
            readGeneration.current++;
            setCountdownAt(null);
            const anchor = readyRef.current;
            const fresh = isFreshStartFix(anchor, atMs);
            setNow(atMs);
            if (!fresh) {
              // Keep the last observed diagnosis if a poor fix already
              // cleared the anchor. Otherwise diagnose the expired anchor.
              if (anchor !== null) setFixIssue(inspectGhostGpsFix(anchor, atMs).issue);
              readyRef.current = null;
            }
            setCurrentPhase(fresh ? 'ready' : 'acquiring');
            const countdownLabel = street && mode === 'ghost' ? 'Ghost-Countdown' : 'Solo-Countdown';
            setNotice(fresh ? countdownLabel + ' abgebrochen, kein Rennen gespeichert.'
              : countdownLabel + ' abgebrochen. Bitte auf einen neuen GPS-Fix warten.');
          }} />
      )}
    </main>
  );
}
