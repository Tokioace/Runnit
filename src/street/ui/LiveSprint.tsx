import { Flag, Footprints, Gauge, Milestone, Satellite, Signal } from 'lucide-react'
import { formatRaceClock, formatRaceSeconds, trainingTime } from '../../lib/raceTimeDisplay'
import { isFreshLiveGpsFix, type GpsSprintState } from '../../lib/sprintGps'
import type { SprintGhost } from '../../lib/sprintGhost'
import { atTime } from '../geometry'

type LiveSprintProps = {
  mode: 'SOLO' | 'GHOST' | '1V1 DUELL'
  elapsedMs: number
  target: number
  gps: GpsSprintState | null
  gpsWarning?: boolean
  speedPeak: number | null
  steps: number | null
  imuGaps?: number
  rival?: SprintGhost | null
  deltaSeconds?: number | null
  comparisonMs?: number
}

const decimal = (n: number) => n.toFixed(1).replace('.', ',')
const time = (ms: number) => formatRaceSeconds(ms).replace('.', ',')

export function SoloReference({ms}: {ms?: number}) {
  if (ms == null || !Number.isSafeInteger(ms) || ms <= 0) return null
  return <div className="st-solo-reference">Vergleich · <strong>{trainingTime(ms)}</strong></div>
}

/** A readout of one runner's sensor stream. A recorded Ghost is the only
 * reference with a known position. A live duel has no opponent telemetry. */
export default function LiveSprint({mode, elapsedMs, target, gps, gpsWarning, speedPeak,
  steps, imuGaps, rival, deltaSeconds, comparisonMs}: LiveSprintProps) {
  const last = gps?.lastAccepted
  const recent = last && !gpsWarning && isFreshLiveGpsFix(last, Date.now())
  const fresh = recent && gps.lastDecision !== 'poor-accuracy'
  // Compare both lanes at the same acquisition time. The clock keeps running
  // between fixes, but there is no evidence for the runner's next position.
  const snapshot = last ? Math.max(0, last.timestampMs - gps.startedAtMs) : 0
  const distance = gps?.distanceM ?? 0
  const progress = Math.max(0, Math.min(1, distance / target))
  const compare = fresh && deltaSeconds != null && !gps.observationGapCount
  return <>
    <div className="st-sprint-title">
      <strong><Flag aria-hidden />{mode} <b>· {target} m</b></strong>
      <span data-fresh={!!fresh}><Satellite aria-hidden />
        {fresh ? 'GPS ± ' + Math.ceil(last.accuracyM) + ' m' :
          recent ? 'GPS ungenau' : 'GPS wartet'}
      </span>
    </div>
    <div className="st-sprint-time" data-long={elapsedMs >= 599995} role="timer" aria-label="Laufzeit">{formatRaceClock(elapsedMs)}</div>
    {mode === 'SOLO' && !rival && <SoloReference ms={comparisonMs}/>}
    <dl className="st-sprint-stats">
      <div><dt><Milestone aria-hidden />Distanz</dt><dd>{last ? decimal(distance) : '—'} <small>m</small></dd></div>
      <div><dt><Gauge aria-hidden />GPS-Max.</dt><dd>{speedPeak === null ? '—' : decimal(speedPeak * 3.6)} <small>km/h</small></dd></div>
      <div><dt><Footprints aria-hidden />Schritte</dt><dd>{steps ?? '—'}</dd></div>
    </dl>
    <div className="st-sprint-track" data-ghost={!!rival} aria-hidden />
    {rival && <div className="st-sprint-versus">
      <span>Ghost · {trainingTime(rival.timeMs)}</span>
      <strong>{!compare ? '—' : Math.abs(deltaSeconds) < .005 ? 'Gleichauf' :
        time(Math.abs(deltaSeconds) * 1000) + (deltaSeconds > 0 ? ' s zurück' : ' s vorn')}</strong>
    </div>}
    <div className="st-sprint-finish">
      <span>0 m</span>
      <div>
        <div role="progressbar" aria-label="Gelaufene Distanz" aria-valuemin={0} aria-valuemax={target}
          aria-valuenow={last ? Math.round(progress * target) : undefined}>
          <i style={{transform:'scaleX(' + progress + ')'}} />
        </div>
        {rival && <div aria-hidden><i style={{transform:'scaleX(' + atTime(rival.points, snapshot) / target + ')'}} /></div>}
      </div>
      <b>{target} m</b>
    </div>
    {imuGaps !== undefined && <div className="st-sprint-signals">
      <Signal aria-hidden />{gps?.acceptedSamples ?? 0} {gps?.acceptedSamples === 1 ? 'GPS-Punkt' : 'GPS-Punkte'} <span>·</span>
      IMU-Lücken {steps === null ? '—' : imuGaps}
    </div>}
  </>
}
