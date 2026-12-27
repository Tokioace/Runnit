import { useMemo } from 'react'
import { sprintFinish, type Track } from './sprintLocations'
import type { SprintDistance as Distance } from '../../lib/sprintDistance'
import RouteMap from '../RouteMap'

export default function TrackMap({ track, distance, onReady, sessionSignal }: { sessionSignal?:AbortSignal; track: Track; distance: Distance; onReady: (ready: boolean) => void }) {
  const points = useMemo(() => [track.start, sprintFinish(track, distance)], [track, distance])
  return <RouteMap key={track.id+'-'+distance} points={points} runout={track.end} showLocation={false} sessionSignal={sessionSignal} onReady={onReady}/>
}
