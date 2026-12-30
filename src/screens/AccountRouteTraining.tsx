import { locationPermission } from '../lib/locationPermission';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Flag, Ghost, Play, RotateCcw, Satellite } from 'lucide-react';
import { acquireRouteTrainingSlot, hasRouteDuel, RouteTrainingUnavailable, type RouteTrainingSlot } from '../db/routeTrainingSlot';
import { useRaceMusic } from '../hooks/useRaceMusic';
import { useScreenWakeLock } from '../hooks/useScreenWakeLock';
import { createGuidedRouteTraining, type GuidedRouteState } from '../lib/guidedRouteTraining';
import { mapStride, type MapStride } from '../lib/mapRunnerMotion';
import { createRouteRecorder, readRouteHistory, routeGhostTime } from '../lib/accountRouteHistory';
import { inspectActiveDuelId } from '../lib/activeDuelStorage';
import { playArcadeFinishSfx, unlockRaceAudio } from '../lib/arcadeRaceAudio';
import { inspectPendingFinish } from '../lib/pendingDuelFinish';
import { formatRaceClock, routeGhostGap } from '../lib/raceTimeDisplay';
import { withRequestDeadline } from '../lib/requestDeadline';
import type { DraftCourse } from '../lib/sessionCourses';
import { MAX_ACCURACY_M } from '../lib/sprintGps';
import { supabase } from '../lib/supabaseClient';
import { km, routeGhostComparison, routeLiveHint, routeMetres } from '../street/courseUnits';
import { atTime, cumulative } from '../street/geometry';
import Runner from '../street/motion/Runner';
import { readPref } from '../street/motion/settings';
import { useRaceCoach } from '../street/motion/useRaceCoach';
import { readPosition } from '../street/position';
import RouteTitle from '../street/RouteTitle';
import RouteTrace from '../street/RouteTrace';
import ResultCard from '../street/ui/ResultCard';
import { FinishHero } from '../street/ui/FinishBoard';
import { CoursePreview } from '../street/ui/RacePreview';
import RouteStartGuide from './RouteStartGuide';
import '../styles/accountRouteTraining.css';

type Props = {
  course: DraftCourse;
  visit: 'initial'|'hidden'|'returned';
  userId: string;
  sessionSignal: AbortSignal;
  beginAccountMutation: () => () => void;
  verifyAccess?: (signal: AbortSignal) => Promise<boolean>;
  reviewOnReturn?: (signal: AbortSignal) => Promise<boolean>;
};

const clock = () => ({wallMs:Date.now(), monoMs:performance.now(), visible:document.visibilityState==='visible'});
const gpsOptions = {enableHighAccuracy:true, maximumAge:0, timeout:15000};
const sessionError = 'Anmeldung nicht bestätigt. Bitte melde dich erneut an.';
const identityUnavailable = 'Konto konnte nicht geprüft werden. Prüfe deine Verbindung und versuche es erneut.';
const slotError = 'Trainingsplatz nicht mehr bestätigt. Bitte prüfe die Verbindung und starte erneut.';
const serverUnavailable = 'GPS-Training ist auf diesem Server noch nicht verfügbar.';
const storageError = 'Lokale Renndaten nicht lesbar. Prüfe den Speicherzugriff und versuche es erneut.';
const clockError = 'Zielzeit lokal gesichert. Prüfe die automatische Uhrzeit am Gerät und öffne die Karte.';
const duelError = 'Prüfe zuerst dein Duell und den letzten Zieleinlauf auf der Karte.';

