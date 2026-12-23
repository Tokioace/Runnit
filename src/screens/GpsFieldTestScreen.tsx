import { type SprintDistance } from '../lib/sprintDistance.ts';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createMeasurementLifetime } from '../lib/measurementLifetime';
import { ghostFixOrder, inspectGhostGpsFix, ghostGpsFixNotice } from '../lib/ghostGpsReadiness';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronRight, MapPin, Satellite, ShieldCheck, Smartphone } from 'lucide-react';
import '../street/ui/aero.css';
import '../styles/gpsField.css';
import { isNativeAuthRuntime } from '../lib/authRedirect';
import { advanceLiveGpsSprint, createGpsSprint, isFreshLiveGpsFix, gpsGapDiagnostics, observedGpsAcceleration, peakSpeedPositionContext, type GpsSample, type GpsSprintState } from '../lib/sprintGps';
import {
  compareWithReferenceSeconds,
  createExperimentalRunReport,
  isFreshStartFix,
  primeGpsSprint,
  gpsFieldErrorReason,
  gpsFieldObservationMs,
  gpsFieldDurationReached,
  gpsFieldClockChanged,
  ownsGpsFieldReport,
  type GpsFieldStopReason,
} from '../lib/gpsField';

type Phase = 'idle' | 'acquiring' | 'ready' | 'running' | 'finished' | 'stopped' | 'error';
type TargetMeters = SprintDistance;
const GPS_OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 };

function formatSeconds(value: number | null): string {
  return value === null ? '—' : value.toFixed(2) + ' s';
}

