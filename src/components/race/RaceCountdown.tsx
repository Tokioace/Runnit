import { Volume2, VolumeX } from 'lucide-react';
import RaceCrest from '../../street/ui/RaceCrest';
import { SoloReference } from '../../street/ui/LiveSprint';
import { trainingTime } from '../../lib/raceTimeDisplay';
import Runner from '../../street/motion/Runner';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createMeasurementLifetime } from '../../lib/measurementLifetime';
import { observeEffectsVolume, raceSoundAllowed, scheduleArcadeStartSfx, sharedRaceAudioContext, unlockRaceAudio } from '../../lib/arcadeRaceAudio';
import { createCountdownAudioSession } from '../../lib/countdownAudioSession';
import { screenWakeLockMessage, type ScreenWakeLockStatus } from '../../lib/screenWakeLock';

export const ARCADE_COUNTDOWN_COLORS = [
  '#4cf5ff', '#b9ff2d', '#ffe937', '#ff9f25', '#ff4585',
  '#ff45e2', '#bb88ff', '#467eff', '#22ead3', '#f6fcff',
] as const;
export const ARCADE_COUNTDOWN_SECONDS = 10;

function countdownSecond(startsAt: number, now: number): number {
  if (!Number.isFinite(startsAt) || !Number.isFinite(now)) return 0;
  return Math.max(0, Math.min(ARCADE_COUNTDOWN_SECONDS, Math.ceil((startsAt - now) / 1000)));
}

type Props = { gpsUncertain?:boolean; gpsSignal?: React.ReactNode; startsAt: number; monotonicDeadline?: number; usesDeviceClock?: boolean; targetDistanceM: number; soundEnabled: boolean;
  comparisonMs?: number;
  rivalName?:string; ghostTimeMs?:number; runnerId?:string; sprintMode?: 'solo' | 'ghost'; mode?: 'duel' | 'ghost'; wakeStatus: ScreenWakeLockStatus | 'idle'; onDone: () => boolean | 'defer'; onAbort: () => Promise<void> };