export default function AccountRouteTraining({course, visit, userId, sessionSignal, beginAccountMutation, verifyAccess, reviewOnReturn}: Props) {
  const storageLabel = useId();
  const optional = useId();
  const ghostTime = useId();
  const [remember, setRemember] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const [challenge, setChallenge] = useState(false);
  // Fix the opponent until reset, including when this finish beats that time.
  const [best, setBest] = useState(() => readRouteHistory(sessionSignal,course).best);
  const [confirmed, agree] = useState(false);
  const [checking, check] = useState(false);
  const [failure, warn] = useState('');
  // Keep the start fact when reset discards the live GPS state. Admission
  // and a location watch alone do not mean the runner has reached A.
  const [started, setStarted] = useState(false);
  const previewOnly = failure === serverUnavailable;
  const [state, display] = useState<GuidedRouteState>();
  const [stride, setStride] = useState<MapStride>();
  const gate = useRef<(action:'enter'|'back'|'launch')=>void>();
  const current = useRef<AbortController>();
  const phase = checking ? 'checking' : failure ? 'error' : state?.phase ?? 'idle';
  const running = phase === 'running';
  const done = phase === 'finished';
  const busy = checking || running || phase === 'waiting';
  const gps = state?.accuracyM != null;
  const progressReady = gps && !state.turnPending;
  const distance = state?.distanceM ?? 0;
  const metres = routeMetres(course.meters, distance);
  const remaining = Math.max(0, course.meters-distance);
  const routeDistances = useMemo(()=>cumulative(course.points), [course.points]);
  const opponent = challenge ? best : undefined;
  const ghostM = opponent && running && progressReady && state.elapsedMs < opponent.ms
    ? atTime(opponent.points,state.elapsedMs) : undefined;
  // A visual comparison on a planned path, using the last accepted fix
  // only. Match the V172 HUD and coach threshold for two uncertain fixes.
  const comparison = routeGhostComparison(distance,ghostM,2 * MAX_ACCURACY_M);
  const wake = useScreenWakeLock(busy);
  useRaceMusic(busy ? 'running' : 'menu');
  useRaceCoach({userId, route:true, active:running, ghostGapM:comparison.gapM, finished:done, audioEnabled:progressReady,
    routePoints:course.points, routeDistances, progressM:distance, remainingM:running && progressReady ? remaining : null});

  const back = '/routes?id='+encodeURIComponent(course.id);
  const visible = visit !== 'hidden' && !sessionSignal.aborted;
  // The initial request or lazy component itself can span an app switch.
  const [review, setReview] = useState<'ready'|'pending'|'missing'|'failed'>(
    reviewOnReturn && visit!=='initial' ? 'pending' : 'ready');
  useLayoutEffect(() => {
    if (sessionSignal.aborted) return;
    if (!visible) {
      // Retire GPS and the exact slot synchronously, including a pending
      // admission. A finished attempt has no controller, keep its result.
      if (current.current) reset('Training im Hintergrund unterbrochen.');
      else agree(false);
      if (reviewOnReturn) setReview('pending');
      return;
    }
    if (!reviewOnReturn || review !== 'pending') return;
    const request = new AbortController();
    const retire = () => request.abort();
    sessionSignal.addEventListener('abort', retire);
    void reviewOnReturn(request.signal).then(available => {
      if (!request.signal.aborted) setReview(available ? 'ready' : 'missing');
    }, () => {
      if (!request.signal.aborted) setReview('failed');
    });
    return () => {
      sessionSignal.removeEventListener('abort', retire);
      retire();
    };
  }, [visible, review, reviewOnReturn, sessionSignal]);
  useLayoutEffect(() => {
    const retire = () => current.current?.abort();
    sessionSignal.addEventListener('abort', retire);
    return () => {
      sessionSignal.removeEventListener('abort', retire);
      retire();
    };
  }, [course.id, userId, sessionSignal]);

  function reset(message='', challengeMs?:number) {
    current.current?.abort();
    setStride(undefined);
    check(false);
    display(undefined);
    warn(message);
    agree(false);
    setRemember(false);
    setRecorded(false);
    const nextBest=readRouteHistory(sessionSignal,course).best;
    setChallenge(challengeMs!==undefined && nextBest?.ms===challengeMs);
    setBest(nextBest);
  }

  async function start() {
    if (!visible || review !== 'ready' || !confirmed || current.current || sessionSignal.aborted || document.visibilityState !== 'visible') return;
    setStarted(false);
    if (!window.isSecureContext || !navigator.geolocation) return reset('Standortzugriff nicht verfügbar.');
    const initialHint = inspectActiveDuelId(userId);
    if (initialHint === undefined) return reset(storageError);
    const attempt = current.current = new AbortController();
    const {signal} = attempt;
    check(true);
    warn('');
    let record: ReturnType<typeof createRouteRecorder> | undefined;
    let training: ReturnType<typeof createGuidedRouteTraining> | undefined;
    let slot: RouteTrainingSlot | undefined;
    let watch: number | undefined;
    let timer: number | undefined;
    let assertCurrent: () => void;
    let interruptedAt: number | undefined;
    let pendingRead: symbol | undefined;
    const background = () => {
      if (!signal.aborted) reset('Training im Hintergrund unterbrochen.');
    };
    const clearWatch = (id:number) => {
      try { navigator.geolocation.clearWatch(id); } catch { /* Retired callbacks are also gated below. */ }
    };
    signal.addEventListener('abort', () => {
      current.current = undefined;
      gate.current = undefined;
      training?.stop();
      window.clearInterval(timer);
      window.removeEventListener('storage', valid);
      if (watch !== undefined) clearWatch(watch);
    }, {once:true});
    window.addEventListener('storage', valid);

    function valid() {
      if (signal.aborted || sessionSignal.aborted || current.current !== attempt) return false;
      if (document.visibilityState !== 'visible') { background(); return false; }
      try { assertCurrent(); } catch { reset(sessionError); return false; }
      const hint = inspectActiveDuelId(userId);
      const finish = inspectPendingFinish(userId);
      if (hint === undefined || finish === 'unavailable') { reset(storageError); return false; }
      if (finish !== 'free' || hint !== initialHint) {
        reset(finish === 'clock' ? clockError : duelError);
        return false;
      }
      return !slot || slot.valid();
    }
    async function identity() {
      const result = await withRequestDeadline(()=>supabase.auth.getUser(), 15000, signal).catch(()=>null);
      if (!valid()) return false;
      if (!result || (result.error && (result.error.status === 0 || (result.error.status ?? 0) >= 500))) {
        reset(identityUnavailable);
        return false;
      }
      if (result.error || result.data?.user?.id !== userId) { reset(sessionError); return false; }
      return true;
    }
    function update(next:GuidedRouteState) {
      if (signal.aborted) return;
      if (next.phase === 'stopped') return reset(next.notice);
      if (next.phase === 'running') setStarted(true);
      if (!next.sample) setStride(undefined);
      display(interruptedAt !== undefined && next.phase === 'waiting'
        ? {...next, accuracyM:null, fixAgeMs:null, approach:undefined, notice:'GPS kurzzeitig nicht verfügbar. Warte auf neuen Standort bei A …'}
        : next);
      if (next.phase === 'finished') {
        attempt.abort();
        if (readPref(userId,'audio') === 'on') playArcadeFinishSfx();
      }
    }
    const receive = (position:GeolocationPosition) => {
      if (!valid() || !training) return;
      if (interruptedAt !== undefined &&
          !(position.timestamp > interruptedAt && position.timestamp <= Date.now())) return;
      interruptedAt = undefined;
      const {longitude, latitude, accuracy} = position.coords;
      const previous = training.snapshot().sample;
      const next = training.fix({longitude,latitude,accuracyM:accuracy,timestampMs:position.timestamp}, clock());
      if (next.sample && next.sample.timestampMs !== previous?.timestampMs) {
        const asFix=(fix:NonNullable<GuidedRouteState['sample']>)=>({
          lat:fix.latitude,lng:fix.longitude,sampledAtMs:fix.timestampMs,accuracyMeters:fix.accuracyM
        });
        setStride(mapStride(previous?[asFix(next.sample),asFix(previous)]:[asFix(next.sample)],position.coords,Date.now()));
      }
      if (next.phase !== 'waiting' && record?.(next)) setRecorded(true);
      update(next);
    };
    const failed = (error?:GeolocationPositionError) => {
      if (!valid() || !training) return;
      if (error?.code === 1) {
        const stopped = training.stop('permission');
        const hint = 'Erlaube GPS in den '+locationPermission().settings+' oder nutze die Rennvorschau.';
        return update({...stopped, notice:stopped.notice+' '+hint});
      }
      // Discard one-shots and samples taken before an outage. A provider
      // switch may recover before the start, never resume a broken run.
      if (training.snapshot().phase === 'running') return update(training.stop('gps'));
      // The old provider can keep a one-shot open for another 15 seconds.
      // Let the next scheduled read replace it without restarting the watch.
      pendingRead = undefined;
      interruptedAt = Date.now();
      update(training.interrupt(clock()));
    };

    let issue = sessionError;
    async function admitted(){
      issue = 'Streckenfreigabe nicht bestätigt. Öffne die Strecke erneut.';
      const available = await verifyAccess!(signal);
      if (!valid()) return false;
      if (!available) reset(issue);
      return available;
    }
    try {
      assertCurrent = beginAccountMutation();
      if (!valid() || !await identity()) return;
      if (verifyAccess && !await admitted()) return;
      issue = 'Duellprüfung fehlgeschlagen. Prüfe deine Verbindung.';
      const active = await hasRouteDuel(supabase,userId,sessionSignal,signal);
      if (!valid()) return;
      if (active) return reset(duelError);
      if (initialHint) {
        const hinted = await hasRouteDuel(supabase,userId,sessionSignal,signal,initialHint);
        if (!valid()) return;
        if (hinted) return reset(duelError);
      }
      issue = sessionError;
      if (!await identity() || !valid()) return;

      // A lookup cannot exclude a duel opened concurrently on a second device.
      // Acquire the session-bound slot before requesting any location data.
      issue = 'Trainingsplatz nicht verfügbar. Prüfe deine Verbindung und aktive Läufe auf anderen Geräten.';
      slot = await acquireRouteTrainingSlot(supabase, userId, sessionSignal, signal, () => {
        if (!signal.aborted && current.current === attempt) reset(slotError);
      });
      if (!valid()) return;

      // Access can change while the server is reserving this slot. A failed
      // second check retires the exact attempt and releases its reservation.
      if (verifyAccess && !await admitted()) return;
      issue = 'Training konnte nicht gestartet werden. Prüfe Strecke und Standortzugriff.';
      training = createGuidedRouteTraining(course.points,{...clock(),confirmed:true,sessionSignal});
      gate.current = action => {
        if (!valid() || !training || training.snapshot().phase !== 'waiting') return;
        update(training[action](clock()));
      };
      if (remember) record = createRouteRecorder(sessionSignal,course,signal);
      check(false);
      update(training.snapshot());
      watch = navigator.geolocation.watchPosition(receive, failed, gpsOptions);
      // A synchronous error callback can retire the attempt before assignment.
      if (signal.aborted) { clearWatch(watch); return; }
      let nextRead = performance.now()+2000;
      timer = window.setInterval(() => {
        if (!valid() || !training) return;
        const now = clock();
        const step = training.tick(now);
        update(step);
        if (step.phase !== 'waiting' || pendingRead || now.monoMs < nextRead) return;
        // Stationary devices may deliver the initial watch sample only once.
        const request = pendingRead = Symbol();
        nextRead = now.monoMs+2000;
        // A superseded callback must not unlock its replacement.
        const complete = () => {
          if (signal.aborted || pendingRead !== request) return false;
          pendingRead = undefined;
          return training?.snapshot().phase === 'waiting';
        };
        readPosition(position => { if (complete()) receive(position); },
          error => {
            // A denial applies to the whole attempt, even if the watch
            // started the run first. failed() rejects retired attempts.
            if (error?.code === 1 || complete()) failed(error);
          }, gpsOptions, signal, failed);
      }, 500);
    } catch (error) {
      if (error instanceof RouteTrainingUnavailable) {
        if (valid()) reset(serverUnavailable);
      } else if (!signal.aborted) reset(issue);
    }
  }

  if (!visible) return null;
  if (review !== 'ready') return <section className="st-stack st-box aero-glass" aria-label="Streckenprüfung">
    <p role="status">{review === 'pending' ? (course.id.startsWith('shared-') ? 'Freigabe wird geprüft …' : 'Private Strecke wird geprüft …') :
      review === 'missing' ? 'Diese Streckenversion ist nicht mehr verfügbar.' : 'Strecke konnte nicht geprüft werden.'}</p>
    {review === 'failed' && <button className="aero-cta" type="button" onClick={()=>setReview('pending')}>Erneut prüfen</button>}
    <Link className="aero-button" to="/routes" replace>Meine Strecken</Link>
  </section>;
  // Use the V172 finish artwork without implying a verified race, rank or win.
  // The result is the observed finish fix, never an extrapolated crossing time.
  const margin=done ? routeGhostGap(state?.elapsedMs,opponent?.ms) : null;
  const nextGhost=done ? routeGhostTime(sessionSignal, course) : undefined;
  if (done && state?.elapsedMs != null) return <section className="st-stack rt-run account-training" data-phase="finished">
    <header className="rt-venue">
      <Flag size={22} aria-hidden/>
      <RouteTitle name={course.name} kicker="STREET ROUTES"/>
    </header>
    <div className="st-result">
      <FinishHero mode="Training" distance={course.meters} label="Ohne Wertung"
        time={formatRaceClock(state.elapsedMs)} heading="Im Ziel" win={false} compared={false}
        focus={margin ? margin+'\nGPS-Schätzung' : 'GPS-Schätzung'}/>
    </div>
    <div className="st-box aero-glass rt-finish-summary">
      <div className="rt-finish-course">
        <RouteTrace path={course.points} progress={state.distanceM} preview/>
        <dl>
          <div><dt><Flag size={16} aria-hidden/>Distanz</dt><dd>{km(state.distanceM)}</dd></div>
          {state.accuracyM != null && <div><dt><Satellite size={16} aria-hidden/>Letzter Fix</dt><dd>± {Math.ceil(state.accuracyM)} m</dd></div>}
          {opponent && <div className="rt-comparison"><dt><Ghost size={16} aria-hidden/>Ghost</dt><dd>{formatRaceClock(opponent.ms)}</dd></div>}
        </dl>
      </div>
      <p role="status">Zeit bis zum letzten Messpunkt. {recorded
        ? <span>Training gemerkt · EXPLORER für diese Sitzung.</span>
        : remember?'Die Spur war nicht durchgehend prüfbar. Keine Zeit gemerkt.':'Die Trainingszeit wird nicht gespeichert.'}</p>
      {nextGhost===undefined ? <Link className="aero-cta" to={back} replace>Zur Strecke</Link> :
        <div className="rt-finish-choice">
          <Link className="aero-button" to={back} replace>Zur Strecke</Link>
          <button type="button" className="aero-cta rt-challenge" onClick={()=>{
            if (!sessionSignal.aborted && document.visibilityState==='visible') reset('',nextGhost);
          }}>
            <span>Ghost fordern</span>
            <strong>{formatRaceClock(nextGhost)}</strong>
          </button>
        </div>}
      <div className="rt-finish-actions">
        <button type="button" className="aero-button" onClick={()=>reset()}><RotateCcw size={18} aria-hidden/>{nextGhost===undefined?'Noch einmal':'Ohne Ghost'}</button>
        <ResultCard route training event="Street Routes · GPS" time={formatRaceClock(state.elapsedMs)} art="finish"/>
      </div>
    </div>
  </section>;

  return <section className="st-stack rt-run account-training" data-phase={phase} data-stage={state?.stage} data-best={!!best||undefined}>
    <header className="rt-venue">
      {!busy && !done && <Link className="aero-glass rt-back" aria-label="Zur Strecke" to={back} replace><ArrowLeft size={21}/></Link>}
      <span className="rt-self"><Runner userId={userId} portrait/></span>
      <RouteTitle name={course.name} kicker={'STREET ROUTES · '+(running ? metres.total : km(course.meters))}/>
    </header>
    {phase==='waiting' && state ? <RouteStartGuide state={state} points={course.points} userId={userId} session={sessionSignal}
      stride={stride} onEnter={()=>gate.current?.('enter')}/> :
    !running && !done && <div className="rt-pregame aero-glass">
      {failure ? <div className="rt-gps">
        <b><Satellite size={18} aria-hidden/>{previewOnly?'Nur Vorschau':started?'Lauf gestoppt':'Nicht gestartet'}</b>
        <p role="status">{failure}</p>
      </div> : <div className="rt-brief-title"><small>START BEI A</small><strong>{km(course.meters)}</strong></div>}
      <RouteTrace path={course.points} progress={0} preview/>
      {!busy && <CoursePreview path={course.points} distance={course.meters} userId={userId}/>}
    </div>}
    <div className="st-box aero-glass">
      {running ? <>
        <div className="rt-telemetry">
          <small className="rt-live-label">LIVE · TRAINING</small>
          <span data-ready={gps}><Satellite size={16} aria-hidden/>{gps?'GPS ± '+Math.ceil(state.accuracyM)+' m':'GPS wartet'}</span>
        </div>
        <b className="rt-clock" role="timer" data-long={state.elapsedMs>=5_999_995||undefined}>{formatRaceClock(state.elapsedMs)}</b>
        <div className="rt-live-trace" data-stale={!progressReady||undefined}>
          <RouteTrace path={course.points} progress={distance} ghost={comparison.ghostM}/>
          <div className="rt-live-progress">
            <span><small>Distanz</small>{metres.done}</span>
            <progress value={distance} max={course.meters} aria-label="Streckenfortschritt"/>
            <span><small>Noch</small>{metres.left}</span>
          </div>
        </div>
        {progressReady && opponent && <strong className="rt-gap rt-ghost">
          <span>Ghost</span> {comparison.label}
        </strong>}
        <small className="rt-screen" role="status">{routeLiveHint(gps,state.turnPending,wake==='held')}</small>
      </> : phase==='waiting' && state?.stage!=='map' ? <div className="rt-start-lobby">
        <div className="rt-lobby-heading"><Flag aria-hidden size={23}/><h2>Startlobby</h2>
          <strong>{km(course.meters)}</strong></div>
        <p>{opponent?'Ghost · '+formatRaceClock(opponent.ms):'Solo-Training'} · Ohne Wertung</p>
        <button type="button" className="aero-cta" disabled={state?.stage!=='lobby'||!state.near}
          onClick={()=>gate.current?.('launch')}><Play size={19} fill="currentColor" aria-hidden/>
          {state?.stage==='arming'?'Warte auf GPS …':'Lauf starten'}</button>
        <button type="button" className="aero-button" onClick={()=>gate.current?.('back')}>Zurück zur Karte</button>
      </div> : busy ? <>
        <div className={'rt-gps '+(gps?'ready':'')}>
          <b><Satellite size={18} aria-hidden/>{checking?'Startprüfung':gps?'GPS ± '+Math.ceil(state.accuracyM)+' m':'GPS · Suche …'}
            {state?.fixAgeMs != null && <small>{(state.fixAgeMs/1000).toFixed(1)+' s alt'}</small>}
          </b>
          {checking ? <p role="status">Prüfe Konto und laufende Duelle …</p>
            : !state?.near && !state?.approach && <p role="status">{state?.notice}</p>}
        </div>
      </> : previewOnly ? <>
        <h2 className="rt-format"><Play size={22}/>Strecke erkunden</h2>
        <p>Die Vorschau zeigt den Weg von A nach B. Sie ruft keinen Standort ab und speichert keine Laufzeit.</p>
        <Link className="aero-cta" to={back} replace>Strecke ansehen</Link>
      </> : <>
        {failure===duelError || failure===clockError ? <Link className="aero-button" to="/map">Zur Duellkarte</Link> :
          <h2 className="rt-format"><Play size={22}/>{opponent?'Ghost-Training':'Solo-Training'}</h2>}
        <p>Dein Konto wird für das Training reserviert. Keine Rangwertung.</p>
        {best && <label className="rt-verify rt-opponent">
          <input type="checkbox" checked={challenge} onChange={e=>setChallenge(e.target.checked)}
            aria-label="Gegen meinen Ghost laufen" aria-describedby={ghostTime}/>
          <Ghost size={17} aria-hidden/> <span>Gegen meinen Ghost</span>
          <strong id={ghostTime}>{formatRaceClock(best.ms)}</strong>
        </label>}
        <label className="rt-verify rt-choice">
          <input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}
            aria-labelledby={storageLabel} aria-describedby={optional}/>
          <span id={storageLabel}>Training für diese Sitzung merken</span>
          <small id={optional}>Optional</small>
        </label>
        {remember && <p>Bis zum App-Neustart oder Abmelden bleiben fünf Zeiten und dein bester Ghost im Speicher. Im Ziel erhältst du einmal 50 XP für diese Sitzung. Keine GPS-Positionen.</p>}
        <label className="rt-verify rt-choice"><input type="checkbox" required checked={confirmed} onChange={event=>{
          agree(event.target.checked);
          if (event.target.checked && readPref(userId,'audio')==='on') void unlockRaceAudio();
        }}/>
          <span>Strecke und Auslauf vor Ort geprüft</span>
          <small aria-hidden="true">Pflicht</small>
        </label>
        <button type="button" className="aero-cta" disabled={!confirmed} onClick={start}><Flag size={19}/>Start A finden</button>
      </>}
      {busy && <button type="button" className="aero-button rt-stop" onClick={()=>reset('Training abgebrochen.')}>Abbrechen</button>}
    </div>
  </section>;
}
