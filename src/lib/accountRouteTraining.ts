import { routeIssue } from '../street/footRoute.ts';
import { meters, routeTracker, validPoint, type Point } from '../street/geometry.ts';
import { duelClockDiscontinuous } from './duelClock.ts';
import { ghostFixOrder } from './ghostGpsReadiness.ts';
import { bearingToStart } from './routeStartGuide.ts';
import { isFreshLiveGpsFix, MAX_ACCURACY_M, MAX_LIVE_FIX_AGE_MS, type GpsSample } from './sprintGps.ts';

export type RouteTrainingClock = Readonly<{wallMs:number; monoMs:number; visible:boolean}>;
type Admission = RouteTrainingClock & {confirmed:true; sessionSignal:AbortSignal};
export type RouteTrainingState = Readonly<{
  phase:'waiting'|'running'|'finished'|'stopped';
  notice:string;
  distanceM:number;
  turnPending:boolean;
  returnLimitM?:number;
  elapsedMs:number|null;
  accuracyM:number|null;
  approach?:Readonly<{distanceM:number; bearingDeg:number; radiusM:number}>;
  fixAgeMs:number|null;
  eligibility:'not-eligible';
}>;
const stops = {
  cancelled:'Training abgebrochen.',
  permission:'Kein Zugriff auf den Standort.',
  background:'Training im Hintergrund unterbrochen.',
  session:'Sitzung beendet.',
  gps:'GPS-Signal verloren.',
};
const acquisitionLimitMs = 45_000;
// Cap sensor use by time, independently of the provider's sample rate.
// Twelve hours covers a full 50 km route at ordinary walking speed.
const trainingLimitMs = 12 * 60 * 60 * 1000;

/**
 * One explicitly admitted, unranked practice attempt. The caller owns account
 * and duel admission, GPS permissions, watch cleanup and page lifecycle.
 * Feed tick even without fixes and stop immediately on pagehide. This core
 * reads no clock or sensor itself and never returns coordinates or a trace.
 */