export default function GpsFieldTestScreen() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [target, setTarget] = useState<TargetMeters>(50);
  const [status, setStatus] = useState('Noch keine Standortfreigabe angefragt.');
  const [latestAccuracy, setLatestAccuracy] = useState<number | null>(null);
  const [measurement, setMeasurement] = useState<GpsSprintState | null>(null);
  const [referenceText, setReferenceText] = useState('');
  const [tick, setTick] = useState(Date.now());
  const [skippedStale, setSkippedStale] = useState(0);

  const phaseRef = useRef<Phase>('idle');
  const stopReasonRef = useRef<GpsFieldStopReason | null>(null);
  const watchId = useRef<number | null>(null);
  const readyFixRef = useRef<GpsSample | null>(null);
  const latestPreparationFixMs = useRef<number | null>(null);
  const stateRef = useRef<GpsSprintState | null>(null);
  const monotonicStart = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const watchLifetime = useRef(createMeasurementLifetime());

  const setCurrentPhase = (next: Phase) => {
    phaseRef.current = next;
    if (mountedRef.current) setPhase(next);
  };

  const stopWatching = () => {
    // Retire queued success/error callbacks before releasing the native watch.
    watchLifetime.current.close();
    const id = watchId.current;
    watchId.current = null;
    latestPreparationFixMs.current = null;
    readyFixRef.current = null;
    if (id !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      try { navigator.geolocation.clearWatch(id); } catch { /* already retired */ }
    }
  };

  useLayoutEffect(() => {
    mountedRef.current = true;
    const pauseIfBackgrounded = () => {
      if (!document.hidden) return;
      stopWatching();
      if (phaseRef.current === 'running') {
        stopReasonRef.current = 'background';
        phaseRef.current = 'stopped';
        setPhase('stopped');
        setStatus('Lauf wegen Hintergrundwechsel abgebrochen. GPS wurde beendet.');
      } else if (phaseRef.current === 'acquiring' || phaseRef.current === 'ready') {
        phaseRef.current = 'idle';
        setPhase('idle');
        setStatus('GPS bei Hintergrundwechsel beendet. Bitte erneut vorbereiten.');
      }
    };
    const stopOnPageHide = () => {
      stopWatching();
      const previous = phaseRef.current;
      if (mountedRef.current && previous === 'running') {
        stopReasonRef.current = 'pagehide';
        phaseRef.current = 'stopped';
        setPhase('stopped');
        setStatus('Lauf beim Verlassen der Seite abgebrochen. GPS wurde beendet.');
      } else if (mountedRef.current && (previous === 'acquiring' || previous === 'ready')) {
        phaseRef.current = 'idle';
        setPhase('idle');
        setStatus('GPS beim Verlassen der Seite beendet. Bitte erneut vorbereiten.');
      }
      // Safari may restore this page from its back/forward cache. Preserve
      // the terminal phase and report rather than silently resetting the ref.
    };
    document.addEventListener('visibilitychange', pauseIfBackgrounded);
    window.addEventListener('pagehide', stopOnPageHide);
    return () => {
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', pauseIfBackgrounded);
      window.removeEventListener('pagehide', stopOnPageHide);
      stopOnPageHide();
    };
  }, []);

  const stopAtDurationLimit = (nowMs: number): boolean => {
    const current = stateRef.current;
    if (phaseRef.current !== 'running' || !current) return false;
    if (document.hidden) {
      stopReasonRef.current = 'background';
      setCurrentPhase('stopped');
      setStatus('Lauf wegen Hintergrundwechsel abgebrochen. GPS wurde beendet.');
      stopWatching();
      return true;
    }
    const monoNow = performance.now();
    const monoStart = monotonicStart.current;
    if (monoStart === null || gpsFieldClockChanged(current.startedAtMs, monoStart, nowMs, monoNow)) {
      stopReasonRef.current = 'clock-change';
      setCurrentPhase('stopped');
      setStatus('Systemuhr verändert. Testlauf ohne bestätigte Zielzeit beendet.');
      stopWatching();
      return true;
    }
    if (!gpsFieldDurationReached(monoStart, monoNow)) return false;
    stopReasonRef.current = 'duration-limit';
    setCurrentPhase('stopped');
    setStatus('Maximale Messdauer von fünf Minuten erreicht. Testlauf ohne bestätigten Zieleinlauf beendet.');
    stopWatching();
    return true;
  };

  useEffect(() => {
    if (phase !== 'running') return;
    const isWatchLive = watchLifetime.current.capture();
    const timer = window.setInterval(() => {
      if (!mountedRef.current || !isWatchLive() || phaseRef.current !== 'running') return;
      const now = Date.now();
      if (!stopAtDurationLimit(now)) setTick(now);
    }, 100);
    return () => window.clearInterval(timer);
  }, [phase]);

  const prepare = () => {
    if (!mountedRef.current || document.hidden ||
        (phaseRef.current !== 'idle' && phaseRef.current !== 'error')) return;
    if (!('geolocation' in navigator)) {
      setStatus('GPS-Ortung ist nicht verfügbar. Prüfe die Ortungsdienste.');
      setCurrentPhase('error');
      return;
    }
    stopWatching();
    stopReasonRef.current = null;
    readyFixRef.current = null;
    stateRef.current = null;
    monotonicStart.current = null;
    setMeasurement(null);
    setLatestAccuracy(null);
    setSkippedStale(0);
    setReferenceText('');
    setCurrentPhase('acquiring');
    setStatus('Warte auf einen aktuellen, genauen Standort-Fix ...');
    watchLifetime.current.open();
    const isWatchLive = watchLifetime.current.capture();

    try {
      watchId.current = navigator.geolocation.watchPosition((pos) => {
        if (!mountedRef.current || !isWatchLive()) return;
        const phaseNow = phaseRef.current;
        if (phaseNow !== 'acquiring' && phaseNow !== 'ready' && phaseNow !== 'running') return;

        // GeolocationPosition.timestamp is wall-clock Unix milliseconds.
        const sample: GpsSample = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyM: pos.coords.accuracy,
          timestampMs: pos.timestamp,
        };
        const now = Date.now();
        // The timer can be delayed by Safari; enforce the same limit before
        // accepting a late GPS fix or confirming a finish.
        if (phaseNow === 'running' && stopAtDurationLimit(now)) return;
        const preparing = phaseNow === 'acquiring' || phaseNow === 'ready';
        if (preparing) {
          const order = ghostFixOrder(latestPreparationFixMs.current, sample, now);
          if (order.ignore) return;
          latestPreparationFixMs.current = order.timestampMs;
        }
        if (!isFreshLiveGpsFix(sample, now)) {
          setSkippedStale((n) => n + 1);
          if (preparing) {
            readyFixRef.current = null;
            setCurrentPhase('acquiring');
            setLatestAccuracy(null);
          }
          setStatus('Veralteter oder ungültiger GPS-Fix ignoriert. Bitte Bildschirm entsperrt lassen.');
          return;
        }
        if (preparing) {
          setLatestAccuracy(Number.isFinite(sample.accuracyM) && sample.accuracyM >= 0 ? sample.accuracyM : null);
          if (isFreshStartFix(sample, now)) {
            readyFixRef.current = sample;
            setCurrentPhase('ready');
            setStatus('Startposition bereit. Stelle dich ruhig an die markierte Startlinie.');
          } else {
            readyFixRef.current = null;
            setCurrentPhase('acquiring');
            setStatus('GPS noch zu ungenau (erforderlich: höchstens 15 m). Bitte im Freien warten.');
          }
          return;
        }

        const previous = stateRef.current;
        if (!previous) return;
        const next = advanceLiveGpsSprint(previous, sample, now);
        stateRef.current = next;
        setMeasurement(next);
        if (next.finishTimestampMs !== null) {
          stopReasonRef.current = 'finish';
          setCurrentPhase('finished');
          setStatus('Zieleinlauf geschätzt. GPS-Aufzeichnung beendet.');
          stopWatching();
        }
      }, (err) => {
        if (!mountedRef.current || !isWatchLive()) return;
        const message = err.code === 1
          ? isNativeAuthRuntime()
            ? 'Standortzugriff verweigert. Bitte iOS-Einstellungen prüfen.'
            : 'Standortzugriff verweigert. Bitte Browserberechtigung kontrollieren.'
          : err.code === 2
            ? 'GPS-Position nicht verfügbar. Bitte draußen erneut versuchen.'
            : 'GPS-Zeitüberschreitung. Erneut vorbereiten.';
        const wasRunning = phaseRef.current === 'running';
        if (wasRunning) stopReasonRef.current = gpsFieldErrorReason(err.code);
        setStatus(wasRunning ? 'Testlauf ohne bestätigten Zieleinlauf beendet. ' + message : message);
        // Keep an interrupted run available for inspection and explicit export.
        setCurrentPhase(wasRunning ? 'stopped' : 'error');
        stopWatching();
      }, GPS_OPTIONS);
    } catch {
      setStatus('GPS konnte nicht gestartet werden. Bitte Standortzugriff prüfen.');
      setCurrentPhase('error');
      stopWatching();
    }
  };

  const expireReadyFix = (atMs: number): boolean => {
    if (phaseRef.current !== 'ready' || !watchLifetime.current.isActive() || document.hidden) return false;
    const anchor = readyFixRef.current;
    if (isFreshStartFix(anchor, atMs)) return false;
    const info = inspectGhostGpsFix(anchor, atMs);
    readyFixRef.current = null;
    setCurrentPhase('acquiring');
    setStatus(ghostGpsFixNotice(info));
    return true;
  };

  useEffect(() => {
    if (phase !== 'ready') return;
    const isWatchLive = watchLifetime.current.capture();
    const check = () => {
      if (!mountedRef.current || !isWatchLive() || document.hidden || phaseRef.current !== 'ready') return;
      expireReadyFix(Date.now());
    };
    check();
    const timer = window.setInterval(check, 250);
    return () => window.clearInterval(timer);
  }, [phase]);

  const start = () => {
    if (phaseRef.current !== 'ready' || !watchLifetime.current.isActive() || document.hidden) return;
    const atMs = Date.now();
    const atMonotonicMs = performance.now();
    const anchor = readyFixRef.current;
    if (!isFreshStartFix(anchor, atMs)) {
      expireReadyFix(atMs);
      return;
    }
    try {
      const primed = primeGpsSprint(createGpsSprint(target, atMs), anchor);
      monotonicStart.current = atMonotonicMs;
      stateRef.current = primed;
      setMeasurement(primed);
      setTick(atMs);
      setCurrentPhase('running');
      setStatus('Lauf gestartet. Display eingeschaltet lassen und bis hinter die Ziellinie laufen.');
    } catch {
      setCurrentPhase('acquiring');
      setStatus('Startposition ungültig. Bitte GPS neu einmessen.');
    }
  };

  const stop = () => {
    if (phaseRef.current !== 'running') return;
    stopReasonRef.current = 'manual';
    setCurrentPhase('stopped');
    setStatus('Manuell beendet – kein bestätigter Zieleinlauf.');
    stopWatching();
  };

  const reset = () => {
    stopWatching();
    stopReasonRef.current = null;
    readyFixRef.current = null;
    stateRef.current = null;
    monotonicStart.current = null;
    setCurrentPhase('idle');
    setMeasurement(null);
    setLatestAccuracy(null);
    setStatus('Alle Messdaten dieser Sitzung verworfen.');
    setReferenceText('');
    setSkippedStale(0);
  };

  const report = measurement ? createExperimentalRunReport('device-gps', measurement) : null;
  const referenceValue = referenceText.trim() === ''
    ? null
    : Number(referenceText.replace(',', '.'));
  const comparison = report ? compareWithReferenceSeconds(report, referenceValue) : null;
  const elapsed = phase === 'running' && measurement
    ? Math.max(0, (tick - measurement.startedAtMs) / 1000)
    : null;

  const downloadReport = () => {
    if (!report || (phaseRef.current !== 'finished' && phaseRef.current !== 'stopped')) return;
    if (!mountedRef.current || !ownsGpsFieldReport(measurement, stateRef.current, phase, phaseRef.current)) return;
    // A deliberate, user-triggered export with NO raw latitude/longitude or track.
    const exported = {
      schema: 'runnit-gps-field-v1',
      ...report,
      staleFixesIgnored: skippedStale,
      stopReason: stopReasonRef.current,
      observationMs: measurement ? gpsFieldObservationMs(measurement) : null,
      // Only report the interpolation bracket of a confirmed finish.
      crossingIntervalMs: measurement?.finishTimestampMs != null ? measurement.crossingIntervalMs : null,
      ...(measurement ? gpsGapDiagnostics(measurement) : {}),
      peakSpeedInterval: measurement?.peakSpeedInterval ?? null,
      peakSpeedPositionContext: measurement ? peakSpeedPositionContext(measurement) : null,
      maxAccelMps2: measurement ? observedGpsAcceleration(measurement) : null,
      peakAccelerationInterval: measurement?.peakAccelerationInterval ?? null,
      referenceSeconds: comparison === null ? null : referenceValue,
      differenceSeconds: comparison,
      disclaimer: 'Experimental device GPS data. Not valid for leaderboards or verified races.',
    };
    const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = 'runnit-gps-testbericht.json';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(href), 6000);
  };

  const nativeLink = isNativeAuthRuntime() && (
    <Link to="/native-sensors" className="aero-button">
      <Smartphone size={20} aria-hidden/>Native Sensor-Diagnose<ChevronRight size={19} aria-hidden/>
    </Link>
  );

  return (
    <main className="aero-page field-test" data-phase={phase}>
      <div className="aero-wrap">
        <header className="field-nav">
          <Link to="/gps-lab" className="aero-glass"><ArrowLeft aria-hidden/>GPS-Labor</Link>
          <img src="/street/wordmark.svg" alt="RUNNIT" width="840" height="216"/>
        </header>
        <div className="field-track">
          <h1 className="aero-title">GPS-Feldtest</h1>
          <span><MapPin size={16} aria-hidden/>Geräte-GPS · ohne Wertung</span>
        </div>

        <section className="aero-glass field-start" aria-label="Testlauf vorbereiten">
          <label htmlFor="gps-distance">Abgemessene Teststrecke</label>
          <select id="gps-distance" value={target} onChange={(event) => setTarget(Number(event.target.value) as TargetMeters)}
            disabled={phase !== 'idle' && phase !== 'error'}>
            <option value={50}>50 m</option>
            <option value={60}>60 m</option>
            <option value={100}>100 m</option>
          </select>
          <p>Wähle draußen eine sichere, gerade Strecke. Bleib beim Einmessen an der Startlinie stehen.</p>
          <div className="field-signal">
            <Satellite size={21} aria-hidden/>
            <p role="status">{status}</p>
          </div>
          {phase === 'ready' && latestAccuracy !== null && (
            <p>Geschätzte Genauigkeit am Start ±{latestAccuracy.toFixed(1).replace('.', ',')} m</p>
          )}
          {(phase === 'idle' || phase === 'error') && (
            <button type="button" onClick={prepare} className="aero-cta">
              GPS vorbereiten
            </button>
          )}
          {phase === 'acquiring' && (
            <div className="rounded-xl bg-cyan-500/10 p-4 text-center font-semibold text-cyan-200">GPS wird eingemessen …</div>
          )}
          {phase === 'ready' && (
            <button type="button" onClick={start} className="aero-cta">
              Jetzt Testlauf starten
            </button>
          )}
          {phase === 'running' && (
            <button type="button" onClick={stop} className="w-full rounded-xl bg-rose-600 px-4 py-4 font-bold text-white">
              Test abbrechen
            </button>
          )}
          {(phase !== 'idle') && (
            <button type="button" onClick={reset} className="w-full rounded-xl border border-white/25 px-4 py-3 text-sm font-semibold text-white/80">
              Zurücksetzen und Messwerte verwerfen
            </button>
          )}
        </section>

        {!measurement && <aside className="field-info">
          {nativeLink}
          <div>
            <h2><ShieldCheck size={20} aria-hidden/>Nur auf deinem Gerät</h2>
            <p>Erst mit „GPS vorbereiten“ forderst du den Standort an. Beim Verlassen endet die Ortung. Die Messdaten bleiben in dieser Sitzung. RUNNIT speichert keine GPS-Spur und erhält keine Testdaten.</p>
            <p>Experimentell · nicht ranglistenfähig · kein Duell</p>
          </div>
        </aside>}

        {measurement && <section className="aero-glass field-results">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-300">Messung · Geräte-GPS · {target} m</p>
          <p className="mt-3 text-4xl font-black tabular-nums">
            {report?.durationSeconds !== null && report?.durationSeconds !== undefined
              ? formatSeconds(report.durationSeconds)
              : elapsed !== null ? elapsed.toFixed(1) + ' s' : '—'}
          </p>
          <p className="mt-2 text-sm text-white/65">
            {phase === 'finished' ? 'Zieleinlauf experimentell erkannt' :
              phase === 'stopped' ? 'Testlauf ohne bestätigten Zieleinlauf abgebrochen' :
                phase === 'running' ? 'Lauf läuft …' : 'Noch kein abgeschlossener Lauf'}
          </p>
          <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
            <div><dt className="text-white/55">Luftlinie ab Start</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{(report?.observedDistanceMeters ?? 0).toFixed(1)} m</dd></div>
            <div><dt className="text-white/55">Max. GPS-Tempo</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{(report?.maxSpeedMps ?? 0).toFixed(1)} m/s</dd></div>
            <div><dt className="text-white/55">Angenommene Messpunkte</dt><dd className="mt-1 text-xl font-semibold">{report?.acceptedSamples ?? 0}</dd></div>
            <div><dt className="text-white/55">Verworfene Messpunkte</dt><dd className="mt-1 text-xl font-semibold">{(report?.rejectedSamples ?? 0) + skippedStale}</dd></div>
          </dl>
          <div className="mt-5 rounded-xl border border-rose-300/30 bg-rose-400/10 px-3 py-3 text-sm font-semibold text-rose-200">
            Status: nicht verifiziert · Ranglistenfreigabe gesperrt
          </div>
        </section>}

        {(phase === 'finished' || phase === 'stopped') && report && (
          <section className="aero-glass field-report space-y-4">
            <div>
              <h2 className="text-lg font-bold">Referenzzeit vergleichen</h2>
              <p className="mt-2 text-sm leading-6 text-white/65">
                Optional die unabhängig gestoppte Zeit derselben Strecke eingeben. Start- und Zielereignisse müssen vergleichbar sein.
                Ein Vergleich allein validiert die GPS-Messung noch nicht.
              </p>
            </div>
            <label htmlFor="gps-reference" className="block text-sm font-semibold">Referenzzeit in Sekunden</label>
            <input id="gps-reference" type="text" inputMode="decimal" autoComplete="off"
              placeholder="z. B. 7,24" value={referenceText}
              onChange={(e) => setReferenceText(e.target.value)}
              className="w-full rounded-xl border border-white/20 bg-[#111827] p-3 text-white" />
            <p className="text-sm text-white/80">
              {comparison === null ? 'Keine auswertbare Referenzzeit vorhanden.' :
                'Abweichung GPS minus Referenz: ' + (comparison >= 0 ? '+' : '') + comparison.toFixed(2) + ' s'}
            </p>
            <button type="button" onClick={downloadReport}
              className="w-full rounded-xl border border-cyan-300/50 bg-cyan-400/10 px-4 py-3 font-semibold text-cyan-100">
              Anonymisierten Testbericht speichern (JSON)
            </button>
            <p className="text-xs leading-5 text-white/55">
              Der Bericht enthält nur Messkennzahlen, Quelle und Vergleichszeit – keine Koordinaten oder GPS-Spur.
              Das Speichern erfolgt ausschließlich nach Tippen auf die Schaltfläche.
            </p>
            {nativeLink && <div className="field-info">
              <p>Beim Wechsel gehen die Messwerte verloren. Speichere bei Bedarf zuerst den Bericht.</p>
              {nativeLink}
            </div>}
          </section>
        )}

        <details className="field-limits">
          <summary>Wie genau ist der GPS-Feldtest?</summary>
          <p>Schon die Startposition kann abweichen. Die Zeit läuft ab dem Tippen, unabhängig von deiner ersten Bewegung. Zwischen GPS-Punkten können mehrere Sekunden liegen. RUNNIT schätzt den Zieleinlauf zwischen diesen Punkten. Bei schlechtem Empfang ist eventuell keine Zielzeit möglich.</p>
        </details>
      </div>
    </main>
  );
}
