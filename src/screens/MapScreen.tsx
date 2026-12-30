import { mapStride } from '../lib/mapRunnerMotion';
import { raceForeground } from '../lib/raceForeground';
import { locationPermission } from '../lib/locationPermission';
import { followsLink, type SelectSolo } from '../hooks/useSoloComparison';
import type { DuelRematch } from '../hooks/useDuelRematch';
import { randomIndex } from '../lib/randomIndex';
import { eventPath, type SprintPlan } from '../street/privatePlan';
import { pendingTrace } from '../street/live/pendingTrace';
import { sessionOwner, sessionSignal } from '../street/api';
import { streetAuthPulse } from '../street/sessionPulse';
import '../street/ui/timing.css';
import LiveSprint from '../street/ui/LiveSprint';
import { useSprintCheck } from '../hooks/useSprintCheck';
import { legacySprint60 } from '../lib/legacySprint60';
import { createDuelReplay } from '../lib/sprintGhost';
import { useRaceCoach } from '../street/motion/useRaceCoach';
import { duelMapEntry, isSprintDistance, requestedSprint, SPRINT_DISTANCES } from '../lib/sprintDistance.ts';
import { formatRaceSeconds } from '../lib/raceTimeDisplay';
import { createMeasurementLifetime } from '../lib/measurementLifetime';
import { MAX_LIVE_FIX_AGE_MS } from '../lib/sprintGps';
import { ghostFixOrder, inspectGhostGpsFix } from '../lib/ghostGpsReadiness';
import { classifyDuelJoinError } from '../lib/duelJoinError';
import { canReleaseUnconfirmedDuelHint } from '../lib/duelRecoveryHint';
import { mergeDuelReadiness, clearReadyRequest, readyRequestView, readySessionFor } from '../lib/duelReadiness';
import { createDuelStartLatch, duelStartWindowFor, isDuelStartRecoverable } from '../lib/duelStartLatch';
import { bindDuelAccess, duelWriteAccess } from '../lib/duelWriteAccess';
import { createDuelWriteGate } from '../lib/duelWriteGate';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { isOpenEventAvailable } from '../lib/duelExpiry.ts';
import { Globe2, LocateFixed, LockKeyhole, MapPinOff, Play, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { fetchDuelClock, watchDuelClock, duelMonotonicDeadline, duelClockDiscontinuous } from '../lib/duelClock';
import { raceMonotonicElapsedMs } from '../lib/raceClockIntegrity';
import type { AuthUser, UseSupabaseUserReturn } from '../hooks/useSupabaseUser';
import { createDuel } from '../db/createDuel';
import { getNearbyDuels } from '../db/getNearbyDuels';
import { watchNearbyList } from '../lib/nearbyListRefresh';
import { joinDuel } from '../db/joinDuel';
import { getTopGhostRuns } from '../db/getTopGhostRuns';
import { submitDuelResult, type DuelMetrics } from '../db/submitDuelResult';
import { readyForDuel } from '../db/readyForDuel';
import Nav from '../street/ui/Nav';
import '../street/challengeMap.css';
import BottomNav from '../components/ui/BottomNav';
import { BottomSheet } from '../components/ui/BottomSheet';
import { LeaderboardSheet } from '../components/leaderboard/Sheet';
import { type LeaderboardSource } from '../lib/leaderboardProvenance';
import ArcadeMapChrome, { type ArcadeMapEntry, type ArcadeMapView } from '../components/map/ArcadeMapChrome';
import { parseGeographyPoint } from '../lib/duelLocation';
import { duelRealtimeRow, createDuelRealtimeLifetime } from '../lib/duelRealtime';
import { createDuelRecoveryQueue, isCurrentRecovery } from '../lib/duelRecovery';
import { subscribeVisibleRefresh } from '../lib/visibleRefresh';
import { withRequestDeadline } from '../lib/requestDeadline';
import { reconcileOpenRaces, removeRaceById, upsertRealtimeOpenRace, retainRaceSnapshot } from '../lib/reconcileOpenRaces';
import { cancelHostedOpenDuel, cancelHostedDuelMessage, listHostedOpenDuels, type HostedOpenDuel } from '../db/cancelHostedDuel';
import { abortMatchedDuel } from '../db/abortMatchedDuel';
import { readActiveDuelId as storedDuelId, rememberActiveDuelId, forgetActiveDuelId } from '../lib/activeDuelStorage';
import { LiveStepPeakCounter, raceStepTimestamps } from '../lib/liveStepPeaks';
import { inspectDuelRecovery, readPendingDuelId, readPendingFinish as storedFinish, rememberPendingFinish, forgetPendingFinish, type PendingFinish } from '../lib/pendingDuelFinish.ts';
import { DuelMotionCapture, requestDuelMotionPermission, motionEventSample } from '../lib/duelMotionEvidence';
import type { RhythmDiagnosticReader } from '../lib/rhythmRaceDiagnostic';
import { createDuelGpsMeasurement, advanceDuelGpsMeasurement, duelGpsMetrics, resumeDuelGpsMeasurement, duelReferenceReport, type DuelReferenceReport } from '../lib/duelGpsMeasurement';
import { duelGpsLiveNotice, duelGpsErrorNotice } from '../lib/duelGpsStatus';
import { useScreenWakeLock } from '../hooks/useScreenWakeLock';
import { useRaceMusic } from '../hooks/useRaceMusic';
import { screenWakeLockMessage, type ScreenWakeLockStatus } from '../lib/screenWakeLock';
import { canHostAt, HOST_PLACEMENT_RADIUS_METERS, mapDistanceMeters, validMapPoint } from '../lib/mapHostPlacement';
import type { HotspotTestCity } from '../lib/mapHotspotSignals';
import ReadyLobby from '../components/race/ReadyLobby';
import RaceCountdown, { ARCADE_COUNTDOWN_SECONDS } from '../components/race/RaceCountdown';
import DuelFinishScreen, { type FinishSubmissionError } from '../components/race/DuelFinishScreen';
import { unlockRaceAudio, setRaceAudioMuted } from '../lib/arcadeRaceAudio';

// Types
const street = import.meta.env.MODE === 'street';

async function requestDuelAccess(user: AuthUser) {
  const login = street ? sessionSignal : user.sessionSignal;
  if (!login || login.aborted) throw Object.assign(new Error('Bitte erneut anmelden.'), { code: '42501' });
  const { data, error } = await withRequestDeadline(() => supabase.auth.getSession(), undefined, login);
  const access = street ? { signal: login, preview: true as const } : duelWriteAccess(login, user.id, data.session);
  if (error || login.aborted || data.session?.user.id !== user.id || !access) throw Object.assign(new Error('Bitte erneut anmelden.'), { code: '42501' });
  return access;
}

// Even with storage disabled, reserve this document's outstanding finish
// before discovery. The server must still confirm account, start and distance.
function heldFinish(userId: string) {
  return street && sessionOwner() === userId ? pendingTrace.hint(userId) : undefined;
}
function readActiveDuelId(userId: string) {
  return (street ? heldFinish(userId)?.duelId : readPendingDuelId(userId)) ?? storedDuelId(userId);
}
function readPendingFinish(userId: string, duelId: string) {
  const hint = heldFinish(userId);
  return hint?.duelId === duelId ? hint : storedFinish(userId, duelId);
}


type Coordinates = {
  lat: number;
  lng: number;
  // Browser-reported GPS accuracy & freshness; never sourced from IP position.
  accuracyMeters?: number;
  sampledAtMs?: number;
  // Local receipt clock evidence, never a replacement for GPS acquisition time.
  receiptClockOffsetMs?: number;
};

type Player = {
  id: string;
  username: string;
  rank: number;
  bestTimeSeconds: number;
  distanceMeters: number;
  location: Coordinates;
  colorHex: string;
  source: LeaderboardSource;
};

type OpenRun = {
  reservedPost?: number;
  id: string;
  hostUserId?: string;
  hostUsername: string;
  distanceMeters: number;
  location: Coordinates;
  createdAt?: string;
  expiresAt?: string;
  targetDistanceM: number;
};

type CurrentUser = {
  id: string;
  username: string;
  location?: Coordinates;
};

type MatchedDuelState = {
  id: string;
  hostUserId: string;
  challengerUserId: string;
  targetDistanceM: number;
  hostReady: boolean;
  challengerReady: boolean;
  startAt: string | null;
  awaitingSprintSupport?: boolean;
};

// German translations for Runnit
type TranslationDict = Record<string, string>;
const de: TranslationDict = {
  'buttons.ghostRun': 'Rangliste',
  'buttons.hostRun': 'Rennen erstellen',
  'buttons.cancel': 'Abbrechen',
  'buttons.joinRun': 'Rennen beitreten',

  'leaderboard.title': 'Top 100 in deiner Stadt',
  'leaderboard.rank': 'Rang',
  'leaderboard.username': 'Name',
  'leaderboard.bestTime': 'Beste Zeit',
  'leaderboard.distance': 'Distanz',
  'leaderboard.you': 'Du',

  'host.title': '🏃‍♂️ Neues Sprint-Rennen',
  'host.distanceLabel': 'Renndistanz',
  'host.selectDistance': 'Distanz wählen',
  'host.distance.50': '50 m Sprint',
  'host.distance.60': '60 m Sprint',
  'host.distance.100': '100 m Sprint',
};

function useI18n() {
  const t = (key: string): string => {
    return de[key] ?? key;
  };
  return { t };
}

// Geolocation errors are different: denied (1), unavailable (2), timeout (3).
// Do not infer a denial solely from the Permissions API: mobile browsers can
// report an out-of-date permission state after a setting changes.
type LocationError = 'denied' | 'unavailable' | 'timeout' | null;

function useUserLocation(startSamplerActive = false, login?: AbortSignal) {
  const [coords, setCoords] = useState<Coordinates | null>(null);
  // Keep directional evidence off the shared GPS fix, including discovery,
  // host placement and the start window. It lives only for this exact fix.
  const [direction, setDirection] = useState<{sampledAtMs:number;speed:number|null;heading:number|null}>();
  const [locationError, setLocationError] = useState<LocationError>(null);
  const [locating, setLocating] = useState(false);
  const [lookup, setLookup] = useState(0);
  const [insecureContext, setInsecureContext] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const watchIdRef = useRef<number | null>(null);
  const locationLifetime = useRef(createMeasurementLifetime());
  const latestFixMs = useRef<number | null>(null);
  const [mapPin, setMapPin] = useState<Coordinates | null>(null);
  const firstSampleAfter = useRef<number | null>(null);
  const transientFailure = useRef(false);
  const fallbackRead = useRef<symbol | null>(null);
  // A GPS update can land between the countdown deadline and the first live
  // render. Keep a short, newest-first window from this watch only.
  const [recentFixes, setRecentFixes] = useState<Coordinates[]>([]);
  useEffect(() => {
    const clear = () => setRecentFixes([]);
    document.addEventListener('visibilitychange', clear);
    return () => document.removeEventListener('visibilitychange', clear);
  }, []);

  const onSuccess = React.useCallback((pos: GeolocationPosition) => {
    const receivedAtMs = Date.now();
    // A malformed browser timestamp cannot prove acquisition after resume.
    // Keep waiting for a real fix and disqualify any prior start evidence.
    if (street && (!Number.isFinite(pos.timestamp) || pos.timestamp > receivedAtMs)) {
      setRecentFixes([]);
      return;
    }
    const order = ghostFixOrder(latestFixMs.current, {timestampMs: pos.timestamp}, receivedAtMs);
    if (order.ignore) {
      // Chromium can deliver POSITION_UNAVAILABLE just before a successful
      // callback whose acquisition predates that error by milliseconds.
      // Only show a pin from this watch. Never advance the measurement
      // watermark, refresh nearby offers, enable Ready or seed a start.
      if (street && transientFailure.current && firstSampleAfter.current !== null &&
          pos.timestamp >= firstSampleAfter.current && receivedAtMs - pos.timestamp <= 1000 &&
          Number.isFinite(pos.coords.accuracy) && pos.coords.accuracy >= 0) {
        setMapPin({
          lat: pos.coords.latitude, lng: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy, sampledAtMs: pos.timestamp,
        });
        firstSampleAfter.current = null;
      }
      return;
    }
    firstSampleAfter.current = null;
    fallbackRead.current = null;
    setMapPin(null);
    latestFixMs.current = order.timestampMs;
    const fix = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracyMeters: pos.coords.accuracy,
      // Keep the map position, but never let an invalid/future acquisition
      // timestamp become a usable start anchor simply by waiting until GO.
      sampledAtMs: Number.isFinite(pos.timestamp) && Number.isFinite(receivedAtMs) &&
        pos.timestamp <= receivedAtMs ? pos.timestamp : undefined,
      receiptClockOffsetMs: receivedAtMs - performance.now(),
    };
    setCoords(fix);
    setDirection({sampledAtMs:pos.timestamp,speed:pos.coords.speed,heading:pos.coords.heading});
    setRecentFixes(previous => fix.sampledAtMs === undefined ? [] :
      [fix, ...previous.filter(sample => receivedAtMs - (sample.sampledAtMs ?? 0) <= 3000).slice(0, 7)]);
    setLocationError(null);
    setLocating(false);
  }, []);

  const stopWatch = React.useCallback(() => {
    locationLifetime.current.close();
    fallbackRead.current = null;
    firstSampleAfter.current = null;
    transientFailure.current = false;
    setMapPin(null);
    const id = watchIdRef.current;
    watchIdRef.current = null;
    if (id !== null && navigator.geolocation) {
      try { navigator.geolocation.clearWatch(id); } catch { /* Retired callbacks remain guarded. */ }
    }
  }, []);

  const onError = React.useCallback((err: GeolocationPositionError) => {
    setRecentFixes([]);
    transientFailure.current = err.code === 2;
    if (!transientFailure.current) {
      fallbackRead.current = null;
      setMapPin(null);
    }
    const errorAtMs = Date.now();
    if (Number.isFinite(errorAtMs)) latestFixMs.current = Math.max(latestFixMs.current ?? -Infinity, errorAtMs);
    // Use numeric error codes documented by the Geolocation API; relying on
    // instance constants like err.PERMISSION_DENIED is not cross-browser safe.
    switch (err.code) {
      case 1:
        // Permission denial is terminal for this watch. Queued fixes cannot restore access.
        stopWatch();
        setCoords(null);
        setLocationError('denied');
        break;
      case 2:
        setLocationError('unavailable');
        break;
      case 3:
        setLocationError('timeout');
        break;
      default:
        setLocationError('unavailable');
    }
    setLocating(false);
  }, [stopWatch]);

  const requestOnce = React.useCallback((fresh = false) => {
    if (typeof window === 'undefined' || login?.aborted) return;
    // Retire the old watch even when the new request cannot access geolocation.
    stopWatch();
    setRecentFixes([]);
    setUnsupported(!navigator.geolocation);
    setInsecureContext(!window.isSecureContext);
    if (!navigator.geolocation || !window.isSecureContext) {
      setCoords(null);
      setLocationError(null);
      setLocating(false);
      return;
    }

    // One active watch at a time. A manual retry is a fresh request, which
    // allows Safari to reevaluate permissions changed in iOS Settings.
    // An explicit retry after a backwards wall correction may start a new
    // ordering epoch. Otherwise keep the watermark across watch replacements.
    const nowMs = Date.now();
    if (latestFixMs.current !== null && latestFixMs.current > nowMs) latestFixMs.current = null;
    if (street) firstSampleAfter.current = Math.max(nowMs, (latestFixMs.current ?? -Infinity) + 1);
    if (fresh) latestFixMs.current = Math.max(latestFixMs.current ?? -Infinity, nowMs - 1);
    locationLifetime.current.open();
    const isLive = locationLifetime.current.capture();
    setLocationError(null);
    setLookup(attempt => attempt + 1);
    setLocating(true);
    try {
      const id = navigator.geolocation.watchPosition(
        pos => { if (isLive()) onSuccess(pos); },
        err => { if (isLive()) onError(err); }, {
        enableHighAccuracy: true,
        maximumAge: fresh ? 0 : 3000,
        timeout: 20000,
      });
      if (isLive()) watchIdRef.current = id;
      else {
        // Defensive handling if a platform reports terminal denial before returning the ID.
        try { navigator.geolocation.clearWatch(id); } catch { /* Already retired. */ }
      }
    } catch {
      if (!isLive()) return;
      locationLifetime.current.close();
      setLocationError('unavailable');
      setLocating(false);
    }
  }, [onSuccess, onError, stopWatch, login]);

  useEffect(() => {
    if (!street) requestOnce();
    return stopWatch;
  }, [requestOnce, stopWatch]);
  const suspendLocation = React.useCallback(() => {
    stopWatch();
    setCoords(null);
    setRecentFixes([]);
    setLocating(false);
  }, [stopWatch]);

  // Auth can retire this login before the account-keyed screen unmounts.
  React.useLayoutEffect(() => {
    if (login?.aborted) suspendLocation();
    else login?.addEventListener('abort', suspendLocation, { once: true });
    return () => {
      login?.removeEventListener('abort', suspendLocation);
      locationLifetime.current.close();
    };
  }, [login, suspendLocation]);

  // A stationary phone may send only the same cached position to a new
  // watch. Ask once for uncached data if no usable response arrives.
  useEffect(() => {
    // A provisional pin can arrive while a cold-start read is pending.
    // Keep that read alive. Only the start sampler takes ownership away.
    if (startSamplerActive) fallbackRead.current = null;
    // POSITION_UNAVAILABLE can be the only callback, even on a cold
    // start. Retry once with the same watch. A provisional pin already
    // owns a read and clears firstSampleAfter, so expiry isn't a retry.
    const recoverLoss = street && locationError === 'unavailable' &&
      (coords !== null || firstSampleAfter.current !== null) &&
      !mapPin && !startSamplerActive && transientFailure.current && !fallbackRead.current;
    if (!locating && !mapPin && !recoverLoss) return;
    const isLive = locationLifetime.current.capture();
    const watermark = latestFixMs.current;
    let active = true;
    const pending = () => active && isLive() && (latestFixMs.current === watermark ||
      (recoverLoss && transientFailure.current));
    // During a Street countdown, sampleStart owns the one-shot. An
    // independent map fallback could overlap it after an early return.
    // Keep pin expiry and the watch timeout in force in either case.
    const retry = startSamplerActive || fallbackRead.current ? undefined : window.setTimeout(() => {
      if (!pending() || document.visibilityState !== 'visible') return;
      // A watch can report POSITION_UNAVAILABLE *during* the read. That
      // updates the watermark and ends locating, but the same watch may
      // still deliver an uncached fix acquired strictly after the error.
      const read = Symbol();
      const timeout = 7000;
      const until = performance.now() + timeout;
      if (street) fallbackRead.current = read;
      const takePosition = (acquiredAt: number) => {
        if (!street) return pending();
        if (fallbackRead.current !== read) return false;
        fallbackRead.current = null;
        if (!isLive() || document.visibilityState !== 'visible' || performance.now() >= until) return false;
        return pending() || (transientFailure.current && acquiredAt > (latestFixMs.current ?? Infinity));
      };
      try {
        navigator.geolocation.getCurrentPosition(
          pos => { if (takePosition(pos.timestamp)) onSuccess(pos); },
          err => {
            if (fallbackRead.current === read) fallbackRead.current = null;
            // Permission applies to this watch even after a newer fix or
            // a long permission prompt has invalidated the position read.
            if (err.code === 1 && isLive()) onError(err);
          },
          { enableHighAccuracy: true, maximumAge: 0, timeout },
        );
      } catch {
        if (fallbackRead.current === read) fallbackRead.current = null;
      }
    }, mapPin || recoverLoss ? 1000 : 5000);
    if (recoverLoss) return () => { active = false; window.clearTimeout(retry); };
    if (mapPin) {
      const expiry = window.setTimeout(() => {
        fallbackRead.current = null;
        setMapPin(null);
      }, Math.max(0, (mapPin.sampledAtMs ?? 0) + 20000 - Date.now()));
      return () => { active = false; window.clearTimeout(retry); window.clearTimeout(expiry); };
    }
    // A cached duplicate counts as a browser response but cannot clear
    // the ordering guard. Keep retry available even if the watch falls silent.
    const deadline = window.setTimeout(() => {
      if (!pending()) return;
      setLocationError('timeout');
      setLocating(false);
    }, 20000);
    return () => {
      active = false;
      window.clearTimeout(retry);
      window.clearTimeout(deadline);
    };
  }, [locating, lookup, mapPin, onSuccess, onError, startSamplerActive, locationError, coords]);

  // One uncached sample, still owned by the active watch. It cannot revive a
  // retired permission, and a late callback cannot change the measured origin.
  const sampleStart = React.useCallback(() => {
    const isLive = locationLifetime.current.capture();
    if (!isLive() || document.visibilityState !== 'visible') return;
    let active = true;
    try {
      navigator.geolocation.getCurrentPosition(
        pos => { if (active && isLive() && document.visibilityState === 'visible') onSuccess(pos); },
        err => { if (active && isLive() && err.code === 1) onError(err); },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 2000 },
      );
    } catch { /* Leave the live watch and its real accuracy unchanged. */ }
    return () => { active = false; };
  }, [onSuccess, onError]);

  return { coords, mapPin, recentFixes, sampleStart, locationError, locating, requestOnce, suspendLocation, insecureContext, unsupported, direction };
}

// Utility: format seconds to 0.00s string