export function createAccountRouteTraining(points:Point[], start:Admission) {
  if (start?.confirmed !== true || start.sessionSignal?.aborted !== false || start.visible !== true)
    throw Error('Training nicht freigegeben.');
  if (!Number.isFinite(start.wallMs) || !Number.isFinite(start.monoMs) || start.monoMs < 0)
    throw Error('Zeitbasis ungültig.');
  if (!Array.isArray(points) || routeIssue(points)) throw Error('Strecke ungültig.');
  const {sessionSignal, wallMs:openedWall, monoMs:openedMono} = start;
  const path = structuredClone(points);
  const origin = path[0];
  let track: ReturnType<typeof routeTracker> | undefined = routeTracker(path,'private-training');
  const empty = {distanceM:0, turnPending:false, elapsedMs:null, accuracyM:null, fixAgeMs:null, eligibility:'not-eligible'} as const;
  let state:RouteTrainingState = Object.freeze({...empty, phase:'waiting', notice:'GPS bei Start A suchen …'});
  let lastWall = openedWall;
  let lastMono = openedMono;
  let latest:number|null = null;
  let displayedAt:number|null = null;
  let firstTimestamp:number|null = null;
  let lastAcceptedAt = 0;
  let lastArrival = 0;
  let firstArrival = 0;
  let retired = false;

  function end(notice:string): RouteTrainingState {
    track = undefined;
    state = Object.freeze({...empty, phase:'stopped', notice});
    return state;
  }
  function snapshot() {
    if (sessionSignal.aborted && !retired) { retired = true; return end(stops.session); }
    return state;
  }
  function stop(reason:keyof typeof stops = 'cancelled') {
    return sessionSignal.aborted || !track ? snapshot() : end(stops[reason]);
  }
  function tick(clock:RouteTrainingClock):RouteTrainingState {
    if (sessionSignal.aborted || !track) return snapshot();
    if (clock?.visible !== true) return stop('background');
    const {wallMs, monoMs} = clock;
    if (wallMs < lastWall || monoMs < lastMono || duelClockDiscontinuous(openedWall-openedMono, wallMs, monoMs))
      return end('Zeitbasis unterbrochen.');
    lastWall = wallMs;
    lastMono = monoMs;
    if (state.phase === 'waiting' && monoMs-openedMono >= acquisitionLimitMs)
      return end('Innerhalb von 45 Sekunden kein zuverlässiger Start bei A.');
    if (state.phase === 'running' && monoMs-firstArrival >= trainingLimitMs)
      return end('Trainingslimit von 12 Stunden erreicht.');
    // Check delivery gaps even when the watchdog itself was delayed. Sensor
    // acquisition gaps are checked independently below, before rounding.
    if (state.phase === 'running' && monoMs-lastArrival > MAX_LIVE_FIX_AGE_MS) return stop('gps');
    if (displayedAt !== null) {
      const fixAgeMs = wallMs-displayedAt;
      state = Object.freeze({...state, fixAgeMs, ...(fixAgeMs > MAX_LIVE_FIX_AGE_MS
        ? {notice:'Position veraltet. Warte auf GPS …', accuracyM:null, approach:undefined} : {})});
    }
    return state;
  }

  function fix(sample:GpsSample, clock:RouteTrainingClock):RouteTrainingState {
    tick(clock);
    if (!track || !sample) return state;
    const order = ghostFixOrder(latest, sample, clock.wallMs);
    if (order.ignore) return state;
    latest = order.timestampMs;
    const {accuracyM, timestampMs} = sample;
    const point:Point = [sample.longitude, sample.latitude];
    const current = isFreshLiveGpsFix(sample, clock.wallMs) && timestampMs >= openedWall;
    const precise = Number.isFinite(accuracyM) && accuracyM > 0 && accuracyM <= MAX_ACCURACY_M;

    const fixAgeMs = current ? clock.wallMs-timestampMs : null;
    if (!current || !validPoint(point) || !precise) {
      displayedAt = current ? timestampMs : null;
      const notice = current && accuracyM > MAX_ACCURACY_M
        ? 'Benötigt ± '+MAX_ACCURACY_M+' m oder besser.' : 'Warte auf eine aktuelle GPS-Position.';
      state = Object.freeze({...state, notice, fixAgeMs, accuracyM:null, approach:undefined});
      return state;
    }
    if (firstTimestamp === null) {
      const away = meters(point, origin);
      const radiusM = accuracyM+3;
      if (away > radiusM) {
        displayedAt = timestampMs;
        const approach = Object.freeze({distanceM:Math.ceil(away), bearingDeg:bearingToStart(point,origin), radiusM});
        state = Object.freeze({...state, approach, notice:'Noch '+approach.distanceM+' m bis Start A.', accuracyM, fixAgeMs});
        return state;
      }
      firstTimestamp = timestampMs;
      firstArrival = clock.monoMs;
    } else if (timestampMs-lastAcceptedAt > MAX_LIVE_FIX_AGE_MS) {
      return stop('gps');
    }
    // Elapsed time belongs to accepted GPS observations, never to the timer
    // or callback. Do not extrapolate or claim a sub-fix finish precision.
    const ms = Math.round(timestampMs-firstTimestamp);
    if (state.elapsedMs !== null && ms <= state.elapsedMs) return state;
    if (Math.abs(clock.monoMs-firstArrival-(timestampMs-firstTimestamp)) > MAX_LIVE_FIX_AGE_MS)
      return end('Zeitbasis unterbrochen.');
    try {
      const progress = track({point, accuracy:accuracyM, ms});
      displayedAt = timestampMs;
      lastAcceptedAt = timestampMs;
      lastArrival = clock.monoMs;
      if (progress.finished) track = undefined;
      state = Object.freeze({...empty, phase:progress.finished?'finished':'running',
        notice:progress.finished?'Trainingsziel erreicht. Ohne Wertung.':'',
        elapsedMs:ms, distanceM:progress.m, turnPending:progress.turnPending,
        returnLimitM:progress.returnLimitM, accuracyM, fixAgeMs});
      return state;
    } catch (reason) {
      return end(reason instanceof Error ? reason.message : 'Streckenprüfung fehlgeschlagen.');
    }
  }

  return {fix, tick, stop, snapshot};
}
