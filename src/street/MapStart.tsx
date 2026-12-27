import { useLayoutEffect, useRef, useState } from 'react'
import { Flag, X, ChevronRight } from 'lucide-react'
import type { Map as GLMap } from 'maplibre-gl'
import { canHostAt, HOST_PLACEMENT_RADIUS_METERS, mapDistanceMeters, type MapPoint } from '../lib/mapHostPlacement'

type Props = {
  aiming: {current:boolean}
  map: GLMap
  gps: MapPoint
  onChoose: (point:MapPoint) => void
}

// Alternative to a long press. Freeze the point on confirmation only. Moving
// and zooming the camera never writes a challenge or changes the GPS location.
export default function MapStart({aiming,map,gps,onChoose}: Props) {
  const [choosing,setChoosing] = useState(false)
  const [target,setTarget] = useState<MapPoint|null>(null)
  const button = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!choosing) return
    aiming.current = true
    const moving = () => setTarget(null)
    const settled = () => setTarget(map.getCenter().wrap())
    const escape = (event:KeyboardEvent) => {
      if (event.key === 'Escape') {
        setChoosing(false)
        button.current?.focus()
      }
    }
    if (!map.isMoving()) settled()
    map.on('movestart',moving)
    map.on('moveend',settled)
    window.addEventListener('keydown',escape)
    return () => {
      aiming.current = false
      map.off('movestart',moving)
      map.off('moveend',settled)
      window.removeEventListener('keydown',escape)
    }
  },[choosing,map,aiming])
  const distance = target && mapDistanceMeters(gps,target)
  const valid = target && canHostAt(gps,target)
  const choose = () => {
    if (!choosing) {
      setTarget(null)
      setChoosing(true)
      return
    }
    if (!target || map.isMoving()) return
    const point = map.getCenter().wrap()
    if (!canHostAt(gps,point) || mapDistanceMeters(target,point)>0.1) {
      setTarget(point)
      return
    }
    onChoose({lat:point.lat,lng:point.lng})
  }
  return <>
    {choosing && <div className="st-aim" aria-hidden="true" data-outside={Boolean(target && !valid)}>
      <Flag size={25} fill="currentColor"/>
    </div>}
    <div className="st-spot" data-active={choosing}>
      {choosing && <button type="button" className="st-spot-cancel" aria-label="Startpunktwahl abbrechen"
        onClick={()=>{setChoosing(false); button.current?.focus()}}><X size={21}/></button>}
      <button type="button" ref={button} className="st-spot-pick" aria-expanded={choosing}
        aria-disabled={choosing && !valid} onClick={choose}>
        {!choosing && <Flag size={21} fill="currentColor" aria-hidden="true"/>}
        <span>{choosing ? 'Startpunkt übernehmen' : 'Startpunkt wählen'}
          {choosing && <small role="status">{!valid && target ? 'Maximal '+HOST_PLACEMENT_RADIUS_METERS+' m entfernt' :
            distance === null ? 'Karte verschieben' : 'Karte verschieben · '+Math.round(distance)+' m'}</small>}
        </span>
        <ChevronRight size={23} strokeWidth={3} aria-hidden="true"/>
      </button>
    </div>
  </>
}