export default function RaceCountdown({ rivalName, ghostTimeMs, comparisonMs, gpsUncertain, gpsSignal, startsAt, monotonicDeadline, usesDeviceClock, targetDistanceM, soundEnabled, wakeStatus, onDone, onAbort, runnerId, sprintMode, mode = 'duel' }: Props) {
  const [remaining, setRemaining] = useState(() => countdownSecond(monotonicDeadline ?? startsAt, monotonicDeadline === undefined ? Date.now() : performance.now()));
  const [checking, setChecking] = useState(false);
  const [confirmAbort, setConfirmAbort] = useState(false);
  const [aborting, setAborting] = useState(false);
  const [abortError, setAbortError] = useState<string | null>(null);
  const lifetime = useRef(createMeasurementLifetime());
  const abortPendingRef = useRef(false);
  const finishedRef = useRef(false);
  const handedOffStart = useRef<number | null>(null);
  useLayoutEffect(() => {
    lifetime.current.open();
    abortPendingRef.current = false;
    finishedRef.current = false;
    handedOffStart.current = null;
    setChecking(false);
    setConfirmAbort(false);
    setAborting(false);
    setAbortError(null);
    return () => lifetime.current.close();
  }, [startsAt]);
  const confirmExit = async () => {
    if (!lifetime.current.isActive() || abortPendingRef.current || finishedRef.current) return;
    const isLive = lifetime.current.capture();
    abortPendingRef.current = true;
    setAborting(true);
    setAbortError(null);
    try {
      await onAbort();
    } catch {
      if (!isLive() || finishedRef.current) return;
      abortPendingRef.current = false;
      setAbortError('Rennabbruch nicht bestätigt. Bitte erneut versuchen.');
      setAborting(false);
    }
  };
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    const isLive = lifetime.current.capture();
    const tick = () => {
      if (!isLive()) return;
      const next = countdownSecond(monotonicDeadline ?? startsAt, monotonicDeadline === undefined ? Date.now() : performance.now());
      setRemaining(value => value === next ? value : next);
      if (next === 0 && !finishedRef.current) {
        const decision = doneRef.current();
        if (decision === 'defer') {
          setChecking(true);
          return;
        }
        finishedRef.current = true;
        if (decision) handedOffStart.current = startsAt;
      }
    };
    tick();
    const timer = window.setInterval(tick, 35);
    const visibility = () => tick();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [startsAt, monotonicDeadline]);
  const audioSession = useRef<ReturnType<typeof createCountdownAudioSession> | null>(null);
  const street = import.meta.env.MODE === 'street';
  const soundAllowed = React.useSyncExternalStore(observeEffectsVolume, raceSoundAllowed, () => false);
  const muted = !soundEnabled || (street && !soundAllowed);
  const refreshAudio = useRef<VoidFunction | null>(null);
  const [armed, setArmed] = useState(false);
  const [visualOnly, setVisualOnly] = useState(false);
  useEffect(() => {
    setVisualOnly(false);
    if (muted) { setArmed(false); return; }
    const session = createCountdownAudioSession(retry => scheduleArcadeStartSfx(startsAt, monotonicDeadline, retry), unlockRaceAudio);
    audioSession.current = session;
    session.start();
    // Safari can resolve the READY tap's resume() after the first commit.
    // Retry only on an actual transition, against the original GO clock.
    let watched: AudioContext | null = null;
    const refresh = () => {
      if (audioSession.current !== session) return;
      if (!watched || watched.state === 'closed') {
        watched?.removeEventListener('statechange', refresh);
        watched = session.isArmed() ? sharedRaceAudioContext() : null;
        watched?.addEventListener('statechange', refresh);
      }
      const beforeGo = monotonicDeadline === undefined
        ? Date.now() < startsAt : performance.now() < monotonicDeadline;
      if (beforeGo && !document.hidden && watched?.state === 'running') session.start();
      setArmed(beforeGo && session.isArmed() && watched?.state === 'running');
    };
    if (street) {
      refreshAudio.current = refresh;
      watched = sharedRaceAudioContext();
      watched?.addEventListener('statechange', refresh);
      document.addEventListener('visibilitychange', refresh);
      refresh();
    }
    return () => {
      watched?.removeEventListener('statechange', refresh);
      refreshAudio.current = null;
      document.removeEventListener('visibilitychange', refresh);
      audioSession.current = null;
      session.close(handedOffStart.current === startsAt);
    };
  }, [startsAt, muted, monotonicDeadline, street]);
  useEffect(() => {
    // Reuse the visible second changes. A stalled output clock must not
    // suggest a reliable signal even if Web Audio still reports running.
    const session = audioSession.current;
    if (!street || !armed || !remaining || !session?.isArmed()) return;
    session.checkClock(remaining > 3);
    if (!session.isArmed()) { setArmed(false); setVisualOnly(true); }
  }, [remaining, street, armed]);
  const paired = Boolean(runnerId && (rivalName || ghostTimeMs));
  const warnClock = !checking && mode === 'duel' && usesDeviceClock;
  const color = ARCADE_COUNTDOWN_COLORS[ARCADE_COUNTDOWN_SECONDS - Math.max(1, remaining)];
  const progress = Math.max(0, Math.min(100, ((monotonicDeadline ?? startsAt) - (monotonicDeadline === undefined ? Date.now() : performance.now())) / (ARCADE_COUNTDOWN_SECONDS * 1000) * 100));
  return (
    <div className="race-arcade-screen race-arcade-countdown">
      <div className="race-arcade-light race-arcade-light-a" aria-hidden="true" />
      <div className="race-arcade-light race-arcade-light-b" aria-hidden="true" />
      <div className="race-arcade-shell" data-paired={paired || undefined}>
        <div className="race-arcade-topline"><span>RUNNIT // RACE CONTROL</span><span>{sprintMode === 'ghost' ? 'GHOST LIVE' : mode === 'ghost' ? 'SOLO LIVE' : '1V1 LIVE'}</span></div>
        <div className="race-arcade-headline">
          <h2>{runnerId?'AUF DIE PLÄTZE':'START YOUR ENGINES'}</h2>
          <div className="race-arcade-duel-tag">{sprintMode === 'solo' ? 'SOLO' : mode === 'ghost' ? 'GHOST RUN' : '1V1 DUELL'} <b>· {targetDistanceM} M</b>{gpsSignal}</div>
        </div>
        {mode === 'ghost' && sprintMode === 'solo' && !paired && <SoloReference ms={comparisonMs}/>}
        <div className="race-arcade-count-center">
          <p className="race-arcade-caption text-center" role="status" data-caution={!checking && (gpsUncertain || warnClock) || undefined}>
            {warnClock && <span data-device-clock>Gerätezeit · Start kann abweichen</span>}
            {warnClock && gpsUncertain && <br/>}
            {checking ? 'SITZUNG PRÜFEN' : gpsUncertain ? 'GPS am Start unsicher' : !warnClock && 'RENNEN STARTET IN'}
          </p>
          <div className="race-arcade-time-ring" role="status"
            aria-label={checking ? 'Rennstart wird geprüft' : remaining ? `Rennstart in ${remaining} ${remaining === 1 ? 'Sekunde' : 'Sekunden'}` : 'Los!'}
            style={{ '--count-glow': color } as React.CSSProperties}>
            {runnerId&&!paired&&<Runner userId={runnerId} className="st-clock-runner" portrait renderMissing={false}/>}
            <div className="race-arcade-number" key={remaining} style={{ color }}>{checking ? '…' : remaining || 'GO!'}</div>
          </div>
          <div className="race-arcade-phase">{checking ? 'BITTE WARTEN' : remaining > 3 ? 'GET READY' : remaining > 1 ? 'READY' : remaining === 1 ? (import.meta.env.MODE === 'street' ? 'SET' : 'STEADY') : 'GO!'}</div>
          <div className="race-arcade-timer-track" aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>
        </div>
        {paired && <div className="st-start-pair">
          <Runner userId={runnerId} className="st-start-self" portrait renderMissing={false}/>
          <b>Du</b><i>VS</i>
          <div className="st-start-rival">
            <bdi dir={rivalName && /^Runner[a-zA-Z0-9]{5,}$/.test(rivalName) ? 'rtl' : 'auto'}>{rivalName || 'Dein Ghost'}</bdi>
            {ghostTimeMs && <strong>{trainingTime(ghostTimeMs)}</strong>}
          </div>
          {rivalName ? <RaceCrest name={rivalName}/> :
            <Runner userId={runnerId} className="st-start-ghost" portrait renderMissing={false}/>}
        </div>}
        <div className="race-arcade-count-footer">
          <div className="race-arcade-color-strip" aria-hidden="true">
            {ARCADE_COUNTDOWN_COLORS.map((tone, index) => (
              <span key={tone} className={remaining === ARCADE_COUNTDOWN_SECONDS - index ? 'active' : ''}
                style={{ color: tone }}>{ARCADE_COUNTDOWN_SECONDS - index}</span>
            ))}
          </div>
          <p className="race-arcade-sound-caption">◖)) &nbsp; 10 · 9 · … · 3 · 2 · 1 &nbsp; — &nbsp; GOOOO!</p>
          {wakeStatus !== 'idle' && <p className="race-arcade-wake">{screenWakeLockMessage(wakeStatus)}</p>}
          {street && checking ? <span className="st-start-audio" aria-hidden/> : street && (muted || visualOnly || armed) ? (
            <span className="st-start-audio" role="status" data-muted={muted || visualOnly || undefined}>
              {muted || visualOnly ? <VolumeX aria-hidden size={21}/> : <Volume2 aria-hidden size={21}/>}
              {muted ? 'Startton aus' : visualOnly ? 'Nur Bildsignal' : 'Startton bereit'}
            </span>
          ) : soundEnabled && <button type="button" className="race-arcade-link"
            onClick={() => {
              const session = audioSession.current;
              void audioSession.current?.activate().then(() => {
                if (session === audioSession.current) refreshAudio.current?.();
              });
            }}>
            {street ? 'Startton aktivieren' : 'TON AKTIVIEREN (iPHONE)'}
          </button>}
          {confirmAbort ? (
            <div className="race-arcade-confirm" role="alertdialog" aria-label="Countdown abbrechen">
              <p>{sprintMode === 'solo' ? 'SOLO ABBRECHEN?' : mode === 'ghost' ? 'GHOST RUN ABBRECHEN?' : 'RENNEN FÜR BEIDE SPIELER ABBRECHEN?'}</p>
              <div className="race-arcade-confirm-actions">
                <button type="button" disabled={aborting} onClick={() => setConfirmAbort(false)}>NEIN</button>
                <button type="button" disabled={aborting} onClick={() => { void confirmExit(); }}>
                  {aborting ? 'WIRD ABGEBROCHEN…' : 'JA, ABBRECHEN'}
                </button>
              </div>
              {abortError && <p className="race-arcade-error" role="alert">{abortError}</p>}
            </div>
          ) : (
            <button type="button" className="race-arcade-danger-link" onClick={() => setConfirmAbort(true)}>
              COUNTDOWN ABBRECHEN
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