// Utility: convert hsl() to hex via canvas (ensures stable colorHex)
function colorToHex(hsl: string): string {
  if (typeof document === 'undefined') return '#2563eb';
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return '#2563eb';
  ctx.fillStyle = hsl as any;
  const rgb = ctx.fillStyle as unknown as string; // now in rgb(a)
  const match = /rgb[a]?\((\d+),\s*(\d+),\s*(\d+)/i.exec(rgb);
  if (!match) return '#2563eb';
  const r = parseInt(match[1], 10);
  const g = parseInt(match[2], 10);
  const b = parseInt(match[3], 10);
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// Deterministic username color
function hashStringToHsl(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue} 70% 45%)`;
}

function colorForUsernameToHex(username: string): string {
  return colorToHex(hashStringToHsl(username || 'runner'));
}

function useStreetMapDialog(open: boolean) {
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const modal = panel.current;
    if (!open || !modal || !(modal instanceof HTMLDialogElement)) return;
    if (!modal.open) modal.showModal();
    return () => modal.close();
  }, [open]);

  return panel;
}

// Host Run Dialog
function HostRunDialog({
  sprintDraft,
  streetLayout,
  open,
  onClose,
  onHost,
  onReviewOpen,
  onDemo,
  defaultDistance,
  plannedPeer,
  onReviewPlan,
  selectedLocationDistance,
  lastPosition,
  gpsStatus,
  refreshGps,
  recovery,
}: {
  sprintDraft?: {session:AbortSignal; ready:()=>boolean};
  streetLayout: boolean;
  open: boolean;
  onClose: () => void;
  onHost: (distanceMeters: number) => Promise<void>;
  onReviewOpen: VoidFunction;
  onDemo: () => void;
  defaultDistance?: number;
  plannedPeer?: string;
  onReviewPlan?: VoidFunction;
  selectedLocationDistance?: number;
  lastPosition?: boolean;
  gpsStatus?: string;
  refreshGps?: VoidFunction;
  recovery?: { status: string; label: string; retry?: VoidFunction };
}) {
  const { t } = useI18n();
  const [distance, setDistance] = useState<number>(defaultDistance ?? 50);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const panel = useStreetMapDialog(open && streetLayout);
  const [checkSession, setCheckSession] = useState(false);
  const [checkPlan, setCheckPlan] = useState(false);
  const [checkOpen, setCheckOpen] = useState(false);
  const [hostError, setHostError] = useState<string | null>(null);
  // A fast GPS fix can replace Retry with a public action under the finger.
  // Don't turn the second half of a double tap into a published challenge.
  const [retryAt, setRetryAt] = useState<number | null>(null);
  useEffect(() => {
    if (retryAt === null) return;
    const timer = window.setTimeout(() => setRetryAt(null), 420);
    return () => window.clearTimeout(timer);
  }, [retryAt]);

  useEffect(() => {
    if (open) {
      setCheckSession(false);
      setCheckPlan(false);
      setCheckOpen(false);
      setDistance(defaultDistance ?? 50);
      setHostError(null);
    }
  }, [open, defaultDistance]);

  const unavailable = legacySprint60(distance);
  const probeAllowed = !!(open && sprintDraft && !plannedPeer && !recovery && !checkSession && !checkPlan && !submitting);
  const protectPublish = React.useCallback(() => setRetryAt(performance.now()), []);
  const {phase, check} = useSprintCheck(probeAllowed && unavailable, sprintDraft?.session, protectPublish,
    () => !!panel.current?.open && !submittingRef.current && !!sprintDraft?.ready());
  const submitHost = async () => {
    if (unavailable) return;
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setHostError(null);
    try {
      await onHost(distance);
      onClose();
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error
        ? String(error.code) : '';
      // PostgREST errors can be plain objects. Never print raw server details.
      const message = typeof error === 'object' && error && 'message' in error
        ? String(error.message).toLowerCase() : '';
      if (!street && code === 'RUNNIT_HOST_UNCONFIRMED') {
        setCheckOpen(true);
        setHostError('Bestätigung fehlt. Dein Duell könnte bereits offen sein.');
      } else if (street && (code === '401' || code === '403' || code === 'PGRST301')) {
        setCheckSession(true);
        setHostError('Testsitzung unterbrochen. Prüfe dein Konto, bevor du die Challenge erstellst.');
      } else if (street && (code === '429' || code.startsWith('5') || message.includes('deadline'))) {
        setHostError('Keine Bestätigung vom Testserver. Prüfe die Verbindung und deine offenen Rennen.');
      } else if (plannedPeer && code==='400') {
        setCheckPlan(true);
        setHostError('Privater Start abgelehnt. Prüfe die Zusage im Chat.');
      } else if (code === '23505' || message.includes('aktives event') || message.includes('aktive challenge')) {
        setHostError('Du hast bereits ein aktives Event. Beende oder storniere es, bevor du ein neues erstellst.');
      } else if (code === '42501' || message.includes('row-level security') || message.includes('permission denied')) {
        setHostError('Du hast derzeit keine Berechtigung, ein Rennen zu speichern. Bitte melde dich erneut an.');
      } else if (message.includes('außerhalb') || message.includes('gps-standort')) {
        setHostError(error instanceof Error ? error.message : 'Standort nicht mehr verfügbar.');
      } else if (message.includes('network') || message.includes('fetch') || message.includes('timeout')) {
        setHostError('Keine Verbindung zur Datenbank. Bitte prüfe deine Internetverbindung und versuche es erneut.');
      } else {
        setHostError(street
          ? 'Challenge nicht bestätigt. Prüfe unter „Liste“, ob schon ein Duell offen ist.'
          : 'Das Rennen konnte nicht gespeichert werden. Bitte versuche es erneut.');
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!open) return null;
  const Surface = streetLayout ? 'dialog' : 'section';
  return (
    <div className="runnit-host-setup-backdrop" role="presentation">
      <Surface ref={panel} onCancel={event => {
        event.preventDefault();
        if (!submittingRef.current) onClose();
      }} className="runnit-host-setup-panel" role="dialog" aria-modal="true" aria-labelledby="runnit-host-setup-title">
        <header className="runnit-host-setup-top" data-match={(streetLayout && !plannedPeer && !hostError && !recovery) || undefined}>
          <span className="runnit-host-setup-eyebrow" data-private={Boolean(plannedPeer)}>
            {!streetLayout ? 'RUNNIT // STREET CHALLENGE' : plannedPeer
              ? <><LockKeyhole size={14} aria-hidden/> Privat</>
              : <><Globe2 size={14} aria-hidden/> Öffentlich</>}
          </span>
          <button type="button" onClick={onClose} disabled={submitting}
            className="runnit-host-setup-close" aria-label="Rennen-Dialog schließen">✕</button>
          <h2 id="runnit-host-setup-title">1V1 <span>DUELL</span></h2>
          {!streetLayout && <p>SETZE DEINE CHALLENGE</p>}
        </header>
        {recovery && !checkSession && !submitting ? (
          <div className="runnit-host-setup-location" data-last role="status">
            <span className="runnit-host-setup-beacon" aria-hidden="true" />
            {recovery.status}
          </div>
        ) : selectedLocationDistance !== undefined && (
          <div className="runnit-host-setup-location" data-last={lastPosition || undefined}
            tabIndex={streetLayout ? -1 : undefined}>
            <span className="runnit-host-setup-beacon" aria-hidden="true" />
            {streetLayout ? <>
              <div>{lastPosition ? 'LETZTER GPS-PUNKT' : 'STARTPUNKT FIXIERT'}
                <span className="st-pin-detail">{Math.round(selectedLocationDistance)} m entfernt</span>
              </div>
              {refreshGps && !checkSession && !checkPlan ?
                <button type="button" className="st-pin-refresh" disabled={submitting}
                  aria-label={gpsStatus+' · GPS aktualisieren'} onClick={event => {
                    event.currentTarget.parentElement?.focus({preventScroll:true});
                    setRetryAt(performance.now());
                    refreshGps();
                  }}>
                  <RefreshCw size={16} aria-hidden/> GPS
                </button> : <b role="status">{gpsStatus}</b>}
            </> : <>STARTPUNKT FIXIERT <span>· {Math.round(selectedLocationDistance)} M ENTFERNT</span></>}
          </div>
        )}
        <div className="runnit-host-setup-section">
          {plannedPeer ? <div className="st-private-sprint">
            <span>Du vs. <bdi>{plannedPeer}</bdi></span>
            <strong>{distance} m</strong>
          </div> : <>
          <div className="runnit-host-setup-heading">
            <label id="runnit-host-distance-label">{t('host.distanceLabel').toUpperCase()}</label>
            {!streetLayout && <small>01 / DISTANZ</small>}
          </div>
          <div className="runnit-host-setup-distances" role="group" aria-labelledby="runnit-host-distance-label">
            {SPRINT_DISTANCES.map(value => {
              const trainingOnly = legacySprint60(value);
              return <button type="button" key={value} disabled={submitting || checkOpen || (trainingOnly && !probeAllowed)}
                aria-pressed={distance === value}
                data-training-only={trainingOnly || undefined}
                aria-label={trainingOnly ? '60 m · 1v1 nicht bestätigt' : undefined}
                className={distance === value ? 'is-selected' : ''}
                onClick={() => setDistance(value)}>
                {trainingOnly && <LockKeyhole size={14} aria-hidden/>}
                <strong>{value}</strong><span>M</span>
              </button>;
            })}
          </div>
          </>}
          {unavailable && <p role="status" id="runnit-training-only" className="runnit-host-setup-note">
            {probeAllowed && phase==='checking' ? '60 m werden geprüft …' :
              probeAllowed && phase==='offline' ? 'Offline · Verbinde dich und prüfe erneut.' :
              probeAllowed && phase==='unconfirmed' ? '60 m sind weiterhin nicht bestätigt.' :
              'Der Server hat 1v1 für 60 m noch nicht bestätigt.'}
          </p>}
          {!checkPlan && !checkOpen && !unavailable && <p className="runnit-host-setup-note">{plannedPeer
            ? 'Nur ihr beide seht den Startpunkt. Max. 60 Min.':streetLayout
            ? 'Startpunkt 60 Min. öffentlich sichtbar. Ein Duell pro Runner.'
            : 'OFFENE CHALLENGE · 60 MINUTEN ZEIT FÜR EINEN GEGNER. NUR EIN AKTIVES EVENT PRO USER.'}</p>}
        </div>
        {hostError && <p role="alert" className="runnit-host-setup-error">{hostError}</p>}
        {checkOpen ? <button type="button" key="review-open" className="runnit-host-setup-create"
          onClick={onReviewOpen}>OFFENE RENNEN PRÜFEN</button> :
        checkPlan && onReviewPlan ? <button type="button" key="review" className="runnit-host-setup-create"
          onClick={onReviewPlan}>TERMIN PRÜFEN ›</button> :
        checkSession ? <button type="button" className="runnit-host-setup-create"
          onClick={() => plannedPeer?window.location.reload():window.location.replace('/map?distance=' + distance)}>KONTO PRÜFEN ›</button> :
        recovery && !submitting ? <button type="button" key="recover" className="runnit-host-setup-create uppercase"
          aria-label={recovery.label} disabled={!recovery.retry} onClick={() => {
            setRetryAt(performance.now());
            setHostError(null);
            recovery.retry?.();
          }}>{recovery.label}</button> :
        unavailable && probeAllowed ? <button type="button" key="check60" className="runnit-host-setup-create"
          data-training-only aria-describedby="runnit-training-only" disabled={phase==='checking' || retryAt!==null}
          onClick={check}><RefreshCw size={17} aria-hidden/>60 m · Server prüfen</button> :
        <button type="button" className="runnit-host-setup-create" onClick={() => { void submitHost(); }}
          data-training-only={unavailable || undefined}
          aria-describedby={unavailable ? 'runnit-training-only' : undefined}
          disabled={submitting || retryAt !== null || (!street && streetLayout && lastPosition) || unavailable}>
          {unavailable ? <><LockKeyhole size={16} aria-hidden/> 60 M · NICHT BESTÄTIGT</> :
            submitting ? 'RENNEN WIRD GESPEICHERT …' : !street && streetLayout && lastPosition ? 'AKTUELLES GPS NÖTIG' : plannedPeer?'PRIVAT EINLADEN ›':'CHALLENGE ERSTELLEN  ›'}</button>}
        <div className="runnit-host-setup-bottom">
          <button type="button" onClick={onClose} disabled={submitting}>{checkOpen ? 'SCHLIESSEN' : 'ABBRECHEN'}</button>
          {!streetLayout && <button type="button" onClick={onDemo} disabled={submitting}>SIMULATION TESTEN ↗</button>}
        </div>
      </Surface>
    </div>
  );
}

// Authentication modal (email/password)
function AuthModal({
  open,
  onClose,
  mode,
  setMode,
  user,
  onSignIn,
  onSignUp,
  onSignOut,
}: {
  open: boolean;
  onClose: () => void;
  mode: 'signin' | 'signup';
  setMode: (m: 'signin' | 'signup') => void;
  user: { id: string; email?: string } | null;
  onSignIn: (email: string, password: string) => Promise<unknown>;
  onSignUp: (email: string, password: string) => Promise<unknown>;
  onSignOut: () => Promise<void>;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async () => {
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await onSignIn(email, password);
        onClose();
      } else {
        const result: any = await onSignUp(email, password);
        const hasSession = Boolean(result?.session);
        const hasUser = Boolean(result?.user);
        if (hasSession) {
          onClose();
        } else if (hasUser) {
          setInfo('Account created. Please confirm your email, then sign in.');
          // Switch to sign-in so user can log in after confirming
          setMode('signin');
        } else {
          setInfo('If you did not receive a confirmation email, check spam or retry.');
        }
      }
    } catch (e: any) {
      const msg = String(e?.message || '').toLowerCase();
      if (mode === 'signin' && (msg.includes('invalid') || msg.includes('invalid login credentials'))) {
        setError('E-Mail oder Passwort ist falsch.');
      } else if (mode === 'signin' && msg.includes('email not confirmed')) {
        setError('E-Mail noch nicht bestätigt. Bitte bestätige zuerst deine E-Mail.');
      } else if (mode === 'signup' && msg.includes('password')) {
        setError('Passwortanforderungen nicht erfüllt.');
      } else {
        setError(e?.message || 'Authentication failed');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setSubmitting(true);
    try {
      await onSignOut();
      onClose();
    } catch (e: any) {
      setError(e?.message || 'Sign out failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1200] flex items-end justify-center bg-[#050611]/75 backdrop-blur-[4px]">
      <div className="w-full max-w-md rounded-t-[30px] border border-violet-300/20 bg-[#101322] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-white shadow-[0_-25px_80px_rgba(0,0,0,.5)]">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-extrabold tracking-tight text-white">
            {user ? 'Account' : mode === 'signin' ? 'Sign in' : 'Sign up'}
          </h2>
          <button
            onClick={onClose}
            className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm font-bold text-white/70 transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            aria-label="Anmeldung schließen"
          >
            ✕
          </button>
        </div>

        {user ? (
          <div className="space-y-4">
            <div className="text-sm text-white/80">Signed in as {user.email || 'user'}</div>
            <div className="flex items-center justify-end gap-3">
              <button
                onClick={handleSignOut}
                className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-bold text-white/75 transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                disabled={submitting}
              >
                Abmelden
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs">
              <button
                className={`rounded-md px-2 py-1 font-medium ${mode === 'signin' ? 'bg-indigo-600 text-white' : 'bg-white/10 text-white/80'} `}
                onClick={() => setMode('signin')}
              >
                Anmelden
              </button>
              <button
                className={`rounded-md px-2 py-1 font-medium ${mode === 'signup' ? 'bg-indigo-600 text-white' : 'bg-white/10 text-white/80'} `}
                onClick={() => setMode('signup')}
              >
                Registrieren
              </button>
            </div>

            <div className="space-y-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                className="w-full rounded-xl border border-white/15 bg-[#161a2b] p-4 text-white outline-none placeholder:text-white/35 focus:ring-2 focus:ring-violet-400"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-xl border border-white/15 bg-[#161a2b] p-4 text-white outline-none placeholder:text-white/35 focus:ring-2 focus:ring-violet-400"
              />
            </div>

            {error ? <div className="text-sm text-rose-400">{error}</div> : null}
            {info ? <div className="text-sm text-emerald-400">{info}</div> : null}

            <div className="flex items-center justify-end gap-3">
              <button
                onClick={onClose}
                className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-bold text-white/75 transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Abbrechen
              </button>
              <button
                onClick={handleSubmit}
                className="rounded-xl bg-gradient-to-r from-violet-500 to-indigo-600 px-5 py-3 text-sm font-extrabold text-white shadow-[0_12px_28px_rgba(99,102,241,.20)] transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                disabled={submitting || !email || !password}
              >
                {mode === 'signin' ? 'Anmelden' : 'Konto erstellen'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function mapGpsQuality(coords: Coordinates | null, at: number) {
  return inspectGhostGpsFix(coords ? {
    latitude: coords.lat, longitude: coords.lng,
    timestampMs: coords.sampledAtMs ?? NaN, accuracyM: coords.accuracyMeters ?? NaN,
  } : null, at);
}

// A stationary phone can go silent without an error callback. Expire the
// displayed accuracy once for both the map and its lobby, without GPS polling.
function useDisplayedGps(coords: Coordinates | null) {
  const [, update] = useState(0);
  const fix = mapGpsQuality(coords, Date.now());
  useEffect(() => {
    if (!coords || fix.issue !== 'ready') return;
    const timer = window.setTimeout(() => update(n => n + 1),
      Math.max(0, (coords.sampledAtMs ?? 0) + MAX_LIVE_FIX_AGE_MS + 1 - Date.now()));
    return () => window.clearTimeout(timer);
  }, [coords, fix.issue]);
  return fix;
}

function DuelGpsSignal({ fix, problem, retry }: {
  fix: ReturnType<typeof mapGpsQuality>; problem: string | null; retry?: VoidFunction;
}) {
  const accuracy = fix.accuracyM === null ? '' : '± ' + Math.ceil(fix.accuracyM) + ' m';
  const ready = !problem && fix.issue === 'ready';
  const status = problem ?? (ready ? 'GPS ' + accuracy :
    fix.issue === 'poor-accuracy' ? accuracy + ' · ungenau' :
    fix.issue === 'stale' ? 'GPS veraltet' : 'GPS ausstehend');
  if (!ready && retry) return <button type="button" className="st-duel-gps" data-ready="false"
    aria-label="GPS erneut prüfen" aria-describedby="duel-gps-cause" onClick={retry}>
    <b id="duel-gps-cause">{status}</b>
    <em>↻ Erneut prüfen</em>
  </button>;
  return <span className="st-duel-gps" data-ready={ready}>{status}</span>;
}

// Main Screen
export default function MapScreen({ auth, plan, onRematch, selectSolo, confirmedCity }: { auth: UseSupabaseUserReturn; plan?: SprintPlan; selectSolo?: SelectSolo; onRematch?:(draft:DuelRematch)=>void; confirmedCity?: string }) {
  const navigate = useNavigate();
  const mapEntry = useLocation();
  // Legacy links use the same presentation in place. Only the build mode
  // controls the isolated preview's client and demo behavior.
  const streetRace = true;
  const [matchOverlay, setMatchOverlay] = useState<{ duelId: string; startsAt: number; targetDistanceM: number; measurementStartedAt?: number; monotonicDeadline: number; clockEpochOffsetMs: number; lobby?: MatchedDuelState; usesDeviceClock?: boolean } | null>(null);
  const countdownDeadline = street && matchOverlay?.lobby ? matchOverlay.monotonicDeadline : null;
  const { coords, mapPin, recentFixes, sampleStart, locationError, locating, requestOnce: locate, suspendLocation, insecureContext, unsupported, direction } =
    useUserLocation(countdownDeadline !== null, street ? sessionSignal : auth.user?.sessionSignal);
  const [sessionProblem, setSessionProblem] = useState(false);
  const [sessionChecking, setSessionChecking] = useState(false);
  const retrySession = useRef<VoidFunction | null>(null);
  const requestOnce = () => retrySession.current ? retrySession.current() : locate(street);
  const userCoords = validMapPoint(coords) ? coords : null;
  const provisional = street && !userCoords && locationError === 'unavailable' && validMapPoint(mapPin) ? mapPin : null;
  const candidate = locationError || locating ? null : recentFixes[0] ?? null;
  const displayedGps = useDisplayedGps(streetRace ? candidate : null);
  const oldPin = Boolean(streetRace && userCoords && displayedGps.issue !== 'ready');
  const locationProblem = sessionProblem ? 'Sitzung nicht bestätigt. Prüfe deine Verbindung und versuche es erneut.'
    : insecureContext || unsupported ? locationPermission().unavailable
    : locationError === 'denied' ? locationPermission().detail
    : locationError === 'timeout' ? 'Kein neues GPS-Signal. Geh ins Freie und versuche es erneut.'
    : provisional ? 'Start wartet auf aktuelles GPS.'
    : locationError || coords && !userCoords ? 'Standort nicht verfügbar. Prüfe die Ortungsdienste und versuche es im Freien erneut.'
    : null;
  const accuracy = userCoords?.accuracyMeters;
  const gpsStatus = sessionProblem ? 'GPS pausiert' : locating ? 'GPS wird gesucht …'
    : provisional ? 'Kartenpunkt ± ' + Math.ceil(provisional.accuracyMeters!) + ' m'
    : locationProblem ? userCoords ? 'Letzter Standort' : 'GPS nicht verfügbar'
    : oldPin ? displayedGps.issue === 'poor-accuracy' ? 'GPS ungenau' : 'Letzter Standort'
    : userCoords ? (accuracy != null && Number.isFinite(accuracy) && accuracy >= 0
      ? 'GPS ± ' + Math.ceil(accuracy) + ' m' : 'Standort ermittelt')
    : 'Noch kein Standort ermittelt';
  const hostFix = useRef(candidate);
  hostFix.current = candidate;
  const liveUserCoordsRef = useRef(userCoords);
  liveUserCoordsRef.current = userCoords;
  const { user: authUser, signIn, signUp, signOut } = auth;
  const invited = Boolean(plan && plan.peer === authUser?.id);

  // Do not suggest a real user location without a valid location fix.
  const defaultCenter = useMemo<Coordinates>(() => ({ lat: 22, lng: 0 }), []);
  const [recenterTick, setRecenterTick] = useState(0);
  const center = userCoords ?? defaultCenter;
  const initialZoom = userCoords ? 14 : 2;
  // CARTO returns watermarked tiles without an API key (HTTP success), so
  // tileerror never fires. Use the OSM standard style for our small beta.
  const [tileRetryCount, setTileRetryCount] = useState(0);
  const [mapTilesUnavailable, setMapTilesUnavailable] = useState(false);

  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  // No city is supplied by the current routes. Never infer one from a link or the map camera.
  const cityName = confirmedCity?.trim() || null;
  const [ghostOpen, setGhostOpen] = useState(false);
  const [hostOpen, setHostOpen] = useState(false);
  const [hostRecheck, setHostRecheck] = useState(0);
  const [hostLocation, setHostLocation] = useState<Coordinates | null>(null);
  const [raceNotice, setRaceNotice] = useState<string | null>(null);
  // Only genuine user actions create a notice; dismiss automatically so a
  // previous warning cannot cover the next long-press dialog indefinitely.
  useEffect(() => {
    if (!raceNotice) return;
    const id = window.setTimeout(() => setRaceNotice(null), 4200);
    return () => window.clearTimeout(id);
  }, [raceNotice]);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');

  const [players, setPlayers] = useState<Player[]>([]);
  const [openRuns, setOpenRuns] = useState<OpenRun[]>([]);
  const [regionalRuns, setRegionalRuns] = useState<Array<{ id: string; location: Coordinates; expiresAt?: string }>>([]);
  const [wideMapView, setWideMapView] = useState(false);
  // The synthetic load test is opt-in via ?hotspotDemo=1, off for all normal
  // visitors. No synthetic race/player/match is persisted or queried.
  const hotspotTestAvailable = !street && typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('hotspotDemo') === '1';
  const [hotspotDemoEnabled, setHotspotDemoEnabled] = useState(hotspotTestAvailable);
  // The map stays visible by default. An explicit chip opens this test-only HUD.
  const [hotspotLabExpanded, setHotspotLabExpanded] = useState(false);
  const [hotspotFocus, setHotspotFocus] = useState<{ city: HotspotTestCity; tick: number }>({ city: 'all', tick: 0 });
  const [mapCamera, setMapCamera] = useState({ zoom: initialZoom, lat: center.lat, lng: center.lng });
  // The ranking screen's RENNEN dock link opens the existing race list.
  // Creating/starting a race still requires the same account and GPS checks.
  const [arcadeMapView, setArcadeMapView] = useState<ArcadeMapView>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('view') === 'list'
      ? 'list' : 'map');
  const selectMapView = (view: ArcadeMapView) => {
    setArcadeMapView(view);
    // A cold list link is also the history entry restored by the demo.
    // Keep its distance and any other navigation context on the way back.
    const params = new URLSearchParams(mapEntry.search);
    if (view === 'map' && params.get('view') === 'list') {
      params.delete('view');
      navigate({pathname: mapEntry.pathname, search: params.toString(), hash: mapEntry.hash},
        {replace: true, state: mapEntry.state, preventScrollReset: true});
    }
  };
  // The account list needs GPS and duel discovery, but no WebGL worker or tiles.
  // Once opened, keep the same map mounted so list visits preserve its camera.
  const [ArcadeMapLibreView, setMapRenderer] = useState<typeof import('../components/map/ArcadeMapLibreView').default>();
  useEffect(() => {
    if (ArcadeMapLibreView || mapTilesUnavailable || (!street && arcadeMapView === 'list')) return;
    let active = true;
    void import('../components/map/ArcadeMapLibreView').then(({ default: View }) => {
      if (active) setMapRenderer(() => View);
    }, () => {
      if (active) setMapTilesUnavailable(true);
    });
    return () => { active = false; };
  }, [ArcadeMapLibreView, arcadeMapView, mapTilesUnavailable]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  // Own live lobby is visible even when its map popup is closed or GPS changes.
  const [hostedOpenDuels, setHostedOpenDuels] = useState<HostedOpenDuel[]>([]);
  // An older hosted snapshot cannot overwrite a confirmed creation, including another device.
  const hostedCreationRevisionRef = useRef(0);
  const requestHostedDiscoveryRef = useRef<(() => void) | null>(null);
  const requestRegionalDiscoveryRef = useRef<(() => void) | null>(null);
  const [loadingHosted, setLoadingHosted] = useState(true);
  const [hostedDuelsLoadError, setHostedDuelsLoadError] = useState(false);
  // Empty initial arrays are not confirmation that a demo detour is safe.
  // Reuse the two account-scoped reads already required by the map.
  const [previewHostChecked, setPreviewHostChecked] = useState<string | null>(null);
  const [previewMatchClear, setPreviewMatchClear] = useState<string | null>(null);
  // Realtime can arrive during an older, empty discovery read and before
  // React removes the Link. Invalidate only the detour, never a race read.
  const previewRevisionRef = useRef(0);
  const [cancelConfirmation, setCancelConfirmation] = useState<HostedOpenDuel | null>(null);
  // Both builds use the same map layout. Only a modal dialog sits above the
  // map canvas and the race list when the overlay uses display: contents.
  const cancelPanel = useStreetMapDialog(Boolean(cancelConfirmation));
  const keepHostedRun = () => {
    if (cancelHostedPendingRef.current) return;
    setCancelConfirmation(null);
    setCancelError(null);
  };
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancellingRunId, setCancellingRunId] = useState<string | null>(null);
  const cancelHostedPendingRef = useRef(false);
  const [, setLoadingGhosts] = useState(false);
  const [loadingDuels, setLoadingDuels] = useState(false);
  const [discoveryFailed, setDiscoveryFailed] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const discoveryLoadedRef = useRef(false);
  const [discoveryCoords, setDiscoveryCoords] = useState<(Coordinates & { lifetime?: AbortSignal }) | null>(null);
  const hostedMarker = useRef<string>();
  const markerIds = useRef<string[]>([]);
  const offerRevision = useRef(0);
  const nearbyFlight = useRef<AbortSignal | null>(null);
  useEffect(() => {
    if (!street) return;
    hostedMarker.current = authUser ? hostedOpenDuels.find(run => run.hostUserId === authUser.id)?.id ??
      openRuns.find(run => run.hostUserId === authUser.id)?.id : undefined;
    markerIds.current = authUser ? [
      ...openRuns.filter(run => run.hostUserId !== authUser.id).map(run => run.id),
      ...regionalRuns.map(run => run.id),
    ] : [];
  }, [openRuns, regionalRuns, hostedOpenDuels, authUser?.id]);
  const discoveryLifetime = useRef<AbortController | null>(null);
  // Street's account may change in a different tab while this map sleeps.
  // Retire GPS and nearby work immediately, before any queued callbacks.
  // On return neither a cached fix nor a late account check may restart it.
  useEffect(() => {
    if (!street || !authUser) return;
    let away = false;
    const checking = createMeasurementLifetime();
    let requireFresh = false;
    const retry = () => {
      requireFresh = true;
      void resume();
    };
    const suspend = () => {
      requireFresh = true;
      checking.close();
      // Keep GO audio and the start sampler suspended until the same
      // account is confirmed on return, including a bfcache pagehide.
      setSessionChecking(true);
      retrySession.current = retry;
      discoveryLifetime.current?.abort();
      liveUserCoordsRef.current = null;
      setDiscoveryCoords(null);
      suspendLocation();
    };
    const activate = () => {
      retrySession.current = null;
      setSessionProblem(false);
      discoveryLifetime.current = new AbortController();
      locate(requireFresh);
    };
    const resume = async () => {
      if (!retrySession.current || checking.isActive() || away || document.visibilityState !== 'visible') return;
      checking.open();
      setSessionChecking(true);
      const current = checking.capture();
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!current() || document.visibilityState !== 'visible') return;
        if (error || data.session?.user.id !== authUser.id) setSessionProblem(true);
        else activate();
      } catch {
        if (current()) setSessionProblem(true);
      } finally {
        if (current()) {
          checking.close();
          setSessionChecking(false);
        }
      }
    };
    const onVisibility = () => document.visibilityState === 'visible' ? void resume() : suspend();
    const hide = () => { away = true; suspend(); };
    const restore = () => { away = false; void resume(); };
    const accountChanged = (event: StorageEvent) => {
      // Another visible window can log out without a visibility transition.
      if (event.key !== streetAuthPulse) return;
      suspend();
      void resume();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    window.addEventListener('online', resume);
    window.addEventListener('storage', accountChanged);
    // Returning via the dock can remount the map while the parent still
    // has a runner from before an offline check. Verify the cookie again.
    retrySession.current = retry;
    if (document.visibilityState === 'visible') void resume();
    else suspend();
    return () => {
      checking.close();
      discoveryLifetime.current?.abort();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('online', resume);
      window.removeEventListener('storage', accountChanged);
    };
  }, [authUser?.id, locate, suspendLocation]);

  const [discoveryRefreshTick, setDiscoveryRefreshTick] = useState(0);
  const [finishSubmissionError, setFinishSubmissionError] = useState<FinishSubmissionError>(null);
  const [unsavedFinishId, setUnsavedFinishId] = useState<string | null>(null);
  const latestFinishPayloadRef = useRef<PendingFinish | null>(null);
  const finishSubmittingRef = useRef<PendingFinish | null>(null);
  const duelWriteGate = useRef(createDuelWriteGate());
  // Auth may replace a login before React commits the next keyed instance.
  // Fence late writes, recovery reads and Realtime synchronously on abort.
  const finishAccountRef = useRef<string | null>(authUser?.id ?? null);
  React.useLayoutEffect(() => {
    finishAccountRef.current = authUser?.id ?? null;
    const session = authUser?.sessionSignal;
    const retire = () => { finishAccountRef.current = null; };
    if (session?.aborted) retire();
    else session?.addEventListener('abort', retire, {once:true});
    return () => {
      session?.removeEventListener('abort', retire);
      retire();
    };
  }, [authUser?.id, authUser?.sessionSignal]);
  const lobbyClockRef = useRef<{ accountId: string; duelId: string; sample: NonNullable<Awaited<ReturnType<typeof fetchDuelClock>>> } | null>(null);
  const [clockWarning, setClockWarning] = useState<{ accountId: string; duelId: string } | null>(null);
  const [matchedDuel, setMatchedDuel] = useState<MatchedDuelState | null>(null);
  const [dismissedMatchId, setDismissedMatchId] = useState<string | null>(null);
  const [readySession] = useState(() => readySessionFor(street ? undefined : authUser?.sessionSignal));
  const { setReadyBusy, setReadyError } = readySession;
  const { busy: readyBusyDuelId, error: readyErrorForDuel } = React.useSyncExternalStore(
    readySession.subscribe, readySession.snapshot);
  const ownReady = matchedDuel !== null && (matchedDuel.hostUserId === authUser?.id
    ? matchedDuel.hostReady : matchedDuel.challengerReady);
  const { busy: readyBusy, error: readyRequestError } = readyRequestView(
    matchedDuel?.id ?? null, ownReady, readyBusyDuelId, readyErrorForDuel);
  // A slow list request can otherwise occupy the entire countdown. A
  // local Ready attempt only affects where we read, never who is ready.
  const readyLobbyId = !street && matchedDuel && matchedDuel.startAt === null &&
    (ownReady || readyBusy || readyRequestError) ? matchedDuel.id : null;
  const [raceSoundEnabled, setRaceSoundEnabled] = useState(true);
  React.useLayoutEffect(() => { setRaceAudioMuted(!raceSoundEnabled); }, [raceSoundEnabled]);
  React.useLayoutEffect(() => () => setRaceAudioMuted(false), []);
  const [matchedNames, setMatchedNames] = useState<Record<string, string>>({});
  const joiningRunRef = useRef<string | null>(null);
  // Keep the tap lock while authorization is in progress. Once invalidated,
  // even a new open offer with the same ID requires another deliberate tap.
  const checkingOffer = useRef<OpenRun | null>(null);
  const hostingRunPendingRef = useRef(false);
  const matchStartHandledRef = useRef<string | null>(null);
  const duelStartLatch = useRef(createDuelStartLatch());
  const [startWindow] = useState(() => duelStartWindowFor(street ? sessionSignal : authUser?.sessionSignal));
  // The account-keyed screen must reserve the saved duel before Realtime
  // or discovery can replace it. Storage is a recovery hint, not a server result.
  const [initialActiveDuelId] = useState(() => authUser ? readActiveDuelId(authUser.id) : null);
  const activeDuelIdRef = useRef<string | null>(initialActiveDuelId);
  const unconfirmedRecoveryHintRef = useRef<string | null>(initialActiveDuelId);
  // Only a real account can recover a saved, still-unverified finish here.
  // Never present its time as an accepted result or retry the write on tap.
  const [recoveredFinishId, setRecoveredFinishId] = useState(() =>
    !street && authUser && initialActiveDuelId && readPendingDuelId(authUser.id) === initialActiveDuelId
      ? initialActiveDuelId : null);
  const [finishHold, setFinishHold] = useState(() =>
    !street && authUser ? inspectDuelRecovery(authUser.id).hold : null);
  const [checkingFinish, setCheckingFinish] = useState(false);
  const checkRecoveryRef = useRef<(() => Promise<void>) | null>(null);
  const recoveryRevisionRef = useRef(0);
  const requestMatchRecoveryRef = useRef<(() => void) | null>(null);
  // Ignore late Realtime/poll responses for duels confirmed as terminated.
  const endedDuelIdsRef = useRef<Set<string>>(new Set());
  // Open events never return to open after a confirmed non-open transition.
  // Keep this separate from duel recovery: a map marker is not a race result.
  const knownNonOpenRunIdsRef = useRef<Set<string>>(new Set());
  // Completed results remain visible until closed, but their lobby is already retired.
  const completedDuelIdsRef = useRef<Set<string>>(new Set());
  // A second tab can save a time between mount, discovery and a socket
  // event. A pending finish outranks a bare hint, never a confirmed race.
  const reserveStoredDuel = React.useCallback(() => {
    if (street || !authUser || finishAccountRef.current !== authUser.id ||
        activeDuelIdRef.current !== unconfirmedRecoveryHintRef.current) return;
    // Keep the reservation through clock changes and unreadable storage.
    const {pending, hint, hold} = inspectDuelRecovery(authUser.id);
    setFinishHold(hold);
    if (hold) return hold;
    const id = pending ?? activeDuelIdRef.current ?? hint;
    if (!id || endedDuelIdsRef.current.has(id)) return;
    activeDuelIdRef.current = id;
    unconfirmedRecoveryHintRef.current = id;
    setRecoveredFinishId(pending);
  }, [authUser?.id]);
  const [race, setRace] = useState<
    | { status: 'idle' }
    | { status: 'countdown'; duelId: string; startsAt: number; targetDistanceM: number }
    | { status: 'running'; duelId: string; startedAt: number; measurementStartedAt?: number; clockEpochOffsetMs: number; targetDistanceM: number }
    | { status: 'finished'; duelId: string; startedAt: number; endedAt: number; targetDistanceM: number; referenceReport?: DuelReferenceReport; rhythmDiagnosticReader?: RhythmDiagnosticReader }
  >({ status: 'idle' });
  // Keep the exact check through GO. A stale list of open matches must
  // not delay an opponent's abort or hide a missing acknowledgement.
  const directDuelId = !street && (race.status === 'countdown' || race.status === 'running') &&
    !race.duelId.startsWith('demo-run-') ? race.duelId : readyLobbyId;
  const replayId = race.status === 'idle' ? null : race.duelId;
  const replay = useMemo(() => streetRace && replayId ? createDuelReplay() : null, [streetRace, authUser?.id, replayId]);
  const lastCandidate = useRef(candidate);
  React.useLayoutEffect(() => { lastCandidate.current = candidate; }, [candidate]);
  // A resumed watch can still be searching at GO. Its general five-second
  // fallback is too late here. Only a blocked session or permission should
  // suspend the countdown sampler, not the lack of a first location callback.
  const startSampleBlocked = sessionChecking || sessionProblem || locationError === 'denied';
  useEffect(() => {
    if (countdownDeadline === null || startSampleBlocked) return;
    // A stationary phone may stop reporting during the ten-second countdown.
    // Ask once per foreground stretch, and only if the existing sample cannot
    // qualify at GO. Never use the cached map pin across a visibility change.
    let stop: (() => void) | undefined;
    let timer: number;
    const schedule = () => {
      window.clearTimeout(timer);
      stop?.();
      if (document.visibilityState !== 'visible') return;
      timer = window.setTimeout(() => {
        const remaining = countdownDeadline - performance.now();
        if (remaining <= 0 || retrySession.current || document.visibilityState !== 'visible' ||
            mapGpsQuality(lastCandidate.current, Date.now() + remaining).issue === 'ready') return;
        stop = sampleStart();
      }, Math.max(0, countdownDeadline - performance.now() - 2100));
    };
    document.addEventListener('visibilitychange', schedule);
    schedule();
    return () => {
      document.removeEventListener('visibilitychange', schedule);
      window.clearTimeout(timer);
      stop?.();
    };
  }, [countdownDeadline, sampleStart, startSampleBlocked]);
  // The modal hides the map controls. Reuse the guarded fresh request here.
  // During countdown the start sampler owns acquisition, so only show status.
  const gpsProblem = sessionProblem ? 'GPS pausiert' : insecureContext ? 'HTTPS nötig'
    : unsupported ? 'Kein GPS' : locating ? 'GPS-Suche …'
    : locationError === 'denied' ? 'GPS gesperrt' : locationError === 'timeout' ? 'GPS-Zeitlimit'
    : locationError ? 'Kein Signal' : null;
  // Readiness is still an explicit server operation. While a fix can
  // improve during countdown, a denied permission cannot be sampled at GO.
  // A match from an older client can still be cancelled or have a stored
  // finish recovered. It must not trigger a new Ready gesture or sensor prompt.
  const archivedLobby = matchedDuel !== null && !isSprintDistance(matchedDuel.targetDistanceM);
  const trainingOnly = matchedDuel !== null && legacySprint60(matchedDuel.targetDistanceM);
  // A lost write can still have committed. Keep abort and navigation available
  // while a new exact read checks whether another gesture would duplicate it.
  const pendingReady = !street && readyRequestError && readyErrorForDuel?.check ? readyErrorForDuel : null;
  const readyHold = archivedLobby ? 'Duell beenden'
    : trainingOnly ? '1v1 nicht bestätigt'
    : pendingReady ? 'Status wird geprüft'
    : sessionChecking || sessionProblem ? 'Sitzung prüfen'
    : insecureContext ? 'HTTPS erforderlich'
    : unsupported ? 'Standort nicht verfügbar'
    : locationError === 'denied' ? 'Standort gesperrt'
    : locating ? 'GPS wird gesucht …' : undefined;
  const gpsUncertain = !!gpsProblem || displayedGps.issue !== 'ready';
  const readyHint = archivedLobby ? 'Dieses Duell kann nicht gestartet werden. Bitte Duell abbrechen.'
    : trainingOnly ? '1v1 für 60 m ist noch nicht bestätigt. Server in der Rangliste prüfen.'
    : sessionChecking ? 'Sitzung wird geprüft.'
    : sessionProblem ? 'Oben erneut prüfen.'
    : locationError === 'denied' ? 'Standort in den Einstellungen erlauben.'
    : insecureContext || unsupported ? 'Standort nicht verfügbar.'
    : locating ? 'Warte auf GPS.'
    : gpsUncertain ? 'GPS am Start noch unsicher.' : undefined;
  // The original lobby replaces the button label after an earlier Ready.
  const readyError = !street && ownReady && archivedLobby ? readyHint : readyRequestError;
  const gpsSignal = streetRace ? <DuelGpsSignal fix={displayedGps} problem={gpsProblem}
    retry={!matchOverlay && !locating && !insecureContext && !unsupported
      ? requestOnce : undefined}/> : null;
  const lobbyHint = clockWarning && clockWarning.accountId === authUser?.id &&
    clockWarning.duelId === matchedDuel?.id && matchedDuel.startAt === null && !archivedLobby && !trainingOnly
    ? [readyHint, 'Ohne Zeitabgleich könnt ihr versetzt starten.'].filter(Boolean).join(' ')
    : readyHint;
  // The host modal hides the map's recovery controls. Keep the chosen point
  // and distance through a wake-up check. Retrying must never submit a duel.
  const hostRecovery = !streetRace || !hostOpen || userCoords ? undefined
    : sessionChecking ? { status: 'GPS pausiert · Startpunkt bleibt gewählt', label: 'Sitzung wird geprüft …' }
    : sessionProblem ? { status: 'Sitzung nicht bestätigt · GPS pausiert', label: 'Sitzung erneut prüfen', retry: requestOnce }
    : (insecureContext || unsupported) && locationProblem ? { status: locationProblem, label: 'GPS nicht verfügbar' }
    : locating ? { status: 'Startpunkt bleibt gewählt', label: 'GPS wird gesucht …' }
    : { status: locationError === 'denied' ? locationPermission().short : 'Kein GPS-Signal · Geh ins Freie',
        label: 'GPS erneut prüfen', retry: requestOnce };
  // Browser motion and GPS callbacks can be suspended when iOS locks the screen.
  // Keep it awake for the entire countdown and race, not just the step sampler.
  const wakeStatus = useScreenWakeLock(Boolean(matchOverlay) || race.status === 'countdown' || race.status === 'running');
  useRaceMusic(race.status === 'running' ? 'running' : matchOverlay || race.status === 'countdown' ? 'countdown' : 'menu');

  // Regional removal stays at its original lifecycle position.
  const removeDuelFromLocalDiscovery = React.useCallback((duelId: string) => {
    setOpenRuns(previous => removeRaceById(previous, duelId));
    setHostedOpenDuels(previous => removeRaceById(previous, duelId));
  }, []);

  const clearDuelLobbyOverlays = React.useCallback((duelId: string) => {
    setMatchOverlay(previous => previous?.duelId === duelId ? null : previous);
    setMatchedDuel(previous => previous?.id === duelId ? null : previous);
  }, []);

  const clearLocalFinishState = React.useCallback((duelId: string) => {
    if (latestFinishPayloadRef.current?.duelId === duelId) latestFinishPayloadRef.current = null;
    setFinishSubmissionError(null);
    setUnsavedFinishId(id => id === duelId ? null : id);
  }, []);

  const resetRaceForDuel = React.useCallback((duelId: string) => {
    setRace(previous => previous.status !== 'idle' && previous.duelId === duelId
      ? { status: 'idle' } : previous);
  }, []);

  const clearAbortedDuel = React.useCallback((duelId: string, remote: boolean) => {
    if (!authUser || finishAccountRef.current !== authUser.id || activeDuelIdRef.current !== duelId) return;
    // Completion and abandonment cannot both be valid terminal transitions.
    if (completedDuelIdsRef.current.has(duelId)) return;
    recoveryRevisionRef.current += 1;
    endedDuelIdsRef.current.add(duelId);
    knownNonOpenRunIdsRef.current.add(duelId);
    setRegionalRuns(previous => removeRaceById(previous, duelId));
    activeDuelIdRef.current = null;
    unconfirmedRecoveryHintRef.current = null;
    forgetActiveDuelId(authUser.id, duelId);
    forgetPendingFinish(authUser.id, duelId);
    if (street) pendingTrace.discard(authUser.id, duelId);
    clearLocalFinishState(duelId);
    matchStartHandledRef.current = null;
    clearDuelLobbyOverlays(duelId);
    resetRaceForDuel(duelId);
    setDismissedMatchId(null);
    setReadyError(null);
    setCancelError(null);
    setCancelConfirmation(previous => previous?.id === duelId ? null : previous);
    removeDuelFromLocalDiscovery(duelId);
    // A recovered status also covers our own abort after a lost response.
    // The row identifies neither the initiator nor a possible timeout.
    setRaceNotice(remote
      ? 'Duell abgebrochen. Du kannst ein neues Rennen starten.'
      : 'Duell für beide Spieler abgebrochen. Du kannst ein neues Rennen starten.');
    setDiscoveryRefreshTick(tick => tick + 1);
  }, [authUser?.id, removeDuelFromLocalDiscovery, clearDuelLobbyOverlays, clearLocalFinishState, resetRaceForDuel]);

  // Once the server confirms completed, both participants must see their
  // results. Do not mark the race as seen until THIS phone closes the overlay.
  const showCompletedDuel = React.useCallback((row: any) => {
    if (!authUser || finishAccountRef.current !== authUser.id || row?.status !== 'completed' || typeof row.id !== 'string' ||
        endedDuelIdsRef.current.has(row.id) ||
        (row.host_user_id !== authUser.id && row.challenger_user_id !== authUser.id)) return;
    const active = activeDuelIdRef.current;
    if (active && active !== row.id) return;
    const pending = latestFinishPayloadRef.current ?? readPendingFinish(authUser.id, row.id);
    if (typeof row.start_at !== 'string' || !duelStartLatch.current.acceptsIdentity(row, pending) ||
        !duelStartLatch.current.accept(row.id, row.start_at)) return;
    completedDuelIdsRef.current.add(row.id);
    knownNonOpenRunIdsRef.current.add(row.id);
    setRegionalRuns(previous => removeRaceById(previous, row.id));
    removeDuelFromLocalDiscovery(row.id);
    unconfirmedRecoveryHintRef.current = null;
    recoveryRevisionRef.current += 1;
    activeDuelIdRef.current = row.id;
    // Do not overwrite a separate unread result while restoring a time.
    if (!pending || !storedDuelId(authUser.id)) rememberActiveDuelId(authUser.id, row.id);
    forgetPendingFinish(authUser.id, row.id);
    clearLocalFinishState(row.id);
    clearDuelLobbyOverlays(row.id);
    setDismissedMatchId(null);
    const startedAt = Date.parse(row.start_at);
    const targetDistanceM = row.target_distance_m;
    setRace(previous => previous.status === 'finished' && previous.duelId === row.id
      ? previous : { status: 'finished', duelId: row.id, startedAt,
        endedAt: Date.now(), targetDistanceM });
  }, [authUser?.id, removeDuelFromLocalDiscovery, clearDuelLobbyOverlays, clearLocalFinishState]);

  const closeCompletedDuel = React.useCallback((duelId: string) => {
    if (!authUser || finishAccountRef.current !== authUser.id) return;
    if (endedDuelIdsRef.current.has(duelId) ||
        (activeDuelIdRef.current !== null && activeDuelIdRef.current !== duelId)) return;
    recoveryRevisionRef.current += 1;
    endedDuelIdsRef.current.add(duelId);
    if (activeDuelIdRef.current === duelId) activeDuelIdRef.current = null;
    if (unconfirmedRecoveryHintRef.current === duelId) unconfirmedRecoveryHintRef.current = null;
    forgetActiveDuelId(authUser.id, duelId);
    forgetPendingFinish(authUser.id, duelId);
    if (street) pendingTrace.discard(authUser.id, duelId);
    matchStartHandledRef.current = null;
    clearLocalFinishState(duelId);
    clearDuelLobbyOverlays(duelId);
    setDismissedMatchId(null);
    resetRaceForDuel(duelId);
    removeDuelFromLocalDiscovery(duelId);
    setDiscoveryRefreshTick(tick => tick + 1);
    return true;
  }, [authUser?.id, removeDuelFromLocalDiscovery, clearDuelLobbyOverlays, clearLocalFinishState, resetRaceForDuel]);

  // A DB-confirmed match is authoritative. Realtime, a join response and
  // foreground recovery all use this same idempotent transition.
  const applyMatchedDuel = React.useCallback((row: any) => {
    if (!authUser || finishAccountRef.current !== authUser.id || row?.status !== 'matched' || typeof row.id !== 'string' ||
        endedDuelIdsRef.current.has(row.id) || completedDuelIdsRef.current.has(row.id) ||
        (row.host_user_id !== authUser.id && row.challenger_user_id !== authUser.id)) return;
    // Preserve the current race or its unread result until it is retired.
    // A different matched row can be recovered after that transition.
    if (activeDuelIdRef.current !== null && activeDuelIdRef.current !== row.id) return;
    // A matched race requires two distinct participants and a coherent start.
    if (typeof row.host_user_id !== 'string' || !row.host_user_id.trim() ||
        typeof row.challenger_user_id !== 'string' || !row.challenger_user_id.trim() ||
        row.host_user_id === row.challenger_user_id ||
        (row.start_at !== null && typeof row.start_at !== 'string')) return;
    const startAt = typeof row.start_at === 'string' ? row.start_at : null;
    if (startAt !== null && (row.host_ready !== true || row.challenger_ready !== true)) return;
    // Once a server start is observed, an older lobby row cannot reset it.
    const priorFinish = latestFinishPayloadRef.current ?? readPendingFinish(authUser.id, row.id);
    if (!duelStartLatch.current.acceptsIdentity(row, priorFinish)) return;
    if (!duelStartLatch.current.accept(row.id, startAt)) return;
    unconfirmedRecoveryHintRef.current = null;
    recoveryRevisionRef.current += 1;
    activeDuelIdRef.current = row.id;
    // Do not overwrite a separate unread result while restoring a time.
    if (!priorFinish || !storedDuelId(authUser.id)) rememberActiveDuelId(authUser.id, row.id);
    knownNonOpenRunIdsRef.current.add(row.id);
    setRegionalRuns(previous => removeRaceById(previous, row.id));
    removeDuelFromLocalDiscovery(row.id);
    setCancelConfirmation(previous => previous?.id === row.id ? null : previous);
    setSelectedRunId(previous => previous === row.id ? null : previous);
    const targetDistanceM = row.target_distance_m;
    if (startAt) {
      const serverStart = Date.parse(startAt);
      const key = row.id + ':' + serverStart;
      // A recorded finish takes precedence over restarting an old countdown.
      // Only restore after the server confirms this account and duel are matched.
      const current = latestFinishPayloadRef.current;
      if (current?.userId === authUser.id && current.duelId === row.id) return;
      const pending = readPendingFinish(authUser.id, row.id);
      if (pending && Number.isFinite(serverStart) && serverStart === pending.startedAt &&
          pending.targetDistanceM === targetDistanceM) {
        latestFinishPayloadRef.current = pending;
        matchStartHandledRef.current = key;
        setMatchedDuel(null);
        setMatchOverlay(null);
        setFinishSubmissionError({ unconfirmed: true });
        setRace({ status: 'finished', duelId: row.id, startedAt: pending.startedAt,
          endedAt: pending.startedAt + pending.timeMs, targetDistanceM });
        return;
      }
      const calibration = lobbyClockRef.current;
      const monoNow = performance.now();
      const localNow = Date.now();
      const calibratedDeadline = calibration?.accountId === authUser.id && calibration.duelId === row.id
        ? duelMonotonicDeadline(calibration.sample, serverStart, monoNow) : null;
      const { deadline, measurementStartedAt, clockEpochOffsetMs, usesDeviceClock, eligible } =
        startWindow.observe(row.id, serverStart, calibratedDeadline, localNow, monoNow);
      if (eligible &&
          matchStartHandledRef.current !== key && isSprintDistance(row.target_distance_m) && !legacySprint60(targetDistanceM)) {
        matchStartHandledRef.current = key;
        const startsAt = serverStart; // exact DB timestamp; late devices catch up instead of shifting GO
        setMatchedDuel(null);
        setMatchOverlay({ duelId: row.id, startsAt, targetDistanceM, measurementStartedAt, monotonicDeadline: deadline, clockEpochOffsetMs, lobby: {
          id: row.id, hostUserId: row.host_user_id, challengerUserId: row.challenger_user_id,
          targetDistanceM, hostReady: row.host_ready === true, challengerReady: row.challenger_ready === true, startAt,
        }, usesDeviceClock });
        setRace({ status: 'countdown', duelId: row.id, startsAt, targetDistanceM });
      } else if (matchStartHandledRef.current !== key) {
        // Do not start an hours-old duel from a resumed Safari tab.
        const awaitingSprintSupport = eligible && legacySprint60(targetDistanceM);
        setMatchedDuel(previous => mergeDuelReadiness(previous, {
          id: row.id, hostUserId: row.host_user_id,
          challengerUserId: row.challenger_user_id, targetDistanceM,
          hostReady: row.host_ready === true, challengerReady: row.challenger_ready === true, startAt,
          awaitingSprintSupport,
        }));
      }
      return;
    }
    setMatchedDuel(previous => mergeDuelReadiness(previous, {
      id: row.id, hostUserId: row.host_user_id,
      challengerUserId: row.challenger_user_id, targetDistanceM,
      hostReady: row.host_ready === true, challengerReady: row.challenger_ready === true, startAt: null,
    }));
  }, [authUser?.id, removeDuelFromLocalDiscovery, startWindow]);

  // Calibrate only while a confirmed, not-yet-started lobby is active.
  // Missing staged RPCs must not prevent Ready or existing race recovery.
  useEffect(() => {
    setClockWarning(null);
    if (!authUser || authUser.sessionSignal?.aborted || !matchedDuel || matchedDuel.startAt !== null) return;
    const accountId = authUser.id;
    const duelId = matchedDuel.id;
    return watchDuelClock(supabase, authUser.sessionSignal, sample => {
      if (finishAccountRef.current !== accountId || activeDuelIdRef.current !== duelId) return;
      if (sample) lobbyClockRef.current = { accountId, duelId, sample };
      if (!street && isSprintDistance(matchedDuel.targetDistanceM)) {
        // A failed refresh can still leave a usable previous sample.
        // Apply the same freshness check used at countdown admission.
        const last = lobbyClockRef.current;
        const usable = last?.accountId === accountId && last.duelId === duelId &&
          duelMonotonicDeadline(last.sample, last.sample.anchorServerMs, performance.now()) !== null;
        setClockWarning(usable ? null : { accountId, duelId });
      }
    }, () => {
      if (lobbyClockRef.current?.accountId === accountId &&
          lobbyClockRef.current.duelId === duelId) lobbyClockRef.current = null;
    });
  }, [authUser?.id, authUser?.sessionSignal, matchedDuel?.id, matchedDuel?.startAt]);

  // Display only profile nicknames (never email addresses). Names are optional:
  // the lobby still works when public.users is temporarily unavailable.
  useEffect(() => {
    if (!matchedDuel || !authUser) return;
    let active = true;
    const controller = new AbortController();
    const participantIds = [matchedDuel.hostUserId, matchedDuel.challengerUserId];
    setMatchedNames({});
    void (async () => {
      try {
        const { data, error } = await withRequestDeadline(signal => supabase.from('users').select('id, username')
          .in('id', participantIds).abortSignal(signal), 15000, controller.signal);
        if (!active || error || !Array.isArray(data)) return;
        const resolved: Record<string, string> = {};
        const seen = new Set<string>();
        for (const row of data) {
          if (!row || typeof row.id !== 'string' || !participantIds.includes(row.id) || seen.has(row.id)) return;
          seen.add(row.id);
          if (typeof row.username === 'string' && row.username.trim()) {
            resolved[row.id] = row.username.trim().slice(0, 36);
          }
        }
        setMatchedNames(resolved);
      } catch {
        // Optional nicknames must never interrupt lobby readiness.
      }
    })();
    return () => { active = false; controller.abort(); };
  }, [matchedDuel?.id, matchedDuel?.hostUserId, matchedDuel?.challengerUserId, authUser?.id]);

  // Derive current user display - Demo mode with generated user
  useEffect(() => {
    if (authUser) {
      // Use the account's editable nickname, not the private email address.
      setCurrentUser({ id: authUser.id, username: authUser.displayName });
    } else if (street) {
      setCurrentUser(null);
    } else {
      // Demo mode: create a demo user for testing
      const demoUserId = 'demo-user-' + Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
      const demoUsername = 'Runner' + randomIndex(999).toString().padStart(3, '0');
      setCurrentUser({ id: demoUserId, username: demoUsername });
    }
  }, [authUser]);

  // Normal map renders only verified activity. The opt-in Hotspot Lab
  // has its own isolated synthetic source and never populates players.
  // Leaderboard rows without verified geographic proof stay off the map.
  useEffect(() => {
    if (!authUser) {
      setPlayers([]);
      setLoadingGhosts(false);
      return;
    }
    if (!ghostOpen || !cityName) {
      setPlayers([]);
      setLoadingGhosts(false);
      return;
    }
    let isActive = true;
    const controller = new AbortController();
    const city = cityName;
    setPlayers([]);
    void (async () => {
      if (!isActive) return;
      setLoadingGhosts(true);
      try {
        // Try to load from database first
        const { data: ghostRows, error } = await getTopGhostRuns(supabase, city, 100, controller.signal);
        if (!isActive) return;
        
        let newPlayers: Player[] = [];
        
        // If database has data, use it
        if (!error && Array.isArray(ghostRows) && ghostRows.length > 0) {
          // The legacy city RPC omits the target. An unscoped time must
          // never become a 100 m result or occupy a place in the ranking.
          newPlayers = ghostRows.filter(r => isSprintDistance(r?.target_distance_m)).map((r: any, idx: number) => {
            const username: string = r.username || `runner${String(idx + 1).padStart(2, '0')}`;
            const lat = typeof r.user_lat === 'number' ? r.user_lat : center.lat;
            const lng = typeof r.user_lng === 'number' ? r.user_lng : center.lng;
            return {
              id: r.id,
              username,
              rank: idx + 1,
              bestTimeSeconds: (r.time_ms ?? 0) / 1000,
              distanceMeters: r.target_distance_m,
              location: { lat, lng },
              colorHex: colorForUsernameToHex(username),
              source: 'server-unverified',
            } as Player;
          });
        }
        // No invented users on the real map if the request is empty or fails.
        
        if (!isActive) return;
        setPlayers(newPlayers);
      } catch {
        // Optional leaderboard data must never interrupt the map.
        if (isActive) setPlayers([]);
      } finally {
        if (isActive) setLoadingGhosts(false);
      }
    })();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [authUser?.id, ghostOpen, cityName]);

  // GPS can update every second. Nearby discovery should not flicker or
  // reload for ordinary sensor drift; Realtime handles urgent race changes.
  useEffect(() => {
    const lifetime = discoveryLifetime.current?.signal;
    if (!userCoords || lifetime?.aborted) { setDiscoveryCoords(null); return; }
    setDiscoveryCoords(previous => !previous ||
      haversineM(previous.lat, previous.lng, userCoords.lat, userCoords.lng) >= 100
      ? { lat: userCoords.lat, lng: userCoords.lng, lifetime } : previous);
  }, [userCoords?.lat, userCoords?.lng]);

  // Headerless Realtime cannot announce an open 60 m offer. Only the
  // regular, compatible account list needs the shorter discovery cycle.
  const listView = !street && !legacySprint60(60) && arcadeMapView === 'list' && !plan;
  const lastNearbyRead = useRef(-Infinity);
  const previousView = useRef(arcadeMapView);
  const browsing = !hostOpen && !ghostOpen && !authOpen && !cancelConfirmation &&
    !matchedDuel && !matchOverlay && race.status === 'idle';
  useEffect(() => {
    const entering = previousView.current === 'map' && arcadeMapView === 'list';
    previousView.current = arcadeMapView;
    const session = authUser?.sessionSignal;
    if (!listView || !browsing || !authUser || !session || !discoveryCoords) return;
    return watchNearbyList(session, entering, () => lastNearbyRead.current,
      () => finishAccountRef.current === authUser.id && !activeDuelIdRef.current &&
        !joiningRunRef.current && !hostingRunPendingRef.current &&
        (!nearbyFlight.current || nearbyFlight.current.aborted) &&
        !!liveUserCoordsRef.current && mapGpsQuality(hostFix.current, Date.now()).issue === 'ready',
      () => setDiscoveryRefreshTick(value => value + 1), window, document);
  }, [arcadeMapView, listView, browsing, authUser?.id, authUser?.sessionSignal, discoveryCoords]);
  useEffect(() => {
    if (!authUser || listView) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') setDiscoveryRefreshTick(value => value + 1);
    }, 90_000);
    return () => window.clearInterval(id);
  }, [authUser?.id, listView]);

  // Guests have an empty real challenge feed: protected user/duel data stays private.
  // Background refreshes never inject fabricated example races.
  useEffect(() => {
    if (!authUser) {
      discoveryLoadedRef.current = false;
      setOpenRuns([]);
      setLoadingDuels(false);
      return;
    }
    if (!discoveryCoords || discoveryCoords.lifetime?.aborted) {
      setLoadingDuels(false);
      return;
    }
    let isActive = true;
    const controller = new AbortController();
    const revision = offerRevision.current;
    authUser.sessionSignal?.addEventListener('abort', () => {
      isActive = false;
      controller.abort();
    }, { once: true, signal: controller.signal });
    nearbyFlight.current = controller.signal;
    lastNearbyRead.current = performance.now();
    discoveryCoords.lifetime?.addEventListener('abort', () => {
      isActive = false;
      controller.abort();
    }, { once: true, signal: controller.signal });
    (async () => {
      if (!discoveryLoadedRef.current) setLoadingDuels(true);
      let confirmed = false;
      try {
        // The RPC carries coordinates. Do not let a late SDK login replace
        // this map's owner, including for the optional nickname request.
        const access = await requestDuelAccess(authUser);
        if (!isActive || finishAccountRef.current !== authUser.id) return;
        const { data, error } = await getNearbyDuels(supabase, { userLocation: discoveryCoords, radiusKm: 5 }, controller.signal, access);
        if (!isActive || error || !Array.isArray(data)) return; // only a confirmed list may replace the feed
        if (finishAccountRef.current !== authUser.id) return;

        let mapped: OpenRun[] = [];
        if (data.length > 0) {
          // A radius describes discovery only. Keep an unsupported offer
          // solely for its owner's cancellation, without fetching a nickname.
          const offers = data.filter((d: any) => d?.status === 'open' &&
            (isSprintDistance(d.target_distance_m) || d.host_user_id === authUser.id) &&
            !knownNonOpenRunIdsRef.current.has(d.id) &&
            (typeof d.expires_at !== 'string' || isOpenEventAvailable(d.expires_at)));
          const hostIds = Array.from(new Set(offers
            .filter((d: any) => isSprintDistance(d.target_distance_m))
            .map((d: any) => d.host_user_id).filter(Boolean)));
          // Nicknames are optional enrichment, not a prerequisite for
          // showing a server-confirmed open challenge.
          let hostUsers: Array<{ id: string; username: string }> = [];
          if (hostIds.length > 0) {
            try {
              const { data: names, error: namesError } = await withRequestDeadline(signal => bindDuelAccess(supabase
                .from('users')
                .select('id, username')
                .in('id', hostIds), access).abortSignal(signal), undefined, controller.signal);
              if (!namesError && Array.isArray(names)) hostUsers = names.filter(row =>
                row && typeof row.id === 'string' && typeof row.username === 'string');
            } catch {
              // A rejected nickname request must not discard valid races.
            }
          }
          if (!isActive || finishAccountRef.current !== authUser.id) return;
          const hostById = new Map<string, any>(hostUsers.map(u => [u.id, u]));
          mapped = offers
            .filter((d: any) => typeof d.expires_at !== 'string' || isOpenEventAvailable(d.expires_at))
            .map((d: any) => {
              const location = parseGeographyPoint(d.location);
              if (!location) return null;
              const target = isSprintDistance(d.target_distance_m) ? d.target_distance_m : 0;
              return {
                id: d.id,
                hostUserId: d.host_user_id,
                reservedPost: street ? d.invitation?.post : undefined,
                hostUsername: hostById.get(d.host_user_id)?.username.trim() || '',
                distanceMeters: target,
                location,
                createdAt: d.created_at,
                expiresAt: d.expires_at,
                targetDistanceM: target,
              } as OpenRun;
            })
            .filter((run): run is OpenRun => run !== null);
        }

        if (revision !== offerRevision.current) return;
        confirmed = true;
        if (isActive && finishAccountRef.current === authUser.id) setOpenRuns(previous => retainRaceSnapshot(previous, reconcileOpenRaces(previous, mapped, authUser.id)
          .filter(run => !knownNonOpenRunIdsRef.current.has(run.id))));
      } catch {
        // Preserve the last confirmed event feed on transport rejection.
      } finally {
        if (nearbyFlight.current === controller.signal) nearbyFlight.current = null;
        if (isActive) {
          if (revision === offerRevision.current && finishAccountRef.current === authUser.id) {
            setDiscoveryFailed(!confirmed);
          }
          discoveryLoadedRef.current = true;
          setLoadingDuels(false);
        }
      }
    })();
    return () => { isActive = false; controller.abort(); };
  }, [discoveryCoords?.lat, discoveryCoords?.lng, discoveryCoords?.lifetime, authUser?.id, authUser?.sessionSignal, discoveryRefreshTick]);

  // A regional view must reflect real open challenges, not invented demo
  // accounts or private users. Existing authenticated RLS permits reading
  // open races. Validate the target without fetching host identity.
  useEffect(() => {
    if (!authUser || !wideMapView || plan) {
      setRegionalRuns([]);
      return;
    }
    const login = street ? sessionSignal : authUser.sessionSignal;
    if (login?.aborted) return;
    let active = true;
    const regionalReadController = new AbortController();
    const regionalQueue = createDuelRecoveryQueue(async () => {
      const revision = offerRevision.current;
      const { data, error } = await withRequestDeadline(signal => {
        // The isolated service validates targets before emitting anonymous
        // pins. Supabase can both filter and return the target for validation.
        const query = street
          ? supabase.from('duels').select('id, location, expires_at')
          : supabase.from('duels').select('id, location, expires_at, target_distance_m')
              .in('target_distance_m', SPRINT_DISTANCES);
        return query.eq('status', 'open')
          .gt('expires_at', new Date().toISOString())
          .limit(500).abortSignal(signal);
      }, undefined, regionalReadController.signal);
      if (revision !== offerRevision.current) return;
      if (!active || error || !Array.isArray(data)) return;
      if (finishAccountRef.current !== authUser.id) return;
      const regional = data.flatMap(row => {
        if (!row || typeof row.id !== 'string' || knownNonOpenRunIdsRef.current.has(row.id)) return [];
        if (!isOpenEventAvailable(row.expires_at)) return [];
        if ('target_distance_m' in row ? !isSprintDistance(row.target_distance_m) : !street) return [];
        const location = parseGeographyPoint(row.location);
        return location ? [{ id: row.id as string, location, expiresAt: row.expires_at as string }] : [];
      });
      setRegionalRuns(previous => retainRaceSnapshot(previous, regional));
    });
    const whenRegionalVisible = () => {
      if (document.visibilityState === 'visible') regionalQueue.request();
    };
    requestRegionalDiscoveryRef.current = whenRegionalVisible;
    regionalQueue.request();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') regionalQueue.poll();
    }, 90_000);
    document.addEventListener('visibilitychange', whenRegionalVisible);
    window.addEventListener('online', whenRegionalVisible);
    // Logout can precede React cleanup. Cancel the queued reconnect too.
    const close = () => {
      if (!active) return;
      active = false;
      regionalQueue.close();
      regionalReadController.abort();
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', whenRegionalVisible);
      window.removeEventListener('online', whenRegionalVisible);
      if (requestRegionalDiscoveryRef.current === whenRegionalVisible) {
        requestRegionalDiscoveryRef.current = null;
      }
    };
    login?.addEventListener('abort', close, { once: true, signal: regionalReadController.signal });
    return close;
  }, [authUser?.id, authUser?.sessionSignal, wideMapView, plan]);

  // Fetch only this authenticated host's open, unjoined lobbies. Keep the
  // cancellation action independent from the 5-km map search and Leaflet popup.
  useEffect(() => {
    if (!authUser) {
      setHostedOpenDuels([]);
      setPreviewHostChecked(null);
      setHostedDuelsLoadError(false);
      setCancelConfirmation(null);
      return;
    }
    const login = street ? sessionSignal : authUser.sessionSignal;
    if (login?.aborted) return;
    let active = true;
    const hostedDiscoveryController = new AbortController();
    const hostedDiscoveryQueue = createDuelRecoveryQueue(async () => {
      const hostedRevision = hostedCreationRevisionRef.current;
      const hostedReadCurrent = () => active && finishAccountRef.current === authUser.id &&
        hostedCreationRevisionRef.current === hostedRevision;
      setLoadingHosted(true);
      await listHostedOpenDuels(supabase, authUser.id, hostedDiscoveryController.signal)
        .then(runs => {
          if (!hostedReadCurrent()) return;
          // A delayed response can arrive after the event expired locally.
          const now = Date.now();
          const open = runs.filter(run => !knownNonOpenRunIdsRef.current.has(run.id) &&
            (!run.expiresAt || isOpenEventAvailable(run.expiresAt, now)));
          setHostedOpenDuels(previous => retainRaceSnapshot(previous, open));
          setOpenRuns(previous => {
            const restored: OpenRun[] = open
              .filter(run => Boolean(run.location) && !knownNonOpenRunIdsRef.current.has(run.id))
              .map(run => ({
                id: run.id,
                hostUserId: authUser.id,
                hostUsername: authUser.displayName,
                reservedPost: run.reservedPost,
                distanceMeters: run.distanceMeters,
                location: run.location!,
                createdAt: run.createdAt ?? undefined,
                expiresAt: run.expiresAt ?? undefined,
                targetDistanceM: run.distanceMeters,
              }));
            const others = previous.filter(run => run.hostUserId !== authUser.id);
            return retainRaceSnapshot(previous, [...restored, ...others]);
          });
          setHostedDuelsLoadError(false);
          if (streetRace) setPreviewHostChecked(authUser.id);
        })
        .catch(() => {
          if (!hostedReadCurrent()) return;
          setHostedDuelsLoadError(true);
        })
        .finally(() => {
          if (active && finishAccountRef.current === authUser.id) setLoadingHosted(false);
        });
    });
    requestHostedDiscoveryRef.current = hostedDiscoveryQueue.request;
    const whenHostedVisible = () => {
      if (document.visibilityState === 'visible') hostedDiscoveryQueue.request();
    };
    hostedDiscoveryQueue.request();
    document.addEventListener('visibilitychange', whenHostedVisible);
    window.addEventListener('online', whenHostedVisible);
    const close = () => {
      if (!active) return;
      active = false;
      hostedDiscoveryQueue.close();
      hostedDiscoveryController.abort();
      document.removeEventListener('visibilitychange', whenHostedVisible);
      window.removeEventListener('online', whenHostedVisible);
      if (requestHostedDiscoveryRef.current === hostedDiscoveryQueue.request) {
        requestHostedDiscoveryRef.current = null;
      }
    };
    login?.addEventListener('abort', close, { once: true, signal: hostedDiscoveryController.signal });
    return close;
  }, [authUser?.id, authUser?.sessionSignal]);

  // Mobile Safari may suspend Realtime while the tab is hidden or the screen
  // locks. Recover existing confirmed matches on mount, on focus and during
  // a waiting lobby without relying on a missed websocket message.
  useEffect(() => {
    if (!authUser) {
      setMatchedDuel(null);
      setPreviewMatchClear(null);
      setDismissedMatchId(null);
      return;
    }
    let active = true;
    const recoveryController = new AbortController();
    let firstRecovery = true;
    const queue = createDuelRecoveryQueue(async () => {
      const revision = recoveryRevisionRef.current;
      const previewRead = previewRevisionRef.current;
      const current = () => isCurrentRecovery(active, finishAccountRef.current, authUser.id,
        recoveryRevisionRef.current, revision);
      if (!current()) return;
      // A slow list can outlast the countdown on relaunch. Check the stored
      // ID first, but only a saved finish may keep bypassing discovery.
      const activeRace = activeDuelIdRef.current;
      // Only a freshly readable hint may skip the list. A locked finish
      // slot or clock conflict can hide a receipt for a different duel.
      const stored = activeRace !== null && !street ? inspectDuelRecovery(authUser.id) : null;
      const savedFinish = activeRace !== null && stored?.pending === activeRace;
      const probeHint = firstRecovery && directDuelId === null && activeRace !== null &&
        unconfirmedRecoveryHintRef.current === activeRace && stored?.hint === activeRace;
      firstRecovery = false;
      const direct = savedFinish || probeHint || (activeRace !== null &&
        activeRace === directDuelId && unconfirmedRecoveryHintRef.current !== activeRace);
      const { data: candidate, error } = direct ? { data: null, error: null }
        : await withRequestDeadline(signal => supabase.from('duels')
        .select('id, status, host_user_id, challenger_user_id, target_distance_m, host_ready, challenger_ready, start_at')
        .eq('status', 'matched')
        .or(`host_user_id.eq.${authUser.id},challenger_user_id.eq.${authUser.id}`)
        .order('created_at', { ascending: false })
        .limit(1)
        .abortSignal(signal).maybeSingle(), 15000, recoveryController.signal)
        .catch(() => ({ data: null, error: true }));
      if (!current() || recoveryController.signal.aborted) return;
      // Discovery can fail while the account's exact status is still readable.
      // Never treat that failure as an empty list or accept a partial row.
      const data = error ? null : candidate;
      if (streetRace && (error || data)) {
        previewRevisionRef.current++;
        setPreviewMatchClear(null);
      }
      const recoveryBlocked = reserveStoredDuel();
      const activeBeforeRecovery = activeDuelIdRef.current;
      if (recoveryBlocked) return;
      if (data && (!activeBeforeRecovery || data.id === activeBeforeRecovery) &&
          !endedDuelIdsRef.current.has(data.id) && !completedDuelIdsRef.current.has(data.id)) {
        applyMatchedDuel(data);
        // An accepted transition advances the revision. A rejected candidate
        // must not prevent the exact active-duel status check below.
        if (!current()) return;
      }
      // A different match must not hide the current race or unread result.
      // Check the original duel's status even when a newer match exists.
      // A race already in countdown/running hides the lobby. The active ref
      // remains and must be checked when another iPhone aborts the match.
      const activeId = activeDuelIdRef.current || readActiveDuelId(authUser.id);
      if (activeId) activeDuelIdRef.current = activeId;
      if (!activeId) {
        if (error) return;
        if (streetRace && !data && previewRead === previewRevisionRef.current) setPreviewMatchClear(authUser.id);
        setMatchedDuel(null);
        return;
      }
      const { data: latest, error: statusError } = await withRequestDeadline(signal => supabase.from('duels')
        .select('id, status, host_user_id, challenger_user_id, start_at, target_distance_m, host_ready, challenger_ready')
        .abortSignal(signal).eq('id', activeId).maybeSingle(), direct ? 3000 : 15000, recoveryController.signal);
      // The clock or the saved finish can change during this second request.
      // Never release the original hint while its receipt is suspended.
      if (current() && reserveStoredDuel()) return;
      if (!current() || statusError || activeDuelIdRef.current !== activeId) return;
      // A different row cannot confirm the state of this active duel.
      if (latest && latest.id !== activeId) return;
      // A missing hint can only yield after discovery and a second exact
      // read. Use the same queue so logout and a new finish still take priority.
      if (probeHint && activeId === activeRace && latest === null) {
        queue.request();
        return;
      }
      // Absence alone is not a terminal result. A saved, never-confirmed hint
      // may yield to a different confirmed match only when no finish is at risk.
      if (latest === null &&
          canReleaseUnconfirmedDuelHint({
            activeId, hintId: unconfirmedRecoveryHintRef.current,
            candidate: data, userId: authUser.id,
            candidateRetired: !!data && (endedDuelIdsRef.current.has(data.id) || completedDuelIdsRef.current.has(data.id)),
            hasPendingFinish: latestFinishPayloadRef.current?.duelId === activeId ||
              readPendingFinish(authUser.id, activeId) !== null,
          }) && data && duelStartLatch.current.accept(data.id, data.start_at)) {
        activeDuelIdRef.current = null;
        unconfirmedRecoveryHintRef.current = null;
        forgetActiveDuelId(authUser.id, activeId);
        applyMatchedDuel(data);
        return;
      }
      // Never infer termination from a missing row or a failed/RLS-hidden read.
      if (latest && (latest.host_user_id !== authUser.id && latest.challenger_user_id !== authUser.id)) return;
      if (latest?.status === 'abandoned') {
        const pending = latestFinishPayloadRef.current ?? readPendingFinish(authUser.id, activeId);
        if (!duelStartLatch.current.acceptsIdentity(latest, pending) ||
            !duelStartLatch.current.accept(activeId, latest.start_at)) return;
        clearAbortedDuel(activeId, true);
      } else if (latest?.status === 'completed') {
        showCompletedDuel(latest);
      } else if (latest?.status === 'matched') {
        applyMatchedDuel(latest);
        // Only the queue created after this failure may re-enable Ready.
        // Never use discovery, a missing flag, or another runner's status.
        if (direct && pendingReady?.check && latest.start_at === null &&
            latest.id === pendingReady.duelId &&
            latest.target_distance_m === pendingReady.check.targetDistanceM &&
            latest.host_user_id === pendingReady.check.hostUserId &&
            latest.challenger_user_id === pendingReady.check.challengerUserId &&
            typeof latest.host_ready === 'boolean' && typeof latest.challenger_ready === 'boolean' &&
            (latest.host_user_id === authUser.id ? latest.host_ready : latest.challenger_ready) === false) {
          setReadyError(previous => previous === pendingReady
            ? { duelId: activeId, message: 'Noch nicht bereit. Bitte erneut tippen.' } : previous);
        }
      }
    });
    requestMatchRecoveryRef.current = queue.request;
    checkRecoveryRef.current = queue.requestAndWait;
    // A retired queue cannot release the new view's action on completion.
    setCheckingFinish(false);
    const whenVisible = () => {
      if (document.visibilityState === 'visible') {
        queue.request();
        setDiscoveryRefreshTick(tick => tick + 1);
      }
    };
    queue.request();
    const stopVisibleRefresh = subscribeVisibleRefresh(whenVisible, window, document, { pageRestore: true });
    const id = window.setInterval(() => { if (stopVisibleRefresh.canPoll()) queue.poll(); }, 4_000);
    return () => {
      active = false;
      queue.close();
      recoveryController.abort();
      window.clearInterval(id);
      stopVisibleRefresh();
      if (requestMatchRecoveryRef.current === queue.request) {
        requestMatchRecoveryRef.current = null;
        checkRecoveryRef.current = null;
      }
    };
  }, [authUser?.id, directDuelId, pendingReady, applyMatchedDuel, clearAbortedDuel, showCompletedDuel, reserveStoredDuel]);

  // No Realtime subscription while exploring as an unauthenticated guest.
  // Realtime updates for duels
  useEffect(() => {
    if (!authUser) { setRealtimeConnected(false); return; }
    setRealtimeConnected(false);
    const lifetime = createDuelRealtimeLifetime();
    // A changed global set does not necessarily mean a nearby race. Merge
    // rapid notifications and never abort a slower discovery or name lookup.
    let pending: number | undefined;
    let lastRefresh = -Infinity;
    const mayDiscover = () => lifetime.isActive() && finishAccountRef.current === authUser.id &&
      !retrySession.current && discoveryLifetime.current?.signal.aborted === false &&
      document.visibilityState === 'visible';
    const refreshOffers = () => {
      if (!mayDiscover() || pending !== undefined) return;
      const wait = Math.max(0, lastRefresh + 6500 - performance.now());
      const reading = nearbyFlight.current && !nearbyFlight.current.aborted;
      if (wait > 0 || reading) {
        pending = window.setTimeout(() => {
          pending = undefined;
          refreshOffers();
        }, Math.max(wait, 500));
        return;
      }
      lastRefresh = performance.now();
      if (liveUserCoordsRef.current) setDiscoveryRefreshTick(tick => tick + 1);
      requestRegionalDiscoveryRef.current?.();
    };
    const channel = supabase
      .channel('duels-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'duels' },
        (payload: any) => {
          if (!lifetime.isActive()) return;
          const row: any = duelRealtimeRow(payload);
          if (finishAccountRef.current !== authUser.id) return;
          if (street && payload?.streetDiscovery === true) {
            // A withdrawn offer might have been hidden by a temporary block.
            // Retire the marker immediately, but do not tombstone the ID.
            const retired = new Set<string>(payload.retired);
            if (checkingOffer.current && retired.has(checkingOffer.current.id)) checkingOffer.current = null;
            if (retired.size) {
              offerRevision.current++;
              setOpenRuns(previous => previous.filter(run => !retired.has(run.id)));
              setRegionalRuns(previous => previous.filter(run => !retired.has(run.id)));
              setSelectedRunId(id => id && retired.has(id) ? null : id);
            }
            refreshOffers();
            return;
          }
          if (!row) return;
          // Realtime can arrive before React commits the updated marker list.
          const choice = checkingOffer.current;
          if (choice && choice.id === row.id &&
              (row.status !== 'open' || row.target_distance_m !== choice.targetDistanceM ||
               row.host_user_id !== choice.hostUserId ||
               (typeof row.expires_at === 'string' && !isOpenEventAvailable(row.expires_at)))) {
            checkingOffer.current = null;
          }
          if (payload.eventType === 'DELETE' || row.status !== 'open') {
            knownNonOpenRunIdsRef.current.add(row.id);
            setRegionalRuns(previous => removeRaceById(previous, row.id));
          } else if (knownNonOpenRunIdsRef.current.has(row.id)) {
            return; // a delayed open notification must not resurrect a retired marker
          }

          // An open event created on another device also belongs in the
          // authoritative hosted list, independent of GPS or popup visibility.
          if (row.host_user_id === authUser.id && row.status === 'open' &&
              payload.eventType !== 'DELETE' && row.challenger_user_id == null &&
              typeof row.expires_at === 'string' && isOpenEventAvailable(row.expires_at)) {
            previewRevisionRef.current++;
            setPreviewHostChecked(null);
            hostedCreationRevisionRef.current += 1;
            requestHostedDiscoveryRef.current?.();
          }

          // Retire only the dialog for the affected event, never a new one.
          if (payload.eventType === 'DELETE' || row.status !== 'open' ||
              (typeof row.expires_at === 'string' && !isOpenEventAvailable(row.expires_at))) {
            setCancelConfirmation(previous => previous?.id === row.id ? null : previous);
          }

          // DELETE supplies only the old primary key. Remove known local
          // markers; do not infer match completion or participant identity.
          if (payload.eventType === 'DELETE') {
            setOpenRuns(previous => removeRaceById(previous, row.id));
            setHostedOpenDuels(previous => removeRaceById(previous, row.id));
            return;
          }

          // A second browser/device can join or cancel the host's lobby.
          // Stop the visible open-lobby timer as soon as the server confirms
          // a non-open status; the matched race uses its own start countdown.
          if (row.host_user_id === authUser.id &&
              (payload.eventType === 'DELETE' || row.status !== 'open' ||
               (typeof row.expires_at === 'string' && !isOpenEventAvailable(row.expires_at)))) {
            setHostedOpenDuels(previous => removeRaceById(previous, row.id));
          }

          // An incomplete open update invalidates an old pin without
          // retiring the ID. A later complete notification can restore it.
          if (row.status === 'open' && !isSprintDistance(row.target_distance_m)) {
            offerRevision.current++;
            setRegionalRuns(previous => removeRaceById(previous, row.id));
            setSelectedRunId(id => id === row.id ? null : id);
            // The revision also invalidates unrelated reads already in flight.
            refreshOffers();
          }

          // Do not invent a 3-second countdown when the database is only
          // matched. A real start_at is created after BOTH players confirm ready.
          if (payload.eventType === 'INSERT' && row.status === 'matched' &&
              (row.host_user_id === authUser.id || row.challenger_user_id === authUser.id)) {
            previewRevisionRef.current++;
            setPreviewMatchClear(null);
            // A private pair enters directly without a public lobby. Always
            // read the authorized row before showing the Ready controls.
            requestMatchRecoveryRef.current?.();
          }
          if (payload.eventType === 'UPDATE' &&
              (row.host_user_id === authUser.id || row.challenger_user_id === authUser.id) &&
              (row.status === 'matched' || row.status === 'completed' || row.status === 'abandoned')) {
            if (reserveStoredDuel()) return;
          }
          if (payload.eventType === 'UPDATE' && row.status === 'matched') {
            applyMatchedDuel(row);
          }
          if (payload.eventType === 'UPDATE' && row.status === 'abandoned') {
            // A withdrawal can arrive before an older recovery read opens
            // the lobby. Retire only this participant's ID, never clear a
            // different race or overwrite an unread result.
            if (activeDuelIdRef.current !== row.id &&
                (row.host_user_id === authUser.id || row.challenger_user_id === authUser.id) &&
                !completedDuelIdsRef.current.has(row.id)) {
              endedDuelIdsRef.current.add(row.id);
            }
            // Realtime can be partial or stale. Only the exact authenticated
            // read may clear the active duel and its pending finish.
            if (activeDuelIdRef.current === row.id) requestMatchRecoveryRef.current?.();
          }
          if (payload.eventType === 'UPDATE' && row.status === 'completed') {
            // An active or restored race can own the only local finish.
            // Confirm its terminal status before consuming that receipt.
            if (activeDuelIdRef.current === row.id) requestMatchRecoveryRef.current?.();
            else if (activeDuelIdRef.current === null) showCompletedDuel(row);
          }

          setOpenRuns((prev) => {
            // INSERT can also carry a non-open row, and a queued open
            // update may execute after a later message has retired its ID.
            if (payload.eventType === 'DELETE' || row.status !== 'open' ||
                knownNonOpenRunIdsRef.current.has(row.id)) {
              return removeRaceById(prev, row.id);
            }
            // INSERT or UPDATE open; cron or client may deliver an expired
            // event before its status transition is observed.
            if (typeof row.expires_at === 'string' && !isOpenEventAvailable(row.expires_at)) {
              return removeRaceById(prev, row.id);
            }
            const target = isSprintDistance(row.target_distance_m) ? row.target_distance_m : 0;
            const mine = row.host_user_id === authUser.id;
            if (!target && !mine) return removeRaceById(prev, row.id);
            const location = parseGeographyPoint(row.location);
            if (!location) return target ? prev : removeRaceById(prev, row.id);
            // A global open-duels feed must not inject distant events into
            // the local 5-km list. Use the latest GPS fix without rebuilding
            // the Realtime subscription on every geolocation update.
            const gps = liveUserCoordsRef.current;
            if (!mine && (!gps ||
              haversineM(gps.lat, gps.lng, location.lat, location.lng) > 5_000)) {
              return removeRaceById(prev, row.id);
            }
            const updated: OpenRun = {
              id: row.id,
              hostUserId: row.host_user_id,
              hostUsername: prev.find(run => run.id === row.id && run.hostUserId === row.host_user_id)?.hostUsername ?? '',
              reservedPost: street ? row.invitation?.post : undefined,
              distanceMeters: target,
              location,
              createdAt: row.created_at,
              expiresAt: row.expires_at,
              targetDistanceM: target,
            };
            // Append new events without jumping the user's visible list.
            // Identical notifications retain the existing React state reference.
            return upsertRealtimeOpenRace(prev, updated);
          });
        }
      )
      .subscribe(status => {
        if (!lifetime.isActive() || finishAccountRef.current !== authUser.id) return;
        setRealtimeConnected(status === 'SUBSCRIBED');
        // Reconcile the authoritative discovery list after (re)subscription.
        if (status === 'SUBSCRIBED') setDiscoveryRefreshTick(tick => tick + 1);
        // A websocket can reconnect without a browser online/visibility event.
        if (status === 'SUBSCRIBED') requestHostedDiscoveryRef.current?.();
        if (status === 'SUBSCRIBED') requestRegionalDiscoveryRef.current?.();
        // Recover missed Ready/start/terminal transitions even when the
        // websocket reconnects while the browser remains online.
        if (status === 'SUBSCRIBED' && document.visibilityState === 'visible') {
          requestMatchRecoveryRef.current?.();
        }
      });
    if (street && 'watchMarkers' in channel && typeof channel.watchMarkers === 'function') {
      channel.watchMarkers(
        () => mayDiscover() && liveUserCoordsRef.current ? markerIds.current : [],
        () => lifetime.isActive() && finishAccountRef.current === authUser.id ? hostedMarker.current : undefined,
      );
    }
    return () => {
      window.clearTimeout(pending);
      lifetime.close();
      void supabase.removeChannel(channel);
    };
  }, [authUser?.id, applyMatchedDuel, clearAbortedDuel, showCompletedDuel, reserveStoredDuel]);

  // The server is the authority for expiration. Client-side pruning only
  // keeps the map truthful until a cron/realtime update arrives, even after
  // waking Safari from the background. No client UPDATE/DELETE is attempted.
  useEffect(() => {
    const pruneExpired = () => {
      const now = Date.now();
      // The lobby can outlive its eligibility even without another server read.
      if (startWindow.expired(now, performance.now())) {
        setMatchedDuel(previous => previous?.awaitingSprintSupport
          ? { ...previous, awaitingSprintSupport: false } : previous);
      }
      // Let an in-flight cancellation resolve; otherwise an expired event
      // must not leave a stale confirmation dialog covering the map.
      if (!cancelHostedPendingRef.current) {
        setCancelConfirmation(previous => previous?.expiresAt &&
          !isOpenEventAvailable(previous.expiresAt, now) ? null : previous);
      }
      // Return the previous array when nothing expires: a 1Hz deadline
      // check must NOT rerender the entire MapLibre scene every second.
      setOpenRuns(previous => {
        if (!previous.some(run => run.expiresAt && !isOpenEventAvailable(run.expiresAt, now))) return previous;
        return previous.filter(run => !run.expiresAt || isOpenEventAvailable(run.expiresAt, now));
      });
      setHostedOpenDuels(previous => {
        if (!previous.some(run => run.expiresAt && !isOpenEventAvailable(run.expiresAt, now))) return previous;
        return previous.filter(run => !run.expiresAt || isOpenEventAvailable(run.expiresAt, now));
      });
      setRegionalRuns(previous => {
        if (!previous.some(run => run.expiresAt && !isOpenEventAvailable(run.expiresAt, now))) return previous;
        return previous.filter(run => !run.expiresAt || isOpenEventAvailable(run.expiresAt, now));
      });
    };
    pruneExpired();
    const interval = window.setInterval(pruneExpired, 1000);
    document.addEventListener('visibilitychange', pruneExpired);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', pruneExpired);
    };
  }, [startWindow]);

  // Guest restriction applies to every entry point, including handlers.
  // There is no local guest race creation or guest race countdown.
  const requireRaceAccount = (): boolean => {
    if (authUser) return true;
    navigate(duelMapEntry(requestedSprint(window.location.search),false));
    return false;
  };

  // A confirmed participant match reserves the local race flow regardless
  // of whether this account is the host or challenger. An unconfirmed
  // recovery hint alone does not prove that a match is still active.
  const awaitingFinish = () => !!authUser && (latestFinishPayloadRef.current?.userId === authUser.id ||
    (street ? !!heldFinish(authUser.id) : inspectDuelRecovery(authUser.id).blocksOffer));
  const hasConfirmedOrJoiningDuel = () => joiningRunRef.current !== null || awaitingFinish() ||
    (activeDuelIdRef.current !== null &&
      activeDuelIdRef.current !== unconfirmedRecoveryHintRef.current);

  const openHostRunAt = (point: Coordinates) => {
    if (!requireRaceAccount()) return;
    if (hostingRunPendingRef.current) return;
    if (invited) return;
    setRaceNotice(null);
    if (race.status !== 'idle' || hasConfirmedOrJoiningDuel()) {
      setRaceNotice('Du hast bereits ein aktives Duell. Schließe es zuerst ab.');
      return;
    }
    if (hostedOpenDuels.some(run => !run.expiresAt || isOpenEventAvailable(run.expiresAt))) {
      setRaceNotice('Du hast bereits ein offenes Event. Warte auf einen Gegner oder storniere es zuerst.');
      return;
    }
    if (!userCoords || !canHostAt(userCoords, point)) {
      setRaceNotice(`Wähle einen Punkt innerhalb deines ${HOST_PLACEMENT_RADIUS_METERS}-m-Radars. Dein GPS-Standort muss verfügbar sein.`);
      if (!userCoords) requestOnce();
      return;
    }
    setHostLocation({ lat: point.lat, lng: point.lng });
    setHostOpen(true);
  };

  // A lost insert response may be followed by a confirmed owner snapshot.
  // The snapshot may also arrive while the POST is pending. Recheck on
  // failure even if the next read retains the same hostedOpenDuels array.
  // Never unlock a second write just because a feed message arrived.
  React.useLayoutEffect(() => {
    if (!streetRace || !hostOpen || !authUser) return;
    // The server can pair us before the insert reply arrives. Retire the
    // modal before it can cover Ready, GO or a restored result. The request
    // still owns its write lock until it settles.
    if (matchedDuel || matchOverlay || race.status !== 'idle') {
      setHostOpen(false);
      setHostLocation(null);
      return;
    }
    if (hostingRunPendingRef.current) return;
    const existing = hostedOpenDuels.find(run => run.hostUserId === authUser.id &&
      run.expiresAt && isOpenEventAvailable(run.expiresAt) && !knownNonOpenRunIdsRef.current.has(run.id));
    if (!existing) return;
    setHostOpen(false);
    setHostLocation(null);
    setRaceNotice(null);
    setSelectedRunId(existing.id);
    setArcadeMapView('list');
  }, [hostOpen, hostedOpenDuels, matchedDuel, matchOverlay, race.status, authUser, hostRecheck]);

  // A new duel is a lobby: it waits for a challenger before the countdown.
  // Only close the creation dialog after Supabase confirms the inserted row.
  const handleHostRun = async (distanceMeters: number) => {
    if (!requireRaceAccount()) return;
    if (!authUser || finishAccountRef.current !== authUser.id) {
      throw new Error('Anmeldung erforderlich.');
    }
    if (!isSprintDistance(distanceMeters)) throw new Error('Ungültige Sprintdistanz.');
    if (legacySprint60(distanceMeters)) throw new Error('Der Server hat 1v1 für 60 m noch nicht bestätigt.');
    if (race.status !== 'idle' || hasConfirmedOrJoiningDuel()) {
      throw new Error('Du hast bereits ein aktives Event. Schließe zuerst dein Duell ab.');
    }
    if (!street && new URLSearchParams(window.location.search).has('private')) {
      throw new Error('Ein privater Termin kann hier nicht öffentlich erstellt werden.');
    }
    if (!street && streetRace && mapGpsQuality(hostFix.current, Date.now()).issue !== 'ready') {
      throw new Error('Aktualisiere GPS vor dem Erstellen.');
    }
    if (!userCoords || !hostLocation || !currentUser) {
      throw new Error('GPS-Standort oder gewählter Kartenpunkt nicht verfügbar.');
    }
    if (!canHostAt(userCoords, hostLocation)) {
      throw new Error('Der gewählte Punkt liegt jetzt außerhalb deines 500-m-Radars. Bitte wähle erneut einen Punkt.');
    }

    let awaitingCreation = false;
    if (hostingRunPendingRef.current) throw new Error('Ein Event wird bereits gespeichert.');
    hostingRunPendingRef.current = true;
    try {
      // Friendly preflight for the UI. The UNIQUE PARTIAL INDEX in Postgres
      // is still the real atomic protection against racing double-clicks,
      // extra tabs, malicious HTTP requests and concurrent devices.
      const { data: activeHosted, error: activeCheckError } = await withRequestDeadline(signal => supabase
        .from('duels')
        .select('id, status')
        .eq('host_user_id', authUser.id)
        .in('status', ['open', 'matched'])
        .limit(1).abortSignal(signal));
      if (finishAccountRef.current !== authUser.id) return;
      if (activeCheckError) throw activeCheckError;
      // Like Ghost/Solo preparation, only a successful empty list permits a new race.
      if (!Array.isArray(activeHosted)) throw new Error('Aktive Rennen konnten nicht geprüft werden. Bitte erneut versuchen.');
      if (activeHosted.length) {
        throw new Error('Du hast bereits ein aktives Event. Schließe zuerst dein vorheriges Rennen ab oder storniere es.');
      }

      // A match or join may arrive while the host preflight is in flight.
      if (hasConfirmedOrJoiningDuel()) {
        throw new Error('Du hast bereits ein aktives Event. Schließe zuerst dein Duell ab.');
      }

      // Never downgrade a private link to the public insert, even if a
      // previous client or a subsequent navigation lost its plan state.
      if (street && (new URLSearchParams(window.location.search).has('private') !== Boolean(plan) ||
        plan && (plan.host !== authUser.id || plan.distance !== distanceMeters))) {
        throw new Error('Ungültiger Termin.');
      }
      const access = await requestDuelAccess(authUser);
      if (finishAccountRef.current !== authUser.id) return;
      if (hasConfirmedOrJoiningDuel()) throw new Error('Du hast bereits ein aktives Duell.');
      // GPS can change during the preflight. Do not submit a point that is
      // outside the placement radius of the latest observed position.
      if (!street && streetRace && (document.hidden || mapGpsQuality(hostFix.current, Date.now()).issue !== 'ready')) {
        throw new Error('GPS erneut prüfen und Startpunkt bestätigen.');
      }
      const latestCoords = liveUserCoordsRef.current;
      if (!latestCoords || !canHostAt(latestCoords, hostLocation)) {
        throw new Error('Der gewählte Punkt liegt jetzt außerhalb deines 500-m-Radars. Bitte wähle erneut einen Punkt.');
      }
      awaitingCreation = true;
      const { data, error } = await createDuel(supabase, {
        hostUserId: authUser.id,
        location: hostLocation,
        distanceKm: 1,
        plan: street ? plan : undefined,
        targetDistanceM: distanceMeters,
      }, access);
      if (finishAccountRef.current !== authUser.id) return;
      if (error) throw error;
      if (!data?.id || data.status !== 'open' || !data.expires_at) {
        throw new Error('Renn-Erstellung wurde nicht bestätigt.');
      }

      if (data.host_user_id !== authUser.id || data.target_distance_m !== distanceMeters) {
        throw new Error('Renn-Erstellung stimmt nicht mit dem angeforderten Event überein.');
      }
      awaitingCreation = false;

      // Realtime may have already observed a match or terminal transition while
      // the create response was in flight. Never restore that event as open.
      if (knownNonOpenRunIdsRef.current.has(data.id)) {
        setDiscoveryRefreshTick(tick => tick + 1);
        return;
      }
      if (!isOpenEventAvailable(data.expires_at)) {
        setDiscoveryRefreshTick(tick => tick + 1);
        setRaceNotice('Die bestätigte Challenge ist bereits abgelaufen.');
        return;
      }

      // Display the confirmed creation without depending on realtime delivery.
      const created: OpenRun = {
        id: data.id,
        hostUserId: authUser.id,
        hostUsername: currentUser.username,
        reservedPost: data.invitation?.post,
        distanceMeters,
        location: hostLocation,
        createdAt: data.created_at,
        expiresAt: data.expires_at,
        targetDistanceM: distanceMeters,
      };
      hostedCreationRevisionRef.current += 1;
      setOpenRuns(previous => [created, ...previous.filter(run => run.id !== created.id)]);
      setHostedOpenDuels(previous => [
        { id: created.id, hostUserId: authUser.id, distanceMeters, reservedPost: created.reservedPost,
          createdAt: created.createdAt ?? null, expiresAt: created.expiresAt,
          location: created.location },
        ...previous.filter(run => run.id !== created.id),
      ]);
      setHostedDuelsLoadError(false);
      if (streetRace) {
        // Use the same confirmed card for a normal response and a recovered
        // insert. A toast over the map would obscure the start marker.
        setRaceNotice(null);
        setSelectedRunId(created.id);
        setArcadeMapView('list');
      } else {
        setRaceNotice(`Dein ${distanceMeters}-m-Event ist 60 Minuten offen. Sobald jemand beitritt, endet das Wartefenster.`);
      }
    } catch (error) {
      // A failed response is not proof that the insert failed. Reconcile
      // owned events without retrying the write or claiming success.
      if (finishAccountRef.current === authUser.id) {
        hostedCreationRevisionRef.current += 1;
        if (streetRace) setHostRecheck(hostedCreationRevisionRef.current);
        requestHostedDiscoveryRef.current?.();
        // A timeout after dispatch can hide a committed insert. Keep the
        // next action read-only, without masking explicit database refusals.
        if (!street && streetRace && awaitingCreation) {
          const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
          if (code !== '23505' && code !== '42501') {
            throw Object.assign(new Error('Rennstatus unklar.'), {code: 'RUNNIT_HOST_UNCONFIRMED'});
          }
        }
      }
      throw error;
    } finally {
      hostingRunPendingRef.current = false;
    }
  };

  const handleCancelHostedRun = (run: HostedOpenDuel) => {
    if (cancelHostedPendingRef.current || !authUser || finishAccountRef.current !== authUser.id) return;
    if (run.hostUserId !== authUser.id || run.id.startsWith('demo-run-')) return;
    if (knownNonOpenRunIdsRef.current.has(run.id) ||
        (run.expiresAt && !isOpenEventAvailable(run.expiresAt))) return;
    // No window.confirm: embedded iOS Safari/PWA and Leaflet popups can dismiss
    // the native prompt before the user sees what happened.
    setCancelError(null);
    setCancelConfirmation(run);
  };

  const confirmCancelHostedRun = async () => {
    if (cancelHostedPendingRef.current || !authUser || finishAccountRef.current !== authUser.id) return;
    const run = cancelConfirmation;
    if (!run || run.hostUserId !== authUser.id || cancellingRunId) return;
    if (knownNonOpenRunIdsRef.current.has(run.id) ||
        (run.expiresAt && !isOpenEventAvailable(run.expiresAt))) {
      setCancelConfirmation(previous => previous?.id === run.id ? null : previous);
      return;
    }
    setCancellingRunId(run.id);
    cancelHostedPendingRef.current = true;
    setCancelError(null);
    setRaceNotice(null);
    try {
      const access = await requestDuelAccess(authUser);
      if (finishAccountRef.current !== authUser.id) return;
      if (knownNonOpenRunIdsRef.current.has(run.id) || (run.expiresAt && !isOpenEventAvailable(run.expiresAt))) {
        setCancelConfirmation(previous => previous?.id === run.id ? null : previous);
        return;
      }
      const result = await cancelHostedOpenDuel(supabase, run.id, authUser.id, access);
      if (finishAccountRef.current !== authUser.id) return;
      const message = cancelHostedDuelMessage(result);
      if (result.status === 'cancelled') {
        knownNonOpenRunIdsRef.current.add(run.id);
        setRegionalRuns(previous => removeRaceById(previous, run.id));
        setHostedOpenDuels(previous => removeRaceById(previous, run.id));
        setOpenRuns(previous => removeRaceById(previous, run.id));
        setCancelConfirmation(null);
        setRaceNotice(message);
      } else {
        // Do not remove a row unless the server actually returned cancellation.
        setCancelError(message);
        setRaceNotice(message);
        // A zero-row update can mean the opponent already joined. Query the
        // authoritative row, close the stale cancel dialog and recover its match.
        const { data: latest, error: readbackError } = await withRequestDeadline(signal => supabase.from('duels')
          .select('id, status, host_user_id, challenger_user_id, target_distance_m, host_ready, challenger_ready, start_at')
          .eq('id', run.id).eq('host_user_id', authUser.id).abortSignal(signal).maybeSingle());
        if (finishAccountRef.current !== authUser.id) return;
        if (readbackError) throw readbackError;
        if (latest && (latest.id !== run.id || latest.host_user_id !== authUser.id)) {
          throw new Error('Rennstatus nicht für dieses Event bestätigt.');
        }
        if (latest?.status === 'matched') {
          applyMatchedDuel(latest);
          setCancelError(null);
          setRaceNotice('Dein Gegner ist bereits beigetreten. Das Rennen kann nicht mehr als offene Challenge abgesagt werden.');
        } else if (latest && latest.status !== 'open') {
          knownNonOpenRunIdsRef.current.add(run.id);
          setRegionalRuns(previous => removeRaceById(previous, run.id));
          setHostedOpenDuels(previous => removeRaceById(previous, run.id));
          setOpenRuns(previous => removeRaceById(previous, run.id));
          setCancelConfirmation(null);
          setCancelError(null);
          // A readback can confirm cancellation after the write response was lost.
          setRaceNotice(latest.status === 'cancelled'
            ? 'Dein Rennen ist laut Server abgesagt.'
            : 'Dieses Rennen ist nicht mehr offen und wurde von der Karte entfernt.');
        } else {
          // Share the lifecycle queue so reconnect and cancel follow-up reads
          // never overlap or publish owned snapshots out of order.
          requestHostedDiscoveryRef.current?.();
        }
      }
    } catch {
      // The follow-up status read may reject even though cancellation itself
      // returns a structured result. Do not leave an unhandled promise or
      // claim a successful cancellation without an authoritative response.
      if (finishAccountRef.current !== authUser.id || knownNonOpenRunIdsRef.current.has(run.id)) return;
      const message = 'Rennstatus konnte nicht geprüft werden. Bitte Verbindung prüfen und erneut versuchen.';
      setCancelError(message);
      setRaceNotice(message);
      requestHostedDiscoveryRef.current?.();
    } finally {
      cancelHostedPendingRef.current = false;
      if (finishAccountRef.current === authUser.id) setCancellingRunId(null);
    }
  };

  // A local retry is independent of server acknowledgement. Never release
  // the uncertain-write guard or start another RPC from this action.
  const retryLocalFinish = (duelId: string) => {
    const payload = latestFinishPayloadRef.current;
    if (!payload || payload.duelId !== duelId || unsavedFinishId !== duelId ||
        finishAccountRef.current !== payload.userId || activeDuelIdRef.current !== duelId ||
        endedDuelIdsRef.current.has(duelId) || completedDuelIdsRef.current.has(duelId)) return;
    if (rememberPendingFinish(payload)) setUnsavedFinishId(null);
  };

  const sendFinishedTime = async (payload: PendingFinish, canWrite = () => true) => {
    if (!isSprintDistance(payload.targetDistanceM)) return;
    const stillCurrent = () => finishAccountRef.current === payload.userId &&
      latestFinishPayloadRef.current === payload &&
      activeDuelIdRef.current === payload.duelId &&
      !endedDuelIdsRef.current.has(payload.duelId) &&
      !completedDuelIdsRef.current.has(payload.duelId);
    // A retired duel's outstanding acknowledgement must not block a new duel.
    // Same-duel retries remain silent; the existing per-duel gate owns writes.
    if (finishSubmittingRef.current?.duelId === payload.duelId || !stillCurrent()) return;
    const releaseWrite = duelWriteGate.current.tryAcquire(payload.duelId);
    if (!releaseWrite) {
      setFinishSubmissionError('Für dieses Duell läuft bereits eine Änderung. Bitte Zielzeit erneut speichern.');
      return;
    }
    finishSubmittingRef.current = payload;
    let writeAttempted = false;
    try {
      const login = street ? sessionSignal : authUser?.sessionSignal;
      const { data: sessionData, error: sessionError } = await withRequestDeadline(() => supabase.auth.getSession(), undefined, login);
      if (!stillCurrent() || login?.aborted) return;
      // A manual retry can lose its receipt while auth is refreshing.
      // Do not cancel the original automatic submission or an RPC already sent.
      if (!canWrite()) return;
      const access = street
        ? { signal: sessionSignal, preview: true as const }
        : duelWriteAccess(login, payload.userId, sessionData.session);
      if (sessionError || sessionData.session?.user.id !== payload.userId || !access) {
        setFinishSubmissionError('Anmeldung nicht bestätigt. Bitte prüfe deine Verbindung und versuche es erneut.');
        return;
      }
      writeAttempted = true;
      const { error } = await submitDuelResult(supabase, payload.duelId, payload.timeMs, payload.metrics, access);
      if (!stillCurrent()) return;
      // The other runner may already have finished. Read the authoritative
      // outcome immediately, including after a rejected acknowledgement.
      requestMatchRecoveryRef.current?.();
      if (error) {
        if (error.code === '23514') {
          setFinishSubmissionError('Der Server hat die Messung nicht akzeptiert. Bitte Rennstatus prüfen.');
        } else {
          setFinishSubmissionError({ unconfirmed: true });
        }
        return;
      }
      // Retain the local finish until both players complete or the duel is
      // abandoned. A lost response/reload can safely retry the same payload.
      setFinishSubmissionError(null);
    } catch {
      if (stillCurrent()) setFinishSubmissionError(writeAttempted
        ? { unconfirmed: true } : 'Netzwerkfehler. Bitte Zielzeit erneut speichern.');
      if (writeAttempted && stillCurrent()) requestMatchRecoveryRef.current?.();
    } finally {
      if (finishSubmittingRef.current === payload) finishSubmittingRef.current = null;
      releaseWrite();
    }
  };

  const retryFinishedTime = async (duelId: string, canWrite: () => boolean) => {
    retryLocalFinish(duelId);
    const payload = latestFinishPayloadRef.current;
    if (payload?.duelId === duelId) await sendFinishedTime(payload, canWrite);
  };

  const confirmAbortMatchedDuel = async (duelId: string, canWrite = () => true) => {
    if (!authUser || !duelId || duelId.startsWith('demo-run-')) {
      throw new Error('Du musst angemeldet sein, um dieses Rennen abzubrechen.');
    }
    const stillCurrent = () => finishAccountRef.current === authUser.id &&
      activeDuelIdRef.current === duelId &&
      !endedDuelIdsRef.current.has(duelId) &&
      !completedDuelIdsRef.current.has(duelId);
    if (!stillCurrent()) throw new Error('Dieses Duell ist nicht mehr aktiv.');
    const releaseWrite = duelWriteGate.current.tryAcquire(duelId);
    if (!releaseWrite) throw new Error('Für dieses Duell läuft bereits eine Änderung. Bitte erneut versuchen.');
    try {
      // Leave the countdown/race visible until Supabase confirms termination.
      const access = await requestDuelAccess(authUser);
      if (!stillCurrent()) return;
      if (!canWrite()) return;
      const confirmed = await abortMatchedDuel(supabase, duelId, access);
      if (finishAccountRef.current !== authUser.id) return;
      if (!stillCurrent()) return;
      if (confirmed.id !== duelId || confirmed.status !== 'abandoned') {
        throw new Error('Der Server hat den Abbruch nicht bestätigt.');
      }
      clearAbortedDuel(duelId, false);
    } catch (error) {
      // Realtime may already have retired this duel while the RPC was pending.
      // Keep GPS and the abort button suspended until a read begun after
      // the lost reply has settled. Allow for one older 3 s read in flight.
      // Repeated reconnects must not keep the action locked indefinitely.
      if (!stillCurrent()) return;
      const check = directDuelId === duelId && checkRecoveryRef.current;
      if (check) await withRequestDeadline(() => check(), 6500).catch(() => {});
      else requestMatchRecoveryRef.current?.();
      if (stillCurrent()) throw error;
    } finally {
      releaseWrite();
    }
  };

  const confirmMatchReady = async () => {
    if (!matchedDuel || !authUser || readyBusy || matchedDuel.startAt ||
        !isSprintDistance(matchedDuel.targetDistanceM) || legacySprint60(matchedDuel.targetDistanceM)) return;
    const mine = matchedDuel.hostUserId === authUser.id
      ? matchedDuel.hostReady : matchedDuel.challengerReady;
    if (mine) return;
    const stillCurrent = () => finishAccountRef.current === authUser.id &&
      activeDuelIdRef.current === matchedDuel.id &&
      !endedDuelIdsRef.current.has(matchedDuel.id) &&
      !completedDuelIdsRef.current.has(matchedDuel.id);
    if (!stillCurrent()) return;
    const releaseWrite = duelWriteGate.current.tryAcquire(matchedDuel.id);
    if (!releaseWrite) return;
    setReadyBusy(matchedDuel.id);
    setReadyError(null);
    let attempted = false;
    try {
      const access = await requestDuelAccess(authUser);
      if (!stillCurrent()) return;
      attempted = true;
      const { data, error } = await readyForDuel(supabase, matchedDuel.id, access);
      if (!stillCurrent()) return;
      if (error) throw error;
      if (!data || data.id !== matchedDuel.id || data.status !== 'matched' ||
          typeof data.host_ready !== 'boolean' || typeof data.challenger_ready !== 'boolean' ||
          (data.start_at !== null && (typeof data.start_at !== 'string' || !Number.isFinite(Date.parse(data.start_at)) ||
            !data.host_ready || !data.challenger_ready))) {
        throw new Error('Der Server hat den Bereitschaftsstatus nicht bestätigt.');
      }
      if (data.target_distance_m !== matchedDuel.targetDistanceM ||
          data.host_user_id !== matchedDuel.hostUserId ||
          data.challenger_user_id !== matchedDuel.challengerUserId ||
          (authUser.id === matchedDuel.hostUserId ? data.host_ready !== true : data.challenger_ready !== true)) {
        throw new Error('Der Server hat die eigene Bereitschaft nicht eindeutig bestätigt.');
      }
      applyMatchedDuel(data);
    } catch (error) {
      const permission = classifyDuelJoinError(error) === 'permission';
      if (stillCurrent()) setReadyError({ duelId: matchedDuel.id,
        check: attempted && !permission ? matchedDuel : undefined,
        message: permission ? 'Bitte prüfe deine Anmeldung, bevor du dich bereit meldest.'
          : attempted ? 'Bereitschaft noch nicht bestätigt. Rennstatus wird geprüft.'
          : 'Verbindung prüfen und erneut bereit melden.' });
      // The Ready write may already have committed despite a lost response.
      if (stillCurrent()) requestMatchRecoveryRef.current?.();
    } finally {
      releaseWrite();
      if (finishAccountRef.current === authUser.id) {
        setReadyBusy(previous => clearReadyRequest(previous, matchedDuel.id));
      } else {
        readySession.finishAway(matchedDuel, attempted);
      }
    }
  };

  // Joining and starting races are exclusively for signed-in accounts.
  const handleJoinRun = async (run: OpenRun) => {
    if (!requireRaceAccount()) return;
    if (!currentUser || !authUser || joiningRunRef.current ||
        finishAccountRef.current !== authUser.id) return;
    if (race.status !== 'idle' || awaitingFinish() || (activeDuelIdRef.current !== null &&
        activeDuelIdRef.current !== unconfirmedRecoveryHintRef.current)) {
      setRaceNotice('Du hast bereits ein aktives Duell. Schließe es zuerst ab.');
      return;
    }

    if (hostingRunPendingRef.current) {
      setRaceNotice('Dein Event wird gerade gespeichert. Bitte warte auf die Bestätigung.');
      return;
    }

    // A stale click can outlive the marker that originally rendered it.
    // Keep the server authoritative, but avoid a request for a locally known
    // closed event or one whose visible deadline has already passed.
    if (knownNonOpenRunIdsRef.current.has(run.id) ||
        (run.expiresAt && !isOpenEventAvailable(run.expiresAt))) {
      setOpenRuns(previous => removeRaceById(previous, run.id));
      setHostedOpenDuels(previous => removeRaceById(previous, run.id));
      setRegionalRuns(previous => removeRaceById(previous, run.id));
      setSelectedRunId(previous => previous === run.id ? null : previous);
      setDiscoveryRefreshTick(tick => tick + 1);
      setRaceNotice('Dieses Rennen ist bereits besetzt oder nicht mehr verfügbar.');
      return;
    }

    if (!isSprintDistance(run.targetDistanceM) || run.targetDistanceM !== run.distanceMeters) {
      setRaceNotice('Dieses Duell kann nicht gestartet werden.');
      return;
    }
    if (!run.id.startsWith('demo-run-') && legacySprint60(run.targetDistanceM)) {
      setRaceNotice('Der Server hat 1v1 für 60 m noch nicht bestätigt.');
      return;
    }
    // Signed-in runners may try explicitly labeled, non-scored sample races.
    if (run.id.startsWith('demo-run-')) {
      if (street) return;
      const wallNow = Date.now();
      const monoNow = performance.now();
      const startsAt = wallNow + ARCADE_COUNTDOWN_SECONDS * 1000; // local demo only; real time is stored by server
      setMatchOverlay({ duelId: run.id, startsAt, targetDistanceM: run.targetDistanceM, monotonicDeadline: monoNow + ARCADE_COUNTDOWN_SECONDS * 1000, clockEpochOffsetMs: wallNow - monoNow });
      setRace({ status: 'countdown', duelId: run.id, startsAt, targetDistanceM: run.targetDistanceM });
      // Remove the run from open runs
      setOpenRuns(prev => removeRaceById(prev, run.id));
      return;
    }
    
    // A finish can become readable during authorization or while the join
    // response is in flight. Recover the older race first, without replaying
    // the join or treating a lost response as proof that it was rejected.
    const deferToFinish = () => {
      if (!awaitingFinish()) return false;
      reserveStoredDuel();
      setRaceNotice(null);
      requestMatchRecoveryRef.current?.();
      return true;
    };
    joiningRunRef.current = run.id;
    checkingOffer.current = run;
    setRaceNotice('Beitritt wird geprüft …');
    try {
      // Inspect the RPC response, not just a Realtime event which iOS may miss.
      const access = await requestDuelAccess(authUser);
      if (finishAccountRef.current !== authUser.id || joiningRunRef.current !== run.id) return;
      if (deferToFinish()) return;
      if (checkingOffer.current !== run) {
        setRaceNotice('Angebot geändert. Wähle dein Duell erneut.');
        setDiscoveryRefreshTick(tick => tick + 1);
        return;
      }
      checkingOffer.current = null;
      if (knownNonOpenRunIdsRef.current.has(run.id) || (run.expiresAt && !isOpenEventAvailable(run.expiresAt))) {
        setRaceNotice('Dieses Rennen ist bereits besetzt oder nicht mehr verfügbar.');
        setDiscoveryRefreshTick(tick => tick + 1);
        return;
      }
      if (activeDuelIdRef.current !== null && activeDuelIdRef.current !== unconfirmedRecoveryHintRef.current) return;
      const confirmed = await joinDuel(supabase, run.id, access);
      if (finishAccountRef.current !== authUser.id) return;
      if (deferToFinish()) return;
      if (confirmed.challenger_user_id !== authUser.id) {
        throw new Error('Beitritt nicht für dieses Konto bestätigt.');
      }
      if (confirmed.host_user_id !== run.hostUserId || confirmed.target_distance_m !== run.targetDistanceM) {
        throw new Error('Beitritt stimmt nicht mit dem ausgewählten Event überein.');
      }
      applyMatchedDuel(confirmed);
      setRaceNotice(null);
    } catch (e) {
      // Realtime may have confirmed a match before a lost RPC response.
      if (finishAccountRef.current !== authUser.id ||
          endedDuelIdsRef.current.has(run.id) || completedDuelIdsRef.current.has(run.id) ||
          (activeDuelIdRef.current !== null &&
            activeDuelIdRef.current !== unconfirmedRecoveryHintRef.current)) return;
      if (deferToFinish()) return;
      const kind = classifyDuelJoinError(e);
      if (kind === 'unavailable') {
        setOpenRuns(prev => removeRaceById(prev, run.id));
        // The join RPC rejects missing, expired or already joined events.
        // Retire discovery only; recovery can still confirm a lost join.
        knownNonOpenRunIdsRef.current.add(run.id);
        setRegionalRuns(previous => removeRaceById(previous, run.id));
        setHostedOpenDuels(previous => removeRaceById(previous, run.id));
        setSelectedRunId(previous => previous === run.id ? null : previous);
        setDiscoveryRefreshTick(tick => tick + 1);
        setRaceNotice('Dieses Rennen ist bereits besetzt oder nicht mehr verfügbar.');
      } else if (kind === 'permission') {
        setRaceNotice('Beitritt nicht erlaubt. Bitte prüfe deine Anmeldung.');
      } else if (kind === 'active') {
        setDiscoveryRefreshTick(tick => tick + 1);
        setRaceNotice('Du hast schon ein offenes Rennen oder ein aktives Duell. Prüfe deine Rennen, auch auf anderen Geräten.');
      } else if (kind === 'upgrade') {
        setRaceNotice('Deine App wurde für 60-m-Duelle nicht erkannt. Prüfe, ob ein Update verfügbar ist.');
      } else {
        setDiscoveryRefreshTick(tick => tick + 1);
        setRaceNotice('Beitritt nicht bestätigt. Bitte überprüfe die Verbindung und den Rennstatus.');
      }
      // A lost join acknowledgement (or an unavailable retry) can hide a
      // committed match. Reuse the existing serialized recovery, not the RPC.
      if (kind !== 'permission') requestMatchRecoveryRef.current?.();
    } finally {
      joiningRunRef.current = null;
      checkingOffer.current = null;
    }
  };

  // Both views use the exact same secure callbacks; the popup never bypasses
  // authentication, server confirmation or the existing cancel dialog.
  const hasOpenOffer = Boolean(authUser && (
    hostedOpenDuels.some(item => item.hostUserId === authUser.id) ||
    openRuns.some(item => item.hostUserId === authUser.id)
  ));
  // Never label a pre-existing public pin as the private appointment.
  // Show only the blocking offer until it is cancelled or expires.
  const conflict = plan && openRuns.find(run => run.hostUserId === authUser?.id &&
    (run.reservedPost !== plan.post || run.hostUserId !== plan.host));
  // The host must still be able to cancel a blocking offer from a previous
  // version. Never advertise that offer to another runner, including on rejoin.
  const shownRuns = useMemo(() => conflict ? [conflict] : openRuns.filter(run =>
    ((isSprintDistance(run.targetDistanceM) && run.targetDistanceM === run.distanceMeters) || (!!authUser && run.hostUserId === authUser.id)) &&
    (!plan || (run.reservedPost === plan.post && run.hostUserId === plan.host))
  ), [openRuns,plan,conflict,authUser?.id]);
  React.useLayoutEffect(() => {
    const choice = checkingOffer.current;
    if (choice && (hasOpenOffer || !shownRuns.some(item =>
      item.id === choice.id && item.hostUserId === choice.hostUserId &&
      item.targetDistanceM === choice.targetDistanceM && item.reservedPost === choice.reservedPost &&
      (!item.expiresAt || isOpenEventAvailable(item.expiresAt))))) checkingOffer.current = null;
  }, [shownRuns, hasOpenOffer]);
  const joinArcadeRun = (id: string) => {
    if (hasOpenOffer) {
      setArcadeMapView('list');
      return;
    }
    const run = shownRuns.find((item) => item.id === id);
    if (run) { void handleJoinRun(run); }
  };
  const cancelArcadeRun = (id: string) => {
    const run = openRuns.find((item) => item.id === id);
    if (run && authUser?.id === run.hostUserId) {
      handleCancelHostedRun({
        id: run.id,
        hostUserId: run.hostUserId ?? '',
        distanceMeters: run.distanceMeters,
        createdAt: run.createdAt ?? null,
        expiresAt: run.expiresAt,
      });
    }
  };

  const arcadePlayers = useMemo(() => players.filter((player) => player.source !== 'server-unverified').map((player) => ({
    id: player.id,
    location: player.location,
    colorHex: player.colorHex,
    source: player.source,
  })), [players]);

  const pending60 = legacySprint60(60);
  // The list, pin popup and recovery control must agree on the next action.
  const finishRecovery = authUser && race.status === 'idle' && !matchedDuel && !matchOverlay
    ? finishHold ?? (recoveredFinishId && recoveredFinishId === unconfirmedRecoveryHintRef.current ? 'pending' : undefined)
    : undefined;
  const joinBlocked = finishRecovery === 'clock' ? 'Erst Uhrzeit prüfen'
    : finishRecovery === 'unavailable' ? 'Erst Speicher prüfen'
    : finishRecovery === 'pending' ? 'Erst Zielzeit prüfen'
    : hasOpenOffer ? 'Erst dein Duell absagen' : undefined;
  const arcadeRuns: ArcadeMapEntry[] = useMemo(() => shownRuns.map((run) => ({
    reserved: Boolean(run.reservedPost),
    id: run.id,
    hostUsername: run.hostUsername,
    distanceMeters: run.targetDistanceM === run.distanceMeters ? run.distanceMeters : 0,
    distanceAwayMeters: userCoords ? haversineM(userCoords.lat, userCoords.lng, run.location.lat, run.location.lng) : null,
    isOwn: Boolean(authUser && (run.hostUserId === authUser.id || hostedOpenDuels.some(own => own.id === run.id))),
    isDemo: run.id.startsWith('demo-run-'),
    joinBlocked,
    trainingOnly: pending60 && !run.id.startsWith('demo-run-') && run.targetDistanceM === 60,
    expiresAt: run.expiresAt,
  })), [pending60, joinBlocked, shownRuns, userCoords?.lat, userCoords?.lng, authUser?.id, hostedOpenDuels]);
  const arcadeMapRuns = useMemo(() => shownRuns.map((run, index) => ({
    ...arcadeRuns[index],
    location: run.location,
  })), [shownRuns, arcadeRuns]);

  const idlePin = oldPin && !locating && !matchOverlay && !raceNotice && !matchedDuel && race.status === 'idle';
  const canRefreshPin = idlePin && !locationProblem;
  // The dialog covers the map's recovery action. A transient GPS error
  // can leave the last pin in place without triggering hostRecovery.
  const canRefreshDraft = idlePin && !sessionChecking && !sessionProblem && !insecureContext &&
    !unsupported && locationError !== 'denied';
  const previewRevision = previewRevisionRef.current;
  const canLeaveMap = () => !!authUser && previewRevision === previewRevisionRef.current &&
    finishAccountRef.current === authUser.id && !authUser.sessionSignal?.aborted &&
    !hostingRunPendingRef.current && !activeDuelIdRef.current && !joiningRunRef.current && !awaitingFinish();
  // The rankings page offers a manual server check. Keep drafts, private
  // appointments and recovered races here. Recheck live refs on tap too.
  const canReviewSprint = !street && legacySprint60(60) && authUser && browsing && arcadeMapView === 'list' &&
    previewHostChecked === authUser.id && !hostedDuelsLoadError && previewMatchClear === authUser.id &&
    !plan && !hostLocation && !hasOpenOffer && !recoveredFinishId && !finishHold
    ? canLeaveMap : undefined;
  // This is a separate, unranked playback. Never take a runner away
  // from a private plan, open offer, lobby or interrupted session.
  const previewDistance = streetRace && locationProblem && !provisional && !sessionProblem && !finishHold &&
    authUser && previewHostChecked === authUser.id && !hostedDuelsLoadError &&
    previewMatchClear === authUser.id && !activeDuelIdRef.current &&
    !plan && !hasOpenOffer && !matchOverlay && !matchedDuel && !raceNotice && race.status === 'idle'
    ? requestedSprint(window.location.search) : null;
  return (
    <div data-street-map={streetRace || undefined} className="runnit-map runnit-map-arcade relative h-[100dvh] w-full max-w-full overflow-hidden bg-[#090b13] text-white">
      {ArcadeMapLibreView && <ArcadeMapLibreView
        streetMap={streetRace}
        runnerId={browsing && !sessionProblem && !authUser?.sessionSignal?.aborted ? authUser?.id : undefined}
        runnerSession={street ? sessionSignal : authUser?.sessionSignal}
        stride={candidate && candidate===userCoords && candidate.sampledAtMs===direction?.sampledAtMs
          ? mapStride(recentFixes,direction,Date.now()) : undefined}
        initialCenter={center}
        initialZoom={initialZoom}
        userCoords={userCoords}
        displayPin={provisional}
        pinWarning={oldPin ? displayedGps.issue === 'poor-accuracy' ? 'weak' : 'stale' : undefined}
        ipCoords={null}
        recenterTick={recenterTick}
        retryTick={tileRetryCount}
        view={arcadeMapView}
        players={arcadePlayers}
        regionalRuns={regionalRuns}
        hotspotDemoEnabled={hotspotDemoEnabled}
        hotspotFocus={hotspotFocus}
        onWideViewChange={setWideMapView}
        onCameraChange={setMapCamera}
        canPickStart={Boolean(streetRace && !finishRecovery && !invited && authUser && !hostOpen && !hasOpenOffer && !matchedDuel &&
          !mapTilesUnavailable && !locationProblem && !locating && !raceNotice &&
          race.status === 'idle' && !wideMapView)}
        hostDialogOpen={hostOpen}
        hostLocation={hostLocation}
        runs={arcadeMapRuns}
        onSelectRun={setSelectedRunId}
        onJoinRun={joinArcadeRun}
        onCancelRun={cancelArcadeRun}
        onRunExpired={(id) => {
          // Device-only instant cleanup; Supabase cron is authoritative.
          setOpenRuns(previous => removeRaceById(previous, id));
          setHostedOpenDuels(previous => removeRaceById(previous, id));
          setRegionalRuns(previous => removeRaceById(previous, id));
          setDiscoveryRefreshTick(tick => tick + 1);
        }}
        onOpenRunGroup={() => setArcadeMapView('list')}
        onGhostClick={() => setGhostOpen(true)}
        onHostAt={openHostRunAt}
        onInvalidHostAt={setRaceNotice}
        onTilesLoaded={() => setMapTilesUnavailable(false)}
        onTilesError={() => setMapTilesUnavailable(true)}
      />}

      {hotspotTestAvailable && arcadeMapView === 'map' && !hostOpen && (
        <section className={'runnit-hotspot-test-console' + (hotspotLabExpanded ? ' is-expanded' : '')}
          aria-label="Simulierter Community-Hotspot-Test">
          <button type="button" className="runnit-hotspot-test-expander"
            aria-expanded={hotspotLabExpanded}
            aria-controls="runnit-hotspot-test-details"
            onClick={() => setHotspotLabExpanded(value => !value)}>
            <span className="runnit-hotspot-test-title">HOTSPOT LAB <span>· DEMO</span></span>
            <span className="runnit-hotspot-test-toggle-icon" aria-hidden="true">{hotspotLabExpanded ? '−' : '+'}</span>
          </button>
          {hotspotLabExpanded && (
            <div id="runnit-hotspot-test-details" className="runnit-hotspot-test-details">
              <div className="runnit-hotspot-test-top">
                <p className="runnit-hotspot-test-disclaimer">SIMULATION · KEINE ECHTEN SPIELER ODER MATCHES</p>
                <button type="button" className="runnit-hotspot-test-power"
                  onClick={() => {
                    setHotspotDemoEnabled(value => !value);
                    setHotspotLabExpanded(false);
                  }} aria-pressed={hotspotDemoEnabled}>
                  {hotspotDemoEnabled ? 'AUS' : 'TESTEN'}
                </button>
              </div>
              {hotspotDemoEnabled && (
                <>
                  <div className="runnit-hotspot-test-keys" aria-label="Simulierte Testaktivität">
                    <span><i className="is-open" /> 3 OFFENE</span>
                    <span><i className="is-runner" /> 10 RUNNER</span>
                    <span><i className="is-match" /> 25 MATCHES</span>
                  </div>
                  <div className="runnit-hotspot-test-cities">
                    {([
                      ['all', 'ALLE'],
                      ['backnang', 'BACKNANG'],
                      ['stuttgart', 'STUTTGART'],
                      ['munich', 'MÜNCHEN'],
                    ] as const).map(([city, label]) => (
                      <button type="button" key={city} aria-pressed={hotspotFocus.city === city}
                        onClick={() => {
                          setHotspotFocus(previous => ({ city, tick: previous.tick + 1 }));
                          setHotspotLabExpanded(false);
                        }}>
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      )}

      {arcadeMapView === 'map' && !hostOpen && (
        <>
          <span role="status" aria-atomic="true" tabIndex={-1}
            style={{ top: canRefreshPin ? 'var(--runnit-map-tools-top)' : 'calc(var(--runnit-map-tools-top) + 6px)' }}
            className={'absolute left-3 z-[930] max-w-[calc(100%-155px)] ' + (canRefreshPin ? 'pointer-events-auto'
              : 'pointer-events-none flex min-h-9 items-center gap-2 rounded-xl border border-cyan-100/60 bg-[#092c55]/95 px-3 text-xs font-bold text-white shadow-md')}>
            {canRefreshPin ? (
              <button type="button" className="st-gps-refresh" onClick={event => {
                // Refresh replaces the button. Keep keyboard focus on the
                // persistent live region as the next sample arrives.
                if (event.detail === 0) event.currentTarget.parentElement?.focus({ preventScroll: true });
                requestOnce();
              }} aria-label={gpsStatus + ' · GPS aktualisieren'}>
                <RefreshCw size={17} aria-hidden />
                <span><b>{gpsStatus}</b>GPS aktualisieren</span>
              </button>
            ) : <>
              <span aria-hidden="true" className={'h-2 w-2 shrink-0 rounded-full ' +
                (locationProblem || oldPin ? 'bg-amber-300' : locating || !userCoords ? 'bg-cyan-200' : 'bg-lime-300')} />
              {gpsStatus}
            </>}
          </span>
          {(locationProblem || mapTilesUnavailable) && (
            <div className="contents runnit-map-alerts" data-provisional={provisional ? true : undefined}
              data-preview={previewDistance || undefined} data-unlocated={!userCoords && !locating || undefined}>
              {locationProblem && (
                <div role="alert" style={{ top: 'calc(var(--runnit-map-tools-top) + 56px)' }}
                  className="pointer-events-auto absolute inset-x-3 z-[950] mx-auto max-h-[34dvh] max-w-sm overflow-y-auto rounded-xl border border-cyan-300/60 bg-[#092c55]/95 p-3 text-sm text-white shadow-lg">
                  <p>{locationProblem}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(sessionProblem || !insecureContext && !unsupported) && (
                      <button type="button" onClick={() => { requestOnce(); setRecenterTick(x => x + 1); }}
                        className="min-h-11 rounded-xl bg-lime-300 px-4 text-xs font-extrabold text-[#092c55]">
                        {sessionProblem ? 'Sitzung erneut prüfen' : provisional ? 'GPS prüfen' : 'Standort erneut prüfen'}
                      </button>
                    )}
                    {window.self !== window.top && (
                      <a className="flex min-h-11 items-center rounded-xl bg-white/15 px-3 text-xs font-bold" href={window.location.href}
                        target="_blank" rel="noopener noreferrer">Direkt im Browser öffnen</a>
                    )}
                  </div>
                </div>
              )}
              {previewDistance && (
                <Link className="st-map-preview" to={'/demo?distance='+previewDistance+'&view=stadium'}
                  onClick={event => { if (!canLeaveMap()) event.preventDefault(); }}
                  state={{fromPicker:true,fromMap:true}}>
                  <Play size={22} fill="currentColor" aria-hidden />
                  <span>Rennvorschau<small>{previewDistance} m · Ohne GPS</small></span>
                </Link>
              )}
              {mapTilesUnavailable && (
                <div role="alert" style={{ bottom: 'calc(130px + env(safe-area-inset-bottom,0px))' }}
                  className="runnit-tile-alert pointer-events-auto absolute inset-x-3 z-[940] mx-auto flex max-w-sm items-center justify-between gap-2 rounded-xl border border-cyan-300/60 bg-[#092c55]/95 px-3 py-1 text-xs text-white shadow-lg">
                  <span>Kartendaten fehlen.</span>
                  <button type="button" onClick={() => {
                    setMapTilesUnavailable(false);
                    if (ArcadeMapLibreView) setTileRetryCount(count => count + 1);
                  }}
                    className="min-h-11 px-2 font-bold text-lime-200">Karte neu laden</button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {/* An empty snapshot during GPS recovery doesn't establish that no duels exist. */}
      {arcadeMapView === 'map' && wideMapView && !hotspotDemoEnabled && !sessionProblem && !mapTilesUnavailable &&
        (!authUser || !locationProblem || regionalRuns.length > 0) && (
        <div className="runnit-community-map-legend" aria-label="Übersicht über echte offene Rennen">
          <span className="runnit-community-map-signal" aria-hidden="true" />
          {!authUser ? 'Anmelden für Live-Rennen'
            : regionalRuns.length > 0
              ? `LIVE SIGNAL · ${regionalRuns.length} ${regionalRuns.length === 1 ? 'CHALLENGE' : 'CHALLENGES'}`
              : 'Keine Duelle angezeigt'}
        </div>
      )}

      {/* KARTE stays unobstructed. LISTE contains the interactive run cards. */}
      <ArcadeMapChrome
        street={streetRace}
        finishRecovery={finishRecovery}
        canReviewSprint={canReviewSprint}
        listNotice={streetRace ? raceNotice : null}
        view={arcadeMapView}
        onViewChange={selectMapView}
        cityName={cityName}
        hasGps={Boolean(userCoords && !locationProblem && !locating)}
        lastPosition={oldPin}
        awaitingGps={Boolean(provisional)}
        camera={mapCamera}
        entries={arcadeRuns}
        privatePeer={conflict ? undefined : plan?.name}
        conflicting={Boolean(conflict)}
        invited={invited}
        selectedId={selectedRunId}
        onJoin={joinArcadeRun}
        onCancel={cancelArcadeRun}
        // Both searches contribute to the first list. Keep a confirmed list
        // steady on background reads, but lock a failed host read during retry.
        loading={loadingDuels || Boolean(authUser && loadingHosted &&
          (previewHostChecked !== authUser.id || hostedDuelsLoadError))}
        retryHosted={hostedDuelsLoadError ? () => requestHostedDiscoveryRef.current?.() : undefined}
        retryDiscovery={discoveryFailed && authUser && discoveryCoords && !discoveryCoords.lifetime?.aborted
          ? () => {
            if (loadingDuels || discoveryCoords.lifetime?.aborted) return;
            setLoadingDuels(true);
            setDiscoveryRefreshTick(tick => tick + 1);
          } : undefined}
        live={realtimeConnected && !discoveryFailed && !hostedDuelsLoadError}
      />

      {/* Map-only controls must not float over scrollable race cards. */}
      {arcadeMapView === 'map' && <div className="runnit-map-locate-slot pointer-events-auto absolute z-[950]">
        <button
          onClick={() => {
            // Recentring must neither restart the first-fix timeout nor
            // discard the active watch's usable samples on repeated taps.
            if (!street || (!locating && (!userCoords || locationProblem || oldPin))) requestOnce();
            setRecenterTick(x => x + 1);
          }}
          aria-busy={street && locating || undefined}
          className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-300/70 bg-[#10254f]/90 text-cyan-100 shadow-[0_12px_35px_rgba(0,0,0,.4)] backdrop-blur-xl transition hover:bg-violet-500/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          aria-label="Meinen Standort anzeigen"
          title={street && locating ? "GPS wird gesucht …" : "Standort suchen"}
        >
          <LocateFixed className="h-6 w-6" aria-hidden="true" />
        </button>
      </div>}

      {/* Server-confirmed matched lobby: explicit readiness on both phones.
          A matched duel is not a running race until the server supplies start_at. */}
      {matchedDuel && !matchOverlay && race.status === 'idle' &&
        dismissedMatchId !== matchedDuel.id && (
        <ReadyLobby
          key={matchedDuel.id}
          gpsSignal={gpsSignal}
          readyHold={readyHold}
          readyHint={lobbyHint}
          runnerId={streetRace ? authUser?.id : undefined}
          hostName={matchedDuel.hostUserId === authUser?.id
            ? (authUser?.displayName || 'HOST')
            : (matchedNames[matchedDuel.hostUserId] || (street ? 'Rivale' : 'HOST'))}
          challengerName={matchedDuel.challengerUserId === authUser?.id
            ? (authUser?.displayName || 'RUNNER')
            : (matchedNames[matchedDuel.challengerUserId] || (street ? 'Rivale' : 'CHALLENGER'))}
          hostReady={matchedDuel.hostReady}
          challengerReady={matchedDuel.challengerReady}
          isHost={matchedDuel.hostUserId === authUser?.id}
          targetDistanceM={matchedDuel.targetDistanceM}
          readyBusy={readyBusy}
          readyError={readyError}
          startMissed={matchedDuel.startAt !== null && !matchedDuel.awaitingSprintSupport}
          soundEnabled={raceSoundEnabled}
          onReady={() => {
            // A restored lobby with a confirmed start cannot be made Ready again.
            if (matchedDuel.startAt !== null) return;
            if (readyHold || (street && (retrySession.current || document.hidden))) return;
            // Unlock audio before the async Ready RPC (iOS user-gesture rule).
            if (raceSoundEnabled) unlockRaceAudio();
            // iOS requires the permission request to begin in this user gesture.
            // Denial or unavailable sensors never block server readiness.
            void requestDuelMotionPermission();
            void confirmMatchReady();
          }}
          onSoundToggle={() => {
            const next = !raceSoundEnabled;
            setRaceSoundEnabled(next);
            setRaceAudioMuted(!next);
            if (next) unlockRaceAudio();
          }}
          onBack={() => setDismissedMatchId(matchedDuel.id)}
          onAbort={() => confirmAbortMatchedDuel(matchedDuel.id)}
        />
      )}
      {matchedDuel && dismissedMatchId === matchedDuel.id && race.status === 'idle' && (
        <button type="button" onClick={() => setDismissedMatchId(null)}
          className="absolute inset-x-4 bottom-28 z-[1050] rounded-xl border border-cyan-300 bg-[#13204b] p-3 text-sm font-extrabold text-white shadow-xl">
          {archivedLobby ? 'DUELL ÖFFNEN' : 'DUELL GEFUNDEN · BEREITSCHAFT ÖFFNEN'}
        </button>
      )}

      {/* Keep the clock choice made at admission even after the lobby is gone. */}
      {matchOverlay && (
        <RaceCountdown
          rivalName={streetRace && matchOverlay.lobby && authUser ?
            matchedNames[matchOverlay.lobby.hostUserId === authUser.id
              ? matchOverlay.lobby.challengerUserId : matchOverlay.lobby.hostUserId] || 'Rivale' : undefined}
          gpsSignal={matchOverlay.lobby ? gpsSignal : null}
          gpsUncertain={!!matchOverlay.lobby && streetRace && gpsUncertain}
          runnerId={streetRace && matchOverlay.lobby ? authUser?.id : undefined}
          key={matchOverlay.duelId}
          wakeStatus={wakeStatus}
          startsAt={matchOverlay.measurementStartedAt ?? matchOverlay.startsAt}
          monotonicDeadline={matchOverlay.monotonicDeadline}
          usesDeviceClock={!street && matchOverlay.usesDeviceClock}
          targetDistanceM={matchOverlay.targetDistanceM}
          soundEnabled={raceSoundEnabled && !sessionChecking && !sessionProblem}
          onAbort={() => confirmAbortMatchedDuel(matchOverlay.duelId)}
          onDone={() => {
            // Visibility events may reach the countdown before this parent
            // has even begun checking the cookie. The ref closes that gap.
            if (!raceForeground().visible()) return 'defer';
            const unconfirmed = street && Boolean(retrySession.current);
            if (unconfirmed && (sessionChecking || !sessionProblem) &&
                isDuelStartRecoverable(matchOverlay.monotonicDeadline, performance.now())) return 'defer';
            if (!authUser) {
              setMatchOverlay(null);
              setRace({ status: 'idle' });
              navigate('/login?next=%2Fmap');
              return false;
            }
            if (finishAccountRef.current !== authUser.id ||
                completedDuelIdsRef.current.has(matchOverlay.duelId) ||
                (!matchOverlay.duelId.startsWith('demo-run-') && activeDuelIdRef.current !== matchOverlay.duelId)) return false;
            if (race.status === 'countdown' && race.duelId === matchOverlay.duelId &&
                race.startsAt === matchOverlay.startsAt && !endedDuelIdsRef.current.has(race.duelId)) {
              setMatchOverlay(previous => previous?.duelId === matchOverlay.duelId &&
                previous.startsAt === matchOverlay.startsAt ? null : previous);
              // A suspended browser can deliver GO long after the same
              // recovery window used to admit a server countdown has closed.
              const deadline = matchOverlay.monotonicDeadline;
              const handoffWall = Date.now();
              const handoffMono = performance.now();
              const clockChanged = duelClockDiscontinuous(matchOverlay.clockEpochOffsetMs, handoffWall, handoffMono);
              if (clockChanged || !isDuelStartRecoverable(deadline, handoffMono) || unconfirmed ||
                  (matchOverlay.lobby && startWindow.expired(handoffWall, handoffMono))) {
                setRace({ status: 'idle' });
                setMatchedDuel(matchOverlay.lobby ?? null);
                setDismissedMatchId(null);
                setRaceNotice(unconfirmed && isDuelStartRecoverable(deadline, handoffMono) ? 'Sitzung zum Start nicht bestätigt. Bitte das Duell abbrechen und neu starten.' : clockChanged ? 'Gerätezeit während Countdown verändert. Bitte das Duell abbrechen und neu starten.' : 'Rennstart verpasst. Bitte das Duell abbrechen und neu starten.');
                // Keep the confirmed match and handled-start key: no local
                // abort, no automatic restart and no fabricated finish.
                return false;
              }
              // Use the exact server start timestamp rather than each phone's
              // callback timestamp for a synchronized, fair elapsed time.
              setRace({ status: 'running', duelId: race.duelId, clockEpochOffsetMs: handoffWall - handoffMono,
                startedAt: race.startsAt, measurementStartedAt: handoffWall + (deadline - handoffMono), targetDistanceM: race.targetDistanceM });
              return true;
            }
            return false;
          }}
        />
      )}

      {race.status === 'running' && authUser && (
        <RaceOverlay
          key={race.duelId}
          replay={replay}
          streetRace={streetRace && !race.duelId.startsWith('demo-run-')}
          runnerId={authUser.id}
          audioEnabled={raceSoundEnabled}
          // Never use a post-GO observation as the origin or skip a poor
          // pre-GO fix. RaceOverlay still verifies clock, age and accuracy.
          startFix={locationError || locating || !userCoords ? null : streetRace
            ? recentFixes.find(fix => (fix.sampledAtMs ?? Infinity) <= (race.measurementStartedAt ?? race.startedAt)) ?? null
            : userCoords}
          wakeStatus={wakeStatus}
          startedAt={race.measurementStartedAt ?? race.startedAt}
          clockEpochOffsetMs={race.clockEpochOffsetMs}
          targetDistanceM={race.targetDistanceM}
          onAbort={() => confirmAbortMatchedDuel(race.duelId)}
          onFinish={(endedAt, metrics, referenceReport, rhythmDiagnosticReader) => {
            if (finishAccountRef.current !== authUser.id || endedDuelIdsRef.current.has(race.duelId)) return;
            if (completedDuelIdsRef.current.has(race.duelId) ||
                (!race.duelId.startsWith('demo-run-') && activeDuelIdRef.current !== race.duelId)) return;
            const timeMs = Math.max(1, endedAt - (race.measurementStartedAt ?? race.startedAt));
            const serverEndedAt = race.startedAt + timeMs;
            setRace({ status: 'finished', duelId: race.duelId,
              startedAt: race.startedAt, endedAt: serverEndedAt, targetDistanceM: race.targetDistanceM,
              referenceReport: referenceReport ?? undefined,
              rhythmDiagnosticReader: rhythmDiagnosticReader ?? undefined });
            setFinishSubmissionError(null);
            if (!race.duelId.startsWith('demo-run-')) {
              const payload: PendingFinish = { userId: authUser.id, duelId: race.duelId,
                timeMs: Math.round(timeMs), startedAt: race.startedAt,
                measurementStartedAt: race.measurementStartedAt ?? race.startedAt,
                targetDistanceM: race.targetDistanceM, metrics };
              latestFinishPayloadRef.current = payload;
              if (street && sessionOwner() === payload.userId) {
                pendingTrace.stage(payload, replay?.result, sessionSignal);
              }
              const saved = rememberPendingFinish(payload);
              setUnsavedFinishId(saved || street ? null : payload.duelId);
              void sendFinishedTime(payload);
            }
          }}
        />
      )}

      {race.status === 'finished' && authUser && (
        <DuelFinishScreen
          key={race.duelId}
          supabase={supabase}
          duelId={race.duelId}
          matchesStartedRace={duelStartLatch.current.matchesStartedRace}
          userId={authUser.id}
          targetDistanceM={race.targetDistanceM}
          isDemo={race.duelId.startsWith('demo-run-')}
          streetRace={streetRace && !street}
          audioEnabled={raceSoundEnabled}
          submissionError={finishSubmissionError}
          onRetryLocal={unsavedFinishId === race.duelId ? () => retryLocalFinish(race.duelId) : undefined}
          startedAt={race.startedAt}
          replay={replay?.result}
          replayIssue={replay?.issue}
          referenceReport={race.referenceReport}
          rhythmDiagnosticReader={race.rhythmDiagnosticReader}
          onRetrySubmit={canWrite => retryFinishedTime(race.duelId, canWrite)}
          onAbort={canWrite => confirmAbortMatchedDuel(race.duelId, canWrite)}
          selectSolo={selectSolo && authUser.sessionSignal && !authUser.sessionSignal.aborted ?
            (event, distance, ms) => {
              // Retire this result exactly once. Never leave another match
              // or carry a goal across accounts, backgrounding or a new tab.
              if (!followsLink(event) || !authUser.sessionSignal || authUser.sessionSignal.aborted ||
                  !raceForeground().visible() || distance !== race.targetDistanceM ||
                  legacySprint60(distance) || !closeCompletedDuel(race.duelId)) {
                event.preventDefault();
                return;
              }
              selectSolo(event, distance, ms);
            } : undefined}
          rematchSession={onRematch ? authUser.sessionSignal : undefined}
          onRematch={onRematch && (draft=>{
            if(draft.session===authUser.sessionSignal && !draft.session.aborted && draft.userId===authUser.id &&
               document.visibilityState==='visible' && closeCompletedDuel(race.duelId)) onRematch(draft);
          })}
          onClose={() => closeCompletedDuel(race.duelId)}
        />
      )}

      {finishRecovery === 'clock' && (
        <div className="race-arcade-resume" role="status" data-clock-hold>
          <strong>Zielzeit lokal gesichert</strong>Automatische Uhrzeit am Gerät prüfen
        </div>
      )}
      {authUser && finishRecovery === 'unavailable' && (
        <button type="button" className="race-arcade-resume" disabled={checkingFinish}
          onClick={() => {
            if (checkingFinish || finishAccountRef.current !== authUser.id) return;
            setRaceNotice(null);
            const hold = reserveStoredDuel();
            if (hold) {
              if (hold === 'unavailable') {
                setRaceNotice('Speicher noch nicht lesbar. Bitte später erneut prüfen.');
              }
              return;
            }
            requestMatchRecoveryRef.current?.();
          }}>Speicher erneut prüfen</button>
      )}
      {authUser && recoveredFinishId && finishRecovery === 'pending' && (
        <button type="button" className="race-arcade-resume" disabled={checkingFinish}
          onClick={async () => {
            const check = checkRecoveryRef.current;
            if (!check || checkingFinish || finishAccountRef.current !== authUser.id ||
                activeDuelIdRef.current !== recoveredFinishId) return;
            setRaceNotice(null);
            setCheckingFinish(true);
            await check();
            if (checkRecoveryRef.current !== check || finishAccountRef.current !== authUser.id) return;
            setCheckingFinish(false);
            if (unconfirmedRecoveryHintRef.current !== recoveredFinishId) return;
            // The device can lock or its clock can change during the read.
            const {pending, hold} = inspectDuelRecovery(authUser.id);
            if (hold) {
              setFinishHold(hold);
              return;
            }
            if (pending && pending !== recoveredFinishId) {
              reserveStoredDuel();
              return;
            }
            if (!pending) {
              setRecoveredFinishId(null);
              setRaceNotice('Keine lokale Zielzeit mehr verfügbar.');
            } else setRaceNotice('Rennstatus noch offen. Deine Zielzeit bleibt vorerst auf diesem Gerät.');
          }}>{checkingFinish ? 'Prüfe Rennstatus …' : 'Zielzeit lokal · Prüfen'}</button>
      )}

      {raceNotice && (!streetRace || arcadeMapView !== 'list') && (
        <div role="status" className="runnit-arcade-race-notice pointer-events-none absolute inset-x-4 top-[calc(145px+env(safe-area-inset-top,0px))] z-[938] mx-auto max-w-sm rounded-xl border border-amber-300/25 bg-[#191827]/90 px-3 py-2 text-center text-xs leading-5 text-amber-100 shadow-lg">
          {raceNotice}
        </div>
      )}

      <BottomSheet open={ghostOpen} onClose={() => setGhostOpen(false)} title={cityName || 'Rangliste'}>
        {authUser && cityName ? <LeaderboardSheet
          city={cityName}
          entries={players.map(p => ({
            rank: p.rank,
            name: p.username,
            time: `${p.bestTimeSeconds.toFixed(2)}s`,
            distance: `${p.distanceMeters}m`,
            source: p.source
          }))}
        /> : <Link className="aero-cta" to={'/leaderboard?distance='+(plan?.distance ?? requestedSprint(window.location.search))}>
          Globale Rangliste öffnen
        </Link>}
      </BottomSheet>

      {cancelConfirmation && (
        <div className="runnit-cancel-overlay">
          <dialog ref={cancelPanel} onCancel={event => {
            event.preventDefault();
            keepHostedRun();
          }} role="dialog" aria-modal="true" aria-labelledby="cancel-hosted-title"
            className="runnit-cancel-panel">
            <div className="runnit-cancel-header">
              <span>RUNNIT // RACE CONTROL</span>
              <span className="runnit-cancel-warning" aria-hidden="true">!</span>
              <h2 id="cancel-hosted-title">Rennen wirklich absagen?</h2>
            </div>
            <div className="runnit-cancel-run-info">
              <strong>{isSprintDistance(cancelConfirmation.distanceMeters)
                ? '1V1 DUELL · '+cancelConfirmation.distanceMeters+' M' : 'OFFENES DUELL'}</strong>
              <span>WARTET AUF GEGNER</span>
            </div>
            <p className="runnit-cancel-explainer">
              Dein Duell verschwindet von der Karte. Du kannst es nur absagen, solange du allein bist.
            </p>
            {cancelError && <p role="alert" className="runnit-cancel-error">{cancelError}</p>}
            <button type="button" disabled={Boolean(cancellingRunId)}
              onClick={keepHostedRun} className="runnit-cancel-keep">NEIN, RENNEN BEHALTEN</button>
            <button type="button" disabled={Boolean(cancellingRunId)}
              onClick={() => { void confirmCancelHostedRun(); }}
              className="runnit-cancel-confirm">
              {cancellingRunId ? 'ABSAGE WIRD BESTÄTIGT …' : 'JA, RENNEN ABSAGEN ›'}
            </button>
          </dialog>
        </div>
      )}

      <HostRunDialog
        sprintDraft={!street && pending60 && hostOpen && hostLocation && authUser?.sessionSignal &&
          !plan && !invited && !sessionChecking && !sessionProblem && !hostedDuelsLoadError &&
          previewHostChecked === authUser.id && previewMatchClear === authUser.id &&
          !hasOpenOffer && !recoveredFinishId && !finishHold && !matchedDuel && !matchOverlay && race.status==='idle'
          ? {session:authUser.sessionSignal, ready:()=>finishAccountRef.current === authUser.id &&
              !hostingRunPendingRef.current && !hasConfirmedOrJoiningDuel()}
          : undefined}
        streetLayout={streetRace}
        open={hostOpen && Boolean(authUser)}
        onClose={() => { setHostOpen(false); setHostLocation(null); }}
        onHost={handleHostRun}
        onReviewOpen={() => {
          setHostOpen(false);
          setHostLocation(null);
          setArcadeMapView('list');
          requestHostedDiscoveryRef.current?.();
          requestMatchRecoveryRef.current?.();
        }}
        lastPosition={oldPin}
        gpsStatus={streetRace ? gpsStatus : undefined}
        refreshGps={canRefreshDraft ? requestOnce : undefined}
        recovery={hostRecovery}
        selectedLocationDistance={hostLocation && userCoords ? mapDistanceMeters(userCoords, hostLocation) : undefined}
        onDemo={() => { setHostOpen(false); navigate('/sprint-lab'); }}
        defaultDistance={plan?.distance??requestedSprint(window.location.search)}
        plannedPeer={plan?.name}
        onReviewPlan={plan?()=>navigate(eventPath({room:plan.room,id:plan.post}),{replace:true}):undefined}
      />

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        mode={authMode}
        setMode={setAuthMode}
        user={authUser}
        onSignIn={async (email, password) => {
          await signIn(email, password);
        }}
        onSignUp={async (email, password) => {
          await signUp(email, password);
        }}
        onSignOut={async () => {
          await signOut();
        }}
      />
      
      {/* Bottom Navigation */}
      {!street && (streetRace ? <Nav account userId={authUser?.id}/> : <BottomNav />)}
    </div>
  );
}

function RaceOverlay({ replay, streetRace, runnerId, audioEnabled, startedAt, clockEpochOffsetMs, targetDistanceM, startFix, wakeStatus, onFinish, onAbort }: {
  streetRace: boolean; replay: ReturnType<typeof createDuelReplay> | null; runnerId: string; audioEnabled: boolean;
  startedAt: number; clockEpochOffsetMs: number; targetDistanceM: number; startFix: Coordinates | null; wakeStatus: ScreenWakeLockStatus | 'idle'; onFinish: (endedAt: number, metrics?: DuelMetrics, referenceReport?: DuelReferenceReport | null, rhythmDiagnosticReader?: RhythmDiagnosticReader) => void; onAbort: () => Promise<void> }) {
  const clockInvalidNotice = 'Gerätezeit verändert. Bitte das Rennen abbrechen und neu starten.';
  // Carry the validated GO epoch through mount; do not silently recalibrate.
  const [timerAnchor] = useState(() => {
    const monoMs = performance.now();
    return {
      monoMs,
      elapsedMs: raceMonotonicElapsedMs(startedAt - clockEpochOffsetMs, monoMs),
      clockInvalid: duelClockDiscontinuous(clockEpochOffsetMs, Date.now(), monoMs),
    };
  });
  const [elapsedMs, setElapsedMs] = useState(timerAnchor.elapsedMs);
  const [displayDistanceM, setDisplayDistanceM] = useState(0);
  const [gpsErrorNotice, setGpsErrorNotice] = useState<string | null>(timerAnchor.clockInvalid ? clockInvalidNotice : null);
  const [maxSpeed, setMaxSpeed] = useState<number | null>(null);
  // Compare the observed receipt epoch with GO; an inconsistent or missing
  // receipt clock cannot qualify the cached fix. The live watch still works.
  const [initialMeasurement] = useState(() => createDuelGpsMeasurement(targetDistanceM, startedAt,
    startFix && !duelClockDiscontinuous(clockEpochOffsetMs, startFix.receiptClockOffsetMs ?? NaN, 0) ? {
    latitude: startFix.lat,
    longitude: startFix.lng,
    accuracyM: startFix.accuracyMeters ?? NaN,
    timestampMs: startFix.sampledAtMs ?? NaN,
  } : null));
  // Both are pinned to this specific keyed race, including its GO epoch.
  const measurementRef = useRef(initialMeasurement);
  const finishCallbackRef = useRef(onFinish);
  finishCallbackRef.current = onFinish;
  const liveStepCounter = useRef(new LiveStepPeakCounter(0, 'sprint'));
  const motionCapture = useRef(new DuelMotionCapture(startedAt));
  // GPS and IMU share the fixed GO epoch, including a delayed render.
  const motionEpoch = clockEpochOffsetMs;
  const clockInvalidRef = useRef(timerAnchor.clockInvalid);
  // Both GPS and motion must stop permanently after the same clock violation.
  const measurementClockInvalid = (wallMs: number, monoMs: number): boolean => {
    if (clockInvalidRef.current) return true;
    if (!duelClockDiscontinuous(motionEpoch, wallMs, monoMs)) return false;
    clockInvalidRef.current = true;
    setGpsErrorNotice(clockInvalidNotice);
    return true;
  };
  const [liveStepCount, setLiveStepCount] = useState(0);
  const finishedRef = useRef(false);
  const measurementLifetime = useRef(createMeasurementLifetime());
  React.useLayoutEffect(() => {
    const lifetime = measurementLifetime.current;
    lifetime.open();
    return () => lifetime.close();
  }, []);
  const [confirmAbort, setConfirmAbort] = useState(false);
  const [abortBusy, setAbortBusy] = useState(false);
  const [abortError, setAbortError] = useState<string | null>(null);
  const abortBusyRef = useRef(false);
  const doAbort = async () => {
    if (abortBusyRef.current || finishedRef.current) return;
    const isLive = measurementLifetime.current.capture();
    if (!isLive()) return;
    abortBusyRef.current = true;
    finishedRef.current = true; // do not count GPS distance during termination
    setAbortBusy(true);
    setAbortError(null);
    try {
      await onAbort(); // the parent clears race UI only after Supabase confirms
    } catch {
      if (!isLive()) return;
      finishedRef.current = false;
      const resumedAtMs = Date.now();
      const resumedMonoMs = performance.now();
      if (!measurementClockInvalid(resumedAtMs, resumedMonoMs)) {
        // GPS fixes use device wall time; motion samples use the fixed GO epoch.
        const resumedMotionMs = motionEpoch + resumedMonoMs;
        measurementRef.current = resumeDuelGpsMeasurement(measurementRef.current, resumedAtMs);
        liveStepCounter.current.resumeAfter(resumedMotionMs);
        motionCapture.current.resumeAfter(resumedMotionMs);
      }
      abortBusyRef.current = false;
      setAbortBusy(false);
      setAbortError('Rennabbruch nicht bestätigt. Bitte Verbindung prüfen und erneut versuchen.');
    }
  };
  const [gpsBlocked, setGpsBlocked] = useState(false);
  const watchIdRef = useRef<number | null>(null);
  // Shared by the existing GPS and IMU callbacks, including cached-page suspension.
  const pageHiddenRef = useRef(false);
  useEffect(() => {
    if (gpsBlocked) return;
    const isLive = measurementLifetime.current.capture();
    const id = setInterval(() => {
      if (!isLive()) return;
      const monoNow = performance.now();
      // Keep the existing clock latch active even during sensor silence or
      // a pending abort that may be rejected. No extra timer or subscription.
      if (!clockInvalidRef.current && (!finishedRef.current || abortBusyRef.current)) {
        measurementClockInvalid(Date.now(), monoNow);
      }
      setElapsedMs(timerAnchor.elapsedMs + raceMonotonicElapsedMs(timerAnchor.monoMs, monoNow));
    }, 50);
    return () => clearInterval(id);
  }, [timerAnchor, gpsBlocked]);

  // Use GPS fix timestamps, not callback arrival times. Keep measurement and
  // completion side effects outside React state updaters (which may be replayed).
  useEffect(() => {
    if (gpsBlocked || typeof window === 'undefined') return;
    if (!('geolocation' in navigator)) {
      setGpsErrorNotice('GPS wird auf diesem Gerät nicht unterstützt.');
      return;
    }
    let active = true;
    const isLive = measurementLifetime.current.capture();
    const handle = (pos: GeolocationPosition) => {
      if (!active || finishedRef.current) return;
      if (!isLive()) return;
      if (pageHiddenRef.current || document.visibilityState !== 'visible') return;
      const receivedAtMs = Date.now();
      if (measurementClockInvalid(receivedAtMs, performance.now())) return;
      const next = advanceDuelGpsMeasurement(measurementRef.current, {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyM: pos.coords.accuracy,
        timestampMs: pos.timestamp,
      }, receivedAtMs);
      measurementRef.current = next;
      if (next.sprint.lastDecision !== 'accepted') return;
      setGpsErrorNotice(null);
      if (next.sprint.previousSpeedMps !== null) setMaxSpeed(next.sprint.maxSpeedMps);
      replay?.observe(next.sprint, next.recoveryEpisodes);
      const distance = next.sprint.distanceM;
      setDisplayDistanceM(previous => previous + 0.35 * (distance - previous));
      if (next.sprint.finishTimestampMs !== null) {
        finishedRef.current = true;
        setDisplayDistanceM(distance);
        const steps = raceStepTimestamps(liveStepCounter.current.timestampsMs, next.sprint.startedAtMs, next.sprint.finishTimestampMs).length;
        const motion = motionCapture.current.summarize(next.sprint.finishTimestampMs, next.sprint.targetMeters);
        finishCallbackRef.current(next.sprint.finishTimestampMs,
          duelGpsMetrics(next, steps, motion), duelReferenceReport(next, steps, motion),
          motionCapture.current.rhythmDiagnosticReader(next.sprint.finishTimestampMs, motion.motionGapCount));
      }
    };
    const handleError = (error: GeolocationPositionError) => {
      if (!active || !isLive() || (finishedRef.current && !abortBusyRef.current)) return;
      // Permission revocation ends this watch even in the background or
      // during an unconfirmed abort. Retire queued fixes before React cleans up.
      if (error.code === 1) {
        active = false;
        replay?.locationError(error.code);
        setGpsBlocked(true);
        return;
      }
      if (finishedRef.current || clockInvalidRef.current) return;
      if (pageHiddenRef.current || document.visibilityState !== 'visible') return;
      const errorAtMs = Date.now();
      if (measurementClockInvalid(errorAtMs, performance.now())) return;
      setGpsErrorNotice(duelGpsErrorNotice(error.code));
      // A reported GPS outage invalidates any unconfirmed crossing. The
      // next accepted observation must be newer than the validated boundary.
      measurementRef.current = resumeDuelGpsMeasurement(measurementRef.current, errorAtMs);
      replay?.locationError(error.code);
    };
    try {
      watchIdRef.current = navigator.geolocation.watchPosition(handle, handleError, {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 5000,
      });
    } catch {
      if (active && isLive() && !finishedRef.current) {
        setGpsErrorNotice('GPS konnte nicht gestartet werden.');
      }
    }
    return () => {
      active = false;
      if (watchIdRef.current !== null) {
        try { navigator.geolocation.clearWatch(watchIdRef.current); } catch {}
        watchIdRef.current = null;
      }
    };
  }, [gpsBlocked]);

  // Shared foreground peak detector. Set both sensor boundaries before GPS starts.
  React.useLayoutEffect(() => {
    if (gpsBlocked) return;
    let wasVisible = true;
    const isLive = measurementLifetime.current.capture();
    const handler = (event: DeviceMotionEvent) => {
      if (finishedRef.current) return;
      if (!isLive()) return;
      if (document.visibilityState !== 'visible') return;
      const monoNow = performance.now();
      if (measurementClockInvalid(Date.now(), monoNow)) return;
      if (pageHiddenRef.current) return;
      const sample = motionEventSample(event, motionEpoch, monoNow);
      if (!sample || !motionCapture.current.push(sample)) return;
      const updated = liveStepCounter.current.push(sample);
      if (updated !== null) setLiveStepCount(updated);
    };
    const foreground = raceForeground();
    const onVisibilityChange = () => {
      if (!isLive() || (finishedRef.current && !abortBusyRef.current)) return;
      const visible = foreground.visible();
      pageHiddenRef.current = !visible;
      if (visible === wasVisible) return;
      wasVisible = visible;
      const monoNow = performance.now();
      const wallNow = Date.now();
      if (measurementClockInvalid(wallNow, monoNow)) return;
      // GPS acquisition uses wall time; do not interpolate or confirm across
      // either edge of a suspension. Reuse the existing outage recovery.
      measurementRef.current = resumeDuelGpsMeasurement(measurementRef.current, wallNow);
      if (!visible) replay?.leaveForeground();
      // Use the fixed GO epoch, exactly as for IMU event timestamps.
      // Cut both edges of a background interval, even if it is brief.
      const boundary = motionEpoch + monoNow;
      liveStepCounter.current.resumeAfter(boundary);
      motionCapture.current.resumeAfter(boundary);
    };
    const unsubscribe = foreground.subscribe(onVisibilityChange);
    onVisibilityChange();
    window.addEventListener('devicemotion', handler, { passive: true });
    return () => {
      unsubscribe();
      window.removeEventListener('devicemotion', handler);
    };
  }, [gpsBlocked]);

  // GPS remains authoritative for measured distance. Live steps are diagnostics.
  const seconds = formatRaceSeconds(elapsedMs);
  const gpsNotice = duelGpsLiveNotice(measurementRef.current.sprint, Date.now(), gpsErrorNotice);
  const observed = measurementRef.current;
  useRaceCoach({ userId: runnerId, active: streetRace && !gpsBlocked && !abortBusy && !clockInvalidRef.current,
    remainingM: gpsNotice || observed.recoveryEpisodes || observed.sprint.observationGapCount
      ? null : Math.max(0, targetDistanceM - observed.sprint.distanceM), audioEnabled });
  const progress = Math.max(0, Math.min(100, displayDistanceM / targetDistanceM * 100));
  return (
    <div className="race-arcade-screen race-arcade-live" data-location-blocked={gpsBlocked || undefined}>
      <div className="race-arcade-light race-arcade-light-a" aria-hidden="true" />
      <div className="race-arcade-light race-arcade-light-b" aria-hidden="true" />
      <div className="race-arcade-shell">
        {gpsBlocked ? (
          <section className="duel-location-blocked" role="alert">
            <MapPinOff aria-hidden size={42}/>
            <strong>1V1 DUELL · {targetDistanceM} M</strong>
            <h1>Messung gestoppt</h1>
            <p>Der Standortzugriff wurde verweigert. Für diesen Lauf wird keine Zielzeit gesendet.</p>
            <p>Brich das Duell ab und erlaube den Standortzugriff vor dem nächsten Start.</p>
          </section>
        ) : <>
          <div className="race-arcade-topline"><span>RUNNIT // LIVE RACE</span><span>● LIVE</span></div>
          {!streetRace && <div className="race-arcade-headline">
            <h2>FULL SPEED!</h2>
            <div className="race-arcade-duel-tag">1V1 DUELL <b>· {targetDistanceM} M</b></div>
          </div>}
          <div className="race-arcade-live-panel">
            {streetRace ? <LiveSprint mode="1V1 DUELL" elapsedMs={elapsedMs} target={targetDistanceM}
              gps={observed.sprint} gpsWarning={!!gpsNotice} speedPeak={maxSpeed}
              steps={motionCapture.current.hasSamples ? liveStepCount : null} /> : <>
              <p className="race-arcade-eyebrow">LIVE TIMER</p>
              <p className="race-arcade-live-big">{seconds}<span style={{ fontSize: '.38em', color: '#d0ff25' }}>s</span></p>
              <p className="race-arcade-live-distance">{displayDistanceM.toFixed(1)} / {targetDistanceM} M</p>
              <div className="race-arcade-live-meter" role="progressbar" aria-label="Gelaufene Distanz"
                aria-valuemin={0} aria-valuemax={targetDistanceM}
                aria-valuenow={Math.min(targetDistanceM, Math.round(displayDistanceM))}>
                <span style={{ width: `${progress}%` }} />
              </div>
              <div className="race-arcade-mini-stat">
                <span>LIVE STEPS · EXPERIMENTELL</span><strong>{liveStepCount}</strong>
              </div>
              <div className="race-arcade-mini-stat">
                <span>GPS MAX SPEED</span><strong>{(maxSpeed ?? 0).toFixed(1)} m/s</strong>
              </div>
            </>}
            <p className="race-arcade-wake">{streetRace && !observed.usedPrestartFix
              ? <>Kein GPS-Punkt am Start · Messung unsicher{gpsNotice ? ' · ' + gpsNotice : ''}</>
              : <>GPS-Bewertung experimentell · nicht verifiziert{gpsNotice ? ' · ' + gpsNotice : ''}</>}</p>
          </div>
          {wakeStatus !== 'idle' && <p className="race-arcade-wake">{screenWakeLockMessage(wakeStatus)}</p>}
        </>}
        {confirmAbort ? (
          <div className="race-arcade-confirm" role="alertdialog" aria-label="Rennen abbrechen">
            <p>RENNEN WIRKLICH ABBRECHEN? Beide Spieler werden zurück zur Karte geschickt. Der Lauf zählt nicht.</p>
            <div className="race-arcade-confirm-actions">
              <button type="button" disabled={abortBusy} onClick={() => setConfirmAbort(false)}>
                {gpsBlocked ? 'ZURÜCK' : street ? 'WEITERLAUFEN' : 'NEIN, WEITER RENNEN'}
              </button>
              <button type="button" disabled={abortBusy} onClick={() => { void doAbort(); }}>
                {abortBusy ? 'WIRD ABGEBROCHEN…' : street ? 'FÜR BEIDE ABBRECHEN' : 'JA, FÜR BEIDE ABBRECHEN'}
              </button>
            </div>
            {abortError && <p role="alert" className="race-arcade-error">{abortError}</p>}
          </div>
        ) : (
          <button type="button" className="race-arcade-danger-link" onClick={() => setConfirmAbort(true)}>
            RENNEN ABBRECHEN
          </button>
        )}
      </div>
    </div>
  );
}

// Haversine distance in meters
function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000; // meters
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

